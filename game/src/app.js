// app.js — BotArena screens, all driven by the real duel engine:
// Arena (live duel), Replay (from seed, why won/lost, plus the
// counterfactual panel pricing every lost order), Leaderboard
// (round-robin), Version comparison + what-if tuning lab (shift a
// bot's bids, re-run the same seed vs the same opponent), Developer
// (bot interface + duel-log JSON/CSV export, JSON import).
// No network, no storage, static files.

import { playDuel, START_CAPACITY } from "./duel-engine.js";
import { BUILTIN_BOTS, BOT_VERSIONS, makeCustomBot } from "./builtin-bots.js";
import { runRoundRobin, LEAGUE_SEEDS } from "./leaderboard.js";
import { compareVersions, COMPARE_SEEDS } from "./version-compare.js";
import { exportDuelLogJson, exportDuelLogCsv, importDuelLogJson, BOT_INTERFACE_DOC } from "./developer-log.js";
import { counterfactualForEvent, lostOrderCounterfactuals, summarizeCounterfactuals } from "./counterfactual.js";
import { runWhatIf, sweepBidShift } from "./whatif-lab.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let allBots = [...BUILTIN_BOTS];
const botById = (id) => allBots.find((b) => b.id === id) || BUILTIN_BOTS[0];

// Flatten a duel log into 61 snapshots (step 0..60): seats, capacity,
// leg score and duel total after each revealed order.
function snapshots(log) {
  const nameOf = (id) => (id === log.botA.id ? log.botA.name : log.botB.name);
  const totals = { [log.botA.id]: 0, [log.botB.id]: 0 };
  const wonTotal = { [log.botA.id]: 0, [log.botB.id]: 0 };
  const snaps = [];
  const flat = [];
  log.legs.forEach((leg) => leg.events.forEach((event) => flat.push({ leg, event })));
  const seatState = (leg, seat, event) => {
    const botId = seat === "left" ? leg.leftBotId : leg.rightBotId;
    return {
      botId,
      name: nameOf(botId),
      capacity: event ? event.capacityAfter[seat] : START_CAPACITY,
      legScore: event ? event.scoreAfter[seat] : 0,
      total: totals[botId],
      won: wonTotal[botId],
    };
  };
  snaps.push({ step: 0, leg: log.legs[0], event: null, left: seatState(log.legs[0], "left", null), right: seatState(log.legs[0], "right", null) });
  flat.forEach(({ leg, event }, i) => {
    if (event.winnerBotId) {
      totals[event.winnerBotId] += event.profit;
      wonTotal[event.winnerBotId] += 1;
    }
    snaps.push({
      step: i + 1,
      leg,
      event,
      left: seatState(leg, "left", event),
      right: seatState(leg, "right", event),
      nextLeg: i === 29 ? log.legs[1] : null,
    });
  });
  return { snaps, flat };
}

function seedBanner(log, note) {
  return `
    <div class="seed"><span class="k">Seed</span><div class="v">${esc(log.seed)}</div></div>
    <div class="hash"><span class="k">Duel-log hash</span><div class="v">${esc(log.hash)}</div></div>
    <div><span class="k">Match</span><div class="v" style="font-size:21px">${esc(log.botA.name)} vs ${esc(log.botB.name)}</div></div>
    <div class="note">${note}</div>`;
}

function botPanel(snap, seat, log) {
  const s = snap[seat];
  const bot = allBots.find((b) => b.id === s.botId);
  const event = snap.event;
  const bid = event ? event.bids.find((b) => b.seat === seat) : null;
  let chip = `<span class="bid-chip pass">waiting for first order…</span>`;
  if (bid) {
    if (bid.bid === null) chip = `<span class="bid-chip pass">PASS — ${esc(bid.reason)}</span>`;
    else if (!bid.valid) chip = `<span class="bid-chip pass">bid ${bid.bid} invalid — ${esc(bid.reason)}</span>`;
    else if (event.winnerSeat === seat) chip = `<span class="bid-chip won">bid ${bid.bid} · WON +${event.profit}</span>`;
    else chip = `<span class="bid-chip lost">bid ${bid.bid} · lost</span>`;
  }
  const pct = Math.round((s.capacity / START_CAPACITY) * 100);
  return `
    <div class="seat">${seat} seat${seat === "left" ? " · wins ties (seat priority)" : ""}</div>
    <div class="name">${esc(s.name)}</div>
    <div class="style">${esc(bot ? bot.style + " — " + bot.blurb : "")}</div>
    <div class="score">${s.total}</div>
    <div class="sub">duel total · leg ${snap.leg.leg} score ${s.legScore} · ${s.won} orders won</div>
    <div class="capbar"><div style="width:${pct}%"></div></div>
    <div class="sub">capacity <b>${s.capacity} / ${START_CAPACITY}</b> units left this leg</div>
    <div>${chip}</div>`;
}

