const RANK_LABEL = {
  11: "J",
  12: "Q",
  13: "K",
  14: "A",
  15: "2",
  16: "小王",
  17: "大王",
};

const TYPE_ORDER = {
  single: 1,
  pair: 2,
  triple: 3,
  triple1: 4,
  straight: 5,
  bomb: 6,
  rocket: 7,
};

const AI_THINK_MIN_MS = 3000;
const AI_THINK_MAX_MS = 10000;
const THEMES = [
  { key: "default", label: "默认" },
  { key: "sunset", label: "夕阳" },
  { key: "forest", label: "森林" },
  { key: "neon", label: "霓虹" },
];

const state = {
  players: [[], [], []],
  bottom: [],
  landlord: -1,
  currentTurn: 0,
  phase: "idle",
  bids: [null, null, null],
  bidStarter: 0,
  highestBid: 0,
  highestBidder: -1,
  selected: new Set(),
  lastPlay: null,
  roundPlays: [null, null, null],
  thinking: [false, false, false],
  myHandRenderKey: "",
  roundPlaysRenderKey: "",
  passCount: 0,
  winner: -1,
  bgmEnabled: true,
  sfxEnabled: true,
  themeIndex: 0,
};

const $ = (id) => document.getElementById(id);

const ui = {
  myCards: $("myCards"),
  leftCards: $("leftCards"),
  rightCards: $("rightCards"),
  status: $("statusText"),
  mePlayArea: $("mePlayArea"),
  leftPlayArea: $("leftPlayArea"),
  rightPlayArea: $("rightPlayArea"),
  meThinking: $("meThinking"),
  leftThinking: $("leftThinking"),
  rightThinking: $("rightThinking"),
  bottomCards: $("bottomCards"),
  meCount: $("meCount"),
  leftCount: $("leftCount"),
  rightCount: $("rightCount"),
  meTag: $("meTag"),
  leftTag: $("leftTag"),
  rightTag: $("rightTag"),
  playBtn: $("playBtn"),
  passBtn: $("passBtn"),
  hintBtn: $("hintBtn"),
  restartBtn: $("restartBtn"),
  themeBtn: $("themeBtn"),
  musicBtn: $("musicBtn"),
  sfxBtn: $("sfxBtn"),
  biddingControls: $("biddingControls"),
  actionControls: $("actionControls"),
};

const audio = {
  ctx: null,
  started: false,
  bgmTimer: null,
  beatIndex: 0,
};

function ensureAudio() {
  if (!audio.ctx) {
    audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audio.ctx.state === "suspended") {
    audio.ctx.resume();
  }
  if (!audio.started) {
    audio.started = true;
    startBgm();
  }
}

function randomThinkDelay() {
  return Math.floor(Math.random() * (AI_THINK_MAX_MS - AI_THINK_MIN_MS + 1)) + AI_THINK_MIN_MS;
}

function seatName(seat) {
  if (seat === 0) return "你";
  return seat === 1 ? "小蓝" : "小红";
}

function applyTheme() {
  const body = document.body;
  THEMES.forEach((t) => body.classList.remove(`theme-${t.key}`));
  const cur = THEMES[state.themeIndex];
  if (cur.key !== "default") {
    body.classList.add(`theme-${cur.key}`);
  }
  if (ui.themeBtn) {
    ui.themeBtn.textContent = `主题: ${cur.label}`;
  }
}

function syncAudioContextPower() {
  if (!audio.ctx) return;
  const anyEnabled = state.bgmEnabled || state.sfxEnabled;
  if (anyEnabled && audio.ctx.state === "suspended") {
    audio.ctx.resume();
  } else if (!anyEnabled && audio.ctx.state === "running") {
    audio.ctx.suspend();
  }
}

function setThinking(seat, active) {
  state.thinking[seat] = active;
  const nodes = [ui.meThinking, ui.leftThinking, ui.rightThinking];
  const node = nodes[seat];
  if (node) node.classList.toggle("active", active);
}

