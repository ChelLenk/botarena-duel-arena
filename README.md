# botarena-duel-arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ChelLenk/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ChelLenk/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable sealed-bid duel arena for autonomous bots:
**30 delivery orders, seat-swap legs, seed + duel-log-hash replay with
a counterfactual panel that prices every lost order, round-robin
leaderboard, bot version comparison, a what-if tuning lab, and
JSON + CSV log export/import**, all driven by one deterministic
engine in static files with no network request.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity
  units** and pays at most a **price ceiling of 8–28 points**.
- Each bot starts each leg with **24 capacity units**.
- On every order both bots submit one **hidden integer bid, or pass**.
  A bid is valid only if it is **above the bot's cost (3 points per
  capacity unit)**, **not above the ceiling**, and the bot has enough
  capacity left. An invalid bid counts as a pass and the log says why.
- The **lowest valid bid wins**. On equal bids the **fixed seat
  priority** decides: the **left seat wins every tie**, in both legs —
  the replay names the tie and the seat priority explicitly, and the
  reason is part of the hashed duel log.
- The winner spends the capacity and earns **its own bid − cost**.
  An order with no valid bid goes to nobody.
- The same 30 orders are then **replayed with the seats swapped**
  (capacity reset to 24). The higher total over both legs wins the
  duel; equal totals are a draw.
- **Deterministic:** the same seed and the same two bots always
  produce exactly the same duel log. The seed and a short hash of the
  log are shown big on the Arena and Replay screens, and Replay has a
  one-click determinism re-run check.

## Built-in bots (all deterministic)

| Bot | Style | Behaviour |
|---|---|---|
| **Sprint** | volume | Bids cost+1..2 to win almost every order it can carry |
| **Marge** | margin | Asks ~72% of the headroom; passes thin margin/unit orders |
| **Taktik** | adaptive | Pace-aware: keen when capacity is plentiful per order left, dear when scarce |
| **Zufall-fix** | seeded-random | Seeded pseudo-random fraction of headroom; replays exactly |
| **Sniper** | selective | Only bids on rich orders (ceiling ≥ 6.5/unit), then bids to take them |
| **Banker** | capacity-hoard | Hoards capacity early at dear prices, converts it cheaply late |

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause,
   step forward and back order by order with both bids, the winner,
   capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through
   every order; each row says why the order was won or lost (lowest
   bid, only valid bid, tie → left-seat priority, no valid bid), with
   the seed and duel-log hash in large type. A **counterfactual
   panel** prices every loss: the winning bid, the exact bid that
   would have won instead (a right-seat loser must bid *below* the
   winner; a left-seat loser only had to *match*, thanks to tie
   priority), the losing margin, and the profit left on the table —
   plus a clickable table of all 60 orders' counterfactuals, and
   what a sole valid bid would have earned on nobody-won orders.
   Orders that were unwinnable (capacity, or no valid price below
   the winning bid) say so instead of inventing a bid.
3. **Leaderboard** — round-robin of all built-in bots, each pair in
   both seat orders on the same seeds, with wins/draws/losses, league
   points (3 per win, 1 per draw) and average score.
4. **Version comparison + what-if tuning lab** — run bot version X
   and version Y (Taktik, Sprint and Marge each ship v1/v2) against
   the same three opponents on the same seeds; see the score
   difference per opponent and the list of orders whose result
   changed. Below it, the **what-if lab**: shift one bot's bids by
   −6…+6 points (aggression — keener or dearer, clamped to the valid
   window, passes stay passes) and re-run the *same seed* against the
   *same opponent*; the tuned bot keeps the base bot's seeded random
   stream, so the score delta is the tuning and nothing else. It
   shows baseline vs tuned totals, both log hashes, every order the
   tuning flipped, and the full −6…+6 shift curve with the best
   shift on that seed (with an overfitting warning).
5. **Developer** — the bot interface documented beside the code, a
   no-code custom-bot builder, and **JSON + CSV export** / JSON
   import of a full duel log. CSV is one row per order (60 rows:
   bids, winner, why, capacity/score after, and the counterfactual
   columns — winning bid, bid that would have won, losing margin)
   for spreadsheets and scripts; JSON import recomputes the hash,
   so a tampered log is caught.

## Bot interface

A bot is a JavaScript object `{ id, name, bid(state) }`. `state` holds
only what that bot may see: `seed`, `leg`, `seat`, `orderIndex`,
`ordersLeft`, `size`, `ceiling`, `cost`, `capacityLeft`,
`scoreSoFar`, `opponentScoreSoFar`, and `random()` — a seeded PRNG
stream private to the bot (use it, never `Math.random`, or the duel
will not replay). Return one integer bid or `null` to pass.

**Add your own bot:** copy an entry in `game/src/builtin-bots.js`,
give it a unique `id` and your own `bid(state)`, add it to
`BUILTIN_BOTS` — it appears in Arena, Replay, Leaderboard and Version
comparison at once. Or use the Developer page's custom-bot builder.

## Run it

Serve `game/` with any static server, or from the repository root:

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no dependencies, no network requests, no sign-in.
`main.ts` (Node 22) copies `game/` and `screenshots/` to `/output`
and writes `dossier.json` for the make.fun grader.

Layout: `game/src/duel-engine.js` (rules, orders, validation, tie
priority, log hash), `game/src/builtin-bots.js` (interface + bots),
`game/src/counterfactual.js` (what bid would have won each lost
order), `game/src/whatif-lab.js` (bid-shift tuning, same-seed
re-runs, shift sweep), `game/src/leaderboard.js`,
`game/src/version-compare.js`, `game/src/developer-log.js`
(JSON/CSV export, JSON import + interface docs), `game/src/app.js`
(the five screens).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
