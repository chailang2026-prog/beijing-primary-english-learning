import { and, asc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "../../../db/index";
import { dailyPlans, planWords } from "../../../db/schema";
import { beijingDate } from "../../learning-utils";
import { WORDS_BY_ID } from "../../words";
import { getProfileFromRequest } from "../_shared";

async function readPlan(profileId: string, planDate: string) {
  const db = getDb();
  const [plan] = await db.select().from(dailyPlans)
    .where(and(eq(dailyPlans.profileId, profileId), eq(dailyPlans.planDate, planDate))).limit(1);
  if (!plan) return null;
  const words = await db.select().from(planWords).where(eq(planWords.planId, plan.id)).orderBy(asc(planWords.position));
  return {
    id: plan.id, date: plan.planDate, status: plan.status, completedAt: plan.completedAt,
    words: words.map((item) => ({
      wordId: item.wordId, position: item.position, spellingBest: item.spellingBest,
      spellingPassed: item.spellingPassed, readingBest: item.readingBest, readingPassed: item.readingPassed,
    })),
  };
}

export async function GET(request: NextRequest) {
  const profile = await getProfileFromRequest(request);
  if (!profile) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const date = request.nextUrl.searchParams.get("date") || beijingDate();
  return NextResponse.json({ plan: await readPlan(profile.id, date) });
}

export async function POST(request: NextRequest) {
  const profile = await getProfileFromRequest(request);
  if (!profile) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { wordIds?: unknown };
  const ids = Array.isArray(body.wordIds)
    ? [...new Set(body.wordIds.filter((id): id is string => typeof id === "string" && WORDS_BY_ID.has(id)))].slice(0, 50)
    : [];
  if (!ids.length) return NextResponse.json({ error: "请至少选择1个单词" }, { status: 400 });

  const db = getDb();
  const today = beijingDate();
  let [plan] = await db.select().from(dailyPlans)
    .where(and(eq(dailyPlans.profileId, profile.id), eq(dailyPlans.planDate, today))).limit(1);
  if (plan?.status === "completed") return NextResponse.json({ error: "今日计划已完成，明天再继续吧" }, { status: 409 });

  if (!plan) {
    plan = { id: crypto.randomUUID(), profileId: profile.id, planDate: today, status: "active", createdAt: new Date().toISOString(), completedAt: null };
    await db.insert(dailyPlans).values(plan);
  } else {
    await db.delete(planWords).where(eq(planWords.planId, plan.id));
  }
  await db.insert(planWords).values(ids.map((wordId, position) => ({ planId: plan.id, wordId, position })));
  return NextResponse.json({ plan: await readPlan(profile.id, today) });
}