function orderCard(snap, log) {
  const total = 60;
  const pct = Math.round((snap.step / total) * 100);
  if (snap.step === 0) {
    const o = log.orders[0];
    return `<div class="leg">Leg 1 of 2 · seats swap for leg 2</div>
      <div class="big">Order 1 / 30</div>
      <div class="order-facts">
        <div class="fact"><span class="k">Size</span><span class="v">${o.size} units</span></div>
        <div class="fact"><span class="k">Ceiling</span><span class="v">${o.ceiling} pts</span></div>
        <div class="fact"><span class="k">Cost</span><span class="v">${o.cost} pts</span></div>
      </div>
      <div class="why">Both bots bid hidden (or pass). Press <b>Step</b> or <b>Play</b> to reveal.</div>
      <div class="progress"><div style="width:0%"></div></div>
      <div class="sub muted">0 / 60 orders revealed</div>`;
  }
  const e = snap.event;
  const tie = e.why.startsWith("tie");
  const finished = snap.step === total;
  const swapNote = snap.step === 30 ? `<div class="why">Leg 1 done — same 30 orders again, <b>seats swapped</b>, capacity reset to 24.</div>` : "";
  const finalNote = finished
    ? `<div class="final-banner">🏁 ${esc(log.result)}<div class="muted">totals over both legs · seed ${esc(log.seed)} · log hash ${esc(log.hash)}</div></div>`
    : "";
  return `<div class="leg">Leg ${e.leg} of 2${e.leg === 2 ? " · seats swapped" : ""} · order ${e.order} / 30</div>
    <div class="big">${e.winnerBotId ? esc(e.winnerBotId === log.botA.id ? log.botA.name : log.botB.name) + " takes it" : "Nobody takes it"}</div>
    <div class="order-facts">
      <div class="fact"><span class="k">Size</span><span class="v">${e.size} units</span></div>
      <div class="fact"><span class="k">Ceiling</span><span class="v">${e.ceiling} pts</span></div>
      <div class="fact"><span class="k">Cost 3/unit</span><span class="v">${e.cost} pts</span></div>
      <div class="fact"><span class="k">Profit</span><span class="v">${e.winnerBotId ? "+" + e.profit : "—"}</span></div>
    </div>
    <div class="why${tie ? " tie" : ""}">${tie ? "⚖ " : ""}Why: ${esc(e.why)}</div>
    ${swapNote}${finalNote}
    <div class="progress"><div style="width:${pct}%"></div></div>
    <div class="sub muted">${snap.step} / 60 orders revealed</div>`;
}

