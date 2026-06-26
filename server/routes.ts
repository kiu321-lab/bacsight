import type { Express, Request, Response, NextFunction } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { predict, recommendBetSize, type BaccaratResult, type AdaptiveWeights } from "./predictor";
import { runShoeReview } from "./learner";
import { z } from "zod";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "bacsight-secret-2026";

function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });
  try {
    const payload = jwt.verify(auth.slice(7), JWT_SECRET) as { userId: number };
    (req as any).userId = payload.userId;
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
}

function getWeights(): AdaptiveWeights {
  const w = storage.getAlgorithmWeights();
  return {
    streak:      w.streakWeight,
    markov:      w.markovWeight,
    frequency:   w.frequencyWeight,
    chop:        w.chopWeight,
    dragonTail:  (w as any).dragonTailWeight  ?? 0.08,
    momentum:    (w as any).momentumWeight    ?? 0.11,
    markov3:     (w as any).markov3Weight     ?? 0.12,
    shoeProfile: (w as any).shoeProfileWeight ?? 0.08,
  };
}

export function registerRoutes(httpServer: Server, app: Express) {

  // ── AUTH ───────────────────────────────────────────────────────────────────

  app.post("/api/auth/login", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "缺少帳號或密碼" });
    const user = storage.getUserByUsername(username);
    if (!user) return res.status(401).json({ error: "帳號或密碼錯誤" });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: "帳號或密碼錯誤" });
    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: "30d" });
    res.json({ token, user: { id: user.id, username: user.username, displayName: user.displayName, role: user.role } });
  });

  app.get("/api/auth/me", authMiddleware, (req, res) => {
    const user = storage.getUserById((req as any).userId);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ id: user.id, username: user.username, displayName: user.displayName, role: user.role });
  });

  app.post("/api/auth/logout", (_req, res) => {
    res.json({ ok: true });
  });

  // ── SHOES ──────────────────────────────────────────────────────────────────

  app.post("/api/shoes", (req, res) => {
    const schema = z.object({
      name: z.string().min(1),
      bankroll: z.number().positive(),
      stopWin: z.number().positive(),
      stopLoss: z.number().positive(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error });
    const { name, bankroll, stopWin, stopLoss } = parsed.data;
    const shoe = storage.createShoe({
      name, bankroll, stopWin, stopLoss,
      currentBalance: bankroll,
      createdAt: new Date().toISOString(),
      isActive: 1, status: "active",
      reviewDone: 0, totalHands: 0, correctPredictions: 0,
      accuracyPct: 0, algorithmScores: null,
    });
    storage.setActiveShoeId(shoe.id);
    res.json(shoe);
  });

  app.get("/api/shoes", (req, res) => {
    res.json(storage.getAllShoes());
  });

  app.get("/api/shoes/:id", (req, res) => {
    const id = parseInt(req.params.id);
    const shoe = storage.getShoe(id);
    if (!shoe) return res.status(404).json({ error: "Not found" });
    const hands = storage.getHandsForShoe(id);
    res.json({ shoe, hands });
  });

  app.get("/api/session/active", (req, res) => {
    const activeId = storage.getActiveShoeId();
    if (!activeId) return res.json({ shoe: null, hands: [] });
    const shoe = storage.getShoe(activeId);
    if (!shoe) return res.json({ shoe: null, hands: [] });
    const hands = storage.getHandsForShoe(activeId);
    res.json({ shoe, hands });
  });

  app.post("/api/session/active", (req, res) => {
    storage.setActiveShoeId(req.body.shoeId);
    res.json({ ok: true });
  });

  // ── PREDICTION ────────────────────────────────────────────────────────────

  app.get("/api/shoes/:id/predict", (req, res) => {
    const id = parseInt(req.params.id);
    const shoe = storage.getShoe(id);
    if (!shoe) return res.status(404).json({ error: "Not found" });
    const hands = storage.getHandsForShoe(id);
    const history: BaccaratResult[] = hands.map(h => h.result as BaccaratResult);
    const weights = getWeights();
    const prediction = predict(history, weights);
    const betSize = recommendBetSize(
      shoe.currentBalance, shoe.bankroll,
      shoe.stopWin, shoe.stopLoss,
      prediction.confidence, prediction.recommendation
    );

    // ── In-shoe real-time contrarian analysis (Sliding Window + Trend) ──
    const bettedHands = hands.filter(h => h.predictedResult && h.predictedResult !== "observe");
    const flip: Record<string, string> = { banker: "player", player: "banker", tie: "tie" };

    // Full-shoe accuracy
    let normalCorrect = 0, contrarianCorrect = 0;
    for (const h of bettedHands) {
      const pred = h.predictedResult!;
      if (pred === h.result) normalCorrect++;
      if ((flip[pred] ?? pred) === h.result) contrarianCorrect++;
    }
    const betted = bettedHands.length;
    const normalAcc = betted > 0 ? Math.round((normalCorrect / betted) * 100) : 0;
    const contrarianAcc = betted > 0 ? Math.round((contrarianCorrect / betted) * 100) : 0;

    // Recent sliding window (last 8 hands) for trend detection
    const WINDOW = 8;
    const recentHands = bettedHands.slice(-WINDOW);
    let recentNormal = 0, recentContrarian = 0;
    for (const h of recentHands) {
      const pred = h.predictedResult!;
      if (pred === h.result) recentNormal++;
      if ((flip[pred] ?? pred) === h.result) recentContrarian++;
    }
    const recentN = recentHands.length;
    const recentNormalAcc      = recentN > 0 ? Math.round((recentNormal      / recentN) * 100) : 0;
    const recentContrarianAcc  = recentN > 0 ? Math.round((recentContrarian  / recentN) * 100) : 0;

    // Advisory thresholds:
    // Switch TO contrarian: recent window contrarian > normal by 15%, OR full-shoe by 10%
    // Switch BACK to normal: recent window normal > contrarian by 12%, OR full-shoe normal >= contrarian
    const globalWeights = storage.getAlgorithmWeights();
    let recommendedMode: "normal" | "contrarian" = globalWeights.recommendedMode as "normal" | "contrarian";

    if (betted >= 5) {
      const recentSwitchToContra  = recentN >= 4 && recentContrarianAcc > recentNormalAcc + 15;
      const fullSwitchToContra    = contrarianAcc > normalAcc + 10;
      const recentSwitchToNormal  = recentN >= 4 && recentNormalAcc > recentContrarianAcc + 12;
      const fullSwitchToNormal    = normalAcc >= contrarianAcc - 3;

      if (recentSwitchToContra || fullSwitchToContra) {
        recommendedMode = "contrarian";
      } else if (recentSwitchToNormal || fullSwitchToNormal) {
        recommendedMode = "normal";
      }
    }

    // Confidence score for the advisory (0-100)
    const advisoryConfidence = betted >= 8
      ? Math.min(100, Math.round(Math.abs(normalAcc - contrarianAcc) * 1.5 + recentN * 3))
      : betted >= 5
      ? Math.min(70, Math.round(Math.abs(normalAcc - contrarianAcc) * 1.2))
      : 0;

    const inShoeStats = betted >= 3 ? {
      betted, normalAcc, contrarianAcc,
      recentNormalAcc, recentContrarianAcc, recentN,
      advisoryConfidence,
    } : null;

    // Two-way advisory message with confidence
    let contrarianReason: string | undefined;
    if (betted >= 5) {
      if (recommendedMode === "contrarian") {
        const trendNote = recentN >= 4 ? `（近${recentN}手反向 ${recentContrarianAcc}%）` : "";
        contrarianReason = `本靴反向準確率 ${contrarianAcc}%，高於正向 ${normalAcc}%${trendNote}，系統建議切換反向`;
      } else {
        // Check if we should advise back to normal
        const prevMode = globalWeights.recommendedMode;
        if (prevMode === "contrarian" || contrarianAcc > normalAcc + 5) {
          // Only show back-to-normal if previously contrarian OR if gap closing
          if (normalAcc >= contrarianAcc - 3) {
            const trendNote = recentN >= 4 ? `（近${recentN}手正向 ${recentNormalAcc}%）` : "";
            contrarianReason = `本靴正向準確率 ${normalAcc}% 已回復領先${trendNote}，系統建議切換回正向`;
          }
        }
      }
    }

    res.json({
      prediction,
      suggestedBet: betSize,
      weights,
      recommendedMode,
      inShoeStats,
      contrarianReason,
    });
  });

  // ── HANDS ─────────────────────────────────────────────────────────────────

  app.post("/api/shoes/:id/hands", (req, res) => {
    const shoeId = parseInt(req.params.id);
    const shoe = storage.getShoe(shoeId);
    if (!shoe) return res.status(404).json({ error: "Shoe not found" });
    if (shoe.status !== "active") return res.status(400).json({ error: "Shoe is not active" });

    const schema = z.object({
      result: z.enum(["banker", "player", "tie"]),
      playerPoints: z.number().min(0).max(9).optional(),
      bankerPoints: z.number().min(0).max(9).optional(),
      betOn: z.enum(["banker", "player", "tie"]).nullable().optional(),
      betAmount: z.number().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error });

    const existingHands = storage.getHandsForShoe(shoeId);
    const handNumber = existingHands.length + 1;
    const history: BaccaratResult[] = existingHands.map(h => h.result as BaccaratResult);
    const weights = getWeights();
    const prediction = predict(history, weights);

    const { result, betOn, betAmount = 0, playerPoints, bankerPoints } = parsed.data;
    let betResult = 0;
    if (betOn && betAmount > 0) {
      if (betOn === result) {
        betResult = betOn === "tie" ? betAmount * 8 : betOn === "banker" ? betAmount * 0.95 : betAmount;
      } else if (result === "tie" && betOn !== "tie") {
        betResult = 0; // push
      } else {
        betResult = -betAmount;
      }
    }

    const hand = storage.addHand({
      shoeId, handNumber, result,
      playerPoints: playerPoints ?? null,
      bankerPoints: bankerPoints ?? null,
      predictedResult: prediction.recommendation,
      predictionConfidence: prediction.confidence,
      predictionBankerPct: prediction.bankerPct,
      predictionPlayerPct: prediction.playerPct,
      predictionTiePct: prediction.tiePct,
      signalContributions: JSON.stringify(prediction.signals),
      betOn: betOn ?? null,
      betAmount: betOn && betAmount > 0 ? betAmount : null,
      betResult: betOn ? betResult : null,
      createdAt: new Date().toISOString(),
    });

    const newBalance = shoe.currentBalance + betResult;
    const profit = newBalance - shoe.bankroll;
    let newStatus = shoe.status;
    if (profit >= shoe.stopWin) newStatus = "stopped_win";
    else if ((shoe.bankroll - newBalance) >= shoe.stopLoss) newStatus = "stopped_loss";

    const updatedShoe = storage.updateShoe(shoeId, { currentBalance: newBalance, status: newStatus });
    res.json({ hand, shoe: updatedShoe });
  });

  // DELETE a whole shoe
  app.delete("/api/shoes/:id", (req, res) => {
    const shoeId = parseInt(req.params.id);
    const shoe = storage.getShoe(shoeId);
    if (!shoe) return res.status(404).json({ error: "Not found" });
    // Delete all hands first, then the shoe
    const hands = storage.getHandsForShoe(shoeId);
    for (const h of hands) storage.deleteHand(h.id);
    storage.deleteShoe(shoeId);
    // Clear active session if it was this shoe
    if (storage.getActiveShoeId() === shoeId) storage.setActiveShoeId(null);
    res.json({ ok: true });
  });

  app.delete("/api/shoes/:id/hands/last", (req, res) => {
    const shoeId = parseInt(req.params.id);
    const shoe = storage.getShoe(shoeId);
    if (!shoe) return res.status(404).json({ error: "Not found" });
    const hands = storage.getHandsForShoe(shoeId);
    if (!hands.length) return res.status(400).json({ error: "No hands to undo" });
    const last = hands[hands.length - 1];
    const betResult = last.betResult ?? 0;
    storage.deleteHand(last.id);
    const updatedShoe = storage.updateShoe(shoeId, {
      currentBalance: shoe.currentBalance - betResult,
      status: "active",
    });
    res.json({ ok: true, shoe: updatedShoe });
  });

  // ── CLOSE + TRIGGER LEARNING ──────────────────────────────────────────────

  app.post("/api/shoes/:id/close", async (req, res) => {
    const id = parseInt(req.params.id);
    storage.updateShoe(id, { status: "closed", isActive: 0 });
    storage.setActiveShoeId(null);
    // Run learning review asynchronously
    const review = await runShoeReview(id);
    const shoe = storage.getShoe(id);
    res.json({ shoe, review });
  });

  // ── REVIEW (GET) ──────────────────────────────────────────────────────────

  app.get("/api/shoes/:id/review", async (req, res) => {
    const id = parseInt(req.params.id);
    const shoe = storage.getShoe(id);
    if (!shoe) return res.status(404).json({ error: "Not found" });
    // If review not done yet (e.g. shoe just closed), run it now
    if (!shoe.reviewDone) {
      const review = await runShoeReview(id);
      return res.json({ shoe: storage.getShoe(id), review });
    }
    // Return stored review
    const algoScores = shoe.algorithmScores ? JSON.parse(shoe.algorithmScores) : null;
    const weights = storage.getAlgorithmWeights();
    res.json({
      shoe,
      review: {
        totalHands: shoe.totalHands,
        correctPredictions: shoe.correctPredictions,
        accuracyPct: shoe.accuracyPct,
        pnl: shoe.currentBalance - shoe.bankroll,
        algorithmScores: algoScores,
        newWeights: {
          streak: weights.streakWeight,
          markov: weights.markovWeight,
          frequency: weights.frequencyWeight,
          chop: weights.chopWeight,
        },
      },
    });
  });

  // ── GLOBAL STATS + WEIGHTS ────────────────────────────────────────────────

  app.get("/api/weights", (req, res) => {
    res.json(storage.getAlgorithmWeights());
  });

  app.get("/api/shoes/:id/stats", (req, res) => {
    const shoeId = parseInt(req.params.id);
    const shoe = storage.getShoe(shoeId);
    if (!shoe) return res.status(404).json({ error: "Not found" });
    const hands = storage.getHandsForShoe(shoeId);
    const total = hands.length;
    const bankerCount = hands.filter(h => h.result === "banker").length;
    const playerCount = hands.filter(h => h.result === "player").length;
    const tieCount = hands.filter(h => h.result === "tie").length;
    const bettedHands = hands.filter(h => h.betOn != null);
    const correctPredictions = bettedHands.filter(h => h.betOn === h.result).length;
    const totalWinLoss = bettedHands.reduce((s, h) => s + (h.betResult ?? 0), 0);
    res.json({
      total, bankerCount, playerCount, tieCount,
      bettedHands: bettedHands.length,
      correctPredictions,
      accuracy: bettedHands.length ? Math.round((correctPredictions / bettedHands.length) * 100) : 0,
      totalWinLoss,
      profit: shoe.currentBalance - shoe.bankroll,
      currentBalance: shoe.currentBalance,
    });
  });
}
