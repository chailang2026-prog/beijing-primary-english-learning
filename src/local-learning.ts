import type { Term, WordLexeme } from "./types";

export const STORAGE_KEY = "ciya.local-learning.v3";
export const LEGACY_STORAGE_KEY = "ciya.local-learning.v2";
export const STATE_VERSION = 3 as const;
export const DAILY_COUNTS = [3, 5, 8, 10] as const;
export const MAX_EXTRA_WORDS = 10;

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

export interface LocalReviewPlan {
  date: string;
  targetCount: number;
  wordIds: string[];
  startedAt: string | null;
  completedAt: string | null;
  progress: Record<string, LocalWordProgress>;
}

export interface LocalExtraPlan extends LocalDailyPlan {
  id: string;
}

export interface LocalWordMastery {
  firstPassedDate: string;
  lastPracticedDate: string;
  lastReviewedDate: string | null;
  reviewCount: number;
  lapseCount: number;
  nextReviewDate: string;
  priority: boolean;
}

export interface LocalCheckin {
  date: string;
  completedAt: string;
  wordCount: number;
  reviewWordCount: number;
}

export interface LocalLearningState {
  version: typeof STATE_VERSION;
  settings: LearningSettings | null;
  cursors: Record<string, number>;
  plans: Record<string, LocalDailyPlan>;
  reviewPlans: Record<string, LocalReviewPlan>;
  extraPlans: Record<string, LocalExtraPlan[]>;
  mastery: Record<string, LocalWordMastery>;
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

type LegacyState = Omit<LocalLearningState, "version" | "reviewPlans" | "extraPlans" | "mastery" | "checkins"> & {
  version: 2;
  checkins: Record<string, Omit<LocalCheckin, "reviewWordCount">>;
};

export function createInitialState(now = new Date().toISOString()): LocalLearningState {
  return {
    version: STATE_VERSION,
    settings: null,
    cursors: {},
    plans: {},
    reviewPlans: {},
    extraPlans: {},
    mastery: {},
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

function validDailyPlan(value: unknown): value is LocalDailyPlan {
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

function validReviewPlan(value: unknown): value is LocalReviewPlan {
  if (!isPlainObject(value)
    || typeof value.date !== "string"
    || !Number.isInteger(value.targetCount)
    || !Array.isArray(value.wordIds)
    || value.wordIds.some((id) => typeof id !== "string")
    || (value.startedAt !== null && typeof value.startedAt !== "string")
    || (value.completedAt !== null && typeof value.completedAt !== "string")
    || !isPlainObject(value.progress)) return false;
  return Object.values(value.progress).every(validProgress);
}

function validExtraPlan(value: unknown): value is LocalExtraPlan {
  return isPlainObject(value) && typeof value.id === "string" && validDailyPlan(value);
}

function validMastery(value: unknown): value is LocalWordMastery {
  return isPlainObject(value)
    && typeof value.firstPassedDate === "string"
    && typeof value.lastPracticedDate === "string"
    && (value.lastReviewedDate === null || typeof value.lastReviewedDate === "string")
    && Number.isInteger(value.reviewCount)
    && Number(value.reviewCount) >= 0
    && Number.isInteger(value.lapseCount)
    && Number(value.lapseCount) >= 0
    && typeof value.nextReviewDate === "string"
    && typeof value.priority === "boolean";
}

function validCheckin(value: unknown, allowLegacy = false): boolean {
  return isPlainObject(value)
    && typeof value.date === "string"
    && typeof value.completedAt === "string"
    && Number.isInteger(value.wordCount)
    && Number(value.wordCount) > 0
    && (allowLegacy || (Number.isInteger(value.reviewWordCount) && Number(value.reviewWordCount) >= 0));
}

function validBaseState(value: Record<string, unknown>, allowLegacy: boolean) {
  return (value.settings === null || validSettings(value.settings))
    && isPlainObject(value.cursors)
    && Object.values(value.cursors).every((cursor) => Number.isInteger(cursor) && Number(cursor) >= 0)
    && isPlainObject(value.plans)
    && Object.values(value.plans).every(validDailyPlan)
    && isPlainObject(value.checkins)
    && Object.values(value.checkins).every((checkin) => validCheckin(checkin, allowLegacy))
    && typeof value.updatedAt === "string";
}

export function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function migrateLegacyState(value: Record<string, unknown>): LocalLearningState {
  if (value.version !== 2 || !validBaseState(value, true)) throw new Error("invalid-state");
  const legacy = value as unknown as LegacyState;
  const mastery: Record<string, LocalWordMastery> = {};
  Object.entries(legacy.plans)
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([date, plan]) => {
      plan.wordIds.forEach((wordId) => {
        if (!plan.progress[wordId]?.passed) return;
        const existing = mastery[wordId];
        mastery[wordId] = existing
          ? { ...existing, lastPracticedDate: date, nextReviewDate: addDays(date, 1) }
          : {
            firstPassedDate: date,
            lastPracticedDate: date,
            lastReviewedDate: null,
            reviewCount: 0,
            lapseCount: 0,
            nextReviewDate: addDays(date, 1),
            priority: false,
          };
      });
    });
  return {
    version: STATE_VERSION,
    settings: legacy.settings,
    cursors: legacy.cursors,
    plans: legacy.plans,
    reviewPlans: {},
    extraPlans: {},
    mastery,
    checkins: Object.fromEntries(Object.entries(legacy.checkins).map(([date, checkin]) => [date, { ...checkin, reviewWordCount: 0 }])),
    updatedAt: legacy.updatedAt,
  };
}

export function parseStoredState(raw: string): LocalLearningState {
  const value = JSON.parse(raw) as unknown;
  if (!isPlainObject(value)) throw new Error("invalid-state");
  if (value.version === 2) return migrateLegacyState(value);
  if (value.version !== STATE_VERSION
    || !validBaseState(value, false)
    || !isPlainObject(value.reviewPlans)
    || Object.values(value.reviewPlans).some((plan) => !validReviewPlan(plan))
    || !isPlainObject(value.extraPlans)
    || Object.values(value.extraPlans).some((plans) => !Array.isArray(plans) || plans.some((plan) => !validExtraPlan(plan)))
    || !isPlainObject(value.mastery)
    || Object.values(value.mastery).some((mastery) => !validMastery(mastery))) {
    throw new Error("invalid-state");
  }
  return value as unknown as LocalLearningState;
}

export function loadLocalState(storage: StorageLike): LoadResult {
  try {
    const current = storage.getItem(STORAGE_KEY);
    if (current) return { state: parseStoredState(current), error: null };
    const legacy = storage.getItem(LEGACY_STORAGE_KEY);
    return { state: legacy ? parseStoredState(legacy) : createInitialState(), error: null };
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
  storage.removeItem(LEGACY_STORAGE_KEY);
}

export function volumeKey(grade: number, term: Term) {
  return `${grade}-${term}`;
}

function volumeWords(words: WordLexeme[], grade: number, term: Term) {
  return words
    .filter((word) => word.grade === grade && word.term === term)
    .sort((left, right) => left.unit - right.unit || left.lessonOrder - right.lessonOrder);
}

function planProgress(wordIds: string[]) {
  return Object.fromEntries(wordIds.map((wordId) => [wordId, { attempts: 0, bestScore: 0, passed: false }]));
}

function sequentialWordIds(
  state: LocalLearningState,
  grade: number,
  term: Term,
  count: number,
  words: WordLexeme[],
  excluded = new Set<string>(),
) {
  const available = volumeWords(words, grade, term);
  if (!available.length) return [];
  const key = volumeKey(grade, term);
  const cursor = (state.cursors[key] || 0) % available.length;
  const unmastered = available.filter((word) => !state.mastery[word.id] && !excluded.has(word.id));
  const requireUnmastered = unmastered.length > 0;
  const result: string[] = [];
  for (let offset = 0; offset < available.length && result.length < count; offset += 1) {
    const word = available[(cursor + offset) % available.length];
    if (excluded.has(word.id) || (requireUnmastered && state.mastery[word.id])) continue;
    result.push(word.id);
  }
  return result;
}

function buildPlan(state: LocalLearningState, settings: LearningSettings, date: string, words: WordLexeme[]) {
  const wordIds = sequentialWordIds(state, settings.grade, settings.term, settings.dailyCount, words);
  if (!wordIds.length) return null;
  return {
    date,
    grade: settings.grade,
    term: settings.term,
    count: wordIds.length,
    wordIds,
    startedAt: null,
    completedAt: null,
    progress: planProgress(wordIds),
  } satisfies LocalDailyPlan;
}

export function reviewQuotaForCompletedDays(completedDays: number) {
  if (completedDays <= 0) return 0;
  if (completedDays <= 2) return 3;
  if (completedDays <= 5) return 5;
  if (completedDays <= 12) return 8;
  return 10;
}

function buildReviewPlan(state: LocalLearningState, date: string, now: string): LocalReviewPlan {
  if (state.checkins[date]) return { date, targetCount: 0, wordIds: [], startedAt: null, completedAt: state.checkins[date].completedAt, progress: {} };
  const completedDays = Object.keys(state.checkins).filter((item) => item < date).length;
  const targetCount = reviewQuotaForCompletedDays(completedDays);
  const excluded = new Set(state.plans[date]?.wordIds || []);
  const wordIds = Object.entries(state.mastery)
    .filter(([wordId, mastery]) => !excluded.has(wordId) && mastery.firstPassedDate < date && mastery.nextReviewDate <= date)
    .sort(([leftId, left], [rightId, right]) => Number(right.priority) - Number(left.priority)
      || left.nextReviewDate.localeCompare(right.nextReviewDate)
      || (left.lastReviewedDate || left.firstPassedDate).localeCompare(right.lastReviewedDate || right.firstPassedDate)
      || leftId.localeCompare(rightId))
    .slice(0, targetCount)
    .map(([wordId]) => wordId);
  return {
    date,
    targetCount,
    wordIds,
    startedAt: null,
    completedAt: wordIds.length ? null : now,
    progress: planProgress(wordIds),
  };
}

export function ensurePlanForDate(state: LocalLearningState, date: string, words: WordLexeme[], now = new Date().toISOString()) {
  if (!state.settings) return state;
  const settings = state.settings;
  let next = state;
  if (!next.plans[date]) {
    const plan = buildPlan(next, settings, date, words);
    if (plan) next = { ...next, plans: { ...next.plans, [date]: plan }, updatedAt: now };
  }
  if (!next.reviewPlans[date]) {
    const reviewPlan = buildReviewPlan(next, date, now);
    next = { ...next, reviewPlans: { ...next.reviewPlans, [date]: reviewPlan }, updatedAt: now };
  }
  return next;
}

export function applySettings(
  state: LocalLearningState,
  settings: LearningSettings,
  date: string,
  words: WordLexeme[],
  now = new Date().toISOString(),
): { state: LocalLearningState; appliesToday: boolean } {
  const current = state.plans[date];
  const review = state.reviewPlans[date];
  const canRegenerate = !state.checkins[date]
    && (!current || (!current.startedAt && !current.completedAt))
    && (!review || !review.startedAt);
  let next: LocalLearningState = { ...state, settings, updatedAt: now };
  if (canRegenerate) {
    const plan = buildPlan(next, settings, date, words);
    if (plan) {
      const reviewPlans = { ...next.reviewPlans };
      delete reviewPlans[date];
      next = { ...next, plans: { ...next.plans, [date]: plan }, reviewPlans };
    }
  }
  return { state: ensurePlanForDate(next, date, words, now), appliesToday: canRegenerate };
}

function updatedProgress(existing: LocalWordProgress, score: number) {
  const normalizedScore = Math.max(0, Math.min(100, Math.round(score)));
  return {
    attempts: existing.attempts + 1,
    bestScore: Math.max(existing.bestScore, normalizedScore),
    passed: existing.passed || normalizedScore === 100,
  };
}

function masteryAfterLearning(existing: LocalWordMastery | undefined, date: string): LocalWordMastery {
  if (existing) return { ...existing, lastPracticedDate: date };
  return {
    firstPassedDate: date,
    lastPracticedDate: date,
    lastReviewedDate: null,
    reviewCount: 0,
    lapseCount: 0,
    nextReviewDate: addDays(date, 1),
    priority: false,
  };
}

function cursorAfterWords(state: LocalLearningState, grade: number, term: Term, wordIds: string[], words: WordLexeme[]) {
  const available = volumeWords(words, grade, term);
  if (!available.length || !wordIds.length) return state.cursors[volumeKey(grade, term)] || 0;
  const lastIndex = available.findIndex((word) => word.id === wordIds[wordIds.length - 1]);
  return lastIndex < 0 ? state.cursors[volumeKey(grade, term)] || 0 : (lastIndex + 1) % available.length;
}

function maybeCheckin(state: LocalLearningState, date: string, words: WordLexeme[], now: string) {
  if (state.checkins[date]) return state;
  const plan = state.plans[date];
  const review = state.reviewPlans[date];
  if (!plan?.completedAt || (review?.wordIds.length && !review.completedAt)) return state;
  const key = volumeKey(plan.grade, plan.term);
  return {
    ...state,
    cursors: { ...state.cursors, [key]: cursorAfterWords(state, plan.grade, plan.term, plan.wordIds, words) },
    checkins: {
      ...state.checkins,
      [date]: { date, completedAt: now, wordCount: plan.wordIds.length, reviewWordCount: review?.wordIds.length || 0 },
    },
    updatedAt: now,
  };
}

export function recordSpellingAttempt(
  state: LocalLearningState,
  date: string,
  wordId: string,
  score: number,
  words: WordLexeme[],
  now = new Date().toISOString(),
) {
  const plan = state.plans[date];
  const existing = plan?.progress[wordId];
  if (!plan || !existing || plan.completedAt) return state;
  const nextWordProgress = updatedProgress(existing, score);
  const progress = { ...plan.progress, [wordId]: nextWordProgress };
  const completed = plan.wordIds.every((id) => progress[id]?.passed);
  let next: LocalLearningState = {
    ...state,
    plans: {
      ...state.plans,
      [date]: { ...plan, startedAt: plan.startedAt || now, completedAt: completed ? now : null, progress },
    },
    updatedAt: now,
  };
  if (!existing.passed && nextWordProgress.passed) {
    next = { ...next, mastery: { ...next.mastery, [wordId]: masteryAfterLearning(next.mastery[wordId], date) } };
  }
  return maybeCheckin(next, date, words, now);
}

const REVIEW_INTERVALS = [3, 7, 14, 30] as const;

export function recordReviewAttempt(
  state: LocalLearningState,
  date: string,
  wordId: string,
  score: number,
  words: WordLexeme[],
  now = new Date().toISOString(),
) {
  const plan = state.reviewPlans[date];
  const existing = plan?.progress[wordId];
  const mastery = state.mastery[wordId];
  if (!plan || !existing || !mastery || plan.completedAt) return state;
  const nextWordProgress = updatedProgress(existing, score);
  const progress = { ...plan.progress, [wordId]: nextWordProgress };
  const completed = plan.wordIds.every((id) => progress[id]?.passed);
  let nextMastery = mastery;
  if (score < 100) {
    nextMastery = {
      ...mastery,
      lastPracticedDate: date,
      lapseCount: mastery.lapseCount + 1,
      nextReviewDate: addDays(date, 1),
      priority: true,
    };
  } else if (!existing.passed) {
    const wrongEarlierToday = existing.attempts > 0;
    const reviewCount = mastery.reviewCount + 1;
    const interval = wrongEarlierToday ? 1 : REVIEW_INTERVALS[Math.min(reviewCount - 1, REVIEW_INTERVALS.length - 1)];
    nextMastery = {
      ...mastery,
      lastPracticedDate: date,
      lastReviewedDate: date,
      reviewCount,
      nextReviewDate: addDays(date, interval),
      priority: wrongEarlierToday,
    };
  }
  const next: LocalLearningState = {
    ...state,
    reviewPlans: {
      ...state.reviewPlans,
      [date]: { ...plan, startedAt: plan.startedAt || now, completedAt: completed ? now : null, progress },
    },
    mastery: { ...state.mastery, [wordId]: nextMastery },
    updatedAt: now,
  };
  return maybeCheckin(next, date, words, now);
}

export function extraPassedCount(state: LocalLearningState, date: string) {
  return (state.extraPlans[date] || []).reduce((total, plan) => total + plan.wordIds.filter((id) => plan.progress[id]?.passed).length, 0);
}

export function extraAssignedCount(state: LocalLearningState, date: string) {
  return (state.extraPlans[date] || []).reduce((total, plan) => total + plan.wordIds.length, 0);
}

export function activeExtraPlan(state: LocalLearningState, date: string) {
  return (state.extraPlans[date] || []).find((plan) => !plan.completedAt) || null;
}

function extraCandidateIds(state: LocalLearningState, date: string, words: WordLexeme[]) {
  const base = state.plans[date];
  if (!base || !state.checkins[date]) return [];
  const assigned = extraAssignedCount(state, date);
  const remaining = MAX_EXTRA_WORDS - assigned;
  if (remaining <= 0) return [];
  const excluded = new Set([base.wordIds, ...(state.extraPlans[date] || []).map((plan) => plan.wordIds)].flat());
  return sequentialWordIds(state, base.grade, base.term, Math.min(base.count, remaining), words, excluded);
}

export function nextExtraCount(state: LocalLearningState, date: string, words: WordLexeme[]) {
  return activeExtraPlan(state, date)?.wordIds.length || extraCandidateIds(state, date, words).length;
}

export function startExtraPlan(state: LocalLearningState, date: string, words: WordLexeme[], now = new Date().toISOString()) {
  const active = activeExtraPlan(state, date);
  if (active) return { state, planId: active.id };
  const base = state.plans[date];
  const wordIds = extraCandidateIds(state, date, words);
  if (!base || !wordIds.length) return { state, planId: null };
  const plans = state.extraPlans[date] || [];
  const plan: LocalExtraPlan = {
    id: `${date}-extra-${plans.length + 1}`,
    date,
    grade: base.grade,
    term: base.term,
    count: wordIds.length,
    wordIds,
    startedAt: null,
    completedAt: null,
    progress: planProgress(wordIds),
  };
  return {
    state: { ...state, extraPlans: { ...state.extraPlans, [date]: [...plans, plan] }, updatedAt: now },
    planId: plan.id,
  };
}

export function recordExtraAttempt(
  state: LocalLearningState,
  date: string,
  planId: string,
  wordId: string,
  score: number,
  words: WordLexeme[],
  now = new Date().toISOString(),
) {
  const plans = state.extraPlans[date] || [];
  const planIndex = plans.findIndex((plan) => plan.id === planId);
  const plan = plans[planIndex];
  const existing = plan?.progress[wordId];
  if (!plan || !existing || plan.completedAt) return state;
  const nextWordProgress = updatedProgress(existing, score);
  const progress = { ...plan.progress, [wordId]: nextWordProgress };
  const completed = plan.wordIds.every((id) => progress[id]?.passed);
  const nextPlan = { ...plan, startedAt: plan.startedAt || now, completedAt: completed ? now : null, progress };
  const nextPlans = plans.map((item, index) => index === planIndex ? nextPlan : item);
  let next: LocalLearningState = {
    ...state,
    extraPlans: { ...state.extraPlans, [date]: nextPlans },
    updatedAt: now,
  };
  if (!existing.passed && nextWordProgress.passed) {
    next = { ...next, mastery: { ...next.mastery, [wordId]: masteryAfterLearning(next.mastery[wordId], date) } };
  }
  if (completed) {
    const key = volumeKey(plan.grade, plan.term);
    next = { ...next, cursors: { ...next.cursors, [key]: cursorAfterWords(next, plan.grade, plan.term, plan.wordIds, words) } };
  }
  return next;
}

function previousDate(date: string) {
  return addDays(date, -1);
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
  const extra = extraPassedCount(state, date);
  const masteredToday = checkin.wordCount + extra;
  const headline = total === 1
    ? "第一颗小芽长出来了！"
    : streak >= 7
      ? `已经坚持 ${streak} 天，你正在变得越来越厉害！`
      : streak >= 2
        ? `连续学习第 ${streak} 天，坚持得真棒！`
        : "今天的学习任务完成啦！";
  return {
    headline,
    detail: extra ? `今天掌握了 ${masteredToday} 个单词，其中加练 ${extra} 个` : `今天掌握了 ${masteredToday} 个单词`,
    streak,
    masteredToday,
  };
}