function clearThinking() {
  for (let i = 0; i < 3; i += 1) {
    setThinking(i, false);
  }
}

function adjustMyCardOverlap() {
  const cards = ui.myCards.querySelectorAll(".card");
  if (!cards.length) {
    ui.myCards.style.removeProperty("--my-overlap");
    return;
  }
  if (cards.length === 1) {
    ui.myCards.style.setProperty("--my-overlap", "0px");
    return;
  }
  const cardWidth = cards[0].offsetWidth || 60;
  const available = Math.max(120, ui.myCards.clientWidth - 8);
  const isMobile = window.matchMedia("(max-width: 900px)").matches;
  let step = (available - cardWidth) / (cards.length - 1);
  const minStep = isMobile ? Math.max(2, Math.floor(cardWidth * 0.08)) : Math.max(10, Math.floor(cardWidth * 0.2));
  const maxStep = isMobile ? Math.floor(cardWidth * 0.45) : cardWidth;
  step = Math.max(minStep, Math.min(maxStep, step));
  const overlap = Math.round(step - cardWidth);
  ui.myCards.style.setProperty("--my-overlap", `${overlap}px`);
}

function playTone(freq, duration = 0.12, type = "sine", volume = 0.04, when = 0, channel = "sfx") {
  if (!freq) return;
  if (channel === "bgm" && !state.bgmEnabled) return;
  if (channel === "sfx" && !state.sfxEnabled) return;
  ensureAudio();
  const now = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audio.ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

function playNoiseBurst(duration = 0.16, volume = 0.04, when = 0) {
  if (!state.sfxEnabled) return;
  ensureAudio();
  const now = audio.ctx.currentTime + when;
  const sampleRate = audio.ctx.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const noiseBuffer = audio.ctx.createBuffer(1, frameCount, sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < frameCount; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
  }
  const source = audio.ctx.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(220, now);
  filter.Q.value = 0.8;
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.ctx.destination);
  source.start(now);
  source.stop(now + duration);
}

function startBgm() {
  if (audio.bgmTimer) clearInterval(audio.bgmTimer);
  audio.beatIndex = 0;
  const note = (semi, octave = 4) => 261.63 * (2 ** ((semi + (octave - 4) * 12) / 12));
  const melody = [
    [0, 0.14], [2, 0.14], [4, 0.16], [7, 0.18],
    [9, 0.14], [7, 0.14], [4, 0.16], [2, 0.18],
    [0, 0.14], [2, 0.14], [4, 0.16], [7, 0.18],
    [4, 0.14], [2, 0.14], [0, 0.16], [null, 0],
  ];
  const bass = [-12, -12, -8, -8, -10, -10, -12, -12];
  const chord3 = [0, 4, 7, 7, 5, 2, 0, -3];
  audio.bgmTimer = setInterval(() => {
    if (!state.bgmEnabled || !audio.ctx || audio.ctx.state !== "running") return;
    const beat = audio.beatIndex;
    const m = melody[beat % melody.length];
    const b = bass[beat % bass.length];
    const c = chord3[Math.floor(beat / 2) % chord3.length];

    if (m[0] !== null) {
      playTone(note(m[0], 4), m[1], "triangle", 0.012, 0, "bgm");
      playTone(note(m[0] + 12, 5), 0.06, "sine", 0.003, 0.03, "bgm");
    }
    if (beat % 2 === 0) {
      playTone(note(b, 2), 0.12, "sine", 0.011, 0, "bgm");
      playTone(note(c, 3), 0.08, "square", 0.004, 0.02, "bgm");
    } else {
      playTone(note(b + 7, 2), 0.06, "triangle", 0.004, 0.01, "bgm");
    }
    audio.beatIndex = (audio.beatIndex + 1) % 64;
  }, 260);
}

