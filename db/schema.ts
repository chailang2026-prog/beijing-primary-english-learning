import { sql } from "drizzle-orm";
import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const profiles = sqliteTable("profiles", {
  id: text("id").primaryKey(),
  codeHash: text("code_hash").notNull(),
  nickname: text("nickname").notNull().default("小小学习家"),
  accent: text("accent", { enum: ["en-US", "en-GB"] }).notNull().default("en-US"),
  codeVersion: integer("code_version").notNull().default(1),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("profiles_code_hash_unique").on(table.codeHash)]);

export const dailyPlans = sqliteTable("daily_plans", {
  id: text("id").primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  planDate: text("plan_date").notNull(),
  status: text("status", { enum: ["active", "completed"] }).notNull().default("active"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  completedAt: text("completed_at"),
}, (table) => [uniqueIndex("daily_plans_profile_date_unique").on(table.profileId, table.planDate)]);

export const planWords = sqliteTable("plan_words", {
  planId: text("plan_id").notNull().references(() => dailyPlans.id, { onDelete: "cascade" }),
  wordId: text("word_id").notNull(),
  position: integer("position").notNull(),
  spellingBest: integer("spelling_best").notNull().default(0),
  spellingPassed: integer("spelling_passed", { mode: "boolean" }).notNull().default(false),
  readingBest: integer("reading_best").notNull().default(0),
  readingPassed: integer("reading_passed", { mode: "boolean" }).notNull().default(false),
}, (table) => [primaryKey({ columns: [table.planId, table.wordId] })]);

export const practiceAttempts = sqliteTable("practice_attempts", {
  id: text("id").primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  planId: text("plan_id").notNull().references(() => dailyPlans.id, { onDelete: "cascade" }),
  wordId: text("word_id").notNull(),
  mode: text("mode", { enum: ["spelling", "reading"] }).notNull(),
  score: integer("score").notNull(),
  recognizedText: text("recognized_text"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const checkins = sqliteTable("checkins", {
  profileId: text("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  planDate: text("plan_date").notNull(),
  completedAt: text("completed_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [primaryKey({ columns: [table.profileId, table.planDate] })]);

