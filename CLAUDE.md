# Knock

One shared room, one occupant at a time. Read [docs/decisions.md](docs/decisions.md) before changing behaviour; it overrides [docs/brief.md](docs/brief.md). Design is in [docs/architecture.md](docs/architecture.md), stages in [docs/roadmap.md](docs/roadmap.md).

- Occupancy and session rules are enforced in `worker/`. Never rely on the page.
- In `Room`, keep the occupancy check and write synchronous, with no `await` between them.
- Free tiers only. Discuss anything paid first.
- Nothing in the brief's "out of scope" list. No content moderation.
- Before calling work done: `npm test`, `npm run typecheck`, `npm run build`.
