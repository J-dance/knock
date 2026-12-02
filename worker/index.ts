export { Room } from "./room";

const COOKIE = "knock_session";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TAB_ID = /^[a-f0-9]{32}$/;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return reply({ error: "not_found" }, 404);
    if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    if (request.headers.get("Origin") !== url.origin) return reply({ error: "forbidden" }, 403);

    const room = env.ROOM.getByName("the-room");
    const token = readToken(request);

    if (url.pathname === "/api/leave") {
      if (token) await room.leave(token);
      return reply({ status: "outside" }, 200, sessionCookie(url, "", 0));
    }

    const tabId = await readTabId(request);
    if (!tabId) return reply({ error: "bad_request" }, 400);

    switch (url.pathname) {
      case "/api/knock": {
        const { result, newToken } = await room.knock(token, tabId);
        const cookie = newToken ? sessionCookie(url, newToken, Number(env.MAX_VISIT_SECONDS)) : undefined;
        return reply(result, 200, cookie);
      }
      case "/api/resume":
        return reply(token ? await room.resume(token, tabId) : { status: "outside" });
      case "/api/heartbeat":
        return reply(token ? await room.heartbeat(token, tabId) : { status: "ended", reason: "gone" });
      case "/api/away":
        return reply(token ? await room.away(token, tabId) : { status: "outside" });
      default:
        return reply({ error: "not_found" }, 404);
    }
  },
} satisfies ExportedHandler<Env>;

function reply(body: object, status = 200, cookie?: string): Response {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (cookie) headers.set("Set-Cookie", cookie);
  return Response.json(body, { status, headers });
}

function readToken(request: Request): string | null {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE && value && TOKEN.test(value)) return value;
  }
  return null;
}

function sessionCookie(url: URL, value: string, maxAge: number): string {
  // `Secure` is left off only for plain-http local development.
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/api; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`;
}

async function readTabId(request: Request): Promise<string | null> {
  try {
    const body = await request.json<{ tabId?: unknown }>();
    return typeof body?.tabId === "string" && TAB_ID.test(body.tabId) ? body.tabId : null;
  } catch {
    return null;
  }
}
