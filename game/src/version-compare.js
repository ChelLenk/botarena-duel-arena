// version-compare.js — bot version X vs version Y against the same
// three opponents on the same seeds: identical orders, identical
// opponent behaviour, so every difference is the version change.
// Reports the score difference per opponent and lists every order
// whose outcome changed between the two versions.

import { playDuel } from "./duel-engine.js";

export const COMPARE_SEEDS = ["7", "42", "99"];

// One order's outcome from the tested bot's point of view.
function outcomeFor(log, legIndex, event, testedId) {
  if (event.winnerBotId === testedId) return `won +${event.profit}`;
  if (event.winnerBotId) return "lost";
  return "nobody";
}

export function compareVersions(botX, botY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;

  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const logX = playDuel(seed, botX, opponent);
      const logY = playDuel(seed, botY, opponent);
      scoreX += logX.totals[botX.id];
      scoreY += logY.totals[botY.id];
      if (logX.winnerBotId === botX.id) winsX++;
      if (logY.winnerBotId === botY.id) winsY++;
      // Same orders both runs: walk both logs order by order and
      // record each order whose winner/profit changed with the version.
      for (let leg = 0; leg < 2; leg++) {
        for (let k = 0; k < logX.legs[leg].events.length; k++) {
          const ex = logX.legs[leg].events[k];
          const ey = logY.legs[leg].events[k];
          const ox = outcomeFor(logX, leg, ex, botX.id);
          const oy = outcomeFor(logY, leg, ey, botY.id);
          if (ox !== oy) {
            changedOrders.push({
              opponent: opponent.name,
              seed,
              leg: leg + 1,
              order: ex.order,
              size: ex.size,
              ceiling: ex.ceiling,
              xOutcome: ox,
              yOutcome: oy,
              xBid: ex.bids.find((b) => b.botId === botX.id)?.bid ?? null,
              yBid: ey.bids.find((b) => b.botId === botY.id)?.bid ?? null,
            });
          }
        }
      }
    }
    perOpponent.push({ opponent, scoreX, scoreY, diff: scoreY - scoreX });
    totalX += scoreX;
    totalY += scoreY;
  }
  return { botX, botY, opponents, seeds, perOpponent, totalX, totalY, diff: totalY - totalX, winsX, winsY, changedOrders };
}
