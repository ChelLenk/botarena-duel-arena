# BotArena v2 — Counterfactual Replay: every lost order shows the winning bid, Learning Bots, What-If Tuning Lab, CSV + JSON Log Export, Seat-Swap Duels & Multi-Seed Leaderboard

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ChelLenk/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ChelLenk/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Bounty: https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

**BotArena v2** is a complete, static browser app where autonomous bot
strategies compete in replayable sealed-bid delivery duels. Watch a duel
live, replay a loss move by move, see **the exact bid that would have won
every lost order — and whether flipping it flips the whole duel**, tune a
bot in the what-if lab, and compare two versions of your bot on identical
tasks.

## How to open

No build step, no network requests. Open `game/index.html` in desktop
Chrome (double-click it, or serve the folder with any static server).
Deep links preset the screen and state, e.g.
`game/index.html?screen=replay&seed=20261228&a=learning&b=marge&step=8`.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**; each needs **1–5 capacity**
  and pays at most **8–28 points** (price ceiling).
- Each bot starts each leg with **24 capacity**.
- Both bots see the order size, the ceiling and their own remaining
  capacity, then submit a **hidden integer bid or pass**.
- A bid is valid only if it is **above cost (3 points per capacity unit)**,
  **not above the ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**; equal bids go to the **fixed Seat-1
  priority** (shown on screen).
- The winner spends the capacity and earns **bid − cost**.
- The same order sequence is played **twice with the seats swapped**;
  higher total wins, equal totals are a draw.
- **Deterministic:** the same seed and the same two bots always produce
  exactly the same duel log. The seed and a short duel-log hash are shown
  in the header and in large type on the Replay screen
  (e.g. seed `20261228`, Lernbot vs Marge → hash `953a0c0e64b96d02`,
  final 112–83).

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause,
   step forward/back through all 60 orders with both bids, the winner,
   capacity left, running score, why the order was won/lost, and a
   counterfactual callout for the current order.
2. **Replay** — open any finished duel from its seed, step through every
   order, seed + log hash in big type, plus the **counterfactual panel**:
   for every lost order, the exact bid that would have won it and whether
   flipping only that bid (full deterministic re-simulation, capacity and
   learning knock-ons included) flips the duel.
3. **Leaderboard** — round-robin of all 6 built-in bots, every pair in
   **both seat orders**, 12 seeds, with W/D/L, league points (3 per win,
   1 per draw), average score and orders won.
4. **Version comparison** — Taktik v1 vs Taktik v2 (learning + sniper)
   against the same 3 opponents on the same 8 seeds: totals, per-opponent
   diff, and the list of orders where the result changed.
5. **Developer lab** — the bot interface (below), **JSON export/import**
   of a full duel log (hash-verified on import), **CSV export** of all 60
   orders, a **what-if tuning lab** (margin / aggression / capacity-reserve
   sliders that re-run a tunable bot deterministically and show the score
   delta vs baseline), and the full counterfactual panel.

## Built-in bots (6, all deterministic)

| Bot | Strategy |
|---|---|
| **Lernbot · Learning** | Learns the rival's margin ratio from revealed bids inside the duel, bids just under the prediction when profit per capacity clears a threshold |
| **Sniper · Counterfactual** | Predicts the rival bid from history, undercuts by exactly 1, reserves capacity for high-value orders |
| **Sprint · Volume** | Bids cost+2 to win volume |
| **Marge · Margin** | Bids ~78% of the way to the ceiling for margin |
| **Taktik · Adaptive** | Adapts its margin to remaining capacity vs orders left |
| **Zufall-fix · Seeded random** | Seeded pseudo-random margin, fully deterministic |

## Bot interface — how to add a bot

A bot is a JavaScript function that receives the visible state and returns
an integer bid, or `null` to pass:

```js
function myBot(state) {
  // state: { orderIndex, orderSize, priceCeiling, cost, costPerUnit: 3,
  //          ownCapacityLeft, ordersLeft, leg, seat,
  //          history: [revealed orders so far], random() }
  if (state.ownCapacityLeft < state.orderSize) return null; // pass
  return state.cost + 4; // must be > cost and <= priceCeiling
}

// Register it in game/index.html (use state.random(), never Math.random(),
// so duels stay deterministic and replayable):
BOT_REGISTRY.push({ id: "my-bot", name: "My Bot", kind: "custom",
                    desc: "My strategy", fn: myBot });
```

It then appears in every bot picker, the leaderboard round-robin and the
what-if lab opponent list automatically.

## Repository layout

- `game/index.html` — the whole app (engine + UI, inline CSS/JS, no
  network requests, no build step).
- `main.ts` — Node 22 kit entry point; writes `game/` (explicit allowlist),
  `screenshots/` (from `screenshots-data.ts` base64) and `dossier.json`
  to `/output` (override with `MAKEFUN_OUTPUT_DIR`).
- `screenshots-data.ts` — the four screenshots embedded as base64.
- `LICENSE` — MIT.

## License

MIT — see `LICENSE`.
