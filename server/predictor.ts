/**
 * BacSight Adaptive Prediction Engine v3 — 8-Signal AdaptiveWeights
 *
 * Eight statistical signals, each with a learnable weight:
 *   1. Streak        — consecutive same-side continuation / reversal
 *   2. Markov        — 1st-order within-shoe transition probabilities
 *   3. Frequency     — within-shoe frequency mean-reversion
 *   4. Chop          — alternating B-P-B-P pattern detection
 *   5. DragonTail    — very long streak reversal detection (5+)
 *   6. Momentum      — short-window (last 6) directional bias
 *   7. Markov3       — 3rd-order (triplet) transition probabilities
 *   8. ShoeProfile   — whole-shoe style: streaky vs choppy classifier
 *
 * After every closed shoe the learning module (learner.ts) scores each signal
 * against actual outcomes and nudges the weights via exponential moving average.
 */

export type BaccaratResult = "banker" | "player" | "tie";

export interface AdaptiveWeights {
  streak:      number;
  markov:      number;
  frequency:   number;
  chop:        number;
  dragonTail:  number;
  momentum:    number;
  markov3:     number;
  shoeProfile: number;
}

export const DEFAULT_WEIGHTS: AdaptiveWeights = {
  streak:      0.17,
  markov:      0.17,
  frequency:   0.10,
  chop:        0.17,
  dragonTail:  0.08,
  momentum:    0.11,
  markov3:     0.12,
  shoeProfile: 0.08,
};

export interface SignalContributions {
  streak:      number;
  markov:      number;
  frequency:   number;
  chop:        number;
  dragonTail:  number;
  momentum:    number;
  markov3:     number;
  shoeProfile: number;
}

export interface Prediction {
  recommendation: "banker" | "player" | "tie" | "observe";
  contrarianRecommendation: "banker" | "player" | "tie" | "observe";
  bankerPct: number;
  playerPct: number;
  tiePct: number;
  confidence: number;
  reasoning: string[];
  signals: SignalContributions;
}

// Base probabilities (infinite 8-deck shoe)
const BASE_BANKER = 0.4585;
const BASE_PLAYER = 0.4461;
const BASE_TIE    = 0.0955;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function noTie(h: BaccaratResult[]): ("banker" | "player")[] {
  return h.filter(r => r !== "tie") as ("banker" | "player")[];
}

// ─── Signal 1: Streak ─────────────────────────────────────────────────────────
function streakSignal(history: BaccaratResult[]): { bias: number; note: string } {
  const nt = noTie(history);
  if (nt.length < 2) return { bias: 0, note: "" };

  const last = nt[nt.length - 1];
  let len = 1;
  for (let i = nt.length - 2; i >= 0; i--) {
    if (nt[i] === last) len++; else break;
  }
  if (len < 2) return { bias: 0, note: "" };
  if (len >= 5) return { bias: 0, note: "" }; // DragonTail handles 5+

  const dir = last === "banker" ? 1 : -1;
  const strength = len === 2 ? 0.18 : len === 3 ? 0.28 : 0.36; // 2/3/4
  return {
    bias: dir * strength,
    note: `${last === "banker" ? "莊" : "閒"}連${len}手跟勢`,
  };
}

// ─── Signal 2: Markov 1st-order ───────────────────────────────────────────────
function markovSignal(history: BaccaratResult[]): { bias: number; note: string } {
  const nt = noTie(history);
  if (nt.length < 8) return { bias: 0, note: "" };

  let bb = 0, bp = 0, pb = 0, pp = 0;
  for (let i = 0; i < nt.length - 1; i++) {
    const c = nt[i], n = nt[i + 1];
    if (c === "banker" && n === "banker") bb++;
    else if (c === "banker" && n === "player") bp++;
    else if (c === "player" && n === "banker") pb++;
    else pp++;
  }

  const last = nt[nt.length - 1];
  if (last === "banker") {
    const tot = bb + bp;
    if (tot < 4) return { bias: 0, note: "" };
    const pBB = bb / tot;
    const bias = (pBB - 0.507) * 0.7;
    return { bias, note: Math.abs(bias) > 0.04 ? `轉移概率偏${bias > 0 ? "莊" : "閒"}` : "" };
  } else {
    const tot = pb + pp;
    if (tot < 4) return { bias: 0, note: "" };
    const pPP = pp / tot;
    const bias = -(pPP - 0.507) * 0.7;
    return { bias, note: Math.abs(bias) > 0.04 ? `轉移概率偏${bias > 0 ? "莊" : "閒"}` : "" };
  }
}