function sfx(name) {
  switch (name) {
    case "deal":
      [520, 620, 700].forEach((f, i) => playTone(f, 0.04, "square", 0.02, i * 0.02));
      break;
    case "select":
      playTone(780, 0.03, "sine", 0.025);
      break;
    case "hint":
      playTone(560, 0.05, "triangle", 0.026);
      playTone(680, 0.05, "triangle", 0.02, 0.05);
      break;
    case "btn":
      playTone(460, 0.04, "triangle", 0.018);
      break;
    case "error":
      playTone(220, 0.08, "sawtooth", 0.02);
      playTone(190, 0.07, "sawtooth", 0.015, 0.06);
      break;
    case "play":
      playTone(420, 0.09, "triangle", 0.05);
      playTone(620, 0.08, "square", 0.03, 0.06);
      break;
    case "bomb":
      playNoiseBurst(0.14, 0.055);
      playTone(96, 0.22, "sawtooth", 0.05, 0.01);
      playTone(68, 0.26, "square", 0.04, 0.05);
      playTone(44, 0.3, "triangle", 0.03, 0.1);
      playNoiseBurst(0.1, 0.028, 0.12);
      break;
    case "rocket":
      [700, 860, 1020, 1220].forEach((f, i) => playTone(f, 0.08, "square", 0.03, i * 0.05));
      break;
    case "pass":
      playTone(220, 0.12, "sawtooth", 0.02);
      break;
    case "newRound":
      playTone(480, 0.08, "triangle", 0.02);
      playTone(560, 0.08, "triangle", 0.017, 0.08);
      break;
    case "bid":
      playTone(660, 0.08, "triangle", 0.04);
      playTone(780, 0.06, "triangle", 0.03, 0.08);
      break;
    case "landlord":
      playTone(392, 0.12, "triangle", 0.03);
      playTone(523, 0.12, "triangle", 0.028, 0.1);
      playTone(659, 0.15, "triangle", 0.03, 0.2);
      break;
    case "win":
      [523, 659, 784, 1046].forEach((f, i) => playTone(f, 0.2, "triangle", 0.04, i * 0.12));
      break;
    case "lose":
      [392, 330, 262, 196].forEach((f, i) => playTone(f, 0.22, "sawtooth", 0.03, i * 0.13));
      break;
    default:
      break;
  }
}

function rankToText(rank) {
  return RANK_LABEL[rank] || String(rank);
}

function cardText(card) {
  if (card.rank >= 16) return rankToText(card.rank);
  return `${card.suit}${rankToText(card.rank)}`;
}

function createCardElement(card, extraClass = "") {
  const el = document.createElement("div");
  const jokerClass = card.rank >= 16 ? `joker ${card.rank === 17 ? "big-joker" : "small-joker"}` : "";
  el.className = `card ${cardIsRed(card) ? "red" : ""} ${jokerClass} ${extraClass}`.trim();

  const isJoker = card.rank >= 16;
  const cornerRank = isJoker ? "" : rankToText(card.rank);
  const cornerSuit = isJoker ? "" : card.suit;

  const top = document.createElement("div");
  top.className = "card-corner top";
  top.innerHTML = `<span class="rank">${cornerRank}</span>${cornerSuit ? `<span class="suit">${cornerSuit}</span>` : ""}`;

  const center = document.createElement("div");
  center.className = "card-center";
  center.textContent = isJoker ? "王" : card.suit;

  const bottom = document.createElement("div");
  bottom.className = "card-corner bottom";
  bottom.innerHTML = `<span class="rank">${cornerRank}</span>${cornerSuit ? `<span class="suit">${cornerSuit}</span>` : ""}`;

  el.appendChild(top);
  el.appendChild(center);
  el.appendChild(bottom);
  if (isJoker) {
    const side = document.createElement("div");
    side.className = "joker-side";
    side.textContent = "JOKER";
    el.appendChild(side);
  }
  return el;
}

function cardIsRed(card) {
  return card.suit === "♥" || card.suit === "♦" || card.rank === 17;
}

function createDeck() {
  const suits = ["♠", "♥", "♣", "♦"];
  const deck = [];
  let id = 1;
  for (let rank = 3; rank <= 15; rank += 1) {
    for (const suit of suits) {
      deck.push({ id: id++, rank, suit });
    }
  }
  deck.push({ id: id++, rank: 16, suit: "" });
  deck.push({ id: id++, rank: 17, suit: "" });
  return deck;
}

