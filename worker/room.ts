import { DurableObject } from "cloudflare:workers";
import type { HeartbeatResponse, Inside, KnockResponse, Outside, ResumeResponse } from "../shared/api";

/** The single row describing who is inside. No row means the room is empty. */
type Occupant = {
  /** Only a hash is stored, so a leaked copy of the data holds no usable token. */
  token_hash: string;
  /** The one page load currently allowed to act for this visitor. */
  tab_id: string;
  /** Start of the visit. Never updated, so the maximum length cannot be extended. */
  entered_at: number;
  /** Moved forward by each heartbeat. */
  last_seen: number;
  /** Set when the page said it was closing. Cleared if it comes back. */
  away_until: number | null;
};

/**
 * The one room. A Durable Object runs on a single thread, so any block of code
 * here with no `await` in it cannot be interleaved with another request.
 *
 * Everything the room must remember is in its SQLite storage rather than in
 * class fields, because Cloudflare may discard the instance when it is idle and
 * build a new one for the next request.
 *
 * Nothing runs on a timer. A visit that has run out stays in the table until a
 * request comes along, notices, and clears it. Nobody can observe the
 * difference, and there is no cleanup job to fail.
 */
export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Runs every time an instance starts, hence `IF NOT EXISTS`.
    // `CHECK (id = 1)` on the primary key means the database itself refuses a
    // second occupant, even if the code above it were wrong.
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS occupancy (
        id         INTEGER PRIMARY KEY CHECK (id = 1),
        token_hash TEXT    NOT NULL,
        tab_id     TEXT    NOT NULL,
        entered_at INTEGER NOT NULL,
        last_seen  INTEGER NOT NULL,
        away_until INTEGER
      )
    `);
  }

  /**
   * Try to enter. `token` is whatever the visitor's cookie held, if anything.
   * `newToken` is returned only when this call started a new visit, and is the
   * Worker's cue to set the cookie.
   */
  async knock(token: string | null, tabId: string): Promise<{ result: KnockResponse; newToken?: string }> {
    // Hashing is asynchronous, so both hashes are prepared before looking at the
    // room, even though the new one goes unused if the visitor is turned away.
    const ownHash = token ? await sha256(token) : null;
    const newToken = randomToken();
    const newHash = await sha256(newToken);

    // No `await` from here on: the check and the write must stay together.
    const now = Date.now();
    const occupant = this.liveOccupant(now);

    if (occupant) {
      if (occupant.token_hash !== ownHash) return { result: { status: "occupied" } };
      // The occupant knocking again (say, from a second tab) carries on the same
      // visit. `entered_at` is kept, so this cannot be used to gain more time.
      this.seat(tabId, now);
      return { result: this.inside(occupant.entered_at, now) };
    }

    this.ctx.storage.sql.exec(
      "INSERT INTO occupancy (id, token_hash, tab_id, entered_at, last_seen) VALUES (1, ?, ?, ?, ?)",
      newHash,
      tabId,
      now,
      now,
    );
    return { result: this.inside(now, now), newToken };
  }

  /** A page loading with a token: if its visit is still running, that page takes it over. */
  async resume(token: string, tabId: string): Promise<ResumeResponse> {
    const hash = await sha256(token);
    const now = Date.now();
    const occupant = this.liveOccupant(now);
    if (occupant?.token_hash !== hash) return { status: "outside" };
    this.seat(tabId, now);
    return this.inside(occupant.entered_at, now);
  }

  /** "I am still here." Keeps the visit alive, or says why it is over. */
  async heartbeat(token: string, tabId: string): Promise<HeartbeatResponse> {
    const hash = await sha256(token);
    const now = Date.now();
    // `readOccupant`, not `liveOccupant`: the latter would clear a lapsed visit
    // before we could tell its owner the reason.
    const occupant = this.readOccupant();
    if (occupant?.token_hash !== hash) return { status: "ended", reason: "gone" };

    // Checked before refreshing `last_seen`, so a late heartbeat cannot revive
    // a visit that has already run out.
    const lapse = this.lapse(occupant, now);
    if (lapse) {
      this.vacate();
      return { status: "ended", reason: lapse };
    }
    // Same visitor, but a newer tab has taken over. The visit itself goes on.
    if (occupant.tab_id !== tabId) return { status: "ended", reason: "moved" };

    this.seat(tabId, now);
    return this.inside(occupant.entered_at, now);
  }

  /** The page is closing or refreshing. Hold the room briefly so a refresh can reclaim it. */
  async away(token: string, tabId: string): Promise<Outside> {
    const hash = await sha256(token);
    const now = Date.now();
    const occupant = this.liveOccupant(now);
    // The tab must match too: when a page is refreshed, the old page's message
    // can arrive after the new page has already taken over.
    if (occupant?.token_hash === hash && occupant.tab_id === tabId) {
      this.ctx.storage.sql.exec(
        "UPDATE occupancy SET away_until = ? WHERE id = 1",
        now + Number(this.env.AWAY_GRACE_SECONDS) * 1000,
      );
    }
    return { status: "outside" };
  }

  /** A deliberate exit, so the room frees at once. Only the occupant's token can do it. */
  async leave(token: string): Promise<Outside> {
    const hash = await sha256(token);
    if (this.readOccupant()?.token_hash === hash) this.vacate();
    return { status: "outside" };
  }

  /** The row as stored, which may describe a visit that has already run out. */
  private readOccupant(): Occupant | undefined {
    return this.ctx.storage.sql.exec<Occupant>("SELECT * FROM occupancy WHERE id = 1").toArray()[0];
  }

  /** The current occupant, after clearing away a visit that has lapsed. */
  private liveOccupant(now: number): Occupant | undefined {
    const occupant = this.readOccupant();
    if (occupant && this.lapse(occupant, now)) {
      this.vacate();
      return undefined;
    }
    return occupant;
  }

  /**
   * Why a visit is over, or null if it is still running. The one place the
   * expiry rules live. `now` is passed in so that a whole request judges time
   * from a single reading of the server's clock.
   */
  private lapse(occupant: Occupant, now: number): "time_up" | "timed_out" | null {
    if (now >= occupant.entered_at + this.maxVisitMs) return "time_up";
    if (now >= occupant.last_seen + this.timeoutMs) return "timed_out";
    if (occupant.away_until !== null && now >= occupant.away_until) return "timed_out";
    return null;
  }

  /** Hands the visit to a tab and records that it was just heard from. */
  private seat(tabId: string, now: number): void {
    this.ctx.storage.sql.exec(
      "UPDATE occupancy SET tab_id = ?, last_seen = ?, away_until = NULL WHERE id = 1",
      tabId,
      now,
    );
  }

  private vacate(): void {
    this.ctx.storage.sql.exec("DELETE FROM occupancy");
  }

  /** Time left is sent as a duration, so a visitor's wrong clock does not matter. */
  private inside(enteredAt: number, now: number): Inside {
    return {
      status: "inside",
      remainingMs: enteredAt + this.maxVisitMs - now,
      heartbeatMs: Number(this.env.HEARTBEAT_SECONDS) * 1000,
      timeoutMs: this.timeoutMs,
    };
  }

  // The timings come from `vars` in wrangler.jsonc.
  private get maxVisitMs(): number {
    return Number(this.env.MAX_VISIT_SECONDS) * 1000;
  }

  private get timeoutMs(): number {
    return Number(this.env.TIMEOUT_SECONDS) * 1000;
  }
}

/** 256 random bits, written in the URL-safe form of base64 (43 characters). */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * A fast hash is enough here. Passwords need a deliberately slow one because
 * people choose guessable passwords; a random 256-bit token cannot be guessed.
 */
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