function logTable(log, currentStep, jumpable) {
  const nameOf = (id) => (id === log.botA.id ? log.botA.name : log.botB.name);
  let rows = `<tr><th>Leg·#</th><th class="num">Size</th><th class="num">Ceil</th><th class="num">Cost</th>
    <th>Left bid</th><th>Right bid</th><th>Winner</th><th class="num">Profit</th><th>Why won / lost</th></tr>`;
  let step = 0;
  for (const leg of log.legs) {
    for (const e of leg.events) {
      step++;
      if (!jumpable && step > currentStep) continue;
      const bidCell = (b) =>
        b.bid === null ? `<span class="pass-tag">pass</span>` : b.valid ? `<b>${b.bid}</b>` : `<span class="pass-tag">${b.bid} ✗</span>`;
      const tie = e.why.startsWith("tie");
      rows += `<tr class="${step === currentStep ? "current" : ""}" ${jumpable ? `data-jump="${step}"` : ""}>
        <td>${e.leg}·${e.order}</td><td class="num">${e.size}</td><td class="num">${e.ceiling}</td><td class="num">${e.cost}</td>
        <td>${bidCell(e.bids[0])} <span class="muted">${esc(nameOf(e.bids[0].botId))}</span></td>
        <td>${bidCell(e.bids[1])} <span class="muted">${esc(nameOf(e.bids[1].botId))}</span></td>
        <td class="winner-name">${e.winnerBotId ? esc(nameOf(e.winnerBotId)) : '<span class="muted">nobody</span>'}</td>
        <td class="num">${e.winnerBotId ? "+" + e.profit : "—"}</td>
        <td>${tie ? '<span class="tie-tag">⚖ tie → left seat</span> ' : ""}${esc(e.why)}</td></tr>`;
    }
  }
  if (!jumpable && currentStep === 0) rows += `<tr><td colspan="9" class="muted">No orders revealed yet — step or play the duel.</td></tr>`;
  return rows;
}

/* ---------- Arena ---------- */
const arena = { log: null, snaps: [], step: 0, timer: null };
function arenaRender() {
  const snap = arena.snaps[arena.step];
  $("arenaSeedBanner").innerHTML = seedBanner(arena.log, "Same seed + same bots always replay this exact log — open it in Replay to check.");
  $("arenaPanelLeft").innerHTML = botPanel(snap, "left", arena.log);
  $("arenaPanelRight").innerHTML = botPanel(snap, "right", arena.log);
  $("arenaOrder").innerHTML = orderCard(snap, arena.log);
  $("arenaLog").innerHTML = logTable(arena.log, arena.step, false);
  $("arenaLogMeta").textContent = `— ${arena.step}/60 orders revealed`;
  $("arenaBack").disabled = arena.step === 0;
  $("arenaStep").disabled = arena.step === 60;
  const wrap = $("arenaLog").closest(".log-wrap");
  wrap.scrollTop = wrap.scrollHeight;
}
function arenaNew(stepTo = 0) {
  arenaPause();
  arena.log = playDuel($("arenaSeed").value.trim() || "42", botById($("arenaBotA").value), botById($("arenaBotB").value));
  arena.snaps = snapshots(arena.log).snaps;
  arena.step = stepTo;
  arenaRender();
}
function arenaPause() {
  if (arena.timer) clearInterval(arena.timer);
  arena.timer = null;
  $("arenaPlay").textContent = "▶ Play";
}
function arenaPlayToggle() {
  if (arena.timer) return arenaPause();
  if (arena.step === 60) arena.step = 0;
  $("arenaPlay").textContent = "⏸ Pause";
  arena.timer = setInterval(() => {
    if (arena.step >= 60) return arenaPause();
    arena.step++;
    arenaRender();
    if (arena.step >= 60) arenaPause();
  }, Number($("arenaSpeed").value));
  arenaRender();
}