function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
}

function sortHand(hand) {
  hand.sort((a, b) => (b.rank - a.rank) || a.id - b.id);
}

function startGame() {
  state.phase = "bidding";
  state.landlord = -1;
  state.winner = -1;
  state.selected.clear();
  state.lastPlay = null;
  state.roundPlays = [null, null, null];
  state.thinking = [false, false, false];
  state.myHandRenderKey = "";
  state.roundPlaysRenderKey = "";
  state.passCount = 0;
  state.bids = [null, null, null];
  state.highestBid = 0;
  state.highestBidder = -1;

  const deck = createDeck();
  shuffle(deck);
  state.players = [[], [], []];
  for (let i = 0; i < 51; i += 1) {
    state.players[i % 3].push(deck[i]);
  }
  state.bottom = deck.slice(51);

  state.players.forEach(sortHand);
  sortHand(state.bottom);

  state.bidStarter = Math.floor(Math.random() * 3);
  state.currentTurn = state.bidStarter;

  setStatus("叫分开始！");
  clearThinking();
  sfx("deal");
  render();
  runBiddingTurn();
}

function setStatus(text) {
  ui.status.textContent = text;
}

function renderMiniHand(container, count) {
  container.innerHTML = "";
  container.dataset.count = String(count);
  container.setAttribute("aria-label", `剩余手牌 ${count} 张`);
  const limit = Math.min(count, 14);
  for (let i = 0; i < limit; i += 1) {
    const d = document.createElement("div");
    d.className = "small-card";
    container.appendChild(d);
  }
}

function renderMyHand() {
  const hand = state.players[0];
  const handKey = hand.map((c) => c.id).join("-");
  const selectedKey = [...state.selected].sort((a, b) => a - b).join("-");
  const renderKey = `${handKey}|${selectedKey}`;
  if (renderKey === state.myHandRenderKey) return;
  state.myHandRenderKey = renderKey;

  ui.myCards.innerHTML = "";
  hand.forEach((card) => {
    const el = createCardElement(card, state.selected.has(card.id) ? "selected" : "");
    el.addEventListener("click", () => {
      if (!(state.phase === "playing" && state.currentTurn === 0)) return;
      if (state.selected.has(card.id)) {
        state.selected.delete(card.id);
        el.classList.remove("selected");
      } else {
        state.selected.add(card.id);
        el.classList.add("selected");
      }
      sfx("select");
    });
    ui.myCards.appendChild(el);
  });
  adjustMyCardOverlap();
}

function updateTags() {
  if (state.landlord < 0) {
    ui.meTag.textContent = "";
    ui.leftTag.textContent = "";
    ui.rightTag.textContent = "";
    return;
  }
  ui.meTag.textContent = state.landlord === 0 ? "地主" : "农民";
  ui.leftTag.textContent = state.landlord === 1 ? "地主" : "农民";
  ui.rightTag.textContent = state.landlord === 2 ? "地主" : "农民";
}

function renderSeatPlays() {
  const key = state.roundPlays.map((play) => {
    if (!play) return "x";
    return play.cards.map((c) => c.id).join("-");
  }).join("|");
  if (key === state.roundPlaysRenderKey) return;
  state.roundPlaysRenderKey = key;

  const areas = [ui.mePlayArea, ui.leftPlayArea, ui.rightPlayArea];
  areas.forEach((area) => {
    area.innerHTML = "";
  });
  state.roundPlays.forEach((play, seat) => {
    if (!play) return;
    const area = areas[seat];
    play.cards.forEach((c) => {
      const d = createCardElement(c, "played");
      area.appendChild(d);
    });
  });
}

function renderBottomCards(show) {
  ui.bottomCards.innerHTML = "";
  state.bottom.forEach((card) => {
    if (!show) {
      const d = document.createElement("div");
      d.className = "card back";
      d.textContent = "";
      ui.bottomCards.appendChild(d);
    } else {
      ui.bottomCards.appendChild(createCardElement(card));
    }
  });
}

