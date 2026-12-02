import { DurableObject } from "cloudflare:workers";
import type { HeartbeatResponse, Inside, KnockResponse, Outside, ResumeResponse } from "../shared/api";

type Occupant = {
  token_hash: string;
  tab_id: string;
  entered_at: number;
  last_seen: number;
  /** Set when the page said it was closing. Cleared if it comes back. */
  away_until: number | null;
};

/**
 * The one room. A Durable Object runs on a single thread, so any block of code
 * here with no `await` in it cannot be interleaved with another request.
 */
export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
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

  async knock(token: string | null, tabId: string): Promise<{ result: KnockResponse; newToken?: string }> {
    const ownHash = token ? await sha256(token) : null;
    const newToken = randomToken();
    const newHash = await sha256(newToken);

    // No `await` from here on: the check and the write must stay together.
    const now = Date.now();
    const occupant = this.liveOccupant(now);

    if (occupant) {
      if (occupant.token_hash !== ownHash) return { result: { status: "occupied" } };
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

  async heartbeat(token: string, tabId: string): Promise<HeartbeatResponse> {
    const hash = await sha256(token);
    const now = Date.now();
    const occupant = this.readOccupant();
    if (occupant?.token_hash !== hash) return { status: "ended", reason: "gone" };

    const lapse = this.lapse(occupant, now);
    if (lapse) {
      this.vacate();
      return { status: "ended", reason: lapse };
    }
    if (occupant.tab_id !== tabId) return { status: "ended", reason: "moved" };

    this.seat(tabId, now);
    return this.inside(occupant.entered_at, now);
  }

  /** The page is closing or refreshing. Hold the room briefly so a refresh can reclaim it. */
  async away(token: string, tabId: string): Promise<Outside> {
    const hash = await sha256(token);
    const now = Date.now();
    const occupant = this.liveOccupant(now);
    if (occupant?.token_hash === hash && occupant.tab_id === tabId) {
      this.ctx.storage.sql.exec(
        "UPDATE occupancy SET away_until = ? WHERE id = 1",
        now + Number(this.env.AWAY_GRACE_SECONDS) * 1000,
      );
    }
    return { status: "outside" };
  }

  async leave(token: string): Promise<Outside> {
    const hash = await sha256(token);
    if (this.readOccupant()?.token_hash === hash) this.vacate();
    return { status: "outside" };
  }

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

  private lapse(occupant: Occupant, now: number): "time_up" | "timed_out" | null {
    if (now >= occupant.entered_at + this.maxVisitMs) return "time_up";
    if (now >= occupant.last_seen + this.timeoutMs) return "timed_out";
    if (occupant.away_until !== null && now >= occupant.away_until) return "timed_out";
    return null;
  }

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

  private inside(enteredAt: number, now: number): Inside {
    return {
      status: "inside",
      remainingMs: enteredAt + this.maxVisitMs - now,
      heartbeatMs: Number(this.env.HEARTBEAT_SECONDS) * 1000,
      timeoutMs: this.timeoutMs,
    };
  }

  private get maxVisitMs(): number {
    return Number(this.env.MAX_VISIT_SECONDS) * 1000;
  }

  private get timeoutMs(): number {
    return Number(this.env.TIMEOUT_SECONDS) * 1000;
  }
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