/* ---------- Counterfactual replay panel ---------- */
function counterfactualPanel(log, snap) {
  const summary = summarizeCounterfactuals(log);
  const chips = [log.botA, log.botB].map((bot) => {
    const s = summary[bot.id];
    return `<span class="cf-chip"><b>${esc(bot.name)}</b> lost ${s.lost} · ${s.winnable} winnable at a valid price
      · <b>+${s.profitLeftOnTable}</b> pts left on the table${s.closestMargin !== null ? ` · closest loss by ${s.closestMargin}` : ""}${s.nobodyMissed ? ` · ${s.nobodyMissed} nobody-orders missed` : ""}</span>`;
  }).join("");
  let detail;
  if (!snap.event) {
    detail = `<p class="explain">Step to any order: this panel prices the loss — the winning bid, the exact
      bid that would have won instead, and the margin. Orders nobody won show what a sole valid bid would have earned.</p>`;
  } else {
    const cf = counterfactualForEvent(log, snap.event);
    if (cf.kind === "nobody") {
      detail = `<div class="cf-detail"><b>Leg ${cf.leg} · order ${cf.order} — nobody won it</b> (size ${cf.size}, ceiling ${cf.ceiling}, cost ${cf.cost}).
        ${cf.rows.map((r) => `<div>↪ <b>${esc(r.botName)}</b> (${r.seat} seat, bid ${r.actualBid ?? "pass"}): ${esc(r.note)}.</div>`).join("")}</div>`;
    } else {
      const r = cf.rows[0];
      detail = `<div class="cf-detail"><b>Leg ${cf.leg} · order ${cf.order} — ${esc(cf.winnerName)} won it with bid ${cf.winningBid}</b>
        (size ${cf.size}, ceiling ${cf.ceiling}, cost ${cf.cost}).
        <div>↪ <b>${esc(r.botName)}</b> (${r.seat} seat) bid ${r.actualBid ?? "pass"}${r.margin !== null ? `, losing margin <b>${r.margin}</b>` : ""}:
        ${r.feasible ? `a bid of <b>${r.neededBid}</b> would have won it and earned <b>+${r.profitIfWon}</b>.` : "no valid winning bid existed."}
        ${esc(r.note)}.</div></div>`;
    }
  }
  return `<div class="card-head"><h2>🔍 Counterfactual — what bid would have won?</h2>
    <span class="muted">seed ${esc(log.seed)} · hash ${esc(log.hash)} · each order priced in isolation</span></div>
    <div class="cf-chips">${chips}</div>${detail}`;
}

function lostOrdersTable(log, currentStep) {
  let rows = `<tr><th>Leg·#</th><th>Loser</th><th class="num">Loser bid</th><th class="num">Winning bid</th>
    <th class="num">Bid that would have won</th><th class="num">Margin</th><th class="num">Profit if won</th><th>Verdict</th></tr>`;
  for (const cf of lostOrderCounterfactuals(log)) {
    for (const r of cf.rows) {
      if (cf.kind === "nobody" && !r.feasible) continue;
      rows += `<tr class="${cf.step === currentStep ? "current" : ""}" data-jump="${cf.step}">
        <td>${cf.leg}·${cf.order}</td>
        <td>${esc(r.botName)} <span class="muted">(${r.seat})</span></td>
        <td class="num">${r.actualBid ?? "pass"}${r.actualValid ? "" : " ✗"}</td>
        <td class="num">${cf.winningBid ?? "— nobody"}</td>
        <td class="num"><b>${r.neededBid ?? "none valid"}</b></td>
        <td class="num">${r.margin ?? "—"}</td>
        <td class="num">${r.profitIfWon !== null ? "+" + r.profitIfWon : "—"}</td>
        <td>${esc(r.note)}</td></tr>`;
    }
  }
  return rows;
}

/* ---------- Replay ---------- */
const replay = { log: null, snaps: [], step: 0 };
function replayRender() {
  const snap = replay.snaps[replay.step];
  $("replaySeedBanner").innerHTML = seedBanner(
    replay.log,
    "Replay from seed: step order by order and read why each was won or lost. The hash covers every bid and every tie reason.",
  );
  $("replayPanelLeft").innerHTML = botPanel(snap, "left", replay.log);
  $("replayPanelRight").innerHTML = botPanel(snap, "right", replay.log);
  $("replayOrder").innerHTML = orderCard(snap, replay.log);
  $("replayLog").innerHTML = logTable(replay.log, replay.step, true);
  $("replayCounterfactual").innerHTML = counterfactualPanel(replay.log, snap);
  $("replayLostTable").innerHTML = lostOrdersTable(replay.log, replay.step);
  $("replaySlider").value = replay.step;
  const e = snap.event;
  $("replayPosition").textContent = replay.step === 0 ? "before order 1" : `leg ${e.leg} · order ${e.order}/30 · step ${replay.step}/60`;
  $("replayBack").disabled = replay.step === 0;
  $("replayStep").disabled = replay.step === 60;
  document.querySelectorAll("#replayLog tr[data-jump], #replayLostTable tr[data-jump]").forEach((row) =>
    row.addEventListener("click", () => { replay.step = Number(row.dataset.jump); replayRender(); }),
  );
}
function replayLoad(log, stepTo = 0) {
  replay.log = log;
  replay.snaps = snapshots(log).snaps;
  replay.step = stepTo;
  $("replayVerifyResult").textContent = "";
  replayRender();
}

