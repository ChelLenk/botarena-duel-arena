// developer-log.js — JSON + CSV export and JSON import of a full
// duel log, and the bot-interface documentation the Developer page
// renders. JSON export is the exact log object the engine produced
// (seed, bots, orders, both legs with every bid + why, totals,
// hash); CSV export is the same duel flattened to one row per order
// (60 rows) for spreadsheets and scripts, including the
// counterfactual columns — winning bid, the bid that would have
// won for the loser, and the losing margin.
// Import: parse + validate a pasted/file log, recompute its hash
// from its contents, and report whether the stored hash matches —
// a tampered or truncated log is caught before it reaches Replay.

import { hashDuelLog, ORDERS_PER_DUEL } from "./duel-engine.js";
import { counterfactualForEvent } from "./counterfactual.js";

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const CSV_COLUMNS = [
  "seed", "log_hash", "bot_a", "bot_b", "leg", "order", "size",
  "ceiling", "cost", "left_bot", "left_bid", "left_valid",
  "right_bot", "right_bid", "right_valid", "winner", "winner_seat",
  "profit", "why", "capacity_left_after", "capacity_right_after",
  "score_left_after", "score_right_after", "winning_bid",
  "loser", "loser_bid", "bid_that_would_have_won", "losing_margin",
  "counterfactual_profit",
];

export function exportDuelLogCsv(log) {
  const nameOf = (id) => (id === log.botA.id ? log.botA.name : log.botB.name);
  const lines = [CSV_COLUMNS.join(",")];
  for (const leg of log.legs) {
    for (const e of leg.events) {
      const cf = counterfactualForEvent(log, e);
      const loser = cf.kind === "lost" ? cf.rows[0] : null;
      lines.push(
        [
          log.seed, log.hash, log.botA.name, log.botB.name, e.leg, e.order,
          e.size, e.ceiling, e.cost,
          nameOf(e.bids[0].botId), e.bids[0].bid, e.bids[0].valid,
          nameOf(e.bids[1].botId), e.bids[1].bid, e.bids[1].valid,
          e.winnerBotId ? nameOf(e.winnerBotId) : "", e.winnerSeat ?? "",
          e.profit, e.why,
          e.capacityAfter.left, e.capacityAfter.right,
          e.scoreAfter.left, e.scoreAfter.right,
          cf.winningBid ?? "",
          loser ? loser.botName : "",
          loser ? loser.actualBid : "",
          loser ? loser.neededBid : "",
          loser ? loser.margin : "",
          loser ? loser.profitIfWon : "",
        ].map(csvCell).join(","),
      );
    }
  }
  return lines.join("\n") + "\n";
}

export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: "Not valid JSON: " + err.message };
  }
  const problems = [];
  if (log.format !== "botarena-duel-log/1") problems.push('format is not "botarena-duel-log/1"');
  if (typeof log.seed !== "string") problems.push("seed missing");
  if (!log.botA?.id || !log.botB?.id) problems.push("botA/botB missing");
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL)
    problems.push(`orders must be exactly ${ORDERS_PER_DUEL}`);
  if (!Array.isArray(log.legs) || log.legs.length !== 2) problems.push("legs must be the two seat-swapped playings");
  else
    for (const leg of log.legs)
      if (!Array.isArray(leg.events) || leg.events.length !== ORDERS_PER_DUEL)
        problems.push(`leg ${leg.leg} must hold ${ORDERS_PER_DUEL} order events`);
  if (problems.length) return { ok: false, error: problems.join("; ") };
  const recomputed = hashDuelLog(log);
  return {
    ok: true,
    log,
    storedHash: log.hash ?? "(none)",
    recomputedHash: recomputed,
    hashMatches: log.hash === recomputed,
  };
}

// Rendered on the Developer page; kept here beside the code it
// documents so the two cannot drift apart.
export const BOT_INTERFACE_DOC = `// A bot is a JavaScript object with a bid(state) function.
// state = only what this bot may see on the current order:
{
  seed,                 // duel seed (string)
  leg,                  // 1 or 2 (leg 2 = same orders, seats swapped)
  seat,                 // "left" | "right"  (left wins ties)
  orderIndex,           // 1..30
  ordersLeft,           // including this order
  size,                 // capacity units needed, 1..5
  ceiling,              // price ceiling, 8..28 points
  cost,                 // your cost = 3 * size
  capacityLeft,         // your remaining capacity (starts at 24/leg)
  scoreSoFar, opponentScoreSoFar,
  random,               // seeded PRNG: random() -> [0,1).
                        // Use this, never Math.random, or the
                        // duel will not replay deterministically.
}
// Return: one hidden integer bid, or null to pass.
// Valid only if bid > cost, bid <= ceiling, size <= capacityLeft.
// Lowest valid bid wins; equal bids -> left seat (seat priority).
// Winner spends size capacity and earns bid - cost.

const myBot = {
  id: "my-bot",
  name: "My Bot",
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0 || state.capacityLeft < state.size) return null;
    return state.cost + Math.max(1, Math.round(headroom * 0.35));
  },
};`;
