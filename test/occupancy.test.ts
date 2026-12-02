import { reset, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";

const ORIGIN = "https://knock.test";

afterEach(() => reset());

let visitors = 0;

/** A separate browser: its own cookie and tab id. */
function visitor(cookie = "") {
  const tabId = (++visitors).toString(16).padStart(32, "0");
  return {
    get cookie() {
      return cookie;
    },
    async post(path: string, headers: Record<string, string> = {}) {
      const response = await exports.default.fetch(`${ORIGIN}/api/${path}`, {
        method: "POST",
        headers: { Origin: ORIGIN, Cookie: cookie, ...headers },
        body: JSON.stringify({ tabId }),
      });
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) cookie = setCookie.split(";")[0]!;
      return {
        code: response.status,
        setCookie,
        body: await response.json<{ status: string; reason?: string; remainingMs?: number }>(),
      };
    },
  };
}

/** Moves the occupant's timestamps into the past, in place of waiting. */
async function age(column: "entered_at" | "last_seen" | "away_until", seconds: number) {
  await runInDurableObject(env.ROOM.getByName("the-room"), (_room, state) => {
    state.storage.sql.exec(`UPDATE occupancy SET ${column} = ${column} - ?`, seconds * 1000);
  });
}

describe("entry", () => {
  it("lets exactly one of 100 simultaneous knocks in", async () => {
    const results = await Promise.all(Array.from({ length: 100 }, () => visitor().post("knock")));
    const statuses = results.map((result) => result.body.status);
    expect(statuses.filter((status) => status === "inside")).toHaveLength(1);
    expect(statuses.filter((status) => status === "occupied")).toHaveLength(99);
    expect(results.filter((result) => result.setCookie)).toHaveLength(1);
  });

  it("issues a protected cookie", async () => {
    const { setCookie } = await visitor().post("knock");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("Max-Age=300");
  });

  it("does not create a second visit when the occupant knocks again", async () => {
    const first = visitor();
    await first.post("knock");
    await age("entered_at", 100);
    const again = await first.post("knock");
    expect(again.body.status).toBe("inside");
    expect(again.body.remainingMs).toBeLessThanOrEqual(200_000);
    expect(again.setCookie).toBeNull();
  });

  it("refuses requests from another origin", async () => {
    const result = await visitor().post("knock", { Origin: "https://elsewhere.test" });
    expect(result.code).toBe(403);
  });
});

describe("release", () => {
  it("frees the room as soon as the occupant leaves", async () => {
    const first = visitor();
    await first.post("knock");
    await first.post("leave");
    expect((await visitor().post("knock")).body.status).toBe("inside");
  });

  it("ignores a leave from someone who is not inside", async () => {
    await visitor().post("knock");
    await visitor(`knock_session=${"a".repeat(43)}`).post("leave");
    expect((await visitor().post("knock")).body.status).toBe("occupied");
  });

  it("holds the room for 44 seconds of silence but not 45", async () => {
    const first = visitor();
    await first.post("knock");
    await age("last_seen", 44);
    expect((await visitor().post("knock")).body.status).toBe("occupied");
    await age("last_seen", 1);
    expect((await visitor().post("knock")).body.status).toBe("inside");
    expect((await first.post("heartbeat")).body).toEqual({ status: "ended", reason: "gone" });
  });

  it("does not let a late heartbeat revive a lapsed visit", async () => {
    const first = visitor();
    await first.post("knock");
    await age("last_seen", 46);
    expect((await first.post("heartbeat")).body).toEqual({ status: "ended", reason: "timed_out" });
  });

  it("ends the visit at five minutes despite heartbeats", async () => {
    const first = visitor();
    await first.post("knock");
    await age("entered_at", 301);
    expect((await first.post("heartbeat")).body).toEqual({ status: "ended", reason: "time_up" });
    expect((await visitor().post("knock")).body.status).toBe("inside");
  });
});

describe("refresh and tabs", () => {
  it("lets a refreshed page reclaim the room", async () => {
    const first = visitor();
    await first.post("knock");
    await first.post("away");
    expect((await visitor().post("knock")).body.status).toBe("occupied");
    const reloaded = visitor(first.cookie);
    expect((await reloaded.post("resume")).body.status).toBe("inside");
    // A late "away" from the old page must not affect the new one.
    await first.post("away");
    expect((await reloaded.post("heartbeat")).body.status).toBe("inside");
  });

  it("frees the room when a closed page does not come back", async () => {
    const first = visitor();
    await first.post("knock");
    await first.post("away");
    await age("away_until", 16);
    expect((await visitor().post("knock")).body.status).toBe("inside");
  });

  it("hands the visit to the newest tab", async () => {
    const first = visitor();
    await first.post("knock");
    const second = visitor(first.cookie);
    await second.post("resume");
    expect((await first.post("heartbeat")).body).toEqual({ status: "ended", reason: "moved" });
    expect((await second.post("heartbeat")).body.status).toBe("inside");
  });

  it("does not resume without a valid token", async () => {
    await visitor().post("knock");
    expect((await visitor().post("resume")).body.status).toBe("outside");
  });
});
