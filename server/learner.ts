/**
 * BacSight Adaptive Learning Engine v3 — 8-Signal AdaptiveWeights
 *
 * Scores each of the 8 signals against actual outcomes per shoe,
 * then updates global weights via Exponential Moving Average + Softmax.
 * Also tracks in-shoe contrarian vs normal accuracy for mode advisory.
 */

import { storage } from "./storage";
import { predict, DEFAULT_WEIGHTS, type BaccaratResult, type AdaptiveWeights } from "./predictor";

const EMA_ALPHA = 0.28; // slightly lower = smoother long-term learning
const MIN_WEIGHT = 0.05;

export interface ShoeReview {
  totalHands: number;
  bettedHands: number;
  correctPredictions: number;
  accuracyPct: number;
  contrarianAccuracyPct: number;
  recommendedMode: "normal" | "contrarian";
  pnl: number;
  algorithmScores: {
    streak:      { correct: number; total: number; accuracy: number };
    markov:      { correct: number; total: number; accuracy: number };
    frequency:   { correct: number; total: number; accuracy: number };
    chop:        { correct: number; total: number; accuracy: number };
    dragonTail:  { correct: number; total: number; accuracy: number };
    momentum:    { correct: number; total: number; accuracy: number };
    markov3:     { correct: number; total: number; accuracy: number };
    shoeProfile: { correct: number; total: number; accuracy: number };
  };
  newWeights: AdaptiveWeights;
  insight: string;
  modeInsight: string;
}

function softmaxWeights(scores: Record<string, number>): AdaptiveWeights {
  const keys = ["streak", "markov", "frequency", "chop", "dragonTail", "momentum", "markov3", "shoeProfile"] as const;
  // Temperature scaling: higher T = more uniform weights; lower T = winner-takes-more
  const T = 3.5;
  const exps = keys.map(k => Math.exp(scores[k] * T));
  const sum = exps.reduce((a, b) => a + b, 0);
  const raw = Object.fromEntries(keys.map((k, i) => [k, exps[i] / sum]));
  const floored = Object.fromEntries(keys.map(k => [k, Math.max(MIN_WEIGHT, raw[k])]));
  const floorSum = Object.values(floored).reduce((a, b) => a + b, 0);
  return {
    streak:      floored.streak      / floorSum,
    markov:      floored.markov      / floorSum,
    frequency:   floored.frequency   / floorSum,
    chop:        floored.chop        / floorSum,
    dragonTail:  floored.dragonTail  / floorSum,
    momentum:    floored.momentum    / floorSum,
    markov3:     floored.markov3     / floorSum,
    shoeProfile: floored.shoeProfile / floorSum,
  };
}

