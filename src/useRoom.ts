import { useCallback, useEffect, useState } from "react";
import type { EndReason, Inside } from "../shared/api";
import * as api from "./api";

const FADING_MS = 60_000;

const ENDINGS: Record<EndReason | "lost", string> = {
  time_up: "Your time in the room is over.",
  timed_out: "You were away too long. The door has closed.",
  moved: "You are in the room in another window.",
  gone: "Your visit has ended.",
  lost: "The connection was lost.",
};

type State =
  | { place: "arriving" }
  | { place: "outside"; message: string | null; knocking: boolean }
  | { place: "inside"; visit: Inside };

const outside = (message: string | null = null): State => ({ place: "outside", message, knocking: false });

/** Mirrors what the server says. Nothing here decides who may be inside. */
export function useRoom() {
  const [state, setState] = useState<State>({ place: "arriving" });
  const [fading, setFading] = useState(false);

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

  useEffect(() => {
    if (!visit) return;
    let over = false;
    let beating = false;
    let lastHeard = Date.now();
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
        if (over) return;
        if (result.status === "ended") return end(result.reason);
        lastHeard = Date.now();
        endsAt = lastHeard + result.remainingMs;
      } catch {
        // Try again at the next beat. `tick` gives up if this goes on too long.
      } finally {
        beating = false;
      }
    };

    const tick = () => {
      const now = Date.now();
      setFading(endsAt - now <= FADING_MS);
      if (now - lastHeard >= visit.timeoutMs) return end("lost");
      if (now >= nextBeat || now >= endsAt) void beat();
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") void beat();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void beat();
    };

    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", onVisible);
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

  const knock = useCallback(async () => {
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