function render() {
  renderMyHand();
  renderMiniHand(ui.leftCards, state.players[1].length);
  renderMiniHand(ui.rightCards, state.players[2].length);

  ui.meCount.textContent = `${state.players[0].length}张`;
  ui.leftCount.textContent = `${state.players[1].length}张`;
  ui.rightCount.textContent = `${state.players[2].length}张`;

  updateTags();
  renderSeatPlays();
  renderBottomCards(state.phase !== "bidding");

  ui.biddingControls.style.display = (state.phase === "bidding" && state.currentTurn === 0) ? "flex" : "none";
  const myTurnPlaying = state.phase === "playing" && state.currentTurn === 0;
  ui.actionControls.style.display = myTurnPlaying ? "flex" : "none";

  const canPass = state.lastPlay && state.lastPlay.player !== 0;
  ui.passBtn.disabled = !canPass;
}

function handScore(hand) {
  const counter = countByRank(hand);
  let score = 0;
  for (const [rkStr, cnt] of counter.entries()) {
    const rk = Number(rkStr);
    score += rk;
    if (rk >= 15) score += 2;
    if (cnt >= 2) score += 2;
    if (cnt >= 3) score += 3;
    if (cnt === 4) score += 8;
  }
  if (counter.has(16) && counter.has(17)) score += 10;
  return score;
}

function runBiddingTurn() {
  render();
  if (state.phase !== "bidding") return;
  clearThinking();

  if (state.currentTurn === 0) {
    setStatus(`轮到你叫分，当前最高 ${state.highestBid} 分`);
    return;
  }

  const seat = state.currentTurn;
  setStatus(`${seatName(seat)} 思考叫分中...`);
  setThinking(seat, true);
  const thinkMs = randomThinkDelay();

  setTimeout(() => {
    if (state.phase !== "bidding" || state.currentTurn !== seat) {
      setThinking(seat, false);
      return;
    }
    const score = handScore(state.players[seat]);
    let bid = 0;
    if (score > 160) bid = 3;
    else if (score > 146) bid = 2;
    else if (score > 132) bid = 1;
    bid = Math.max(0, Math.min(3, bid));
    if (bid <= state.highestBid) bid = 0;
    setThinking(seat, false);
    doBid(seat, bid);
  }, thinkMs);
}

function doBid(seat, bid) {
  setThinking(seat, false);
  state.bids[seat] = bid;
  if (bid > state.highestBid) {
    state.highestBid = bid;
    state.highestBidder = seat;
  }
  if (bid > 0) sfx("bid");
  else sfx("pass");

  setStatus(`${seatName(seat)} 叫 ${bid} 分`);

  if (seat === 0 && bid === 3) {
    state.highestBid = 3;
    state.highestBidder = 0;
    finishBidding();
    return;
  }

  state.currentTurn = (seat + 1) % 3;

  const bidCount = state.bids.reduce((n, v) => n + (v === null ? 0 : 1), 0);
  if (bidCount >= 3) {
    finishBidding();
  } else {
    runBiddingTurn();
  }
}

function finishBidding() {
  clearThinking();
  if (state.highestBidder < 0 || state.highestBid === 0) {
    setStatus("无人叫分，重新发牌...");
    setTimeout(startGame, 1100);
    return;
  }

  state.landlord = state.highestBidder;
  state.players[state.landlord].push(...state.bottom);
  sortHand(state.players[state.landlord]);
  state.phase = "playing";
  state.currentTurn = state.landlord;
  setStatus(`${seatName(state.landlord)} 是地主，开始出牌`);
  sfx("landlord");
  render();

  if (state.currentTurn !== 0) {
    setTimeout(aiTurn, 850);
  }
}

function countByRank(cards) {
  const m = new Map();
  cards.forEach((c) => m.set(c.rank, (m.get(c.rank) || 0) + 1));
  return m;
}

