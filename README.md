# Clash Ref

Lightweight event-day scorer for Clash League refs and organisers. Installable PWA that works with no wifi.

## Modes

**Online** (`/e/<challonge link | e:<engine bracket id>>`)
- Pulls matches from **Challonge** or the **Clash Engine**. Board shows in progress / ready / waiting / completed, refreshes every 15 s.
- Refs sign in with **Discord or email** (Supabase, same accounts as CSP). What each person can do comes from their CSP roles (ops dashboard): `can_score_matches` scores online, `can_submit_matches` syncs, `can_manage_refs` or `can_complete_tournaments` approves temp refs and synced results, and `can_export_scores` lets a non-ref export.
- *Ref this* marks the match underway on Challonge so two refs can't take it (the engine has no lock yet).
- Submit pushes the result to the bracket, then saves stats into CSP's own tables (`matches`, `match_players`, `finish_events`), so CSP's stat triggers pick them up. If a player can't be matched to a CSP player, the result still goes to the bracket and the stats wait in the sync queue.

**Offline** (`/offline`)
- No sign in. Ref types their name and the two player names, then scores. Everything is saved on the device.
- **Sync** (`/sync`, needs sign in): pick the event (or none for a casual session). Exact name matches are paired automatically; everything else goes to Claude, which matches typed names to registered players and offline matches to bracket matches using names and times. You review every suggestion before anything is saved, and can also send results to the bracket for matches that are still open.
- **Export CSV**: matches (one row per match with finish counts) and finishes (one row per point).

Stats are only written once a match is synced or submitted.

## Scoring

EXT +3, OVR +2, BUR +2, SPN +1, Penalty +1 to the opponent, Warning 0. First to 3/4/5/7 (default 5, matching CSP), single set or best of 3. Undo/redo, swap sides. The server recomputes the score from the point log before reporting.

## Setup

```
cp .env.example .env.local
npm install
npm run dev
```

Supabase Auth needs this app's `/auth/callback` URL added to the allowed redirect URLs.

## Legacy

The old AI Studio / Firebase prototype is kept under `legacy/` and excluded from the build.
