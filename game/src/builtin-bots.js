// builtin-bots.js — the deterministic reference bots shipped with
// BotArena, plus the bot interface every bot (built-in or yours) uses.
//
// THE BOT INTERFACE
//   A bot is an object { id, name, blurb, bid(state) }.
//   bid(state) receives only what that bot may see on this order:
//     state.seed, state.leg (1|2), state.seat ("left"|"right"),
//     state.orderIndex (1..30), state.ordersLeft (including this one),
//     state.size (1..5), state.ceiling (8..28), state.cost (3 × size),
//     state.capacityLeft, state.scoreSoFar, state.opponentScoreSoFar,
//     state.random() — a seeded PRNG stream private to this bot, leg
//     and seed; use it (never Math.random) or your duel won't replay.
//   It returns one hidden integer bid, or null to pass. The engine
//   then validates: bid > cost, bid <= ceiling, size <= capacityLeft.
//   An invalid bid counts as a pass and the log records why.
//   Lowest valid bid wins the order; equal bids go to the left seat;
//   the winner spends `size` capacity and earns bid − cost.
//
// To add your own bot: copy one entry below, give it a unique id and
// your own bid(state), and add it to BUILTIN_BOTS — it then appears
// in the Arena, Replay, Leaderboard and Version comparison at once.
// (The Developer page also has a no-code custom-bot builder.)

import { COST_PER_UNIT } from "./duel-engine.js";

// Clamp a desired bid into the valid window, or pass when no valid
// bid exists (ceiling at/below cost, or not enough capacity left).
function legalBid(state, wanted) {
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling <= state.cost) return null; // nothing above cost fits
  return Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(wanted)));
}

// Sprint — bids low to win volume: cost + 1..2, takes almost anything.
export function botSprint(state) {
  const slack = state.ceiling - state.cost;
  return legalBid(state, state.cost + 1 + (slack > 10 ? 1 : 0));
}

// Marge — bids for margin: asks most of the ceiling, passes thin orders.
export function botMarge(state) {
  const marginPerUnit = (state.ceiling - state.cost) / state.size;
  if (marginPerUnit < 1.6) return null; // not worth the capacity
  return legalBid(state, state.cost + (state.ceiling - state.cost) * 0.72);
}

// Taktik — adapts to remaining capacity and orders left: spends
// capacity at the pace the leg allows, bids keener when capacity is
// plentiful relative to the orders remaining, dearer when it is scarce.
export function botTaktik(state, version = 2) {
  const pace = state.capacityLeft / Math.max(1, state.ordersLeft); // units per order left
  const headroom = state.ceiling - state.cost;
  if (headroom <= 0) return null;
  if (version === 1) {
    // v1: one fixed fraction of the headroom, no pace awareness.
    if (state.capacityLeft < state.size) return null;
    return legalBid(state, state.cost + headroom * 0.45);
  }
  // v2: pace-aware. Plenty of capacity per remaining order → bid low
  // and convert it; scarce capacity → hold out for fat ceilings.
  const valuePerUnit = headroom / state.size;
  if (pace < 0.55 && valuePerUnit < 2.2) return null; // save capacity
  const fraction = pace > 1.15 ? 0.18 : pace > 0.8 ? 0.34 : 0.55;
  return legalBid(state, state.cost + headroom * fraction);
}

// Zufall-fix — seeded pseudo-random: a fixed random fraction of the
// headroom from its private seeded stream, sometimes passes. Same
// seed → same bids → same log, every time.
export function botZufallFix(state) {
  const roll = state.random();
  if (roll < 0.12) return null;
  return legalBid(state, state.cost + (state.ceiling - state.cost) * (0.1 + roll * 0.75));
}

// Sniper — only fires on rich orders (high ceiling per unit), then
// bids just keenly enough to take them.
export function botSniper(state) {
  const ceilingPerUnit = state.ceiling / state.size;
  if (ceilingPerUnit < 6.5) return null;
  return legalBid(state, state.cost + (state.ceiling - state.cost) * 0.3);
}

// Banker — hoards capacity early, spends it late: dear bids while
// many orders remain, cheap bids once capacity must be converted.
export function botBanker(state) {
  const late = state.ordersLeft <= 8;
  const fraction = late ? 0.15 : 0.62;
  if (!late && (state.ceiling - state.cost) / state.size < 2.4) return null;
  return legalBid(state, state.cost + (state.ceiling - state.cost) * fraction);
}

export const BUILTIN_BOTS = [
  { id: "sprint", name: "Sprint", style: "volume", blurb: "Bids cost+1..2 to win almost every order it can carry.", bid: botSprint },
  { id: "marge", name: "Marge", style: "margin", blurb: "Asks ~72% of the headroom; passes orders with thin margin per unit.", bid: botMarge },
  { id: "taktik", name: "Taktik", style: "adaptive", blurb: "Pace-aware: bids keen when capacity is plentiful per order left, dear when scarce.", bid: (s) => botTaktik(s, 2) },
  { id: "zufall-fix", name: "Zufall-fix", style: "seeded-random", blurb: "Seeded pseudo-random fraction of the headroom; replays exactly.", bid: botZufallFix },
  { id: "sniper", name: "Sniper", style: "selective", blurb: "Only bids on rich orders (ceiling ≥ 6.5/unit), then bids to take them.", bid: botSniper },
  { id: "banker", name: "Banker", style: "capacity-hoard", blurb: "Hoards capacity early at dear prices, converts it cheaply in the last 8 orders.", bid: botBanker },
];

// Versioned variants for the Version comparison screen: the same bot
// idea at two tunings, so X vs Y shows what a tuning change does.
export const BOT_VERSIONS = [
  { id: "taktik-v1", name: "Taktik v1", style: "adaptive · old", blurb: "Fixed 45% of headroom, no pace awareness.", bid: (s) => botTaktik(s, 1) },
  { id: "taktik-v2", name: "Taktik v2", style: "adaptive · new", blurb: "Pace-aware fractions + capacity saving.", bid: (s) => botTaktik(s, 2) },
  { id: "sprint-v1", name: "Sprint v1", style: "volume · old", blurb: "Always cost+2, even on thin orders.", bid: (s) => legalBid(s, s.cost + 2) },
  { id: "sprint-v2", name: "Sprint v2", style: "volume · new", blurb: "Cost+1, cost+2 only when headroom is fat.", bid: botSprint },
  { id: "marge-v1", name: "Marge v1", style: "margin · old", blurb: "85% of headroom, passes margin under 2.2/unit.", bid: (s) => ((s.ceiling - s.cost) / s.size < 2.2 ? null : legalBid(s, s.cost + (s.ceiling - s.cost) * 0.85)) },
  { id: "marge-v2", name: "Marge v2", style: "margin · new", blurb: "72% of headroom, passes margin under 1.6/unit.", bid: botMarge },
];

// A no-code custom bot from Developer-page parameters: bid a chosen
// fraction of the headroom, pass below a margin-per-unit floor.
export function makeCustomBot({ name, fraction, marginFloor, passRate }) {
  const id = "custom-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return {
    id,
    name,
    style: "custom",
    blurb: `Custom: bids ${Math.round(fraction * 100)}% of headroom, passes under ${marginFloor}/unit.`,
    bid(state) {
      if (passRate > 0 && state.random() < passRate) return null;
      if ((state.ceiling - state.cost) / state.size < marginFloor) return null;
      return legalBid(state, state.cost + (state.ceiling - state.cost) * fraction);
    },
  };
}

export { COST_PER_UNIT };
