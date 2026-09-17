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
  private readonly lastReplayAt = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.room = new TLSocketRoom({
      storage: new SQLiteSyncStorage({ sql: new DurableObjectSqliteSyncWrapper(ctx.storage) }),
      // This stays synchronous: snapshots are taken after the edit batch settles via alarm.
      onCommittedChanges: ({ diff, documentClock }) => {
        if (this.boardId) {
          this.ctx.waitUntil(this.markDirty(this.boardId, documentClock));
          this.ctx.waitUntil(this.captureDocumentDiff(this.boardId, diff, documentClock));
        }
      },
      onAfterReceiveMessage: ({ meta, stringified }) => {
        if (this.boardId) this.ctx.waitUntil(this.captureReplayEvent(this.boardId, meta, stringified));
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

  private async captureReplayEvent(boardId: string, meta: Claims, stringified: string) {
    if (!await this.ctx.storage.get<boolean>("history:capture-cursors")) return;
    // Presence packets are frequent. One compact event per person per second is enough for a
    // smooth cursor overlay while preventing an idle board from producing unbounded data.
    const now = Date.now(); const previous = this.lastReplayAt.get(meta.principal.key) ?? 0;
    if (now - previous < 1_000) return;
    this.lastReplayAt.set(meta.principal.key, now);
    const objectKey = `history/${boardId}/replay/${now}-${crypto.randomUUID()}.json.gz`;
    const bytes = await gzip(JSON.stringify({ at: now, principal: meta.principal, message: stringified }));
    await this.env.BOARD_ASSETS.put(objectKey, bytes, { httpMetadata: { contentType: "application/gzip", contentEncoding: "gzip" } });
    if (!this.env.HISTORY_CALLBACK_URL) return;
    await fetch(new URL("/api/internal/history/replay", this.env.HISTORY_CALLBACK_URL), { method: "POST", headers: { "Content-Type": "application/json", "x-mallow-internal": this.env.COLLABORATION_WORKER_SECRET }, body: JSON.stringify({ boardId, objectKey, actorKey: meta.principal.key, cursorCaptured: true, kind: "cursor-message", documentClock: this.room.getCurrentDocumentClock() }) });
  }

  private async captureDocumentDiff(boardId: string, diff: unknown, documentClock: number) {
    const objectKey = `history/${boardId}/replay/${documentClock}-${crypto.randomUUID()}.json.gz`;
    const bytes = await gzip(JSON.stringify({ documentClock, diff }));
    await this.env.BOARD_ASSETS.put(objectKey, bytes, { httpMetadata: { contentType: "application/gzip", contentEncoding: "gzip" } });
    if (!this.env.HISTORY_CALLBACK_URL) return;
    await fetch(new URL("/api/internal/history/replay", this.env.HISTORY_CALLBACK_URL), { method: "POST", headers: { "Content-Type": "application/json", "x-mallow-internal": this.env.COLLABORATION_WORKER_SECRET }, body: JSON.stringify({ boardId, objectKey, documentClock, kind: "document-diff" }) });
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

  /**
   * Earlier clients wrote arbitrary hex values as dynamic tldraw color-style keys.
   * Style keys are validated before a remote client's theme has loaded, which can leave a
   * room stuck during sync. Keep custom colors in metadata and retain a built-in fallback.
   */
  private normalizeLegacyColors() {
    const snapshot = this.room.getCurrentSnapshot() as { document?: { store?: Record<string, unknown> } };
    const records = snapshot.document?.store;
    if (!records) return;
    let changed = false;
    for (const record of Object.values(records) as Array<{ typeName?: string; type?: string; meta?: Record<string, unknown>; props?: Record<string, unknown> }>) {
      if (record.typeName !== "shape" || !record.props) continue;
      const color = typeof record.props.color === "string" ? record.props.color : undefined;
      const labelColor = typeof record.props.labelColor === "string" ? record.props.labelColor : undefined;
      const hexFrom = (value?: string) => value?.match(/^mallow-([0-9a-f]{6})$/i)?.[1];
      const objectHex = hexFrom(color); const textHex = hexFrom(labelColor) ?? (record.type === "text" ? objectHex : undefined);
      if (!objectHex && !textHex) continue;
      record.meta = { ...record.meta, ...(objectHex ? { mallowObjectColor: `#${objectHex}` } : {}), ...(textHex ? { mallowTextColor: `#${textHex}` } : {}) };
      if (objectHex) record.props.color = "black";
      if (hexFrom(labelColor)) record.props.labelColor = "black";
      changed = true;
    }
    if (changed) this.room.loadSnapshot(snapshot as never);
  }

  private async readSnapshot(boardId: string, snapshotKey: string) {
    if (!snapshotKey.startsWith(`history/${boardId}/snapshots/`)) throw new Error("Snapshot does not belong to this board.");
    const object = await this.env.BOARD_ASSETS.get(snapshotKey);
    if (!object) throw new Error("Snapshot not found.");
    return JSON.parse(await gunzip(await object.arrayBuffer()));
  }

  async fetch(request: Request) {
    const url = new URL(request.url);
    const internal = url.pathname.match(/^\/internal\/boards\/([^/]+)\/history\/(snapshot|restore|source|cursor-capture)$/);
    if (internal) {
      if (!hasInternalAccess(request, this.env)) return new Response("Unauthorized", { status: 401 });
      const [, boardId, action] = internal;
      this.boardId = boardId;
      try {
        if (action === "snapshot") return Response.json(await this.saveSnapshot(boardId));
        const body = await request.json<{ snapshotKey?: string; enabled?: boolean }>();
        if (action === "cursor-capture") { await this.ctx.storage.put("history:capture-cursors", Boolean(body.enabled)); return Response.json({ enabled: Boolean(body.enabled) }); }
        if (!body.snapshotKey) return Response.json({ error: "Missing snapshot key." }, { status: 400 });
        if (action === "source") return Response.json(await this.readSnapshot(boardId, body.snapshotKey));
        return Response.json(await this.restoreSnapshot(boardId, body.snapshotKey));
      } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "History operation failed." }, { status: 400 }); }
    }
    const claims = await verify(request, this.env);
    this.boardId = claims.boardId;
    this.normalizeLegacyColors();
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
    if (url.pathname === "/health") return Response.json({ ok: true });
    const roomMatch = url.pathname.match(/^\/rooms\/([^/]+)$/);
    const internalMatch = url.pathname.match(/^\/internal\/boards\/([^/]+)\/history\/(snapshot|restore|source|cursor-capture)$/);
    if (internalMatch) {
      if (!hasInternalAccess(request, env)) return new Response("Unauthorized", { status: 401 });
      return env.BOARD_ROOM.getByName(internalMatch[1]).fetch(request);
    }
    const exportMatch = url.pathname.match(/^\/internal\/exports\/([a-zA-Z0-9._-]+)$/);
    if (exportMatch) {
      if (!hasInternalAccess(request, env)) return new Response("Unauthorized", { status: 401 });
      const key = `exports/${exportMatch[1]}`;
      if (request.method === "PUT") { await env.BOARD_ASSETS.put(key, request.body, { httpMetadata: { contentType: request.headers.get("content-type") ?? "application/octet-stream" } }); return new Response(null, { status: 201 }); }
      if (request.method === "GET") { const object = await env.BOARD_ASSETS.get(key); return object ? new Response(object.body, { headers: { "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream" } }) : new Response("Not found", { status: 404 }); }
      if (request.method === "DELETE") { await env.BOARD_ASSETS.delete(key); return new Response(null, { status: 204 }); }
      return new Response("Method not allowed", { status: 405 });
    }
    if (url.pathname === "/internal/objects" && request.method === "DELETE") {
      if (!hasInternalAccess(request, env)) return new Response("Unauthorized", { status: 401 });
      const body = await request.json<{ keys?: unknown }>();
      const keys = Array.isArray(body.keys) ? body.keys.filter((key): key is string => typeof key === "string" && (key.startsWith("history/") || key.startsWith("exports/"))) : [];
      if (keys.length) await env.BOARD_ASSETS.delete(keys);
      return Response.json({ deleted: keys.length });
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
