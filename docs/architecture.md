# Architecture

```
Browser (React) ──/api/*──▶ Worker ──▶ Room (one Durable Object, SQLite)
```

The browser never decides who is inside. It only displays what the server says.

## One occupant, globally

Every request goes to the same Durable Object instance, named `the-room`. A Durable Object runs on a single thread. `Room.knock` checks the occupancy and writes the new occupant with no `await` between the two, so no other request can run in between. The table also only permits a row with `id = 1`.

Keep it that way: adding an `await` between the check and the write needs a fresh look at concurrency.

## Sessions

| Event | Behaviour |
|---|---|
| Entry | The server issues a random 256-bit token in an HttpOnly, SameSite=Strict cookie and stores only its SHA-256 hash |
| Heartbeat | Every 15 seconds, and when the page becomes visible again |
| Silence | The room frees 45 seconds after the last heartbeat |
| Tab closed or refreshed | The page sends "away"; the room is held for 15 more seconds so a refresh can reclaim it |
| Leave button | The room frees immediately |
| Second tab | The newest tab takes over; the older one is told it moved |
| Maximum visit | 5 minutes from entry, whatever the heartbeats say |

Expiry is calculated when a request arrives, using the server clock. There is no cleanup job. Timings are `vars` in [wrangler.jsonc](../wrangler.jsonc).

## API

All requests are `POST` and must come from the same origin.

| Path | Body | Answers |
|---|---|---|
| `/api/knock` | `{ tabId }` | `inside` or `occupied` |
| `/api/resume` | `{ tabId }` | `inside` or `outside` |
| `/api/heartbeat` | `{ tabId }` | `inside` or `ended` |
| `/api/away` | `{ tabId }` | `outside` |
| `/api/leave` | none | `outside` |

Types are in [shared/api.ts](../shared/api.ts).

## Notes (stage 3, not built yet)

- Stored in the Room's SQLite database.
- Encrypted with AES-256-GCM, using a random 96-bit IV per note, the note id as additional data, and a key version column. The key is a Worker secret, backed up offline. **Losing the key loses every note.**
- This protects a leaked copy of the data. It does not protect against whoever controls the Cloudflare account.
- Only the current occupant can fetch notes.
- One note per visit, enforced by a flag on the occupancy row, set in the same synchronous step that saves the note. Notes keep no link to a session.
- Sanitising: Unicode NFC, control and direction-override characters stripped, excess blank lines collapsed, at most 250 characters counted as code points. Links, email addresses and phone numbers are rejected.
- Rendered as text only, never as HTML. Fonts used in 3D are self-hosted.

## Security (stage 5, not built yet)

- Rate limit knocks and note posts per connection, keeping only short-lived keyed hashes of IP addresses.
- Turnstile on knock and note posting, verified server-side.
- Security headers, including a content security policy.
- Worker logging is off. Cloudflare still processes IP addresses itself.

## Known limits

- Bots can win the race for an empty room until stage 5.
- One person can take back-to-back visits; this is accepted.
- Mobile browsers pause background pages, so switching apps for more than 45 seconds ends the visit.

## Free tier and scaling

Free plan, per day: 100,000 requests and 100,000 rows written. Storage: 5 GB in total; check the current per-object cap before relying on all of it. Past a daily limit, requests fail until midnight UTC; there is no surprise bill. Current figures: <https://developers.cloudflare.com/durable-objects/platform/pricing/>

A room occupied all day needs about 6,000 heartbeats, so traffic from knockers is what would reach a limit.

| When | Do |
|---|---|
| Limits are being hit | Workers Paid plan, from $5 a month. No rewrite |
| Many people knocking | Stricter rate limits |
| Notes must survive account loss | Scheduled encrypted export, in addition to Cloudflare's 30-day point-in-time recovery |
| Adverts | Check Cloudflare's current terms. Advert networks bring tracking and consent banners |