export async function runShoeReview(shoeId: number): Promise<ShoeReview | null> {
  const shoe = storage.getShoe(shoeId);
  if (!shoe) return null;
  const hands = storage.getHandsForShoe(shoeId);
  if (hands.length < 5) return null;

  const globalWeights = storage.getAlgorithmWeights();

  const shoeScore = {
    streak:      { correct: 0, total: 0 },
    markov:      { correct: 0, total: 0 },
    frequency:   { correct: 0, total: 0 },
    chop:        { correct: 0, total: 0 },
    dragonTail:  { correct: 0, total: 0 },
    momentum:    { correct: 0, total: 0 },
    markov3:     { correct: 0, total: 0 },
    shoeProfile: { correct: 0, total: 0 },
  };

  let correctPredictions = 0;
  let contrarianCorrect = 0;
  let bettedHands = 0;

  for (let i = 3; i < hands.length; i++) {
    const history = hands.slice(0, i).map(h => h.result as BaccaratResult);
    const actual  = hands[i].result as BaccaratResult;
    if (actual === "tie") continue;

    const pred = predict(history, DEFAULT_WEIGHTS);
    const correctDir = actual === "banker" ? 1 : -1;

    // Score each signal: if signal had nonzero contribution and pointed right direction
    const sigs = pred.signals;
    const threshold = 0.004;

    if (Math.abs(sigs.streak)      > threshold) { shoeScore.streak.total++;      if (sigs.streak      * correctDir > 0) shoeScore.streak.correct++; }
    if (Math.abs(sigs.markov)      > threshold) { shoeScore.markov.total++;      if (sigs.markov      * correctDir > 0) shoeScore.markov.correct++; }
    if (Math.abs(sigs.frequency)   > threshold) { shoeScore.frequency.total++;   if (sigs.frequency   * correctDir > 0) shoeScore.frequency.correct++; }
    if (Math.abs(sigs.chop)        > threshold) { shoeScore.chop.total++;        if (sigs.chop        * correctDir > 0) shoeScore.chop.correct++; }
    if (Math.abs(sigs.dragonTail)  > threshold) { shoeScore.dragonTail.total++;  if (sigs.dragonTail  * correctDir > 0) shoeScore.dragonTail.correct++; }
    if (Math.abs(sigs.momentum)    > threshold) { shoeScore.momentum.total++;    if (sigs.momentum    * correctDir > 0) shoeScore.momentum.correct++; }
    if (Math.abs(sigs.markov3)     > threshold) { shoeScore.markov3.total++;     if (sigs.markov3     * correctDir > 0) shoeScore.markov3.correct++; }
    if (Math.abs(sigs.shoeProfile) > threshold) { shoeScore.shoeProfile.total++; if (sigs.shoeProfile * correctDir > 0) shoeScore.shoeProfile.correct++; }

    if (pred.recommendation !== "observe" && pred.recommendation !== "tie") {
      bettedHands++;
      if (pred.recommendation === actual) correctPredictions++;
      if (pred.contrarianRecommendation === actual) contrarianCorrect++;
    }
  }

  const accuracyPct = bettedHands > 0 ? Math.round((correctPredictions / bettedHands) * 100) : 0;
  const contrarianAccuracyPct = bettedHands > 0 ? Math.round((contrarianCorrect / bettedHands) * 100) : 0;

  const shoeAccuracy = {
    streak:      shoeScore.streak.total      > 0 ? shoeScore.streak.correct      / shoeScore.streak.total      : 0.5,
    markov:      shoeScore.markov.total      > 0 ? shoeScore.markov.correct      / shoeScore.markov.total      : 0.5,
    frequency:   shoeScore.frequency.total   > 0 ? shoeScore.frequency.correct   / shoeScore.frequency.total   : 0.5,
    chop:        shoeScore.chop.total        > 0 ? shoeScore.chop.correct        / shoeScore.chop.total        : 0.5,
    dragonTail:  shoeScore.dragonTail.total  > 0 ? shoeScore.dragonTail.correct  / shoeScore.dragonTail.total  : 0.5,
    momentum:    shoeScore.momentum.total    > 0 ? shoeScore.momentum.correct    / shoeScore.momentum.total    : 0.5,
    markov3:     shoeScore.markov3.total     > 0 ? shoeScore.markov3.correct     / shoeScore.markov3.total     : 0.5,
    shoeProfile: shoeScore.shoeProfile.total > 0 ? shoeScore.shoeProfile.correct / shoeScore.shoeProfile.total : 0.5,
  };

  // Update global accumulators
  const updated = storage.updateAlgorithmWeights({
    streakCorrect:       globalWeights.streakCorrect      + shoeScore.streak.correct,
    streakTotal:         globalWeights.streakTotal        + shoeScore.streak.total,
    markovCorrect:       globalWeights.markovCorrect      + shoeScore.markov.correct,
    markovTotal:         globalWeights.markovTotal        + shoeScore.markov.total,
    frequencyCorrect:    globalWeights.frequencyCorrect   + shoeScore.frequency.correct,
    frequencyTotal:      globalWeights.frequencyTotal     + shoeScore.frequency.total,
    chopCorrect:         globalWeights.chopCorrect        + shoeScore.chop.correct,
    chopTotal:           globalWeights.chopTotal          + shoeScore.chop.total,
    dragonTailCorrect:   (globalWeights.dragonTailCorrect  || 0) + shoeScore.dragonTail.correct,
    dragonTailTotal:     (globalWeights.dragonTailTotal    || 0) + shoeScore.dragonTail.total,
    momentumCorrect:     (globalWeights.momentumCorrect    || 0) + shoeScore.momentum.correct,
    momentumTotal:       (globalWeights.momentumTotal      || 0) + shoeScore.momentum.total,
    markov3Correct:      (globalWeights.markov3Correct     || 0) + shoeScore.markov3.correct,
    markov3Total:        (globalWeights.markov3Total       || 0) + shoeScore.markov3.total,
    shoeProfileCorrect:  (globalWeights.shoeProfileCorrect || 0) + shoeScore.shoeProfile.correct,
    shoeProfileTotal:    (globalWeights.shoeProfileTotal   || 0) + shoeScore.shoeProfile.total,
    normalCorrect:       globalWeights.normalCorrect      + correctPredictions,
    normalTotal:         globalWeights.normalTotal        + bettedHands,
    contrarianCorrect:   globalWeights.contrarianCorrect  + contrarianCorrect,
    contrarianTotal:     globalWeights.contrarianTotal    + bettedHands,
    shoesAnalysed:       globalWeights.shoesAnalysed + 1,
    lastUpdated:         new Date().toISOString(),
  });

  // Mode decision: global contrarian vs normal
  const globalNormalAcc     = updated.normalTotal     > 10 ? updated.normalCorrect     / updated.normalTotal     : 0.5;
  const globalContrarianAcc = updated.contrarianTotal > 10 ? updated.contrarianCorrect / updated.contrarianTotal : 0.5;
  // Require >3% gap to switch mode (prevents flip-flopping)
  const recommendedMode: "normal" | "contrarian" =
    globalContrarianAcc > globalNormalAcc + 0.03 ? "contrarian" : "normal";

  // Weight update via EMA + softmax
  const globalAccuracy = {
    streak:      updated.streakTotal      > 0 ? updated.streakCorrect      / updated.streakTotal      : 0.5,
    markov:      updated.markovTotal      > 0 ? updated.markovCorrect      / updated.markovTotal      : 0.5,
    frequency:   updated.frequencyTotal   > 0 ? updated.frequencyCorrect   / updated.frequencyTotal   : 0.5,
    chop:        updated.chopTotal        > 0 ? updated.chopCorrect        / updated.chopTotal        : 0.5,
    dragonTail:  (updated.dragonTailTotal  || 0) > 0 ? (updated.dragonTailCorrect  || 0) / (updated.dragonTailTotal  || 1) : 0.5,
    momentum:    (updated.momentumTotal    || 0) > 0 ? (updated.momentumCorrect    || 0) / (updated.momentumTotal    || 1) : 0.5,
    markov3:     (updated.markov3Total     || 0) > 0 ? (updated.markov3Correct     || 0) / (updated.markov3Total     || 1) : 0.5,
    shoeProfile: (updated.shoeProfileTotal || 0) > 0 ? (updated.shoeProfileCorrect || 0) / (updated.shoeProfileTotal || 1) : 0.5,
  };

  const blended = {
    streak:      EMA_ALPHA * shoeAccuracy.streak      + (1 - EMA_ALPHA) * globalAccuracy.streak,
    markov:      EMA_ALPHA * shoeAccuracy.markov      + (1 - EMA_ALPHA) * globalAccuracy.markov,
    frequency:   EMA_ALPHA * shoeAccuracy.frequency   + (1 - EMA_ALPHA) * globalAccuracy.frequency,
    chop:        EMA_ALPHA * shoeAccuracy.chop        + (1 - EMA_ALPHA) * globalAccuracy.chop,
    dragonTail:  EMA_ALPHA * shoeAccuracy.dragonTail  + (1 - EMA_ALPHA) * globalAccuracy.dragonTail,
    momentum:    EMA_ALPHA * shoeAccuracy.momentum    + (1 - EMA_ALPHA) * globalAccuracy.momentum,
    markov3:     EMA_ALPHA * shoeAccuracy.markov3     + (1 - EMA_ALPHA) * globalAccuracy.markov3,
    shoeProfile: EMA_ALPHA * shoeAccuracy.shoeProfile + (1 - EMA_ALPHA) * globalAccuracy.shoeProfile,
  };
  const newWeights = softmaxWeights(blended);

  storage.updateAlgorithmWeights({
    streakWeight:      newWeights.streak,
    markovWeight:      newWeights.markov,
    frequencyWeight:   newWeights.frequency,
    chopWeight:        newWeights.chop,
    dragonTailWeight:  newWeights.dragonTail,
    momentumWeight:    newWeights.momentum,
    markov3Weight:     newWeights.markov3,
    shoeProfileWeight: newWeights.shoeProfile,
    recommendedMode,
  });

  storage.updateShoe(shoeId, {
    reviewDone: 1,
    totalHands: hands.length,
    correctPredictions,
    accuracyPct,
    contrarianAccuracyPct,
    algorithmScores: JSON.stringify({
      streak:      { ...shoeScore.streak,      accuracy: Math.round(shoeAccuracy.streak      * 100) },
      markov:      { ...shoeScore.markov,      accuracy: Math.round(shoeAccuracy.markov      * 100) },
      frequency:   { ...shoeScore.frequency,   accuracy: Math.round(shoeAccuracy.frequency   * 100) },
      chop:        { ...shoeScore.chop,        accuracy: Math.round(shoeAccuracy.chop        * 100) },
      dragonTail:  { ...shoeScore.dragonTail,  accuracy: Math.round(shoeAccuracy.dragonTail  * 100) },
      momentum:    { ...shoeScore.momentum,    accuracy: Math.round(shoeAccuracy.momentum    * 100) },
      markov3:     { ...shoeScore.markov3,     accuracy: Math.round(shoeAccuracy.markov3     * 100) },
      shoeProfile: { ...shoeScore.shoeProfile, accuracy: Math.round(shoeAccuracy.shoeProfile * 100) },
    }),
  });

  const topSignal = Object.entries(shoeAccuracy).sort((a, b) => b[1] - a[1])[0];
  const signalNames: Record<string, string> = {
    streak: "連莊連閒", markov: "馬可夫轉移", frequency: "頻率修正", chop: "切牌偵測",
    dragonTail: "龍尾反轉", momentum: "短線動能", markov3: "3階模式", shoeProfile: "靴型分析",
  };

  const insight = `本靴預測準確率 ${accuracyPct}%，最有效信號：${signalNames[topSignal[0]]}（${Math.round(topSignal[1] * 100)}%）。系統已學習 ${updated.shoesAnalysed} 靴數據，8項算法權重已更新。`;
  const modeInsight = recommendedMode === "contrarian"
    ? `反向策略準確率（${Math.round(globalContrarianAcc * 100)}%）高於正向（${Math.round(globalNormalAcc * 100)}%），系統建議開啟「反向模式」。`
    : `正向策略準確率（${Math.round(globalNormalAcc * 100)}%）表現正常，維持標準預測模式。`;

  return {
    totalHands: hands.length,
    bettedHands,
    correctPredictions,
    accuracyPct,
    contrarianAccuracyPct,
    recommendedMode,
    pnl: shoe.currentBalance - shoe.bankroll,
    algorithmScores: {
      streak:      { ...shoeScore.streak,      accuracy: Math.round(shoeAccuracy.streak      * 100) },
      markov:      { ...shoeScore.markov,      accuracy: Math.round(shoeAccuracy.markov      * 100) },
      frequency:   { ...shoeScore.frequency,   accuracy: Math.round(shoeAccuracy.frequency   * 100) },
      chop:        { ...shoeScore.chop,        accuracy: Math.round(shoeAccuracy.chop        * 100) },
      dragonTail:  { ...shoeScore.dragonTail,  accuracy: Math.round(shoeAccuracy.dragonTail  * 100) },
      momentum:    { ...shoeScore.momentum,    accuracy: Math.round(shoeAccuracy.momentum    * 100) },
      markov3:     { ...shoeScore.markov3,     accuracy: Math.round(shoeAccuracy.markov3     * 100) },
      shoeProfile: { ...shoeScore.shoeProfile, accuracy: Math.round(shoeAccuracy.shoeProfile * 100) },
    },
    newWeights,
    insight,
    modeInsight,
  };
}
