# Project Brief: Knock

This is the original brief. Where [decisions.md](decisions.md) differs, the decisions win.

## Overview

Build a minimalist website called Knock.

The concept is a single, permanent, shared virtual room that exists somewhere on the internet. Only one person in the entire world can occupy the room at any given time.

Visitors arrive at the website and are presented with a door. They can knock to attempt to enter. If the room is empty, they are allowed inside. If someone is already occupying it, their entry is rejected.

There are no accounts, profiles, usernames or social features. Visitors are completely anonymous to one another.

The experience should feel like discovering a real, quiet, slightly mysterious place on the internet.

## Core functionality

### 1. The room

- There is one permanent shared room.
- The room should be visualised in 3D.
- Only one visitor globally can occupy it at any given time.
- The room itself never resets or changes.
- Visitors should be able to explore the room.
- The visual design should be minimalist, atmospheric and immersive.

### 2. Entering the room

- Visitors initially arrive outside a closed door.
- They can interact with the door by knocking.
- If the room is empty, they are granted entry.
- If occupied, they are rejected and informed that someone is inside.
- Entry must be controlled server-side to guarantee that two people cannot enter simultaneously.
- No booking, registration or invitation system.

### 3. Occupancy and sessions

- A visitor occupies the room for as long as their session remains active.
- Visitors can leave whenever they want.
- Leaving immediately makes the room available to others.
- Closing the browser or losing connection should eventually release the room.
- Implement a server-side heartbeat and automatic timeout mechanism.
- Include a configurable maximum session duration to prevent indefinite occupation.
- Prevent duplicate sessions and stale occupancy records.

### 4. Post-it notes

Visitors can optionally leave one Post-it note per visit.

- Maximum one note per room session.
- Notes are optional.
- Maximum 250 characters.
- Notes remain in the room permanently after the visitor leaves.
- Visitors can read notes left by previous occupants.
- Notes should appear naturally within the 3D room, attached to surfaces.
- Notes must be stored encrypted at rest.
- Use plain text only. No images, links or HTML.
- No accounts or attribution attached to notes.

The room should not become visually overwhelmed with notes. Consider a sensible limit on visible notes and an archive for older notes, while preserving their content.

### 5. Anonymity and security

- No user accounts or registration.
- No usernames, profiles or persistent public identities.
- No chat or messaging functionality.
- Use temporary session identifiers for occupancy management.
- Implement rate limiting and bot protection.
- Consider Cloudflare Turnstile for suspicious or excessive entry attempts.
- Protect note submissions against automated spam.
- Never rely on frontend checks to enforce occupancy or session restrictions.

Anonymity here means visitors cannot identify one another. Avoid unnecessary collection or retention of personal information.

## Technology

Prefer the following stack:

- React
- TypeScript
- Three.js
- React Three Fiber
- Supabase for database and real-time occupancy management
- Vercel for hosting
- Cloudflare for security where appropriate

Use free tiers wherever possible. Do not introduce paid services or infrastructure without discussing the trade-offs first.

## Design direction

The website should feel:

- Minimalist
- Atmospheric
- Quiet
- Mysterious
- Intentionally simple

Avoid conventional social media design patterns, dashboards, navigation-heavy layouts or unnecessary interface elements.

The door should be the primary focus when arriving at the website. The room should feel like a real, persistent place rather than a game.

## Explicitly out of scope

Do not introduce:

- User accounts
- User profiles
- Avatars
- Chat or messaging
- Likes, reactions or comments
- Followers or friends
- Multiple rooms
- Room customisation
- Leaderboards
- Gamification
- Social sharing features

The entire website should revolve around one room, one occupant and optional Post-it notes.

## Development approach

Before implementing anything:

1. Review the proposed architecture and technology choices.
2. Explain how global occupancy will be enforced reliably.
3. Explain how sessions, heartbeats and timeouts will work.
4. Explain how notes will be encrypted and stored.
5. Identify potential security and scalability issues.
6. Break development into manageable stages.

Prioritise a working end-to-end experience over visual polish initially. Keep the implementation simple, maintainable and easy to extend, without building features outside this brief.
