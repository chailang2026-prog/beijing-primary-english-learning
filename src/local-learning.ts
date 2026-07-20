import type { Term, WordLexeme } from "./types";

export const STORAGE_KEY = "ciya.local-learning.v2";
export const STATE_VERSION = 2 as const;
export const DAILY_COUNTS = [3, 5, 8, 10] as const;

export type DailyCount = (typeof DAILY_COUNTS)[number];

export interface LearningSettings {
  grade: number;
  term: Term;
  dailyCount: DailyCount;
}

export interface LocalWordProgress {
  attempts: number;
  bestScore: number;
  passed: boolean;
}

export interface LocalDailyPlan {
  date: string;
  grade: number;
  term: Term;
  count: number;
  wordIds: string[];
  startedAt: string | null;
  completedAt: string | null;
  progress: Record<string, LocalWordProgress>;
}

export interface LocalCheckin {
  date: string;
  completedAt: string;
  wordCount: number;
}

export interface LocalLearningState {
  version: typeof STATE_VERSION;
  settings: LearningSettings | null;
  cursors: Record<string, number>;
  plans: Record<string, LocalDailyPlan>;
  checkins: Record<string, LocalCheckin>;
  updatedAt: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LoadResult =
  | { state: LocalLearningState; error: null }
  | { state: null; error: string };

export function createInitialState(now = new Date().toISOString()): LocalLearningState {
  return {
    version: STATE_VERSION,
    settings: null,
    cursors: {},
    plans: {},
    checkins: {},
    updatedAt: now,
  };
}

function isTerm(value: unknown): value is Term {
  return value === "上" || value === "下";
}

function isDailyCount(value: unknown): value is DailyCount {
  return DAILY_COUNTS.includes(value as DailyCount);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validSettings(value: unknown): value is LearningSettings {
  return isPlainObject(value)
    && Number.isInteger(value.grade)
    && Number(value.grade) >= 1
    && Number(value.grade) <= 6
    && isTerm(value.term)
    && isDailyCount(value.dailyCount);
}

function validProgress(value: unknown): value is LocalWordProgress {
  return isPlainObject(value)
    && Number.isInteger(value.attempts)
    && Number(value.attempts) >= 0
    && Number.isInteger(value.bestScore)
    && Number(value.bestScore) >= 0
    && Number(value.bestScore) <= 100
    && typeof value.passed === "boolean";
}

function validPlan(value: unknown): value is LocalDailyPlan {
  if (!isPlainObject(value)
    || typeof value.date !== "string"
    || !Number.isInteger(value.grade)
    || !isTerm(value.term)
    || !Number.isInteger(value.count)
    || !Array.isArray(value.wordIds)
    || value.wordIds.some((id) => typeof id !== "string")
    || (value.startedAt !== null && typeof value.startedAt !== "string")
    || (value.completedAt !== null && typeof value.completedAt !== "string")
    || !isPlainObject(value.progress)) return false;
  return Object.values(value.progress).every(validProgress);
}

function validCheckin(value: unknown): value is LocalCheckin {
  return isPlainObject(value)
    && typeof value.date === "string"
    && typeof value.completedAt === "string"
    && Number.isInteger(value.wordCount)
    && Number(value.wordCount) > 0;
}

export function parseStoredState(raw: string): LocalLearningState {
  const value = JSON.parse(raw) as unknown;
  if (!isPlainObject(value)
    || value.version !== STATE_VERSION
    || (value.settings !== null && !validSettings(value.settings))
    || !isPlainObject(value.cursors)
    || Object.values(value.cursors).some((cursor) => !Number.isInteger(cursor) || Number(cursor) < 0)
    || !isPlainObject(value.plans)
    || Object.values(value.plans).some((plan) => !validPlan(plan))
    || !isPlainObject(value.checkins)
    || Object.values(value.checkins).some((checkin) => !validCheckin(checkin))
    || typeof value.updatedAt !== "string") {
    throw new Error("invalid-state");
  }
  return value as unknown as LocalLearningState;
}

export function loadLocalState(storage: StorageLike): LoadResult {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return { state: raw ? parseStoredState(raw) : createInitialState(), error: null };
  } catch {
    return { state: null, error: "学习记录无法读取。可能是浏览器数据损坏或当前模式不允许本地存储。" };
  }
}

export function saveLocalState(storage: StorageLike, state: LocalLearningState): string | null {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return null;
  } catch {
    return "当前浏览器没有保存成功。请退出无痕模式，并确认浏览器允许保存网站数据。";
  }
}

export function clearLocalState(storage: StorageLike) {
  storage.removeItem(STORAGE_KEY);
}

