/**
 * The contract between the page and the server. Both import these types, so a
 * change on one side that the other does not handle fails the type check.
 *
 * Each answer has a different `status` string. TypeScript uses it to work out
 * which shape it is holding (a "discriminated union"): `reason` can only be
 * read after checking that `status` is "ended".
 *
 * Types only: nothing here exists once the code is built.
 */

export type Inside = {
  status: "inside";
  /** Time left before the maximum visit ends. */
  remainingMs: number;
  /** How often the page should send a heartbeat. */
  heartbeatMs: number;
  /** Silence longer than this ends the visit. */
  timeoutMs: number;
};

/**
 * - `time_up`: the maximum visit was reached.
 * - `timed_out`: the server heard nothing for too long.
 * - `moved`: a newer tab took the visit over.
 * - `gone`: the server has no visit for this token.
 */
export type EndReason = "time_up" | "timed_out" | "moved" | "gone";

export type Outside = { status: "outside" };
export type Occupied = { status: "occupied" };
export type Ended = { status: "ended"; reason: EndReason };

export type KnockResponse = Inside | Occupied;
export type ResumeResponse = Inside | Outside;
export type HeartbeatResponse = Inside | Ended;
