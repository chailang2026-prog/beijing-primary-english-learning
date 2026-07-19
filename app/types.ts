export const WORD_CATEGORIES = [
  "人物家庭", "身体健康", "学校用品", "家具家居", "食物饮料", "动物植物",
  "衣物颜色", "数字时间", "天气自然", "地点建筑", "交通工具", "运动爱好",
  "动作", "描述词", "日常表达", "节日文化", "其他",
] as const;

export type WordCategory = (typeof WORD_CATEGORIES)[number];
export type Term = "上" | "下";
export type Accent = "en-US" | "en-GB";
export type ReviewStatus = "pending" | "reviewed";

export interface WordLexeme {
  id: string;
  english: string;
  chinese: string;
  grade: number;
  term: Term;
  unit: number;
  lessonOrder: number;
  primaryCategory: WordCategory;
  tags: string[];
  textbookVersion: string;
  publicSources: string[];
  reviewStatus: ReviewStatus;
}

export interface PlanWordProgress {
  wordId: string;
  position: number;
  spellingBest: number;
  spellingPassed: boolean;
  readingBest: number;
  readingPassed: boolean;
}

export interface DailyPlan {
  id: string;
  date: string;
  status: "active" | "completed";
  completedAt: string | null;
  words: PlanWordProgress[];
}

export interface Profile {
  id: string;
  nickname: string;
  accent: Accent;
}

