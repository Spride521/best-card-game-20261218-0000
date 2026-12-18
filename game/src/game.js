"use strict";
/* Vesper Weir — a two-player card duel over three stained-glass floodgates.
   Raise the water. Hold the gate. Original game, no libraries, works offline. */

const SUITS = [
  { id: "reed", name: "Reed", glyph: "❦", color: "#58c99b" },
  { id: "bell", name: "Bell", glyph: "◉", color: "#f5b952" },
  { id: "star", name: "Star", glyph: "✦", color: "#b69aff" },
];
const TARGET_LIGHT = 7;
const GATE_FULL = 6;
const HAND_SIZE = 4;

const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get("seed") || "", 10) >>> 0) || (Math.random() * 4294967296) >>> 0;
function rand() {
  rngState |= 0; rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffledDeck() {
  const deck = [];
  for (const suit of SUITS) for (let v = 1; v <= 6; v++) deck.push({ suit: suit.id, value: v });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
const suitOf = (id) => SUITS.find((s) => s.id === id);
const dropsOf = (card) => (card.value <= 3 ? 1 : 2);
const strengthOf = (card, gate) => card.value + (card.suit === gate.suit ? 2 : 0);

let S = null;
function freshState() {
  return {
    decks: { you: shuffledDeck(), foe: shuffledDeck() },
    hands: { you: [], foe: [] },
    gates: SUITS.map((s) => ({ suit: s.id, water: 0, you: 0, foe: 0 })),
    light: { you: 0, foe: 0 },
    turn: "you",
    selected: -1,
    aimed: 1,
    busy: false,
    over: false,
    started: false,
    log: [],
    lastRelease: "",
    plays: 0,
  };
}
function drawUp(who) {
  while (S.hands[who].length < HAND_SIZE && S.decks[who].length > 0) {
    S.hands[who].push(S.decks[who].pop());
  }
}

/* ---------- core rules (pure, also used by the AI) ---------- */
function applyPlay(state, who, card, gateIdx) {
  const gate = state.gates[gateIdx];
  gate[who] += strengthOf(card, gate);
  gate.water += dropsOf(card);
  let released = null;
  if (gate.water >= GATE_FULL) {
    released = { gate: gateIdx, you: gate.you, foe: gate.foe };
    if (gate.you > gate.foe) state.light.you += 2;
    else if (gate.foe > gate.you) state.light.foe += 2;
    else { state.light.you += 1; state.light.foe += 1; }
    gate.water = 0; gate.you = 0; gate.foe = 0;
  }
  return released;
}
function cloneState(state) {
  return {
    gates: state.gates.map((g) => ({ ...g })),
    light: { ...state.light },
  };
}
function standingStrength(state, who) {
  return state.gates.reduce((n, g) => n + g[who], 0);
}
function decideWinner(state) {
  if (state.light.you !== state.light.foe) return state.light.you > state.light.foe ? "you" : "foe";
  const sy = standingStrength(state, "you"), sf = standingStrength(state, "foe");
  if (sy !== sf) return sy > sf ? "you" : "foe";
  return "foe"; // exact tie: the second player holds the tiebreak token
}

/* ---------- the Keeper's mind ---------- */
function evaluate(state) {
  // Score from the Keeper's point of view.
  let score = (state.light.foe - state.light.you) * 120;
  if (state.light.foe >= TARGET_LIGHT && state.light.you < TARGET_LIGHT) score += 10000;
  if (state.light.you >= TARGET_LIGHT && state.light.foe < TARGET_LIGHT) score -= 10000;
  for (const g of state.gates) {
    const lead = g.foe - g.you;
    const urgency = 0.35 + (g.water / GATE_FULL) * 1.5; // leads matter more as water rises
    score += lead * urgency * 4;
    if (g.water >= 4 && lead > 0) score += 14;          // about to cash a lead
    if (g.water >= 4 && lead < 0) score -= 14;          // opponent about to cash
    if (g.water >= 5 && lead === 0) score -= 3;         // a tie here feeds the human too
  }
  return score;
}
function chooseAiMove() {
  let best = null, bestScore = -Infinity;
  S.hands.foe.forEach((card, ci) => {
    for (let gi = 0; gi < 3; gi++) {
      const after = cloneState(S);
      applyPlay(after, "foe", card, gi);
      let score = evaluate(after);
      // Simulate the human's strongest reply and discount what it can take back.
      if (after.light.foe < TARGET_LIGHT && after.light.you < TARGET_LIGHT) {
        let worstReply = Infinity;
        for (const reply of S.hands.you) {
          for (let rg = 0; rg < 3; rg++) {
            const replied = cloneState(after);
            applyPlay(replied, "you", reply, rg);
            worstReply = Math.min(worstReply, evaluate(replied));
          }
        }
        if (worstReply !== Infinity) score = score * 0.35 + worstReply * 0.65;
      }
      score += rand() * 1.5; // a breath of unpredictability
      if (score > bestScore) { bestScore = score; best = { ci, gi }; }
    }
  });
  return best;
}

/* ---------- sound (WebAudio, synthesized) ---------- */
let audioCtx = null, muted = false, audioUnlocked = false;
// Browsers refuse an AudioContext before a user gesture (and warn in the
// console), so sound stays silent until the first click or keypress.
window.addEventListener("pointerdown", () => { audioUnlocked = true; }, { once: true });
window.addEventListener("keydown", () => { audioUnlocked = true; }, { once: true });
function tone(freq, when, dur, type, gain) {
  if (muted || !audioUnlocked) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const t = audioCtx.currentTime + when;
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
    osc.type = type || "triangle"; osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain || 0.12, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(t); osc.stop(t + dur + 0.05);
  } catch (e) { /* sound is decoration; never break the game for it */ }
}
const sfx = {
  pick: () => tone(660, 0, 0.12, "sine", 0.05),
  play: (suit) => { const base = { reed: 392, bell: 523, star: 659 }[suit]; tone(base, 0, 0.35, "triangle", 0.14); tone(base * 2, 0.02, 0.22, "sine", 0.05); },
  release: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.7, "triangle", 0.13)),
  win: () => [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.13, 0.9, "triangle", 0.14)),
  loss: () => [440, 392, 330, 262].forEach((f, i) => tone(f, i * 0.16, 0.9, "sine", 0.12)),
};