/* ---------- Leaderboard ---------- */
function renderLeaderboard() {
  const { rows, matches } = runRoundRobin(BUILTIN_BOTS);
  $("leagueMeta").textContent =
    `${BUILTIN_BOTS.length} bots · ${matches.length} duels · seeds ${LEAGUE_SEEDS.join(", ")} · both seat orders every duel`;
  let html = `<tr><th>#</th><th>Bot</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>
    <th class="num">League pts<br>(3/1/0)</th><th class="num">Avg score</th><th class="num">Score diff</th><th class="num">Orders won</th></tr>`;
  rows.forEach((r, i) => {
    html += `<tr class="${i === 0 ? "champion" : ""}">
      <td class="rank">${i === 0 ? "👑" : i + 1}</td>
      <td class="bot-cell"><b>${esc(r.bot.name)}</b><span>${esc(r.bot.style)} — ${esc(r.bot.blurb)}</span></td>
      <td class="num">${r.played}</td><td class="num"><b>${r.wins}</b></td><td class="num">${r.draws}</td><td class="num">${r.losses}</td>
      <td class="num points">${r.points}</td><td class="num">${r.avgScore.toFixed(1)}</td>
      <td class="num">${r.diff > 0 ? "+" : ""}${r.diff}</td><td class="num">${r.ordersWon}</td></tr>`;
  });
  $("leagueTable").innerHTML = html;
  $("leagueMatches").innerHTML = matches
    .map((m) => `<span class="match-chip">seed ${esc(m.seed)} <b>${esc(botById(m.aId).name)} ${m.scoreA}–${m.scoreB} ${esc(botById(m.bId).name)}</b></span>`)
    .join("");
}

/* ---------- Version comparison ---------- */
function renderCompare() {
  const x = BOT_VERSIONS.find((b) => b.id === $("compareX").value) || BOT_VERSIONS[0];
  const y = BOT_VERSIONS.find((b) => b.id === $("compareY").value) || BOT_VERSIONS[1];
  const opponents = [botById("sprint"), botById("marge"), botById("zufall-fix")];
  const cmp = compareVersions(x, y, opponents);
  $("compareMeta").textContent = `vs same 3 opponents (${opponents.map((o) => o.name).join(", ")}) · same seeds ${COMPARE_SEEDS.join(", ")} · identical orders`;
  const perOpp = cmp.perOpponent
    .map(
      (p) => `<tr><td class="bot-cell"><b>vs ${esc(p.opponent.name)}</b><span>${esc(p.opponent.style)}</span></td>
        <td class="num">${p.scoreX}</td><td class="num"><b>${p.scoreY}</b></td>
        <td class="num" style="color:${p.diff >= 0 ? "var(--green)" : "var(--red)"};font-weight:850">${p.diff > 0 ? "+" : ""}${p.diff}</td></tr>`,
    )
    .join("");
  const changed = cmp.changedOrders
    .slice(0, 60)
    .map(
      (c) => `<tr><td>vs ${esc(c.opponent)}</td><td>seed ${esc(c.seed)}</td><td>leg ${c.leg} · #${c.order}</td>
        <td class="num">${c.size}u / ceil ${c.ceiling}</td>
        <td>${esc(x.name)} bid ${c.xBid ?? "pass"} → ${esc(c.xOutcome)}</td>
        <td><b>${esc(y.name)} bid ${c.yBid ?? "pass"} → ${esc(c.yOutcome)}</b></td></tr>`,
    )
    .join("");
  $("compareResult").innerHTML = `
    <div class="compare-head">
      <div class="card x"><div class="muted">VERSION X</div><h2>${esc(x.name)}</h2><div class="total">${cmp.totalX}</div>
        <div class="muted">total pts · ${cmp.winsX} duel wins<br>${esc(x.blurb)}</div></div>
      <div class="diff-badge${cmp.diff < 0 ? " neg" : ""}">${cmp.diff > 0 ? "+" : ""}${cmp.diff} pts<br><span style="font-size:13px">Y − X, same tasks</span></div>
      <div class="card y"><div class="muted">VERSION Y</div><h2>${esc(y.name)}</h2><div class="total">${cmp.totalY}</div>
        <div class="muted">total pts · ${cmp.winsY} duel wins<br>${esc(y.blurb)}</div></div>
    </div>
    <div class="card">
      <div class="card-head"><h2>Per opponent — identical orders, identical seeds</h2>
      <span class="muted">${cmp.changedOrders.length} of ${opponents.length * COMPARE_SEEDS.length * 60} orders changed outcome</span></div>
      <table class="league"><tr><th>Opponent</th><th class="num">${esc(x.name)} (X)</th><th class="num">${esc(y.name)} (Y)</th><th class="num">Diff Y−X</th></tr>${perOpp}</table>
      <h3>Orders where the result changed (${cmp.changedOrders.length})</h3>
      <div class="log-wrap"><table class="log">
        <tr><th>Opponent</th><th>Seed</th><th>Order</th><th class="num">Size / ceiling</th><th>X outcome</th><th>Y outcome</th></tr>
        ${changed || '<tr><td colspan="6" class="muted">No order changed — the versions behave identically on these seeds.</td></tr>'}
      </table></div>
      ${cmp.changedOrders.length > 60 ? `<p class="muted">Showing first 60 of ${cmp.changedOrders.length} changed orders.</p>` : ""}
    </div>`;
}


