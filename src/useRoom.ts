import { useCallback, useEffect, useState } from "react";
import type { EndReason, Inside } from "../shared/api";
import * as api from "./api";

/** How long before the end the visitor is warned. */
const FADING_MS = 60_000;

/** What the visitor is told. `lost` is the page's own verdict; the rest come from the server. */
const ENDINGS: Record<EndReason | "lost", string> = {
  time_up: "Your time in the room is over.",
  timed_out: "You were away too long. The door has closed.",
  moved: "You are in the room in another window.",
  gone: "Your visit has ended.",
  lost: "The connection was lost.",
};

/**
 * One value for "where am I", instead of several booleans, so impossible
 * combinations (inside and knocking at once) cannot be written down.
 */
type State =
  | { place: "arriving" }
  | { place: "outside"; message: string | null; knocking: boolean }
  | { place: "inside"; visit: Inside };

const outside = (message: string | null = null): State => ({ place: "outside", message, knocking: false });

/** Mirrors what the server says. Nothing here decides who may be inside. */
export function useRoom() {
  const [state, setState] = useState<State>({ place: "arriving" });
  const [fading, setFading] = useState(false);

  // On first load, ask whether this browser already has a visit running (after a
  // refresh, say). `cancelled` ignores an answer that arrives after React has
  // discarded this effect, which StrictMode does on purpose during development.
  useEffect(() => {
    let cancelled = false;
    api
      .resume()
      .then((result) => {
        if (!cancelled) setState(result.status === "inside" ? { place: "inside", visit: result } : outside());
      })
      .catch(() => {
        if (!cancelled) setState(outside());
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visit = state.place === "inside" ? state.visit : null;

  // Keeps a visit alive. Starts when `visit` appears; React runs the cleanup
  // when it goes away, which stops the timer and removes the listeners.
  useEffect(() => {
    if (!visit) return;
    // Plain variables rather than state: they change often and nothing on screen
    // shows them, so changing them should not cause a render.
    let over = false; // set once this visit is finished, to ignore late replies
    let beating = false; // a heartbeat is in flight, so do not start another
    let lastHeard = Date.now(); // last time the server confirmed the visit
    let endsAt = lastHeard + visit.remainingMs;
    let nextBeat = lastHeard + visit.heartbeatMs;
    setFading(visit.remainingMs <= FADING_MS);

    const end = (reason: keyof typeof ENDINGS) => {
      over = true;
      setState(outside(ENDINGS[reason]));
    };

    const beat = async () => {
      if (beating) return;
      beating = true;
      nextBeat = Date.now() + visit.heartbeatMs;
      try {
        const result = await api.heartbeat();
        // The visitor may have left while we were waiting.
        if (over) return;
        if (result.status === "ended") return end(result.reason);
        lastHeard = Date.now();
        // The server's figure replaces ours, so the two cannot drift apart.
        endsAt = lastHeard + result.remainingMs;
      } catch {
        // Try again at the next beat. `tick` gives up if this goes on too long.
      } finally {
        beating = false;
      }
    };

    // A short, regular tick that compares clock times copes with browsers that
    // slow or pause timers: however late it runs, it sees the true time.
    const tick = () => {
      const now = Date.now();
      // Calling a state setter with the value it already has costs next to nothing.
      setFading(endsAt - now <= FADING_MS);
      // By now the server will have given up on us too.
      if (now - lastHeard >= visit.timeoutMs) return end("lost");
      // At the expected end, ask the server rather than deciding here.
      if (now >= nextBeat || now >= endsAt) void beat();
    };

    // Coming back to the tab: check at once instead of waiting for the next beat.
    const onVisible = () => {
      if (document.visibilityState === "visible") void beat();
    };
    // `persisted` means the page was restored from the back/forward cache: its
    // JavaScript resumes where it was, after it already told the server "away".
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void beat();
    };

    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", onVisible);
    // `pagehide` fires on close, refresh and navigation, including on mobile,
    // where `beforeunload` is unreliable.
    window.addEventListener("pagehide", api.away);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      over = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", api.away);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [visit]);

  // `useCallback` with no dependencies keeps the same function between renders.
  const knock = useCallback(async () => {
    // `knocking` disables the door, so one click cannot become several requests.
    setState({ place: "outside", message: null, knocking: true });
    try {
      const result = await api.knock();
      setState(result.status === "inside" ? { place: "inside", visit: result } : outside("Someone is inside."));
    } catch {
      setState(outside("The door cannot be reached."));
    }
  }, []);

  const leave = useCallback(async () => {
    try {
      await api.leave();
      setState(outside());
    } catch {
      // The server will release the room once the heartbeats stop.
      setState(outside("The connection was lost."));
    }
  }, []);

  return { state, fading, knock, leave };
}