/* ---------- DOM helpers ---------- */
const $ = (id) => document.getElementById(id);
function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
}
function cardHtml(card, matchGateSuit) {
  const suit = suitOf(card.suit);
  const drops = "<span class='drop'></span>".repeat(dropsOf(card));
  const match = matchGateSuit === card.suit ? "<span class='match-tag'>+2 here</span>" : "";
  return `<span class="corner">${card.value}<span class="cg">${suit.glyph}</span></span>${match}` +
    `<span class="big-num">${card.value}</span><span class="big-glyph">${suit.glyph}</span>` +
    `<span class="suit-name">${suit.name}</span>` +
    `<span class="drops">${drops} raises water ${dropsOf(card)}</span>`;
}
function miniCard(card) {
  const suit = suitOf(card.suit);
  return `<span class="mini-card ${card.suit}">${card.value} ${suit.glyph} ${suit.name}</span>`;
}
function previewFor(card, gateIdx) {
  const gate = S.gates[gateIdx];
  const add = strengthOf(card, gate);
  const waterAfter = gate.water + dropsOf(card);
  const youAfter = gate.you + add;
  let release = "";
  if (waterAfter >= GATE_FULL) {
    if (youAfter > gate.foe) release = `<span class="pv-release pv-good">RELEASE — you take +2 light</span>`;
    else if (youAfter < gate.foe) release = `<span class="pv-release pv-bad">RELEASE — the Keeper takes +2 light!</span>`;
    else release = `<span class="pv-release pv-tie">RELEASE — tied, +1 light each</span>`;
  }
  const matchNote = card.suit === gate.suit ? ` (${card.value} + 2 suit match)` : "";
  return `Your strength <b>${gate.you} → ${youAfter}</b>${matchNote}<br>Water <b>${gate.water} → ${Math.min(waterAfter, GATE_FULL)}</b> of ${GATE_FULL}${release}`;
}

