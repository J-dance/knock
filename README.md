# Knock

One shared room on the internet. Only one person in the world can be in it at a time.

## Run it

Needs Node 22 or later. No Cloudflare account is needed to run locally.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints. To see a rejection, enter the room, then open a private window and knock.

## Check it

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run build
```

## Layout

| Path | Holds |
|---|---|
| `worker/` | The server: request routing and the Room Durable Object |
| `src/` | The React page |
| `shared/` | Types both sides use |
| `test/` | Occupancy tests, run inside the Workers runtime |
| `docs/` | [Brief](docs/brief.md), [decisions](docs/decisions.md), [architecture](docs/architecture.md), [code tour](docs/code-tour.md), [roadmap](docs/roadmap.md) |

## Deploy

Not deployed yet. `npm run deploy` publishes to the Cloudflare account you are signed in to with `npx wrangler login`, at a public `workers.dev` address. Rate limiting and bot protection are not built yet (roadmap stage 5).
