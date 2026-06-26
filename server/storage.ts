import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq, desc } from "drizzle-orm";
import bcrypt from "bcrypt";
import path from "path";
import {
  shoes, hands, sessions, algorithmWeights, users,
  type Shoe, type InsertShoe, type Hand, type InsertHand, type AlgorithmWeights, type User,
} from "@shared/schema";

const DB_PATH = path.resolve(process.cwd(), "data.db");
const sqlite = new Database(DB_PATH);
const db = drizzle(sqlite);

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS shoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    bankroll REAL NOT NULL,
    stop_win REAL NOT NULL,
    stop_loss REAL NOT NULL,
    current_balance REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    review_done INTEGER NOT NULL DEFAULT 0,
    total_hands INTEGER NOT NULL DEFAULT 0,
    correct_predictions INTEGER NOT NULL DEFAULT 0,
    accuracy_pct REAL NOT NULL DEFAULT 0,
    contrarian_accuracy_pct REAL NOT NULL DEFAULT 0,
    algorithm_scores TEXT
  );
  CREATE TABLE IF NOT EXISTS hands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shoe_id INTEGER NOT NULL,
    hand_number INTEGER NOT NULL,
    result TEXT NOT NULL,
    player_points INTEGER,
    banker_points INTEGER,
    predicted_result TEXT,
    prediction_confidence REAL,
    prediction_banker_pct REAL,
    prediction_player_pct REAL,
    prediction_tie_pct REAL,
    signal_contributions TEXT,
    bet_on TEXT,
    bet_amount REAL,
    bet_result REAL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS algorithm_weights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    streak_weight REAL NOT NULL DEFAULT 0.17,
    markov_weight REAL NOT NULL DEFAULT 0.17,
    frequency_weight REAL NOT NULL DEFAULT 0.10,
    chop_weight REAL NOT NULL DEFAULT 0.17,
    dragon_tail_weight REAL NOT NULL DEFAULT 0.08,
    momentum_weight REAL NOT NULL DEFAULT 0.11,
    markov3_weight REAL NOT NULL DEFAULT 0.12,
    shoe_profile_weight REAL NOT NULL DEFAULT 0.08,
    streak_correct INTEGER NOT NULL DEFAULT 0,
    streak_total INTEGER NOT NULL DEFAULT 0,
    markov_correct INTEGER NOT NULL DEFAULT 0,
    markov_total INTEGER NOT NULL DEFAULT 0,
    frequency_correct INTEGER NOT NULL DEFAULT 0,
    frequency_total INTEGER NOT NULL DEFAULT 0,
    chop_correct INTEGER NOT NULL DEFAULT 0,
    chop_total INTEGER NOT NULL DEFAULT 0,
    dragon_tail_correct INTEGER NOT NULL DEFAULT 0,
    dragon_tail_total INTEGER NOT NULL DEFAULT 0,
    momentum_correct INTEGER NOT NULL DEFAULT 0,
    momentum_total INTEGER NOT NULL DEFAULT 0,
    markov3_correct INTEGER NOT NULL DEFAULT 0,
    markov3_total INTEGER NOT NULL DEFAULT 0,
    shoe_profile_correct INTEGER NOT NULL DEFAULT 0,
    shoe_profile_total INTEGER NOT NULL DEFAULT 0,
    shoes_analysed INTEGER NOT NULL DEFAULT 0,
    last_updated TEXT NOT NULL DEFAULT '',
    normal_correct INTEGER NOT NULL DEFAULT 0,
    normal_total INTEGER NOT NULL DEFAULT 0,
    contrarian_correct INTEGER NOT NULL DEFAULT 0,
    contrarian_total INTEGER NOT NULL DEFAULT 0,
    recommended_mode TEXT NOT NULL DEFAULT 'normal'
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    active_shoe_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL
  );