function classify(cards) {
  if (!cards || cards.length === 0) return null;
  const sorted = [...cards].sort((a, b) => a.rank - b.rank);
  const len = sorted.length;
  const ranks = sorted.map((c) => c.rank);
  const counter = countByRank(sorted);
  const unique = [...counter.keys()].sort((a, b) => a - b);

  if (len === 2 && ranks.includes(16) && ranks.includes(17)) {
    return { type: "rocket", power: 100, length: 2 };
  }

  if (len === 1) return { type: "single", power: ranks[0], length: 1 };

  if (len === 2 && unique.length === 1) return { type: "pair", power: ranks[0], length: 2 };

  if (len === 3 && unique.length === 1) return { type: "triple", power: ranks[0], length: 3 };

  if (len === 4) {
    for (const [rk, cnt] of counter.entries()) {
      if (cnt === 4) return { type: "bomb", power: rk, length: 4 };
      if (cnt === 3) return { type: "triple1", power: rk, length: 4 };
    }
  }

  if (len >= 5) {
    const max = Math.max(...ranks);
    if (max <= 14 && unique.length === len) {
      let ok = true;
      for (let i = 1; i < unique.length; i += 1) {
        if (unique[i] !== unique[i - 1] + 1) {
          ok = false;
          break;
        }
      }
      if (ok) return { type: "straight", power: unique[unique.length - 1], length: len };
    }
  }

  return null;
}

function canBeat(play, last) {
  if (!last) return true;
  if (play.type === "rocket") return true;
  if (last.type === "rocket") return false;
  if (play.type === "bomb" && last.type !== "bomb") return true;
  if (play.type !== last.type) return false;
  if (play.type === "straight" && play.length !== last.length) return false;
  return play.power > last.power;
}

function pickCardsByRank(hand, rank, count) {
  const arr = [];
  for (const c of hand) {
    if (c.rank === rank) {
      arr.push(c);
      if (arr.length === count) break;
    }
  }
  return arr;
}

function getAllPlays(hand) {
  const plays = [];
  const counter = countByRank(hand);
  const ranks = [...counter.keys()].sort((a, b) => a - b);

  hand.forEach((c) => plays.push({ cards: [c], type: { type: "single", power: c.rank, length: 1 } }));

  ranks.forEach((r) => {
    const cnt = counter.get(r);
    if (cnt >= 2) plays.push({ cards: pickCardsByRank(hand, r, 2), type: { type: "pair", power: r, length: 2 } });
    if (cnt >= 3) plays.push({ cards: pickCardsByRank(hand, r, 3), type: { type: "triple", power: r, length: 3 } });
    if (cnt === 4) plays.push({ cards: pickCardsByRank(hand, r, 4), type: { type: "bomb", power: r, length: 4 } });
  });

  ranks.forEach((r) => {
    if (counter.get(r) >= 3) {
      const triple = pickCardsByRank(hand, r, 3);
      const others = hand.filter((c) => c.rank !== r);
      others.forEach((o) => {
        plays.push({ cards: [...triple, o], type: { type: "triple1", power: r, length: 4 } });
      });
    }
  });

  const seqRanks = ranks.filter((r) => r <= 14);
  for (let i = 0; i < seqRanks.length; i += 1) {
    let j = i;
    while (j + 1 < seqRanks.length && seqRanks[j + 1] === seqRanks[j] + 1) j += 1;
    if (j - i + 1 >= 5) {
      for (let len = 5; len <= (j - i + 1); len += 1) {
        for (let st = i; st + len - 1 <= j; st += 1) {
          const pickRanks = seqRanks.slice(st, st + len);
          const cards = pickRanks.map((r) => hand.find((c) => c.rank === r));
          plays.push({ cards, type: { type: "straight", power: pickRanks[pickRanks.length - 1], length: len } });
        }
      }
    }
  }

  if (counter.has(16) && counter.has(17)) {
    const small = hand.find((c) => c.rank === 16);
    const big = hand.find((c) => c.rank === 17);
    plays.push({ cards: [small, big], type: { type: "rocket", power: 100, length: 2 } });
  }

  const uniq = new Map();
  plays.forEach((p) => {
    const key = `${p.type.type}_${p.type.power}_${p.type.length}_${p.cards.map((c) => c.id).sort((a, b) => a - b).join("-")}`;
    uniq.set(key, p);
  });

  return [...uniq.values()];
}