// ─── Signal 3: Frequency mean-reversion ──────────────────────────────────────
function frequencySignal(history: BaccaratResult[]): { bias: number; note: string } {
  if (history.length < 12) return { bias: 0, note: "" };
  let banker = 0, player = 0;
  for (const r of history) {
    if (r === "banker") banker++;
    else if (r === "player") player++;
  }
  const ntTotal = banker + player;
  if (ntTotal < 12) return { bias: 0, note: "" };
  const expected = BASE_BANKER / (BASE_BANKER + BASE_PLAYER);
  const diff = expected - (banker / ntTotal);
  const bias = diff * 0.55;
  return {
    bias,
    note: Math.abs(bias) > 0.025 ? `本靴莊${banker}閒${player}，頻率修正偏${bias > 0 ? "莊" : "閒"}` : "",
  };
}

// ─── Signal 4: Chop alternating pattern ───────────────────────────────────────
function chopSignal(history: BaccaratResult[]): { bias: number; note: string } {
  const nt = noTie(history);
  if (nt.length < 5) return { bias: 0, note: "" };

  let alt = 0;
  for (let i = nt.length - 1; i > 0 && alt < 8; i--) {
    if (nt[i] !== nt[i - 1]) alt++; else break;
  }
  if (alt < 3) return { bias: 0, note: "" };

  const last = nt[nt.length - 1];
  const nextShouldBe = last === "banker" ? "player" : "banker";
  const dir = nextShouldBe === "banker" ? 1 : -1;
  const strength = Math.min(0.45, alt * 0.075);
  return {
    bias: dir * strength,
    note: `切牌模式（${alt}手），預測${nextShouldBe === "banker" ? "莊" : "閒"}`,
  };
}

// ─── Signal 5: Dragon Tail (5+ streak reversal) ───────────────────────────────
function dragonTailSignal(history: BaccaratResult[]): { bias: number; note: string } {
  const nt = noTie(history);
  if (nt.length < 5) return { bias: 0, note: "" };

  const last = nt[nt.length - 1];
  let len = 1;
  for (let i = nt.length - 2; i >= 0; i--) {
    if (nt[i] === last) len++; else break;
  }
  if (len < 5) return { bias: 0, note: "" };

  // 5-streak: 40% reversal. 7+: strong reversal. 10+: very strong
  const dir = last === "banker" ? -1 : 1; // opposite direction
  const strength = len >= 10 ? 0.45 : len >= 7 ? 0.35 : 0.25;
  return {
    bias: dir * strength,
    note: `龍尾信號：${last === "banker" ? "莊" : "閒"}連${len}手，反轉預期`,
  };
}

// ─── Signal 6: Momentum (last 6 hands window) ─────────────────────────────────
function momentumSignal(history: BaccaratResult[]): { bias: number; note: string } {
  const nt = noTie(history);
  if (nt.length < 8) return { bias: 0, note: "" };

  const window = nt.slice(-6);
  let bankerCount = window.filter(r => r === "banker").length;
  const playerCount = window.length - bankerCount;

  // Momentum: recent 6 shows dominance
  if (bankerCount >= 5) return { bias: 0.32, note: "近6手莊強勢" };
  if (playerCount >= 5) return { bias: -0.32, note: "近6手閒強勢" };
  if (bankerCount === 4) return { bias: 0.18, note: "近6手莊略強" };
  if (playerCount === 4) return { bias: -0.18, note: "近6手閒略強" };
  return { bias: 0, note: "" };
}