`);

// Migrate existing DB: add new columns if they don't exist yet
const addColIfMissing = (table: string, col: string, def: string) => {
  try { sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); } catch {}
};
addColIfMissing("shoes", "review_done", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("shoes", "total_hands", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("shoes", "correct_predictions", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("shoes", "accuracy_pct", "REAL NOT NULL DEFAULT 0");
addColIfMissing("shoes", "algorithm_scores", "TEXT");
addColIfMissing("shoes", "contrarian_accuracy_pct", "REAL NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "normal_correct", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "normal_total", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "contrarian_correct", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "contrarian_total", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "recommended_mode", "TEXT NOT NULL DEFAULT 'normal'");
// v3: 4 new signal columns
addColIfMissing("algorithm_weights", "dragon_tail_weight", "REAL NOT NULL DEFAULT 0.08");
addColIfMissing("algorithm_weights", "momentum_weight", "REAL NOT NULL DEFAULT 0.11");
addColIfMissing("algorithm_weights", "markov3_weight", "REAL NOT NULL DEFAULT 0.12");
addColIfMissing("algorithm_weights", "shoe_profile_weight", "REAL NOT NULL DEFAULT 0.08");
addColIfMissing("algorithm_weights", "dragon_tail_correct", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "dragon_tail_total", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "momentum_correct", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "momentum_total", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "markov3_correct", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "markov3_total", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "shoe_profile_correct", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("algorithm_weights", "shoe_profile_total", "INTEGER NOT NULL DEFAULT 0");
addColIfMissing("hands", "signal_contributions", "TEXT");

// Seed initial rows
const sessionRow = db.select().from(sessions).get();
if (!sessionRow) db.insert(sessions).values({ activeShoeId: null }).run();

// Seed admin accounts
const SEED_USERS = [
  { username: "Kiu284284", password: "Kiu282828", displayName: "BacSight Founder", role: "founder" },
  { username: "Jonathan002", password: "Jonathan002", displayName: "BacSight Admin 002", role: "admin" },
  { username: "Chris003", password: "Chris003", displayName: "BacSight Admin 003", role: "admin" },
];
for (const u of SEED_USERS) {
  const existing = db.select().from(users).where(eq(users.username, u.username)).get();
  if (!existing) {
    const hash = bcrypt.hashSync(u.password, 10);
    db.insert(users).values({ username: u.username, password: hash, displayName: u.displayName, role: u.role, createdAt: new Date().toISOString() }).run();
  } else if (!existing.password.startsWith("$2")) {
    // upgrade plaintext
    const hash = bcrypt.hashSync(existing.password, 10);
    db.update(users).set({ password: hash }).where(eq(users.id, existing.id)).run();
  }
}

const weightsRow = db.select().from(algorithmWeights).get();
if (!weightsRow) {
  db.insert(algorithmWeights).values({
    streakWeight: 0.25, markovWeight: 0.25,
    frequencyWeight: 0.25, chopWeight: 0.25,
    streakCorrect: 0, streakTotal: 0,
    markovCorrect: 0, markovTotal: 0,
    frequencyCorrect: 0, frequencyTotal: 0,
    chopCorrect: 0, chopTotal: 0,
    shoesAnalysed: 0, lastUpdated: "",
  }).run();
}

export interface IStorage {
  getUserByUsername(username: string): User | undefined;
  getUserById(id: number): User | undefined;
  getAllUsers(): User[];
  createUser(data: { username: string; password: string; displayName: string; role: string }): User;
  updateUserPassword(id: number, hash: string): void;
  createShoe(data: InsertShoe): Shoe;
  getShoe(id: number): Shoe | undefined;
  getAllShoes(): Shoe[];
  updateShoe(id: number, data: Partial<Shoe>): Shoe | undefined;
  addHand(data: InsertHand): Hand;
  getHandsForShoe(shoeId: number): Hand[];
  getHand(id: number): Hand | undefined;
  updateHand(id: number, data: Partial<Hand>): Hand | undefined;
  deleteHand(id: number): void;
  deleteShoe(id: number): void;
  getActiveShoeId(): number | null;
  setActiveShoeId(shoeId: number | null): void;
  getAlgorithmWeights(): AlgorithmWeights;
  updateAlgorithmWeights(data: Partial<AlgorithmWeights>): AlgorithmWeights;
}

export const storage: IStorage = {
  getUserByUsername(username) {
    return db.select().from(users).where(eq(users.username, username)).get();
  },
  getUserById(id) {
    return db.select().from(users).where(eq(users.id, id)).get();
  },
  getAllUsers() {
    return db.select().from(users).all();
  },
  createUser({ username, password, displayName, role }) {
    return db.insert(users).values({ username, password, displayName, role, createdAt: new Date().toISOString() }).returning().get();
  },
  updateUserPassword(id, hash) {
    db.update(users).set({ password: hash }).where(eq(users.id, id)).run();
  },
  createShoe(data) {
    return db.insert(shoes).values(data).returning().get();
  },
  getShoe(id) {
    return db.select().from(shoes).where(eq(shoes.id, id)).get();
  },
  getAllShoes() {
    return db.select().from(shoes).orderBy(desc(shoes.id)).all();
  },
  updateShoe(id, data) {
    return db.update(shoes).set(data).where(eq(shoes.id, id)).returning().get();
  },
  addHand(data) {
    return db.insert(hands).values(data).returning().get();
  },
  getHandsForShoe(shoeId) {
    return db.select().from(hands).where(eq(hands.shoeId, shoeId)).all();
  },
  getHand(id) {
    return db.select().from(hands).where(eq(hands.id, id)).get();
  },
  updateHand(id, data) {
    return db.update(hands).set(data).where(eq(hands.id, id)).returning().get();
  },
  deleteHand(id) {
    sqlite.prepare("DELETE FROM hands WHERE id = ?").run(id);
  },
  deleteShoe(id) {
    sqlite.prepare("DELETE FROM shoes WHERE id = ?").run(id);
  },
  getActiveShoeId() {
    return db.select().from(sessions).get()?.activeShoeId ?? null;
  },
  setActiveShoeId(shoeId) {
    db.update(sessions).set({ activeShoeId: shoeId }).run();
  },
  getAlgorithmWeights() {
    return db.select().from(algorithmWeights).get()!;
  },
  updateAlgorithmWeights(data) {
    return db.update(algorithmWeights).set(data).returning().get()!;
  },
};
