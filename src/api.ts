import type { HeartbeatResponse, KnockResponse, Outside, ResumeResponse } from "../shared/api";

// Identifies this page load, so the server can tell two tabs apart.
// (`crypto.randomUUID` is unavailable on plain http, such as testing from a phone.)
const tabId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
  byte.toString(16).padStart(2, "0"),
).join("");

async function post<T>(path: string): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tabId }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${path} failed: ${response.status}`);
  return response.json() as Promise<T>;
}

export const knock = () => post<KnockResponse>("knock");
export const resume = () => post<ResumeResponse>("resume");
export const heartbeat = () => post<HeartbeatResponse>("heartbeat");
export const leave = () => post<Outside>("leave");

/** Survives the page closing, unlike a normal request. */
export function away(): void {
  navigator.sendBeacon("/api/away", new Blob([JSON.stringify({ tabId })], { type: "application/json" }));
}