function playWeight(p) {
  const base = TYPE_ORDER[p.type.type] * 100 + p.type.power;
  return base + p.type.length * 0.01;
}

function choosePlay(hand, last) {
  const all = getAllPlays(hand);
  let legal = all;
  if (last) {
    legal = all.filter((p) => canBeat(p.type, last.type));
  }
  if (legal.length === 0) return null;

  legal.sort((a, b) => playWeight(a) - playWeight(b));

  if (!last) {
    const normal = legal.filter((p) => p.type.type !== "bomb" && p.type.type !== "rocket");
    if (normal.length) return normal[0];
  }

  const nonBomb = legal.find((p) => p.type.type !== "bomb" && p.type.type !== "rocket");
  return nonBomb || legal[0];
}

function removeCards(hand, cards) {
  const ids = new Set(cards.map((c) => c.id));
  for (let i = hand.length - 1; i >= 0; i -= 1) {
    if (ids.has(hand[i].id)) hand.splice(i, 1);
  }
}

function applyPlay(seat, cards, typeObj) {
  removeCards(state.players[seat], cards);
  state.lastPlay = { player: seat, cards: [...cards], type: typeObj };
  state.roundPlays = [null, null, null];
  state.roundPlays[seat] = { cards: [...cards], type: typeObj };
  state.passCount = 0;
  state.selected.clear();
  sortHand(state.players[seat]);

  const who = seatName(seat);
  setStatus(`${who} 出了 ${typeLabel(typeObj)}`);
  if (typeObj.type === "rocket") sfx("rocket");
  else if (typeObj.type === "bomb") sfx("bomb");
  else sfx("play");

  if (state.players[seat].length === 0) {
    state.phase = "over";
    state.winner = seat;
    endGame();
    return;
  }

  state.currentTurn = (seat + 1) % 3;
  render();

  if (state.phase === "playing" && state.currentTurn !== 0) {
    setTimeout(aiTurn, 750);
  }
}

function typeLabel(t) {
  switch (t.type) {
    case "single": return "单张";
    case "pair": return "对子";
    case "triple": return "三张";
    case "triple1": return "三带一";
    case "straight": return `顺子(${t.length})`;
    case "bomb": return "炸弹";
    case "rocket": return "王炸";
    default: return "牌型";
  }
}

function doPass(seat) {
  state.passCount += 1;
  const who = seatName(seat);
  setStatus(`${who} 不要`);
  sfx("pass");

  state.currentTurn = (seat + 1) % 3;

  if (state.passCount >= 2 && state.lastPlay) {
    state.currentTurn = state.lastPlay.player;
    state.lastPlay = null;
    state.roundPlays = [null, null, null];
    state.passCount = 0;
    setStatus("两家不要，开启新一轮");
    sfx("newRound");
  }

  render();

  if (state.phase === "playing" && state.currentTurn !== 0) {
    setTimeout(aiTurn, 700);
  }
}

function aiTurn() {
  if (state.phase !== "playing") return;
  const seat = state.currentTurn;
  if (seat === 0) return;

  const hand = state.players[seat];
  const last = state.lastPlay && state.lastPlay.player !== seat ? state.lastPlay : null;
  const thinkMs = randomThinkDelay();

  setStatus(`${seatName(seat)} 思考中...`);
  setThinking(seat, true);
  setTimeout(() => {
    if (state.phase !== "playing" || state.currentTurn !== seat) {
      setThinking(seat, false);
      return;
    }
    const play = choosePlay(hand, last);
    setThinking(seat, false);
    if (!play) {
      doPass(seat);
    } else {
      applyPlay(seat, play.cards, play.type);
    }
  }, thinkMs);
}

