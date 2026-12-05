# Clash Ref

Lightweight event-day tool for Clash League refs and organisers. Challonge is the source of truth: no database, no accounts.

## What it does

- **Board** (`/e/<challonge-id>`): live list of matches (polls every 15s). In progress, ready to play, waiting, completed. Search by player name.
- **Ref this**: claims a match by marking it *underway* on Challonge, so two refs can't grab the same one.
- **Scorer** (`/e/<id>/m/<match>`): big tablet buttons for EXT +3, OVR +2, BUR +2, SPN +1, plus Warning and Penalty (+1 to opponent). Undo/redo, swap sides. First to 3/4/5/7, single set or best of 3. Score is saved on the device, so a refresh or flat battery mid-match loses nothing.
- **Submit**: reports the score and winner straight to Challonge. Single set reports points (winner shown at the cap, same as V3). Best of 3 reports each set.
- **Organiser actions**: release a stuck claim, reopen a completed match (two-tap confirm).

Anyone with the link can view the board. Claiming and reporting need the event PIN, entered once per device.

## Setup

```
cp .env.example .env.local   # set CHALLONGE_API_KEY and EVENT_PIN
npm install
npm run dev
```

Deploy on Vercel with the same two env vars. The Challonge key never reaches the browser; the server only exposes read, claim, release, reopen and report for a single match.

## Legacy

The old AI Studio / Firebase prototype is kept under `legacy/` and excluded from the build.
