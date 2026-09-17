import { DurableObject } from "cloudflare:workers";
import { DurableObjectSqliteSyncWrapper, SQLiteSyncStorage, TLSocketRoom } from "@tldraw/sync-core";
import { jwtVerify } from "jose";

type Claims = { boardId: string; role: "OWNER" | "EDITOR" | "VIEWER"; principal: { key: string; name: string; image?: string; color?: string } };
type Env = { BOARD_ROOM: DurableObjectNamespace; BOARD_ASSETS: R2Bucket; COLLABORATION_TOKEN_SECRET: string; COLLABORATION_WORKER_SECRET: string };
const encoder = new TextEncoder();

async function verify(request: Request, env: Env) {
  const token = new URL(request.url).searchParams.get("token") ?? request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) throw new Error("Missing room token.");
  const { payload } = await jwtVerify(token, encoder.encode(env.COLLABORATION_TOKEN_SECRET));
  return payload as unknown as Claims;
}

export class BoardRoom extends DurableObject<Env> {
  private room: TLSocketRoom<any, Claims>;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.room = new TLSocketRoom({ storage: new SQLiteSyncStorage({ sql: new DurableObjectSqliteSyncWrapper(ctx.storage) }) });
  }
  async fetch(request: Request) {
    const claims = await verify(request, this.env);
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket.", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // Cloudflare does not begin delivering messages to the server half of a pair
    // until it is explicitly accepted. tldraw then attaches its sync listeners.
    server.accept();
    this.room.handleSocketConnect({ sessionId: crypto.randomUUID(), socket: server as never, isReadonly: claims.role === "VIEWER", meta: claims });
    return new Response(null, { status: 101, webSocket: client });
  }
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const roomMatch = url.pathname.match(/^\/rooms\/([^/]+)$/);
    if (roomMatch) {
      try {
        const claims = await verify(request, env);
        if (claims.boardId !== roomMatch[1]) return new Response("Board mismatch", { status: 403 });
        return env.BOARD_ROOM.getByName(claims.boardId).fetch(request);
      } catch { return new Response("Unauthorized", { status: 401 }); }
    }
    if (url.pathname.startsWith("/assets/")) {
      try {
        await verify(request, env);
        const key = url.pathname.slice(1);
        if (request.method === "PUT") { await env.BOARD_ASSETS.put(key, request.body); return new Response(null, { status: 201 }); }
        if (request.method === "GET") { const object = await env.BOARD_ASSETS.get(key); return object ? new Response(object.body, { headers: { "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream" } }) : new Response("Not found", { status: 404 }); }
        return new Response("Method not allowed", { status: 405 });
      } catch { return new Response("Unauthorized", { status: 401 }); }
    }
    return new Response("Mallow collaboration worker", { status: 200 });
  },
};

export default worker;