// ─── Signal 7: Markov 3rd-order (triplet) ────────────────────────────────────
function markov3Signal(history: BaccaratResult[]): { bias: number; note: string } {
  const nt = noTie(history);
  if (nt.length < 12) return { bias: 0, note: "" };

  // Build triplet → next frequency map
  const tripletMap: Record<string, { banker: number; player: number }> = {};
  for (let i = 0; i < nt.length - 3; i++) {
    const key = `${nt[i]}-${nt[i+1]}-${nt[i+2]}`;
    if (!tripletMap[key]) tripletMap[key] = { banker: 0, player: 0 };
    const next = nt[i + 3];
    if (next === "banker") tripletMap[key].banker++;
    else tripletMap[key].player++;
  }

  const lastThree = nt.slice(-3);
  const key = `${lastThree[0]}-${lastThree[1]}-${lastThree[2]}`;
  const entry = tripletMap[key];
  if (!entry) return { bias: 0, note: "" };

  const tot = entry.banker + entry.player;
  if (tot < 3) return { bias: 0, note: "" };

  const bankerProb = entry.banker / tot;
  const bias = (bankerProb - 0.507) * 0.65;
  return {
    bias,
    note: Math.abs(bias) > 0.06 ? `3階模式偏${bias > 0 ? "莊" : "閒"}（${tot}樣本）` : "",
  };
}

// ─── Signal 8: Shoe Profile (streaky vs choppy classifier) ───────────────────
function shoeProfileSignal(history: BaccaratResult[]): { bias: number; note: string } {
  const nt = noTie(history);
  if (nt.length < 15) return { bias: 0, note: "" };

  // Count transitions vs continuations
  let transitions = 0, continuations = 0;
  for (let i = 1; i < nt.length; i++) {
    if (nt[i] !== nt[i - 1]) transitions++;
    else continuations++;
  }

  const total = transitions + continuations;
  const chopRatio = transitions / total; // 0.5 = neutral
  // If chopRatio > 0.6 → choppy shoe → support chop signal
  // If chopRatio < 0.4 → streaky shoe → support streak/momentum signals

  const last = nt[nt.length - 1];
  const streakDir = last === "banker" ? 1 : -1;
  const chopDir = last === "banker" ? -1 : 1;

  if (chopRatio > 0.62) {
    // Choppy shoe: predict opposite
    return {
      bias: chopDir * 0.25,
      note: `切牌型靴（${Math.round(chopRatio * 100)}%切換），預測${last === "banker" ? "閒" : "莊"}`,
    };
  } else if (chopRatio < 0.38) {
    // Streaky shoe: predict continuation
    return {
      bias: streakDir * 0.25,
      note: `連莊型靴（${Math.round((1 - chopRatio) * 100)}%連續），預測${last === "banker" ? "莊" : "閒"}`,
    };
  }
  return { bias: 0, note: "" };
}

// ─── Main predict ─────────────────────────────────────────────────────────────