/* ---------- What-if tuning lab ---------- */
function shiftLabel(shift) {
  if (shift === 0) return "0 (baseline)";
  return `${shift > 0 ? "+" : "−"}${Math.abs(shift)} (${shift < 0 ? "keener" : "dearer"})`;
}
function renderLab() {
  const baseBot = botById($("labBot").value);
  const opponent = botById($("labOpponent").value);
  const seed = $("labSeed").value.trim() || "99";
  const shift = Number($("labShift").value);
  $("labShiftVal").textContent = shiftLabel(shift);
  const r = runWhatIf({ seed, baseBot, opponent, bidShift: shift });
  const sweep = sweepBidShift({ seed, baseBot, opponent });
  const best = sweep.reduce((a, b) => (b.score > a.score ? b : a), sweep[0]);
  const sweepCells = sweep.map((row) =>
    `<td class="num${row.shift === shift ? " lab-current" : ""}${row.shift === best.shift ? " lab-best" : ""}" title="shift ${row.shift}: ${row.score} pts, ${row.ordersWon} orders won">${row.shift > 0 ? "+" : ""}${row.shift}<br><b>${row.score}</b><br><span class="muted">${row.delta > 0 ? "+" : ""}${row.delta}</span></td>`).join("");
  const changed = r.changedOrders.slice(0, 30).map((c) =>
    `<tr><td>leg ${c.leg} · #${c.order}</td><td class="num">${c.size}u / ceil ${c.ceiling}</td>
     <td>bid ${c.baseBid ?? "pass"} → ${esc(c.baseOutcome)}</td>
     <td><b>bid ${c.tunedBid ?? "pass"} → ${esc(c.tunedOutcome)}</b></td></tr>`).join("");
  $("labResult").innerHTML = `
    <div class="lab-head">
      <div class="lab-score"><span class="muted">BASELINE · ${esc(baseBot.name)}</span>
        <div class="total">${r.baseTotals.tested}</div>
        <span class="muted">${r.baseTotals.testedWon} orders won · ${esc(opponent.name)} ${r.baseTotals.opponent}</span></div>
      <div class="diff-badge${r.delta < 0 ? " neg" : ""}">${r.delta > 0 ? "+" : ""}${r.delta} pts<br>
        <span style="font-size:13px">shift ${shiftLabel(shift)} · seed ${esc(seed)} · vs ${esc(opponent.name)}</span></div>
      <div class="lab-score"><span class="muted">TUNED · ${esc(baseBot.name)} shift ${shiftLabel(shift)}</span>
        <div class="total tuned">${r.tunedTotals.tested}</div>
        <span class="muted">${r.tunedTotals.testedWon} orders won · ${esc(opponent.name)} ${r.tunedTotals.opponent} (${r.opponentDelta > 0 ? "+" : ""}${r.opponentDelta})</span></div>
    </div>
    <p class="explain">Same seed <b>${esc(seed)}</b>, same opponent <b>${esc(opponent.name)}</b>, same 30 orders twice with seats swapped.
    Baseline hash <code>${esc(r.baseline.hash)}</code> → tuned hash <code>${esc(r.tuned.hash)}</code>.
    ${r.changedOrders.length} of 60 orders changed outcome. Best shift on this seed: <b>${shiftLabel(best.shift)}</b> (${best.score} pts) —
    one seed can overfit, so check a few seeds before keeping a tuning.</p>
    <table class="league lab-sweep"><tr><th>Bid shift →<br><span class="muted">score / delta</span></th>${sweepCells}</tr></table>
    ${changed ? `<h3>Orders the tuning flipped (${r.changedOrders.length})</h3>
    <div class="log-wrap"><table class="log"><tr><th>Order</th><th class="num">Size / ceiling</th><th>Baseline</th><th>Tuned</th></tr>${changed}</table></div>
    ${r.changedOrders.length > 30 ? `<p class="muted">Showing first 30 of ${r.changedOrders.length} flipped orders.</p>` : ""}`
    : `<p class="muted">No order flipped at shift ${shiftLabel(shift)} on seed ${esc(seed)} — try a bigger shift or another seed.</p>`}`;
}