function render() {
  // scores + pips
  for (const who of ["you", "foe"]) {
    $("score-" + who).textContent = S.light[who];
    const pips = $("pips-" + who);
    pips.innerHTML = "";
    for (let i = 0; i < TARGET_LIGHT; i++) {
      pips.appendChild(el("span", "pip" + (i < S.light[who] ? " lit-" + who : "")));
    }
  }
  const banner = $("turn-banner");
  if (S.over) banner.textContent = "The duel is settled";
  else if (!S.started) banner.textContent = "Dusk is falling…";
  else if (S.turn === "you") banner.textContent = "Your move";
  else banner.textContent = "The Keeper ponders…";
  banner.classList.toggle("foe-turn", S.turn === "foe" && !S.over);

  // log
  const log = $("log");
  log.innerHTML = "";
  for (const line of S.log.slice(-7)) log.appendChild(el("div", "log-line " + line.cls, line.html));

  // foe hand (backs) + deck counts
  const foeHand = $("foe-hand");
  foeHand.innerHTML = "";
  S.hands.foe.forEach(() => foeHand.appendChild(el("div", "card-back")));
  $("foe-deck").textContent = `· ${S.decks.foe.length} in deck`;
  $("you-deck").textContent = `· ${S.decks.you.length} in deck`;

  // gates
  const gatesEl = $("gates");
  gatesEl.innerHTML = "";
  const selCard = S.selected >= 0 ? S.hands.you[S.selected] : null;
  S.gates.forEach((gate, gi) => {
    const suit = suitOf(gate.suit);
    const wrap = el("div", "gate-wrap");
    const foeS = el("div", "strength foe-s" + (gate.foe > gate.you ? " leading" : ""),
      `Keeper strength <b>${gate.foe}</b>`);
    const gateEl = el("div", "gate " + gate.suit);
    gateEl.tabIndex = 0;
    gateEl.setAttribute("role", "button");
    gateEl.setAttribute("aria-label", `${suit.name} gate, water ${gate.water} of ${GATE_FULL}, your strength ${gate.you}, Keeper strength ${gate.foe}`);
    if (selCard && S.aimed === gi && S.turn === "you" && !S.over) {
      gateEl.classList.add("aimed");
      const waterAfter = gate.water + dropsOf(selCard);
      if (waterAfter >= GATE_FULL && gate.you + strengthOf(selCard, gate) < gate.foe) gateEl.classList.add("warn");
    }
    const panes = el("div", "panes");
    for (let p = 0; p < GATE_FULL; p++) panes.appendChild(el("div", "pane" + (p < gate.water ? " lit" : "")));
    gateEl.appendChild(panes);
    gateEl.appendChild(el("div", "mullion"));
    gateEl.appendChild(el("div", "rose", suit.glyph));
    gateEl.appendChild(el("div", "water-tag", `water <b>${gate.water} / ${GATE_FULL}</b>`));
    if (selCard) gateEl.appendChild(el("div", "preview", previewFor(selCard, gi)));
    gateEl.addEventListener("mouseenter", () => {
      // Guard on change: render() rebuilds the gates, and the fresh element under
      // the cursor would fire mouseenter again and loop forever, eating clicks.
      if (S.turn === "you" && !S.busy && S.aimed !== gi) { S.aimed = gi; render(); }
    });
    gateEl.addEventListener("focus", () => { if (S.turn === "you" && !S.busy && S.aimed !== gi) { S.aimed = gi; render(); } });
    gateEl.addEventListener("click", () => playSelected(gi));
    const ghost = selCard && S.aimed === gi && S.turn === "you"
      ? ` <span class="ghost">→ ${gate.you + strengthOf(selCard, gate)}</span>` : "";
    const youS = el("div", "strength you-s" + (gate.you > gate.foe ? " leading" : ""),
      `Your strength <b>${gate.you}</b>${ghost}`);
    wrap.appendChild(foeS);
    wrap.appendChild(gateEl);
    wrap.appendChild(el("div", "gate-name " + gate.suit, `${suit.glyph} ${suit.name} gate`));
    wrap.appendChild(youS);
    gatesEl.appendChild(wrap);
  });

  // your hand
  const hand = $("your-hand");
  hand.innerHTML = "";
  S.hands.you.forEach((card, ci) => {
    const btn = el("button", "card " + card.suit + (ci === S.selected ? " selected" : ""),
      cardHtml(card, S.gates[S.aimed].suit));
    btn.type = "button";
    btn.setAttribute("aria-label", `${card.value} of ${suitOf(card.suit).name}, raises water ${dropsOf(card)}`);
    btn.addEventListener("click", () => selectCard(ci));
    hand.appendChild(btn);
  });

  // hint
  const hint = $("hint");
  if (S.over) hint.textContent = "";
  else if (S.turn === "foe") hint.textContent = "The Keeper is choosing a card…";
  else if (!selCard) hint.textContent = S.plays === 0
    ? "Pick a card to see what it adds."
    : "Pick a card, then a gate. Matching the suit adds +2 strength.";
  else {
    const gate = S.gates[S.aimed];
    const waterAfter = gate.water + dropsOf(selCard);
    if (waterAfter >= GATE_FULL && gate.you + strengthOf(selCard, gate) < gate.foe)
      hint.innerHTML = `<span class="warn-text">Careful — that opens the ${suitOf(gate.suit).name} gate for the Keeper.</span>`;
    else if (waterAfter >= GATE_FULL)
      hint.textContent = `That releases the ${suitOf(gate.suit).name} gate. Press Enter or click it to play.`;
    else hint.textContent = `Aiming at the ${suitOf(gate.suit).name} gate — click it, or press Enter, to play.`;
  }
}