export function predict(
  history: BaccaratResult[],
  weights: AdaptiveWeights = DEFAULT_WEIGHTS
): Prediction {
  const n = history.length;

  if (n < 3) {
    return {
      recommendation: "observe",
      contrarianRecommendation: "observe",
      bankerPct: Math.round(BASE_BANKER * 100),
      playerPct: Math.round(BASE_PLAYER * 100),
      tiePct: Math.round(BASE_TIE * 100),
      confidence: 0,
      reasoning: ["首3手先觀察，收集數據中..."],
      signals: { streak: 0, markov: 0, frequency: 0, chop: 0, dragonTail: 0, momentum: 0, markov3: 0, shoeProfile: 0 },
    };
  }

  const sk = streakSignal(history);
  const mk = markovSignal(history);
  const fq = frequencySignal(history);
  const ch = chopSignal(history);
  const dt = dragonTailSignal(history);
  const mo = momentumSignal(history);
  const m3 = markov3Signal(history);
  const sp = shoeProfileSignal(history);

  // Normalise weights
  const totalWeight = weights.streak + weights.markov + weights.frequency + weights.chop
                    + weights.dragonTail + weights.momentum + weights.markov3 + weights.shoeProfile;
  const wSk = weights.streak      / totalWeight;
  const wMk = weights.markov      / totalWeight;
  const wFq = weights.frequency   / totalWeight;
  const wCh = weights.chop        / totalWeight;
  const wDt = weights.dragonTail  / totalWeight;
  const wMo = weights.momentum    / totalWeight;
  const wM3 = weights.markov3     / totalWeight;
  const wSp = weights.shoeProfile / totalWeight;

  const netBias =
    sk.bias * wSk +
    mk.bias * wMk +
    fq.bias * wFq +
    ch.bias * wCh +
    dt.bias * wDt +
    mo.bias * wMo +
    m3.bias * wM3 +
    sp.bias * wSp;

  // Agreement bonus: if 5+ signals agree on direction, boost confidence
  const signalBiases = [sk.bias, mk.bias, fq.bias, ch.bias, dt.bias, mo.bias, m3.bias, sp.bias].filter(b => b !== 0);
  const agreeingBanker = signalBiases.filter(b => b > 0.01).length;
  const agreeingPlayer = signalBiases.filter(b => b < -0.01).length;
  const maxAgreement = Math.max(agreeingBanker, agreeingPlayer);
  const agreementBonus = maxAgreement >= 5 ? 12 : maxAgreement >= 4 ? 7 : maxAgreement >= 3 ? 3 : 0;

  // Apply bias to base probabilities
  let bankerScore = BASE_BANKER + netBias;
  let playerScore = BASE_PLAYER - netBias;
  const tieScore  = BASE_TIE;

  const btTotal = Math.max(0.01, bankerScore + playerScore);
  const normB = (bankerScore / btTotal) * (1 - tieScore);
  const normP = (playerScore / btTotal) * (1 - tieScore);

  const bPct = Math.max(1, Math.round(normB * 100));
  const pPct = Math.max(1, Math.round(normP * 100));
  const tPct = Math.max(1, 100 - bPct - pPct);

  // Confidence: signal strength + data volume + agreement bonus
  const signalStrength = Math.abs(netBias);
  const dataBonus = Math.min(22, n * 0.65);
  const confidence = Math.round(Math.min(100, Math.max(0, signalStrength * 130 + dataBonus + 18 + agreementBonus)));

  const reasoning = [sk.note, mk.note, fq.note, ch.note, dt.note, mo.note, m3.note, sp.note].filter(Boolean);
  if (!reasoning.length) reasoning.push("統計分析中...");

  // Confidence threshold: 38 minimum to bet
  let recommendation: Prediction["recommendation"];
  if (confidence < 38) {
    recommendation = "observe";
    reasoning.push("信心不足，建議觀察");
  } else if (bPct > pPct && bPct > tPct) {
    recommendation = "banker";
  } else if (pPct >= bPct && pPct > tPct) {
    recommendation = "player";
  } else {
    recommendation = "observe";
  }

  const contrarianRecommendation: Prediction["recommendation"] =
    recommendation === "banker" ? "player" :
    recommendation === "player" ? "banker" :
    recommendation;

  return {
    recommendation,
    contrarianRecommendation,
    bankerPct: bPct,
    playerPct: pPct,
    tiePct: tPct,
    confidence,
    reasoning,
    signals: {
      streak:      sk.bias * wSk,
      markov:      mk.bias * wMk,
      frequency:   fq.bias * wFq,
      chop:        ch.bias * wCh,
      dragonTail:  dt.bias * wDt,
      momentum:    mo.bias * wMo,
      markov3:     m3.bias * wM3,
      shoeProfile: sp.bias * wSp,
    },
  };
}

// ─── Bet sizing ───────────────────────────────────────────────────────────────

export function recommendBetSize(
  currentBalance: number,
  bankroll: number,
  stopWin: number,
  stopLoss: number,
  confidence: number,
  recommendation: string
): number {
  if (recommendation === "observe" || recommendation === "tie") return 0;

  // Base unit: 2% of bankroll, minimum $10
  const rawBase = bankroll * 0.02;
  const baseUnit = Math.max(10, Math.ceil(rawBase / 10) * 10);

  // Confidence multiplier: scales from 1x (conf=38) to 3x (conf=100)
  const confMultiplier = 1 + ((confidence - 38) / 62) * 2;

  // Risk governor: reduce bets when losing heavily
  const loss = bankroll - currentBalance;
  const lossRatio = loss / stopLoss;
  const riskMultiplier = lossRatio > 0.6 ? 0.5 : lossRatio > 0.4 ? 0.7 : 1.0;

  // Win lock: reduce bets when near stop-win to protect profit
  const profit = currentBalance - bankroll;
  const winRatio = profit / stopWin;
  const winMultiplier = winRatio > 0.8 ? 0.4 : winRatio > 0.6 ? 0.65 : 1.0;

  const raw = baseUnit * confMultiplier * riskMultiplier * winMultiplier;
  const rounded = Math.max(10, Math.round(raw / 10) * 10);
  const capped = Math.min(rounded, Math.floor((bankroll * 0.1) / 10) * 10);
  return Math.max(10, capped);
}