/* ---------- Developer ---------- */
function fillBotSelects() {
  const options = allBots.map((b) => `<option value="${b.id}">${esc(b.name)} · ${esc(b.style)}</option>`).join("");
  for (const id of ["arenaBotA", "arenaBotB", "replayBotA", "replayBotB", "labBot", "labOpponent"]) {
    const keep = $(id).value;
    $(id).innerHTML = options;
    if (keep) $(id).value = keep;
  }
}
function initDeveloper() {
  $("botInterfaceDoc").textContent = BOT_INTERFACE_DOC;
  const sync = () => {
    $("customFractionVal").textContent = $("customFraction").value + "%";
    $("customFloorVal").textContent = ($("customFloor").value / 10).toFixed(1);
    $("customPassVal").textContent = $("customPass").value + "%";
  };
  ["customFraction", "customFloor", "customPass"].forEach((id) => $(id).addEventListener("input", sync));
  sync();
  $("customAdd").addEventListener("click", () => {
    const bot = makeCustomBot({
      name: $("customName").value.trim() || "MyBot",
      fraction: Number($("customFraction").value) / 100,
      marginFloor: Number($("customFloor").value) / 10,
      passRate: Number($("customPass").value) / 100,
    });
    allBots = [...allBots.filter((b) => b.id !== bot.id), bot];
    fillBotSelects();
    $("arenaBotA").value = bot.id;
    arenaNew();
    $("customResult").textContent = `✓ ${bot.name} added — now duelling in the Arena tab.`;
    switchScreen("arena");
  });
  $("exportBtn").addEventListener("click", () => {
    const json = exportDuelLogJson(arena.log);
    $("logJson").value = json;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = `botarena-duel-seed-${arena.log.seed}-${arena.log.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    $("importResult").textContent = `✓ exported seed ${arena.log.seed} · hash ${arena.log.hash}`;
    $("importResult").classList.remove("bad");
  });
  $("exportCsvBtn").addEventListener("click", () => {
    const csv = exportDuelLogCsv(arena.log);
    $("logJson").value = csv;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `botarena-duel-seed-${arena.log.seed}-${arena.log.hash}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    $("importResult").textContent = `✓ exported CSV (60 order rows) · seed ${arena.log.seed} · hash ${arena.log.hash}`;
    $("importResult").classList.remove("bad");
  });
  $("copyBtn").addEventListener("click", async () => {
    if (!$("logJson").value) $("logJson").value = exportDuelLogJson(arena.log);
    try { await navigator.clipboard.writeText($("logJson").value); $("importResult").textContent = "✓ JSON copied."; }
    catch { $("logJson").select(); $("importResult").textContent = "JSON selected — copy it manually."; }
    $("importResult").classList.remove("bad");
  });
  const doImport = (text) => {
    const result = importDuelLogJson(text);
    if (!result.ok) {
      $("importResult").textContent = "✗ import failed: " + result.error;
      $("importResult").classList.add("bad");
      return;
    }
    $("importResult").classList.remove("bad");
    $("importResult").textContent = result.hashMatches
      ? `✓ imported · hash verified ${result.recomputedHash} — opening in Replay.`
      : `⚠ imported but hash mismatch: stored ${result.storedHash} ≠ recomputed ${result.recomputedHash} (log was altered). Opening in Replay.`;
    replayLoad(result.log, 0);
    switchScreen("replay");
  };
  $("importBtn").addEventListener("click", () => doImport($("logJson").value));
  $("importFile").addEventListener("change", async (ev) => {
    const file = ev.target.files[0];
    if (file) doImport(await file.text());
  });
}

