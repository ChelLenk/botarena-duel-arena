// duel-engine.js — the real BotArena engine every screen is driven by.
// Sealed-bid delivery duel, exactly as the brief states:
//   * a duel is 30 delivery orders; each order needs 1..5 capacity units
//     and pays at most a price ceiling of 8..28 points;
//   * each bot starts each leg with 24 capacity units;
//   * on every order both bots submit one hidden integer bid, or pass;
//   * a bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the ceiling, and the bot still has
//     enough capacity for the order;
//   * the lowest valid bid wins; on equal bids the fixed seat priority
//     decides — the LEFT seat wins every tie, in both legs, and the log
//     says so explicitly (the reason is part of the hashed log);
//   * the winner spends the capacity and earns its own bid minus cost;
//   * an order with no valid bid goes to nobody;
//   * the same 30 orders are then replayed with the seats swapped
//     (leg 2), each bot again starting on 24 capacity; the higher
//     total score over both legs wins the duel, equal totals draw.
// Determinism: orders and every bot's random stream derive only from
// the seed, so the same seed + same two bots always produce exactly
// the same duel log, and therefore the same duel-log hash.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = "left"; // fixed: left seat wins equal bids

// Small string hash (FNV-1a) so any seed text maps to a stable number.
export function hashSeedText(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// mulberry32: tiny deterministic PRNG; same seed, same stream, forever.
export function makeRng(seedNumber) {
  let a = seedNumber >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel, generated from the seed alone.
export function generateOrders(seed) {
  const rng = makeRng(hashSeedText("orders:" + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5); // 1..5 capacity units
    const ceiling = 8 + Math.floor(rng() * 21); // 8..28 points
    orders.push({ index: i + 1, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

// Why a bid counts or not. Returns {valid, reason} — the reason is
// shown in the replay and stored in the log, never silently dropped.
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: "pass" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "not an integer bid" };
  if (capacityLeft < order.size)
    return { valid: false, reason: `only ${capacityLeft} capacity left, order needs ${order.size}` };
  if (bid <= order.cost)
    return { valid: false, reason: `bid ${bid} is not above cost ${order.cost} (3/unit × ${order.size})` };
  if (bid > order.ceiling)
    return { valid: false, reason: `bid ${bid} is above the ceiling ${order.ceiling}` };
  return { valid: true, reason: "valid" };
}

// One leg: leftBot and rightBot play the same 30 orders from their
// seats. Each bot is {id, name, bid(state)} — see builtin-bots.js and
// the Developer page for the interface contract.
function playLeg(seed, legNumber, orders, leftBot, rightBot) {
  const seats = [
    { seat: "left", bot: leftBot, capacity: START_CAPACITY, score: 0, won: 0 },
    { seat: "right", bot: rightBot, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  // Each bot gets its own seeded stream, so a seeded-random bot is
  // deterministic per (seed, bot, leg) and independent of its opponent.
  for (const s of seats) s.rng = makeRng(hashSeedText(`bot:${seed}:${s.bot.id}:leg${legNumber}`));
  const events = [];

  for (const order of orders) {
    const bids = seats.map((s) => {
      const state = {
        seed,
        leg: legNumber,
        seat: s.seat,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index + 1,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: s.capacity,
        scoreSoFar: s.score,
        opponentScoreSoFar: seats[1 - seats.indexOf(s)].score,
        random: s.rng,
      };
      let bid = null;
      try {
        bid = s.bot.bid(state);
      } catch {
        bid = null; // a crashing bot passes; the log records the pass
      }
      const check = validateBid(bid, order, s.capacity);
      return { seat: s.seat, botId: s.bot.id, bid: bid ?? null, valid: check.valid, reason: check.reason };
    });

    const [left, right] = bids;
    let winner = null;
    let why;
    if (left.valid && right.valid) {
      if (left.bid < right.bid) {
        winner = seats[0];
        why = `lowest valid bid wins: ${left.bid} < ${right.bid}`;
      } else if (right.bid < left.bid) {
        winner = seats[1];
        why = `lowest valid bid wins: ${right.bid} < ${left.bid}`;
      } else {
        winner = seats[0]; // TIE_PRIORITY_SEAT = "left", fixed for every duel
        why = `tie ${left.bid} = ${right.bid} → seat priority: the left seat (${leftBot.name}) wins`;
      }
    } else if (left.valid || right.valid) {
      winner = left.valid ? seats[0] : seats[1];
      const loser = left.valid ? right : left;
      why = `only one valid bid (${winner.bot.name} ${bids[seats.indexOf(winner)].bid}); opponent: ${loser.reason}`;
    } else {
      why = `no valid bid — order goes to nobody (left: ${left.reason}; right: ${right.reason})`;
    }

    let profit = 0;
    if (winner) {
      const winningBid = bids[seats.indexOf(winner)].bid;
      profit = winningBid - order.cost; // earns its own bid minus cost
      winner.capacity -= order.size;
      winner.score += profit;
      winner.won += 1;
    }

    events.push({
      leg: legNumber,
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids,
      winnerSeat: winner ? winner.seat : null,
      winnerBotId: winner ? winner.bot.id : null,
      profit,
      why,
      capacityAfter: { left: seats[0].capacity, right: seats[1].capacity },
      scoreAfter: { left: seats[0].score, right: seats[1].score },
    });
  }

  return {
    leg: legNumber,
    leftBotId: leftBot.id,
    rightBotId: rightBot.id,
    events,
    legScore: { left: seats[0].score, right: seats[1].score },
    ordersWon: { left: seats[0].won, right: seats[1].won },
    capacityLeft: { left: seats[0].capacity, right: seats[1].capacity },
  };
}

// A full duel: leg 1 with botA left / botB right, leg 2 with the same
// orders and the seats swapped. Totals decide; equal totals draw.
export function playDuel(seed, botA, botB) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(seed, 1, orders, botA, botB);
  const leg2 = playLeg(seed, 2, orders, botB, botA); // seats swapped
  const totalA = leg1.legScore.left + leg2.legScore.right;
  const totalB = leg1.legScore.right + leg2.legScore.left;
  const log = {
    format: "botarena-duel-log/1",
    seed: String(seed),
    botA: { id: botA.id, name: botA.name },
    botB: { id: botB.id, name: botB.name },
    rules: {
      orders: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
      tiePrioritySeat: TIE_PRIORITY_SEAT,
      legs: "same orders twice, seats swapped",
    },
    orders,
    legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winnerBotId: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
    result:
      totalA === totalB
        ? `draw ${totalA}–${totalB}`
        : `${totalA > totalB ? botA.name : botB.name} wins ${Math.max(totalA, totalB)}–${Math.min(totalA, totalB)}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Canonical JSON (sorted keys) so the hash never depends on key order.
export function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k]))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value);
}

// Short readable hash of the whole duel log (seed, bots, orders, every
// bid, every tie reason, totals). cyrb53 twice for a 16-hex-digit tag.
export function hashDuelLog(log) {
  const { hash, ...unsigned } = log;
  const text = canonicalJson(unsigned);
  const mix = (seed) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  };
  const full = mix(0) + mix(7);
  return full.slice(0, 8) + "-" + full.slice(8, 16);
}
