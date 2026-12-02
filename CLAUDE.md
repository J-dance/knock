# Knock

One shared room, one occupant at a time. Read [docs/decisions.md](docs/decisions.md) before changing behaviour; it overrides [docs/brief.md](docs/brief.md). Design is in [docs/architecture.md](docs/architecture.md), stages in [docs/roadmap.md](docs/roadmap.md).

## How we work

- Ask before changing code, however small the change. Explain what you plan to do and wait for a yes.
- Ask before committing.
- One roadmap stage at a time. Before starting a stage or any large change, explain the plan and wait for a yes.
- Keep steps small. Afterwards, say in plain language what changed and how to try it.
- Ask questions and invite discussion before deciding. Explain the coding concepts behind a choice and its trade-offs.
- Document code as it is written: say why it works that way, not just what it does.
- Ask before adding a dependency.
- When behaviour or a decision changes, update `docs/` in the same change.

## Public repository

- No secrets, personal details, local file paths or employer references in files or commit messages.
- Before committing, check that `git config user.email` is a GitHub no-reply address.
- Push and deploy only when asked.

## Priorities

- **Performance matters.** Keep the door quick to load, load 3D code only when needed, and check phones as well as desktop. Say what a change costs in load size or speed.
- **Accessibility matters.** Everything works by keyboard and screen reader, text has enough contrast (WCAG AA), reduced-motion settings are respected, and nothing depends on sound or 3D alone.

## Rules

- Occupancy and session rules are enforced in `worker/`. Never rely on the page.
- In `Room`, keep the occupancy check and write synchronous, with no `await` between them.
- Free tiers only. Discuss anything paid first.
- Nothing in the brief's "out of scope" list. No content moderation.

## Before calling work done

- `npm test`
- `npm run typecheck`
- `npm run build`
