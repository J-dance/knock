# Decisions

Agreed on 2 December 2026, after reviewing the [brief](brief.md).

## Purpose and cost

- A portfolio piece for now, with little expected traffic.
- Free tiers only. Nothing paid without discussing it first.
- Non-commercial. If it is ever monetised, it would be through adverts.

## Priorities

- Performance.
- Accessibility.

## Stack (replaces the brief's Supabase and Vercel)

- React, TypeScript, Vite.
- Cloudflare Workers, with one SQLite-backed Durable Object as the room.
- Three.js and React Three Fiber, added at the 3D stage.
- Cloudflare Turnstile at the hardening stage.
- A free `workers.dev` address. No domain yet.

## Visits

- Maximum visit: 5 minutes.
- An abandoned room frees after 45 seconds without a heartbeat.
- No re-entry cooldown: someone can knock again straight after leaving. No cooldown setting is built.
- The occupant does not hear other people knocking.
- There is no queue and no "room is free" notification.

## The room

- No windows. No real-time day and night.
- Desktop and mobile. Drag to look, click or tap to move.
- Simple sounds, the knock first. Others to be decided.

## Notes

- The visitor picks the spot.
- One confirmation before posting. No editing or removal afterwards.
- Every note and its creation date is kept.

## Content

The room is meant to be free. If visitors write bad things, that is part of the experiment.

- Note input is sanitised and checked against patterns: links, email addresses and phone numbers are rejected.
- No content moderation: no word filter, approval queue, admin screen or hide-a-note tool.

Consequence: if a note ever has to be removed (for example a legal request), it takes a one-off code change and deployment.

## Still open

| Question | Until decided |
|---|---|
| What the room looks like | Plain placeholder |
| How older notes are shown | Newest 40 on surfaces, all kept |
| Whether dates are shown on notes | Stored, not shown |
| Sounds beyond the knock | Knock only |