function mySelectedCards() {
  const hand = state.players[0];
  const ids = state.selected;
  const cards = hand.filter((c) => ids.has(c.id));
  sortHand(cards);
  return cards;
}

function myPlay() {
  if (state.phase !== "playing" || state.currentTurn !== 0) return;
  const cards = mySelectedCards();
  if (!cards.length) {
    setStatus("请选择要出的牌");
    sfx("error");
    return;
  }
  const type = classify(cards);
  if (!type) {
    setStatus("当前选择不是合法牌型");
    sfx("error");
    return;
  }

  const last = state.lastPlay && state.lastPlay.player !== 0 ? state.lastPlay : null;
  if (last && !canBeat(type, last.type)) {
    setStatus(`你的牌压不过当前 ${typeLabel(last.type)}`);
    sfx("error");
    return;
  }

  applyPlay(0, cards, type);
}

function myPass() {
  if (state.phase !== "playing" || state.currentTurn !== 0) return;
  if (!state.lastPlay || state.lastPlay.player === 0) {
    setStatus("新一轮必须先出牌");
    sfx("error");
    return;
  }
  state.selected.clear();
  render();
  doPass(0);
}

function myHint() {
  if (state.phase !== "playing" || state.currentTurn !== 0) return;
  const hand = state.players[0];
  const last = state.lastPlay && state.lastPlay.player !== 0 ? state.lastPlay : null;
  const pick = choosePlay(hand, last);
  if (!pick) {
    setStatus("没有可压制的牌");
    sfx("error");
    return;
  }
  state.selected.clear();
  pick.cards.forEach((c) => state.selected.add(c.id));
  sfx("hint");
  renderMyHand();
}

function endGame() {
  render();
  const meLandlord = state.landlord === 0;
  const meWin = state.winner === 0;
  const text = meWin ? "你赢了！" : "你输了，再来一局！";
  setStatus(text);
  if (meWin) sfx("win");
  else sfx("lose");

  if (meLandlord && !meWin) setStatus("地主失败，农民获胜");
  if (!meLandlord && !meWin) setStatus("地主获胜");
  if (meLandlord && meWin) setStatus("地主大获全胜！");
  if (!meLandlord && meWin) setStatus("农民联手胜利！");
}

function setupEvents() {
  ui.restartBtn.addEventListener("click", () => {
    ensureAudio();
    startGame();
  });

  ui.themeBtn.addEventListener("click", () => {
    state.themeIndex = (state.themeIndex + 1) % THEMES.length;
    applyTheme();
    sfx("btn");
  });

  ui.playBtn.addEventListener("click", myPlay);
  ui.passBtn.addEventListener("click", myPass);
  ui.hintBtn.addEventListener("click", myHint);

  ui.musicBtn.addEventListener("click", () => {
    state.bgmEnabled = !state.bgmEnabled;
    ui.musicBtn.textContent = `音乐: ${state.bgmEnabled ? "开" : "关"}`;
    if (state.bgmEnabled) {
      ensureAudio();
    }
    syncAudioContextPower();
  });

  ui.sfxBtn.addEventListener("click", () => {
    state.sfxEnabled = !state.sfxEnabled;
    ui.sfxBtn.textContent = `音效: ${state.sfxEnabled ? "开" : "关"}`;
    if (state.sfxEnabled) {
      ensureAudio();
      sfx("btn");
    }
    syncAudioContextPower();
  });

  document.querySelectorAll("#biddingControls button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.phase !== "bidding" || state.currentTurn !== 0) return;
      ensureAudio();
      const bid = Number(btn.dataset.bid || 0);
      if (bid !== 0 && bid <= state.highestBid) {
        setStatus(`当前最高 ${state.highestBid} 分，请叫更高分或不叫`);
        return;
      }
      doBid(0, bid);
    });
  });

  ["click", "keydown", "touchstart"].forEach((ev) => {
    window.addEventListener(ev, ensureAudio, { once: true });
  });

  window.addEventListener("resize", () => {
    state.myHandRenderKey = "";
    renderMyHand();
  });
}

setupEvents();
applyTheme();
render();
