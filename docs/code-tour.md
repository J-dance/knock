# Code tour

This follows one visit from the click on the door to the moment the room empties, and names the ideas met on the way. For the rules themselves see [architecture.md](architecture.md).

## The shape

```
src/App.tsx        what you see
src/useRoom.ts     what the page believes, and the heartbeat
src/api.ts         requests to the server
        │  POST /api/*
worker/index.ts    checks the request, handles the cookie
worker/room.ts     decides who is inside
        │
     SQLite        remembers it
```

[shared/api.ts](../shared/api.ts) holds the types both halves agree on.

## 1. A knock

[App.tsx](../src/App.tsx) draws a door that is really a `<button>`. Clicking it calls `knock` in [useRoom.ts](../src/useRoom.ts), which marks the page as knocking and calls [api.ts](../src/api.ts). That sends `POST /api/knock` with a random `tabId`.

**Idea: the server is the authority.** Anyone can edit a page in their browser or send requests by hand. So the page only ever asks, and shows the answer.

## 2. The front desk

[index.ts](../worker/index.ts) is a Cloudflare **Worker**: a function that receives a request and returns a response. It rejects anything that is not a same-origin `POST`, reads the cookie, and calls the room.

**Idea: stateless and stateful.** Many copies of a Worker can run at once, so it cannot remember who is inside. A **Durable Object** is the opposite: one instance per name, with its own storage. `getByName("the-room")` reaches the same one from anywhere.

The trade-off: one object makes "only one occupant" simple, but every request in the world travels to one place. For a single room that is the point.

## 3. The decision

`Room.knock` in [room.ts](../worker/room.ts) asks two things: is someone inside, and has their visit run out? If the room is free, it writes a new row.

**Idea: race conditions.** "Check, then write" is only safe if nothing can happen in between. Here that stretch contains no `await`, so on a single thread it runs as one step. The test "lets exactly one of 100 simultaneous knocks in" guards it.

**Idea: defence in depth.** The table only accepts a row with `id = 1`.

**Idea: lazy expiry.** No timer evicts anyone. An old visit is judged, and removed, when the next request arrives.

## 4. Proof of who you are

A new visit gets a random **token**, sent back in a cookie. The room stores only its **hash**: it can recognise the token later but cannot reproduce it.

**Idea: cookie flags.** `HttpOnly`, `SameSite=Strict` and `Secure` each close a different route to stealing or misusing the cookie. The comment on `sessionCookie` says which.

The `tabId` does a different job. Tabs share cookies, so it is how the room tells two tabs of one browser apart.

## 5. Staying inside

Once the page is inside, an effect in `useRoom` ticks every second and sends a **heartbeat** every 15.

**Idea: effects and cleanup.** An effect sets something up (a timer, listeners) and returns a function that undoes it. Forgetting the second half leaves old timers running.

**Idea: late replies.** A request can finish after the visitor has left. The `over` flag stops its answer from changing the screen.

**Idea: do not trust timers.** Browsers slow or freeze background tabs. The tick compares clock times instead of counting ticks.

## 6. Leaving

| How | What happens |
|---|---|
| Leave button | The row is deleted at once |
| Close or refresh | `sendBeacon` says "away"; the room is held for 15 seconds |
| Silence | Free after 45 seconds |
| Five minutes | Over, whatever the page does |

## 7. Testing time

[occupancy.test.ts](../test/occupancy.test.ts) runs inside the real Workers runtime. Rather than waiting five minutes, `age` moves the stored timestamps into the past.

## Questions to think about

No answers here on purpose.

1. At stage 5, a knock needs a bot check, which is a network request. Where in `knock` should it go?
2. What would a WebSocket do better than heartbeats, and what would it cost?
3. `post<T>` trusts the shape of the server's reply. When would that stop being good enough?
4. If Knock had a thousand rooms instead of one, what in this design would change, and what would not?
5. Mobile browsers pause background pages. Should a visit survive a quick switch to another app? What would you trade for that?

## Try it

- Change `MAX_VISIT_SECONDS` in [wrangler.jsonc](../wrangler.jsonc) to `70`, run `npm run dev`, enter, and watch the warning arrive. Change it back afterwards.
- In your browser's developer tools, watch the network requests while you enter, refresh and leave.