/* ---------- wiring + screenshot scenes ---------- */
function switchScreen(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.screen === name));
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + name));
}
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => switchScreen(t.dataset.screen)));

fillBotSelects();
$("arenaBotA").value = "zufall-fix";
$("arenaBotB").value = "taktik";
$("replayBotA").value = "zufall-fix";
$("replayBotB").value = "taktik";
$("compareX").innerHTML = BOT_VERSIONS.map((b) => `<option value="${b.id}">${esc(b.name)} · ${esc(b.style)}</option>`).join("");
$("compareY").innerHTML = $("compareX").innerHTML;
$("compareX").value = "taktik-v1";
$("compareY").value = "taktik-v2";

$("arenaNew").addEventListener("click", () => arenaNew());
$("arenaStep").addEventListener("click", () => { arenaPause(); if (arena.step < 60) arena.step++; arenaRender(); });
$("arenaBack").addEventListener("click", () => { arenaPause(); if (arena.step > 0) arena.step--; arenaRender(); });
$("arenaPlay").addEventListener("click", arenaPlayToggle);
$("replayLoad").addEventListener("click", () =>
  replayLoad(playDuel($("replaySeed").value.trim() || "42", botById($("replayBotA").value), botById($("replayBotB").value)), 0),
);
$("replayStep").addEventListener("click", () => { if (replay.step < 60) replay.step++; replayRender(); });
$("replayBack").addEventListener("click", () => { if (replay.step > 0) replay.step--; replayRender(); });
$("replaySlider").addEventListener("input", (ev) => { replay.step = Number(ev.target.value); replayRender(); });
$("replayVerify").addEventListener("click", () => {
  const a = allBots.find((b) => b.id === replay.log.botA.id);
  const b = allBots.find((b) => b.id === replay.log.botB.id);
  const el = $("replayVerifyResult");
  if (!a || !b) { el.textContent = "bots not built in — hash check only"; return; }
  const rerun = playDuel(replay.log.seed, a, b);
  const same = rerun.hash === replay.log.hash;
  el.textContent = same ? `✓ deterministic: re-run hash ${rerun.hash} matches` : `✗ re-run hash ${rerun.hash} differs`;
  el.classList.toggle("bad", !same);
});
$("compareRun").addEventListener("click", renderCompare);
$("labBot").value = "taktik";
$("labOpponent").value = "sprint";
$("labRun").addEventListener("click", renderLab);
$("labShift").addEventListener("input", renderLab);
$("labBot").addEventListener("change", renderLab);
$("labOpponent").addEventListener("change", renderLab);
$("labSeed").addEventListener("change", renderLab);

arenaNew();
replayLoad(playDuel("99", botById("zufall-fix"), botById("taktik")), 0);
renderLeaderboard();
renderCompare();
renderLab();
initDeveloper();

// Screenshot scenes (?shot=arena|replay|leaderboard|compare): real
// renders of the real screens at a chosen step, seed + hash visible.
const shot = new URLSearchParams(location.search).get("shot");
if (shot === "arena") {
  switchScreen("arena");
  arena.step = 12; // mid leg 1, a 7=7 tie: seat priority on show
  arenaRender();
} else if (shot === "replay") {
  switchScreen("replay");
  const tieStep = replay.snaps.findIndex((s) => s.event && s.event.why.startsWith("tie"));
  replay.step = tieStep > 0 ? tieStep : 12;
  replayRender();
} else if (shot === "leaderboard") {
  switchScreen("leaderboard");
} else if (shot === "compare") {
  switchScreen("compare");
}