function pushLog(cls, html) { S.log.push({ cls, html }); }
function popScore(who) {
  const n = $("score-" + who);
  n.classList.remove("pop"); void n.offsetWidth; n.classList.add("pop");
}
function flyMotes(gateIdx, who, count) {
  const gateEls = document.querySelectorAll(".gate");
  const stage = $("stage").getBoundingClientRect();
  const from = gateEls[gateIdx].getBoundingClientRect();
  const target = $(who === "you" ? "score-you-block" : "score-foe-block").getBoundingClientRect();
  const fx = $("fx");
  for (let i = 0; i < count; i++) {
    const mote = el("div", "mote" + (who === "foe" ? " foe-mote" : ""));
    const sx = from.left - stage.left + from.width / 2 + (rand() - 0.5) * 90;
    const sy = from.top - stage.top + 90 + (rand() - 0.5) * 60;
    mote.style.left = sx + "px"; mote.style.top = sy + "px";
    fx.appendChild(mote);
    const dx = target.left - stage.left + target.width / 2 - sx;
    const dy = target.top - stage.top + target.height / 2 - sy;
    mote.animate(
      [{ transform: "rotate(-45deg) translate(0,0)", opacity: 1 },
       { transform: `rotate(-45deg) translate(${dx * 0.55}px, ${dy - 70}px)`, opacity: 1, offset: 0.6 },
       { transform: `rotate(-45deg) translate(${dx}px, ${dy}px) scale(0.6)`, opacity: 0.15 }],
      { duration: 950, delay: i * 90, easing: "cubic-bezier(.3,.6,.3,1)", fill: "forwards" }
    ).onfinish = () => mote.remove();
  }
  const note = el("div", "float-note", who === "you" ? "+2 light" : "Keeper +2 light");
  note.style.left = (from.left - stage.left + from.width / 2) + "px";
  note.style.top = (from.top - stage.top + 120) + "px";
  fx.appendChild(note);
  note.animate(
    [{ transform: "translateX(-50%) translateY(0)", opacity: 0 },
     { transform: "translateX(-50%) translateY(-16px)", opacity: 1, offset: 0.25 },
     { transform: "translateX(-50%) translateY(-58px)", opacity: 0 }],
    { duration: 1500, easing: "ease-out", fill: "forwards" }
  ).onfinish = () => note.remove();
}

