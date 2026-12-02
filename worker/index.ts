/**
 * The Worker: the front desk for `/api/*`. It checks each request, reads the
 * cookie and passes the question to the Room. It keeps no state of its own,
 * since many copies of it may be running around the world at once.
 */

// Cloudflare looks for the Durable Object class among the entry file's exports.
export { Room } from "./room";

const COOKIE = "knock_session";
// Anything that does not look like something we issued is rejected early.
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TAB_ID = /^[a-f0-9]{32}$/;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return reply({ error: "not_found" }, 404);
    // Every route can change something, so none may be reached by a plain link.
    if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    // Stops another website from knocking or leaving on a visitor's behalf
    // (cross-site request forgery). A script outside a browser can fake this
    // header, but it does not have the visitor's cookie.
    if (request.headers.get("Origin") !== url.origin) return reply({ error: "forbidden" }, 403);

    // The same name always reaches the same instance, anywhere in the world.
    // This line is what makes it one room.
    const room = env.ROOM.getByName("the-room");
    const token = readToken(request);

    // Handled first because it needs no tab id. A maximum age of 0 deletes the cookie.
    if (url.pathname === "/api/leave") {
      if (token) await room.leave(token);
      return reply({ status: "outside" }, 200, sessionCookie(url, "", 0));
    }

    const tabId = await readTabId(request);
    if (!tabId) return reply({ error: "bad_request" }, 400);

    // Without a cookie, only knocking means anything; the others are answered
    // here without troubling the Room.
    switch (url.pathname) {
      case "/api/knock": {
        // Calling a method on `room` is a remote call to the Durable Object,
        // though it reads like an ordinary function call.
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
  // An answer about who is inside is stale as soon as it is given.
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

/**
 * - `HttpOnly`: scripts on the page cannot read the token.
 * - `SameSite=Strict`: the browser does not send it with requests from other sites.
 * - `Path=/api`: it is not sent when loading the page or its files.
 * - `Secure`: it only travels over https.
 */
function sessionCookie(url: URL, value: string, maxAge: number): string {
  // `Secure` is left off only for plain-http local development.
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/api; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`;
}

/** The body comes from outside, so its shape is checked, not assumed. */
async function readTabId(request: Request): Promise<string | null> {
  try {
    const body = await request.json<{ tabId?: unknown }>();
    return typeof body?.tabId === "string" && TAB_ID.test(body.tabId) ? body.tabId : null;
  } catch {
    return null;
  }
}
