// counterfactual.js — "what would have won?" analysis for Replay.
// For every order somebody lost, work out the exact bid that would
// have taken it instead, respecting the real rules: a bid must be
// above cost (3/unit), at or below the ceiling, within the loser's
// capacity at that moment, and — because equal bids go to the left
// seat — a right-seat loser must bid strictly below the winner
// while a left-seat loser only has to match. Each order is judged
// in isolation: winning it would have spent capacity and changed
// later orders, so the panel says so rather than pretending the
// profits simply add up.

function nameOf(log, botId) {
  return botId === log.botA.id ? log.botA.name : log.botB.name;
}

// Counterfactual for one event, from the losing side's point of view.
// Returns null when there is no loser to analyse (cannot happen: an
// order always has a loser or nobody won it).
export function counterfactualForEvent(log, event) {
  const [left, right] = event.bids;
  const base = {
    leg: event.leg,
    order: event.order,
    size: event.size,
    ceiling: event.ceiling,
    cost: event.cost,
    why: event.why,
  };

  if (!event.winnerSeat) {
    // Nobody won: any single valid bid would have taken it. The
    // cheapest winning bid earns 1; bidding the ceiling (the most
    // a sole bidder can ask) earns ceiling - cost.
    const rows = event.bids.map((b) => {
      const capacityBefore = event.capacityAfter[b.seat];
      const feasible = capacityBefore >= event.size && event.ceiling > event.cost;
      return {
        seat: b.seat,
        botId: b.botId,
        botName: nameOf(log, b.botId),
        actualBid: b.bid,
        actualValid: b.valid,
        actualReason: b.reason,
        feasible,
        neededBid: feasible ? event.cost + 1 : null,
        bestBid: feasible ? event.ceiling : null,
        profitIfWon: feasible ? event.ceiling - event.cost : null,
        margin: null,
        note: feasible
          ? `any valid bid ${event.cost + 1}–${event.ceiling} would have won alone; asking the ceiling earns +${event.ceiling - event.cost}`
          : capacityBefore < event.size
            ? `could not carry it: ${capacityBefore} capacity left, order needs ${event.size}`
            : `no valid bid exists: ceiling ${event.ceiling} is not above cost ${event.cost}`,
      };
    });
    return { ...base, kind: "nobody", winningBid: null, winnerName: null, rows };
  }

  const winnerBid = event.winnerSeat === "left" ? left : right;
  const loserBid = event.winnerSeat === "left" ? right : left;
  const winningBid = winnerBid.bid;
  // Tie priority: left seat wins equal bids, so a left loser only
  // had to match the winning bid; a right loser had to beat it.
  const neededBid = loserBid.seat === "left" ? winningBid : winningBid - 1;
  const capacityBefore = event.capacityAfter[loserBid.seat];
  const canCarry = capacityBefore >= event.size;
  const neededValid = neededBid > event.cost && neededBid <= event.ceiling;
  const feasible = canCarry && neededValid;
  const margin = loserBid.valid ? loserBid.bid - winningBid : null;

  let note;
  if (!canCarry) {
    note = `could not have won it anyway: ${capacityBefore} capacity left, order needs ${event.size} — capacity, not price, lost this one`;
  } else if (!neededValid) {
    note = `unwinnable at a valid price: beating ${winningBid} needs a bid of ${neededBid}, but a bid must be above cost ${event.cost}`;
  } else if (loserBid.valid && margin === 0) {
    note = `lost the tie at ${winningBid} = ${winningBid} to left-seat priority; bidding ${neededBid} would have won and earned +${neededBid - event.cost}`;
  } else if (loserBid.valid) {
    note = `overbid by ${margin}: bidding ${neededBid} instead of ${loserBid.bid} would have won and earned +${neededBid - event.cost} (margin to the winning bid: ${neededBid - winningBid})`;
  } else {
    note = `passed/invalid (${loserBid.reason}); bidding ${neededBid} would have beaten ${winningBid} and earned +${neededBid - event.cost}`;
  }

  return {
    ...base,
    kind: "lost",
    winningBid,
    winnerName: nameOf(log, event.winnerBotId),
    winnerSeat: event.winnerSeat,
    rows: [
      {
        seat: loserBid.seat,
        botId: loserBid.botId,
        botName: nameOf(log, loserBid.botId),
        actualBid: loserBid.bid,
        actualValid: loserBid.valid,
        actualReason: loserBid.reason,
        feasible,
        neededBid: feasible ? neededBid : null,
        bestBid: feasible ? neededBid : null,
        profitIfWon: feasible ? neededBid - event.cost : null,
        margin,
        note,
      },
    ],
  };
}

// Every lost / nobody order in the duel, in play order, with its
// step index (1..60) so Replay can jump straight to it.
export function lostOrderCounterfactuals(log) {
  const out = [];
  let step = 0;
  for (const leg of log.legs) {
    for (const event of leg.events) {
      step++;
      out.push({ step, ...counterfactualForEvent(log, event) });
    }
  }
  return out;
}

// Per-bot summary: how many orders each bot lost, on how many a
// feasible winning bid existed, the isolated profit those bids
// would have earned, and the closest losing margin.
export function summarizeCounterfactuals(log) {
  const summary = {};
  for (const bot of [log.botA, log.botB]) {
    summary[bot.id] = {
      botId: bot.id,
      botName: bot.name,
      lost: 0,
      winnable: 0,
      profitLeftOnTable: 0,
      closestMargin: null,
      nobodyMissed: 0,
    };
  }
  for (const cf of lostOrderCounterfactuals(log)) {
    for (const row of cf.rows) {
      const s = summary[row.botId];
      if (!s) continue;
      if (cf.kind === "nobody") {
        if (row.feasible) {
          s.nobodyMissed++;
          s.profitLeftOnTable += row.profitIfWon;
        }
        continue;
      }
      s.lost++;
      if (row.feasible) {
        s.winnable++;
        s.profitLeftOnTable += row.profitIfWon;
      }
      if (row.margin !== null && (s.closestMargin === null || row.margin < s.closestMargin)) {
        s.closestMargin = row.margin;
      }
    }
  }
  return summary;
}