/* ---------- turn flow ---------- */
function selectCard(ci) {
  if (S.busy || S.over || S.turn !== "you" || !S.started) return;
  S.selected = S.selected === ci ? -1 : ci;
  sfx.pick();
  render();
}
function describePlay(who, card, gateIdx, released) {
  const gate = SUITS[gateIdx];
  const whoName = who === "you" ? "You" : "Keeper";
  pushLog(who, `${whoName} played ${miniCard(card)} on the ${gate.name} gate (+${strengthOf(card, { suit: gate.id })} strength, water +${dropsOf(card)}).`);
  if (released) {
    let text;
    if (released.you > released.foe) text = `${gate.name} gate releases ${released.you}–${released.foe}: you take 2 light.`;
    else if (released.foe > released.you) text = `${gate.name} gate releases ${released.you}–${released.foe}: the Keeper takes 2 light.`;
    else text = `${gate.name} gate releases tied ${released.you}–${released.foe}: 1 light each.`;
    pushLog("release", text);
    S.lastRelease = text;
  }
}
function afterPlay(who, released) {
  S.plays++;
  drawUp(who);
  render();
  if (released) {
    const gateEls = document.querySelectorAll(".gate");
    gateEls[released.gate].classList.add("releasing");
    sfx.release();
    if (released.you > released.foe) { flyMotes(released.gate, "you", 7); popScore("you"); }
    else if (released.foe > released.you) { flyMotes(released.gate, "foe", 7); popScore("foe"); }
    else { flyMotes(released.gate, "you", 4); flyMotes(released.gate, "foe", 4); popScore("you"); popScore("foe"); }
  }
  const someoneHome = S.light.you >= TARGET_LIGHT || S.light.foe >= TARGET_LIGHT;
  const cardsGone = S.hands.you.length === 0 && S.hands.foe.length === 0;
  if (someoneHome || cardsGone) {
    setTimeout(endGame, released ? 1250 : 500);
    return;
  }
  S.turn = who === "you" ? "foe" : "you";
  S.selected = -1;
  render();
  if (S.turn === "foe") setTimeout(aiTurn, released ? 1400 : 850);
  else S.busy = false;
}
function playSelected(gateIdx) {
  if (S.busy || S.over || S.turn !== "you" || !S.started) return;
  if (S.selected < 0) { $("hint").textContent = "Pick a card first — then choose its gate."; return; }
  S.busy = true;
  const card = S.hands.you.splice(S.selected, 1)[0];
  S.selected = -1;
  sfx.play(card.suit);
  const released = applyPlay(S, "you", card, gateIdx);
  describePlay("you", card, gateIdx, released);
  afterPlay("you", released);
}
function aiTurn() {
  if (S.over) return;
  const move = chooseAiMove();
  if (!move) { endGame(); return; }
  const card = S.hands.foe.splice(move.ci, 1)[0];
  sfx.play(card.suit);
  $("foe-played").innerHTML = `The Keeper plays ${miniCard(card)} on the <b>${SUITS[move.gi].name} gate</b>.`;
  const released = applyPlay(S, "foe", card, move.gi);
  describePlay("foe", card, move.gi, released);
  afterPlay("foe", released);
  setTimeout(() => { if (!S.over) $("foe-played").innerHTML = ""; }, 2600);
}
function endGame() {
  if (S.over) return;
  S.over = true; S.busy = false; S.selected = -1;
  const winner = decideWinner(S);
  render();
  const youWon = winner === "you";
  $("end-kicker").textContent = youWon ? "THE WATER GLOWS GOLD FOR YOU" : "THE KEEPER KEEPS THE EVENING";
  $("end-title").textContent = youWon ? "You hold the weir" : "The Keeper holds the weir";
  $("end-score").innerHTML = `<span class="you-n">${S.light.you}</span> — <span class="foe-n">${S.light.foe}</span>`;
  let caption = S.lastRelease || "The last cards settle on still water.";
  if (S.light.you === S.light.foe) {
    const sy = standingStrength(S, "you"), sf = standingStrength(S, "foe");
    caption += sy !== sf
      ? ` Level on light, the standing strength decides it, ${sy} to ${sf}.`
      : " Level on light and standing strength — the tiebreak token ◆ settles it for the second player.";
  }
  $("end-caption").textContent = caption;
  $("end-screen").classList.remove("hidden");
  if (youWon) sfx.win(); else sfx.loss();
}
function newGame() {
  S = freshState();
  S.started = true;
  drawUp("you"); drawUp("foe");
  $("foe-played").innerHTML = "";
  $("end-screen").classList.add("hidden");
  $("title-screen").classList.add("hidden");
  render();
}

