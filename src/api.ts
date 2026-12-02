/** Every request the page makes to the server. The rest of the page never calls `fetch`. */
import type { HeartbeatResponse, KnockResponse, Outside, ResumeResponse } from "../shared/api";

// Identifies this page load, so the server can tell two tabs apart. It is not a
// secret: the cookie, which this code cannot read, is what proves who you are.
// It lives only in memory, so a refresh or a new tab gets a new one.
// (`crypto.randomUUID` is unavailable on plain http, such as testing from a phone.)
const tabId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
  byte.toString(16).padStart(2, "0"),
).join("");

/**
 * The browser attaches the cookie itself, because the request goes to the same
 * origin. `T` is a promise to TypeScript about the reply's shape; it is not
 * checked while running, which is acceptable only because we wrote the server.
 */
async function post<T>(path: string): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tabId }),
    // `fetch` has no short time limit of its own; do not wait on a dead connection.
    signal: AbortSignal.timeout(10_000),
  });
  // `fetch` only rejects on network failure, so error statuses are turned into one.
  if (!response.ok) throw new Error(`${path} failed: ${response.status}`);
  return response.json() as Promise<T>;
}

export const knock = () => post<KnockResponse>("knock");
export const resume = () => post<ResumeResponse>("resume");
export const heartbeat = () => post<HeartbeatResponse>("heartbeat");
export const leave = () => post<Outside>("leave");

/**
 * Survives the page closing, unlike a normal request. The browser queues it and
 * sends it afterwards; no reply can be read. It is not guaranteed to arrive, so
 * the server's timeout remains the real safety net.
 */
export function away(): void {
  navigator.sendBeacon("/api/away", new Blob([JSON.stringify({ tabId })], { type: "application/json" }));
}
