import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Better Auth tables (field names must match Better Auth's core schema)
// ---------------------------------------------------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Card cache (populated from Scryfall on demand, shared by all users)
// ---------------------------------------------------------------------------

export type CardFace = {
  name: string;
  manaCost: string | null;
  typeLine: string | null;
  oracleText: string | null;
  imageNormal: string | null;
};

export const card = pgTable(
  "card",
  {
    // Scryfall oracle_id: stable across printings, so one row per unique card.
    oracleId: text("oracle_id").primaryKey(),
    scryfallId: text("scryfall_id").notNull(),
    name: text("name").notNull(),
    // Lowercased full name, used for exact lookups during import.
    nameKey: text("name_key").notNull(),
    // Lowercased front-face name for double-faced/split cards ("delver of secrets").
    frontNameKey: text("front_name_key").notNull(),
    layout: text("layout").notNull(),
    manaCost: text("mana_cost"),
    cmc: real("cmc").notNull().default(0),
    typeLine: text("type_line").notNull(),
    oracleText: text("oracle_text"),
    colors: jsonb("colors").$type<string[]>().notNull().default([]),
    colorIdentity: jsonb("color_identity").$type<string[]>().notNull().default([]),
    producedMana: jsonb("produced_mana").$type<string[]>().notNull().default([]),
    keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
    faces: jsonb("faces").$type<CardFace[]>().notNull().default([]),
    imageNormal: text("image_normal"),
    imageArtCrop: text("image_art_crop"),
    commanderLegal: boolean("commander_legal").notNull().default(true),
    edhrecRank: integer("edhrec_rank"),
    priceUsd: text("price_usd"),
    // null = not fetched since this column was added; refreshed on next lookup.
    gameChanger: boolean("game_changer"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("card_name_key_idx").on(t.nameKey),
    index("card_front_name_key_idx").on(t.frontNameKey),
  ],
);

// ---------------------------------------------------------------------------
// Decks
// ---------------------------------------------------------------------------

export type DeckAnalysisAI = {
  archetype: string;
  gameplan: string;
  winConditions: string[];
  strengths: string[];
  weaknesses: string[];
  mulliganGuide: string;
  earlyTurns: string;
  keyCards: { name: string; why: string }[];
  suggestions: { action: "add" | "cut"; card: string; reason: string }[];
};

export const deck = pgTable(
  "deck",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    // The raw text that was imported, kept so imports can be re-run or audited.
    sourceText: text("source_text"),
    aiAnalysis: jsonb("ai_analysis").$type<DeckAnalysisAI>(),
    aiAnalyzedAt: timestamp("ai_analyzed_at"),
    // Last time the card list was edited; newer than aiAnalyzedAt means the analysis is out of date.
    cardsChangedAt: timestamp("cards_changed_at"),
    // Unguessable token for the public read-only link (/d/<token>); null when not shared.
    shareToken: text("share_token"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("deck_user_id_idx").on(t.userId), uniqueIndex("deck_share_token_idx").on(t.shareToken)],
);

export const deckCard = pgTable(
  "deck_card",
  {
    deckId: text("deck_id")
      .notNull()
      .references(() => deck.id, { onDelete: "cascade" }),
    oracleId: text("oracle_id")
      .notNull()
      .references(() => card.oracleId),
    quantity: integer("quantity").notNull().default(1),
    isCommander: boolean("is_commander").notNull().default(false),
    /** User-chosen roles for this card; null means use the detected ones. */
    roleOverride: jsonb("role_override").$type<string[]>(),
  },
  (t) => [primaryKey({ columns: [t.deckId, t.oracleId] })],
);

// A finished goldfish game, saved by "End game" so a deck's results can be averaged.
export const goldfishGame = pgTable(
  "goldfish_game",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    deckId: text("deck_id")
      .notNull()
      .references(() => deck.id, { onDelete: "cascade" }),
    playedAt: timestamp("played_at").notNull().defaultNow(),
    mulligans: integer("mulligans").notNull(),
    turns: integer("turns").notNull(),
    landsByTurn: jsonb("lands_by_turn").$type<number[]>().notNull(),
    castsByTurn: jsonb("casts_by_turn").$type<number[]>().notNull(),
    commanderCasts: jsonb("commander_casts").$type<{ name: string; turn: number }[]>().notNull(),
  },
  (t) => [index("goldfish_game_deck_idx").on(t.deckId, t.userId)],
);

// Deck coach chat history, one row per message, oldest first by `seq`.
export const chatMessage = pgTable(
  "chat_message",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    seq: integer("seq").notNull().generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    deckId: text("deck_id")
      .notNull()
      .references(() => deck.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("chat_message_deck_idx").on(t.deckId, t.userId, t.seq)],
);

// Per-user daily counter used to cap AI spend for public users.
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: text("day").notNull(), // YYYY-MM-DD (UTC)
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

// Global daily counter across all users, so many sign-ups can't run up the bill.
export const aiGlobalUsage = pgTable("ai_global_usage", {
  day: text("day").primaryKey(), // YYYY-MM-DD (UTC)
  count: integer("count").notNull().default(0),
});

// Per-user hourly counter capping deck imports (each can make many Scryfall requests).
export const importUsage = pgTable(
  "import_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    hour: text("hour").notNull(), // YYYY-MM-DDTHH (UTC)
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.hour] })],
);

// Per-user per-minute counter capping card name autocomplete requests.
export const autocompleteUsage = pgTable(
  "autocomplete_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    minute: text("minute").notNull(), // YYYY-MM-DDTHH:mm (UTC)
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.minute] })],
);

// Better Auth's database-backed rate limiter (model "rateLimit").
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const deckRelations = relations(deck, ({ many, one }) => ({
  cards: many(deckCard),
  owner: one(user, { fields: [deck.userId], references: [user.id] }),
}));

export const deckCardRelations = relations(deckCard, ({ one }) => ({
  deck: one(deck, { fields: [deckCard.deckId], references: [deck.id] }),
  card: one(card, { fields: [deckCard.oracleId], references: [card.oracleId] }),
}));
