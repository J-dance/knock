export type Inside = {
  status: "inside";
  /** Time left before the maximum visit ends. */
  remainingMs: number;
  heartbeatMs: number;
  /** Silence longer than this ends the visit. */
  timeoutMs: number;
};

export type EndReason = "time_up" | "timed_out" | "moved" | "gone";

export type Outside = { status: "outside" };
export type Occupied = { status: "occupied" };
export type Ended = { status: "ended"; reason: EndReason };

export type KnockResponse = Inside | Occupied;
export type ResumeResponse = Inside | Outside;
export type HeartbeatResponse = Inside | Ended;