/* ---------- deterministic showcase states for screenshots ---------- */
function showcase(kind) {
  S = freshState();
  S.started = true;
  const C = (suit, value) => ({ suit, value });
  if (kind === "play") {
    S.hands.you = [C("bell", 5), C("reed", 3), C("star", 6), C("reed", 1)];
    S.hands.foe = [C("star", 2), C("bell", 4), C("reed", 5), C("star", 3)];
    S.decks.you = S.decks.you.slice(0, 9);
    S.decks.foe = S.decks.foe.slice(0, 9);
    S.gates = [
      { suit: "reed", water: 3, you: 7, foe: 4 },
      { suit: "bell", water: 4, you: 5, foe: 8 },
      { suit: "star", water: 2, you: 3, foe: 6 },
    ];
    S.light = { you: 3, foe: 2 };
    S.plays = 9;
    S.selected = 0; S.aimed = 1;
    pushLog("you", `You played ${miniCard(C("reed", 5))} on the Reed gate (+7 strength, water +2).`);
    pushLog("foe", `Keeper played ${miniCard(C("bell", 6))} on the Bell gate (+8 strength, water +2).`);
    pushLog("release", "Star gate releases 6–4: you take 2 light.");
    $("title-screen").classList.add("hidden");
    render();
  } else if (kind === "win" || kind === "loss") {
    const win = kind === "win";
    S.hands.you = [C("reed", 2), C("star", 4)];
    S.hands.foe = [C("bell", 3), C("reed", 6), C("star", 1)];
    S.decks.you = []; S.decks.foe = S.decks.foe.slice(0, 3);
    S.gates = [
      { suit: "reed", water: 2, you: 4, foe: 0 },
      { suit: "bell", water: 0, you: 0, foe: 0 },
      { suit: "star", water: 4, you: 2, foe: 7 },
    ];
    S.light = win ? { you: 7, foe: 4 } : { you: 4, foe: 7 };
    S.lastRelease = win
      ? "Bell gate releases 9–5: you take 2 light and reach seven."
      : "Bell gate releases 5–9: the Keeper takes 2 light and reaches seven.";
    $("title-screen").classList.add("hidden");
    render();
    endGame();
  } else {
    drawUp("you"); drawUp("foe");
    render();
  }
}

/* ---------- wiring ---------- */
function fitStage() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  $("stage").style.transform = `scale(${scale})`;
}
window.addEventListener("resize", fitStage);

document.addEventListener("keydown", (e) => {
  if (!$("help-screen").classList.contains("hidden")) {
    if (e.key === "Escape" || e.key === "Enter") $("help-screen").classList.add("hidden");
    return;
  }
  if (!$("title-screen").classList.contains("hidden")) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); newGame(); }
    return;
  }
  if (S.over) {
    if (e.key === "Enter") newGame();
    return;
  }
  if (e.key >= "1" && e.key <= "4") {
    const ci = parseInt(e.key, 10) - 1;
    if (ci < S.hands.you.length) selectCard(ci);
  } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    S.aimed = (S.aimed + (e.key === "ArrowRight" ? 1 : 2)) % 3;
    render();
  } else if (e.key === "Enter") {
    if (S.selected >= 0) playSelected(S.aimed);
  } else if (e.key === "Escape") {
    S.selected = -1; render();
  }
});

$("btn-play").addEventListener("click", newGame);
$("btn-again").addEventListener("click", newGame);
$("btn-restart").addEventListener("click", newGame);
$("btn-help").addEventListener("click", () => $("help-screen").classList.remove("hidden"));
$("btn-help-close").addEventListener("click", () => $("help-screen").classList.add("hidden"));
$("btn-mute").addEventListener("click", () => {
  muted = !muted;
  $("btn-mute").textContent = muted ? "Sound off" : "Sound on";
  $("btn-mute").setAttribute("aria-pressed", String(muted));
});

/* title arches get their panes */
document.querySelectorAll(".t-panes").forEach((p) => {
  for (let i = 0; i < 6; i++) p.appendChild(document.createElement("i"));
});

fitStage();
const shot = params.get("shot");
if (shot === "play" || shot === "win" || shot === "loss") showcase(shot);
else showcase("title");