export function volumeKey(grade: number, term: Term) {
  return `${grade}-${term}`;
}

function volumeWords(words: WordLexeme[], grade: number, term: Term) {
  return words
    .filter((word) => word.grade === grade && word.term === term)
    .sort((left, right) => left.unit - right.unit || left.lessonOrder - right.lessonOrder);
}

function buildPlan(
  state: LocalLearningState,
  settings: LearningSettings,
  date: string,
  words: WordLexeme[],
): LocalDailyPlan | null {
  const available = volumeWords(words, settings.grade, settings.term);
  if (!available.length) return null;
  const key = volumeKey(settings.grade, settings.term);
  const cursor = (state.cursors[key] || 0) % available.length;
  const count = Math.min(settings.dailyCount, available.length);
  const wordIds = Array.from({ length: count }, (_, index) => available[(cursor + index) % available.length].id);
  return {
    date,
    grade: settings.grade,
    term: settings.term,
    count,
    wordIds,
    startedAt: null,
    completedAt: null,
    progress: Object.fromEntries(wordIds.map((wordId) => [wordId, { attempts: 0, bestScore: 0, passed: false }])),
  };
}

export function ensurePlanForDate(
  state: LocalLearningState,
  date: string,
  words: WordLexeme[],
): LocalLearningState {
  if (!state.settings || state.plans[date]) return state;
  const plan = buildPlan(state, state.settings, date, words);
  if (!plan) return state;
  return { ...state, plans: { ...state.plans, [date]: plan }, updatedAt: new Date().toISOString() };
}

export function applySettings(
  state: LocalLearningState,
  settings: LearningSettings,
  date: string,
  words: WordLexeme[],
  now = new Date().toISOString(),
): { state: LocalLearningState; appliesToday: boolean } {
  const current = state.plans[date];
  const canRegenerate = !current || (!current.startedAt && !current.completedAt);
  let next: LocalLearningState = { ...state, settings, updatedAt: now };
  if (canRegenerate) {
    const plan = buildPlan(next, settings, date, words);
    if (plan) next = { ...next, plans: { ...next.plans, [date]: plan } };
  }
  return { state: next, appliesToday: canRegenerate };
}

export function recordSpellingAttempt(
  state: LocalLearningState,
  date: string,
  wordId: string,
  score: number,
  words: WordLexeme[],
  now = new Date().toISOString(),
): LocalLearningState {
  const plan = state.plans[date];
  const existing = plan?.progress[wordId];
  if (!plan || !existing || plan.completedAt) return state;

  const normalizedScore = Math.max(0, Math.min(100, Math.round(score)));
  const progress = {
    ...plan.progress,
    [wordId]: {
      attempts: existing.attempts + 1,
      bestScore: Math.max(existing.bestScore, normalizedScore),
      passed: existing.passed || normalizedScore === 100,
    },
  };
  const completed = plan.wordIds.every((id) => progress[id]?.passed);
  const nextPlan: LocalDailyPlan = {
    ...plan,
    startedAt: plan.startedAt || now,
    completedAt: completed ? now : null,
    progress,
  };

  let next: LocalLearningState = {
    ...state,
    plans: { ...state.plans, [date]: nextPlan },
    updatedAt: now,
  };

  if (completed && !state.checkins[date]) {
    const available = volumeWords(words, plan.grade, plan.term);
    const key = volumeKey(plan.grade, plan.term);
    const cursor = available.length ? ((state.cursors[key] || 0) + plan.wordIds.length) % available.length : 0;
    next = {
      ...next,
      cursors: { ...next.cursors, [key]: cursor },
      checkins: {
        ...next.checkins,
        [date]: { date, completedAt: now, wordCount: plan.wordIds.length },
      },
    };
  }

  return next;
}

function previousDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

export function streakFromCheckins(checkins: Record<string, LocalCheckin>, today: string) {
  let cursor = checkins[today] ? today : previousDate(today);
  let streak = 0;
  while (checkins[cursor]) {
    streak += 1;
    cursor = previousDate(cursor);
  }
  return streak;
}

export function encouragementFor(state: LocalLearningState, date: string) {
  const checkin = state.checkins[date];
  if (!checkin) return null;
  const total = Object.keys(state.checkins).length;
  const streak = streakFromCheckins(state.checkins, date);
  const headline = total === 1
    ? "第一颗小芽长出来了！"
    : streak >= 7
      ? `已经坚持 ${streak} 天，你正在变得越来越厉害！`
      : streak >= 2
        ? `连续学习第 ${streak} 天，坚持得真棒！`
        : "今天的学习任务完成啦！";
  return { headline, detail: `今天掌握了 ${checkin.wordCount} 个单词`, streak };
}
