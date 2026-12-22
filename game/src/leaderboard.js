// leaderboard.js — round-robin league over the built-in bots.
// Every pair meets on the same fixed seed set; each duel already
// plays the 30 orders twice with the seats swapped, so every pair is
// tested in both seat orders on identical orders. League points:
// 3 per duel win, 1 per draw, 0 per loss.

import { playDuel } from "./duel-engine.js";

export const LEAGUE_SEEDS = ["101", "202", "303"];

export function runRoundRobin(bots, seeds = LEAGUE_SEEDS) {
  const table = new Map(
    bots.map((b) => [
      b.id,
      { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0, ordersWon: 0 },
    ]),
  );
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = playDuel(seed, bots[i], bots[j]);
        const a = table.get(bots[i].id);
        const b = table.get(bots[j].id);
        const scoreA = log.totals[bots[i].id];
        const scoreB = log.totals[bots[j].id];
        a.played++; b.played++;
        a.scoreFor += scoreA; a.scoreAgainst += scoreB;
        b.scoreFor += scoreB; b.scoreAgainst += scoreA;
        a.ordersWon += log.legs[0].ordersWon.left + log.legs[1].ordersWon.right;
        b.ordersWon += log.legs[0].ordersWon.right + log.legs[1].ordersWon.left;
        if (scoreA > scoreB) { a.wins++; b.losses++; a.points += 3; }
        else if (scoreB > scoreA) { b.wins++; a.losses++; b.points += 3; }
        else { a.draws++; b.draws++; a.points += 1; b.points += 1; }
        matches.push({ seed, aId: bots[i].id, bId: bots[j].id, scoreA, scoreB, hash: log.hash });
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, avgScore: r.played ? r.scoreFor / r.played : 0, diff: r.scoreFor - r.scoreAgainst }))
    .sort((x, y) => y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore);
  return { rows, matches, seeds };
}
