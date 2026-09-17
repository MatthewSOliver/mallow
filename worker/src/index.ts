import { DurableObject } from "cloudflare:workers";
import { DurableObjectSqliteSyncWrapper, SQLiteSyncStorage, TLSocketRoom } from "@tldraw/sync-core";
import { jwtVerify } from "jose";

type Claims = { boardId: string; role: "OWNER" | "EDITOR" | "VIEWER"; principal: { key: string; name: string; image?: string; color?: string } };
type Env = { BOARD_ROOM: DurableObjectNamespace; BOARD_ASSETS: R2Bucket; COLLABORATION_TOKEN_SECRET: string; COLLABORATION_WORKER_SECRET: string; HISTORY_CALLBACK_URL?: string };
type SnapshotResult = { snapshotKey: string; documentClock: number; byteSize: number };
const encoder = new TextEncoder();
const AUTO_SNAPSHOT_DELAY_MS = 30_000;

async function verify(request: Request, env: Env) {
  const token = new URL(request.url).searchParams.get("token") ?? request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) throw new Error("Missing room token.");
  const { payload } = await jwtVerify(token, encoder.encode(env.COLLABORATION_TOKEN_SECRET));
  return payload as unknown as Claims;
}

function hasInternalAccess(request: Request, env: Env) {
  return Boolean(env.COLLABORATION_WORKER_SECRET) && request.headers.get("x-mallow-internal") === env.COLLABORATION_WORKER_SECRET;
}

async function gzip(value: string) {
  const stream = new Blob([value]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

async function gunzip(value: ArrayBuffer) {
  const stream = new Blob([value]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export class BoardRoom extends DurableObject<Env> {
  private room: TLSocketRoom<any, Claims>;
  private boardId?: string;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.room = new TLSocketRoom({
      storage: new SQLiteSyncStorage({ sql: new DurableObjectSqliteSyncWrapper(ctx.storage) }),
      // This stays synchronous: snapshots are taken after the edit batch settles via alarm.
      onCommittedChanges: ({ documentClock }) => {
        if (this.boardId) this.ctx.waitUntil(this.markDirty(this.boardId, documentClock));
      },
    });
  }

  private async markDirty(boardId: string, documentClock: number) {
    await this.ctx.storage.put({ "history:board-id": boardId, "history:document-clock": documentClock, "history:dirty": true });
    await this.ctx.storage.setAlarm(Date.now() + AUTO_SNAPSHOT_DELAY_MS);
  }

  private async saveSnapshot(boardId: string): Promise<SnapshotResult> {
    const compressed = await gzip(JSON.stringify(this.room.getCurrentSnapshot()));
    const snapshotKey = `history/${boardId}/snapshots/${crypto.randomUUID()}.json.gz`;
    await this.env.BOARD_ASSETS.put(snapshotKey, compressed, { httpMetadata: { contentType: "application/gzip", contentEncoding: "gzip" } });
    return { snapshotKey, documentClock: this.room.getCurrentDocumentClock(), byteSize: compressed.byteLength };
  }

  private async notifyAutomaticVersion(boardId: string, snapshot: SnapshotResult) {
    if (!this.env.HISTORY_CALLBACK_URL) return;
    const response = await fetch(this.env.HISTORY_CALLBACK_URL, { method: "POST", headers: { "Content-Type": "application/json", "x-mallow-internal": this.env.COLLABORATION_WORKER_SECRET }, body: JSON.stringify({ boardId, ...snapshot }) });
    if (!response.ok) console.warn("Unable to index automatic board version", response.status);
  }

  async alarm() {
    const [boardId, dirty] = await Promise.all([this.ctx.storage.get<string>("history:board-id"), this.ctx.storage.get<boolean>("history:dirty")]);
    if (!boardId || !dirty) return;
    await this.ctx.storage.put("history:dirty", false);
    const snapshot = await this.saveSnapshot(boardId);
    await this.notifyAutomaticVersion(boardId, snapshot);
  }

  private async restoreSnapshot(boardId: string, snapshotKey: string) {
    if (!snapshotKey.startsWith(`history/${boardId}/snapshots/`)) throw new Error("Snapshot does not belong to this board.");
    const object = await this.env.BOARD_ASSETS.get(snapshotKey);
    if (!object) throw new Error("Snapshot not found.");
    this.room.loadSnapshot(JSON.parse(await gunzip(await object.arrayBuffer())));
    await this.ctx.storage.put({ "history:board-id": boardId, "history:dirty": false });
    // A fresh object makes every restore independently auditable.
    return this.saveSnapshot(boardId);
  }

  async fetch(request: Request) {
    const url = new URL(request.url);
    const internal = url.pathname.match(/^\/internal\/boards\/([^/]+)\/history\/(snapshot|restore)$/);
    if (internal) {
      if (!hasInternalAccess(request, this.env)) return new Response("Unauthorized", { status: 401 });
      const [, boardId, action] = internal;
      this.boardId = boardId;
      try {
        if (action === "snapshot") return Response.json(await this.saveSnapshot(boardId));
        const body = await request.json<{ snapshotKey?: string }>();
        if (!body.snapshotKey) return Response.json({ error: "Missing snapshot key." }, { status: 400 });
        return Response.json(await this.restoreSnapshot(boardId, body.snapshotKey));
      } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "History operation failed." }, { status: 400 }); }
    }
    const claims = await verify(request, this.env);
    this.boardId = claims.boardId;
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket.", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.room.handleSocketConnect({ sessionId: crypto.randomUUID(), socket: server as never, isReadonly: claims.role === "VIEWER", meta: claims });
    return new Response(null, { status: 101, webSocket: client });
  }
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const roomMatch = url.pathname.match(/^\/rooms\/([^/]+)$/);
    const internalMatch = url.pathname.match(/^\/internal\/boards\/([^/]+)\/history\/(snapshot|restore)$/);
    if (internalMatch) {
      if (!hasInternalAccess(request, env)) return new Response("Unauthorized", { status: 401 });
      return env.BOARD_ROOM.getByName(internalMatch[1]).fetch(request);
    }
    if (roomMatch) {
      try {
        const claims = await verify(request, env);
        if (claims.boardId !== roomMatch[1]) return new Response("Board mismatch", { status: 403 });
        return env.BOARD_ROOM.getByName(claims.boardId).fetch(request);
      } catch { return new Response("Unauthorized", { status: 401 }); }
    }
    if (url.pathname.startsWith("/assets/")) {
      try {
        const claims = await verify(request, env);
        const key = url.pathname.slice(1);
        if (!key.startsWith(`assets/${claims.boardId}/`)) return new Response("Board mismatch", { status: 403 });
        if (request.method === "PUT") { await env.BOARD_ASSETS.put(key, request.body); return new Response(null, { status: 201 }); }
        if (request.method === "GET") { const object = await env.BOARD_ASSETS.get(key); return object ? new Response(object.body, { headers: { "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream" } }) : new Response("Not found", { status: 404 }); }
        return new Response("Method not allowed", { status: 405 });
      } catch { return new Response("Unauthorized", { status: 401 }); }
    }
    return new Response("Mallow collaboration worker", { status: 200 });
  },
};

export default worker;
