// whatif-lab.js — tune one parameter, re-run the identical duel.
// The lab wraps a built-in bot with a bid shift (aggression): every
// bid the base bot makes is moved by `bidShift` points — negative
// bids keener (lower, wins more orders for less profit), positive
// asks dearer (fewer wins, fatter margin) — then clamped back into
// the valid window (above cost, at or below the ceiling). Passes
// stay passes: the lab tunes price, not appetite. The tuned bot
// keeps the base bot's id on purpose, so its seeded random stream
// is byte-identical to the baseline run and the only thing that
// changes between the two duels is the shift. Same seed, same
// opponent, same orders: the score delta is the tuning, nothing else.

import { playDuel } from "./duel-engine.js";

export const BID_SHIFT_MIN = -6;
export const BID_SHIFT_MAX = 6;

export function makeTunedBot(baseBot, bidShift) {
  const shift = Math.max(BID_SHIFT_MIN, Math.min(BID_SHIFT_MAX, Math.round(bidShift)));
  return {
    id: baseBot.id, // same id -> same seeded random stream as baseline
    name: shift === 0 ? baseBot.name : `${baseBot.name} (shift ${shift > 0 ? "+" : ""}${shift})`,
    style: baseBot.style + " · tuned",
    blurb: `${baseBot.blurb} What-if lab: every bid shifted ${shift > 0 ? "+" : ""}${shift}.`,
    bid(state) {
      const bid = baseBot.bid(state);
      if (bid === null || bid === undefined) return null; // passes stay passes
      if (state.capacityLeft < state.size || state.ceiling <= state.cost) return bid;
      return Math.max(state.cost + 1, Math.min(state.ceiling, bid + shift));
    },
  };
}

// Duel totals read off the legs (not log.totals, which is keyed by
// bot id and would collide in a mirror match against the same bot).
function totalsFromLegs(log) {
  return {
    tested: log.legs[0].legScore.left + log.legs[1].legScore.right,
    opponent: log.legs[0].legScore.right + log.legs[1].legScore.left,
    testedWon: log.legs[0].ordersWon.left + log.legs[1].ordersWon.right,
    opponentWon: log.legs[0].ordersWon.right + log.legs[1].ordersWon.left,
  };
}

// Baseline vs tuned on the same seed against the same opponent,
// plus every order whose winner or profit changed.
export function runWhatIf({ seed, baseBot, opponent, bidShift }) {
  const baseline = playDuel(seed, baseBot, opponent);
  const tunedBot = makeTunedBot(baseBot, bidShift);
  const tuned = playDuel(seed, tunedBot, opponent);
  const baseTotals = totalsFromLegs(baseline);
  const tunedTotals = totalsFromLegs(tuned);

  const changedOrders = [];
  for (let leg = 0; leg < 2; leg++) {
    for (let k = 0; k < baseline.legs[leg].events.length; k++) {
      const before = baseline.legs[leg].events[k];
      const after = tuned.legs[leg].events[k];
      const testedSeat = leg === 0 ? "left" : "right";
      const outcome = (e) =>
        e.winnerSeat === testedSeat ? `won +${e.profit}` : e.winnerSeat ? "lost" : "nobody";
      if (outcome(before) !== outcome(after)) {
        changedOrders.push({
          leg: leg + 1,
          order: before.order,
          size: before.size,
          ceiling: before.ceiling,
          baseBid: before.bids.find((b) => b.seat === testedSeat)?.bid ?? null,
          tunedBid: after.bids.find((b) => b.seat === testedSeat)?.bid ?? null,
          baseOutcome: outcome(before),
          tunedOutcome: outcome(after),
        });
      }
    }
  }

  return {
    seed: String(seed),
    baseBot,
    opponent,
    bidShift: Math.round(bidShift),
    baseline,
    tuned,
    baseTotals,
    tunedTotals,
    delta: tunedTotals.tested - baseTotals.tested,
    opponentDelta: tunedTotals.opponent - baseTotals.opponent,
    changedOrders,
  };
}

// The whole shift curve on this seed/opponent, so the lab shows
// where the sweet spot sits instead of one isolated guess. (One
// seed can overfit — the panel warns to check other seeds too.)
export function sweepBidShift({ seed, baseBot, opponent }) {
  const rows = [];
  for (let shift = BID_SHIFT_MIN; shift <= BID_SHIFT_MAX; shift++) {
    const log = playDuel(seed, makeTunedBot(baseBot, shift), opponent);
    const totals = totalsFromLegs(log);
    rows.push({ shift, score: totals.tested, opponentScore: totals.opponent, ordersWon: totals.testedWon });
  }
  const baseline = rows.find((r) => r.shift === 0).score;
  for (const row of rows) row.delta = row.score - baseline;
  return rows;
}
