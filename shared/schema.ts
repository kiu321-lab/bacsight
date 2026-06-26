import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull().default("user"), // 'founder' | 'admin' | 'user'
  createdAt: text("created_at").notNull(),
});

export type User = typeof users.$inferSelect;

export const shoes = sqliteTable("shoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
  isActive: integer("is_active").notNull().default(1),
  bankroll: real("bankroll").notNull(),
  stopWin: real("stop_win").notNull(),
  stopLoss: real("stop_loss").notNull(),
  currentBalance: real("current_balance").notNull(),
  status: text("status").notNull().default("active"),
  reviewDone: integer("review_done").notNull().default(0),
  totalHands: integer("total_hands").notNull().default(0),
  correctPredictions: integer("correct_predictions").notNull().default(0),
  accuracyPct: real("accuracy_pct").notNull().default(0),
  // Contrarian accuracy for this shoe
  contrarianAccuracyPct: real("contrarian_accuracy_pct").notNull().default(0),
  algorithmScores: text("algorithm_scores"),
});

export const hands = sqliteTable("hands", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  shoeId: integer("shoe_id").notNull(),
  handNumber: integer("hand_number").notNull(),
  result: text("result").notNull(),
  playerPoints: integer("player_points"),
  bankerPoints: integer("banker_points"),
  predictedResult: text("predicted_result"),
  predictionConfidence: real("prediction_confidence"),
  predictionBankerPct: real("prediction_banker_pct"),
  predictionPlayerPct: real("prediction_player_pct"),
  predictionTiePct: real("prediction_tie_pct"),
  signalContributions: text("signal_contributions"),
  betOn: text("bet_on"),
  betAmount: real("bet_amount"),
  betResult: real("bet_result"),
  createdAt: text("created_at").notNull(),
});

export const algorithmWeights = sqliteTable("algorithm_weights", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Signal weights (8 signals)
  streakWeight:      real("streak_weight").notNull().default(0.17),
  markovWeight:      real("markov_weight").notNull().default(0.17),
  frequencyWeight:   real("frequency_weight").notNull().default(0.10),
  chopWeight:        real("chop_weight").notNull().default(0.17),
  dragonTailWeight:  real("dragon_tail_weight").notNull().default(0.08),
  momentumWeight:    real("momentum_weight").notNull().default(0.11),
  markov3Weight:     real("markov3_weight").notNull().default(0.12),
  shoeProfileWeight: real("shoe_profile_weight").notNull().default(0.08),
  // Cumulative signal accuracy counters
  streakCorrect:       integer("streak_correct").notNull().default(0),
  streakTotal:         integer("streak_total").notNull().default(0),
  markovCorrect:       integer("markov_correct").notNull().default(0),
  markovTotal:         integer("markov_total").notNull().default(0),
  frequencyCorrect:    integer("frequency_correct").notNull().default(0),
  frequencyTotal:      integer("frequency_total").notNull().default(0),
  chopCorrect:         integer("chop_correct").notNull().default(0),
  chopTotal:           integer("chop_total").notNull().default(0),
  dragonTailCorrect:   integer("dragon_tail_correct").notNull().default(0),
  dragonTailTotal:     integer("dragon_tail_total").notNull().default(0),
  momentumCorrect:     integer("momentum_correct").notNull().default(0),
  momentumTotal:       integer("momentum_total").notNull().default(0),
  markov3Correct:      integer("markov3_correct").notNull().default(0),
  markov3Total:        integer("markov3_total").notNull().default(0),
  shoeProfileCorrect:  integer("shoe_profile_correct").notNull().default(0),
  shoeProfileTotal:    integer("shoe_profile_total").notNull().default(0),
  shoesAnalysed: integer("shoes_analysed").notNull().default(0),
  lastUpdated: text("last_updated").notNull().default(""),
  // Cumulative normal vs contrarian accuracy across all shoes
  normalCorrect:      integer("normal_correct").notNull().default(0),
  normalTotal:        integer("normal_total").notNull().default(0),
  contrarianCorrect:  integer("contrarian_correct").notNull().default(0),
  contrarianTotal:    integer("contrarian_total").notNull().default(0),
  // Which mode is currently recommended by the system
  recommendedMode: text("recommended_mode").notNull().default("normal"), // 'normal' | 'contrarian'
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  activeShoeId: integer("active_shoe_id"),
});

export const insertShoeSchema = createInsertSchema(shoes).omit({ id: true });
export const insertHandSchema = createInsertSchema(hands).omit({ id: true });

export type Shoe = typeof shoes.$inferSelect;
export type InsertShoe = z.infer<typeof insertShoeSchema>;
export type Hand = typeof hands.$inferSelect;
export type InsertHand = z.infer<typeof insertHandSchema>;
export type AlgorithmWeights = typeof algorithmWeights.$inferSelect;
