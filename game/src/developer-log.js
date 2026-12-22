// developer-log.js — JSON export / import of a full duel log, and
// the bot-interface documentation the Developer page renders.
// Export: the exact log object the engine produced (seed, bots,
// orders, both legs with every bid + why, totals, hash).
// Import: parse + validate a pasted/file log, recompute its hash
// from its contents, and report whether the stored hash matches —
// a tampered or truncated log is caught before it reaches Replay.

import { hashDuelLog, ORDERS_PER_DUEL } from "./duel-engine.js";

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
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
