import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "../../../db/index";
import { checkins, dailyPlans, planWords, practiceAttempts } from "../../../db/schema";
import { beijingDate } from "../../learning-utils";
import { getProfileFromRequest } from "../_shared";

export async function POST(request: NextRequest) {
  const profile = await getProfileFromRequest(request);
  if (!profile) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const planId = typeof body.planId === "string" ? body.planId : "";
  const wordId = typeof body.wordId === "string" ? body.wordId : "";
  const mode = body.mode === "reading" ? "reading" : body.mode === "spelling" ? "spelling" : null;
  const score = typeof body.score === "number" && Number.isInteger(body.score) ? Math.max(0, Math.min(100, body.score)) : null;
  if (!planId || !wordId || !mode || score == null) return NextResponse.json({ error: "练习数据不完整" }, { status: 400 });

  const db = getDb();
  const [plan] = await db.select().from(dailyPlans)
    .where(and(eq(dailyPlans.id, planId), eq(dailyPlans.profileId, profile.id))).limit(1);
  if (!plan) return NextResponse.json({ error: "未找到今日计划" }, { status: 404 });
  const [progress] = await db.select().from(planWords)
    .where(and(eq(planWords.planId, planId), eq(planWords.wordId, wordId))).limit(1);
  if (!progress) return NextResponse.json({ error: "这个单词不在今日计划中" }, { status: 404 });

  await db.insert(practiceAttempts).values({
    id: crypto.randomUUID(), profileId: profile.id, planId, wordId, mode, score,
    recognizedText: typeof body.recognizedText === "string" ? body.recognizedText.slice(0, 100) : null,
  });
  if (mode === "spelling") {
    await db.update(planWords).set({
      spellingBest: Math.max(progress.spellingBest, score), spellingPassed: progress.spellingPassed || score === 100,
    }).where(and(eq(planWords.planId, planId), eq(planWords.wordId, wordId)));
  } else {
    await db.update(planWords).set({
      readingBest: Math.max(progress.readingBest, score), readingPassed: progress.readingPassed || score >= 90,
    }).where(and(eq(planWords.planId, planId), eq(planWords.wordId, wordId)));
  }

  const allProgress = await db.select().from(planWords).where(eq(planWords.planId, planId));
  const completed = allProgress.length > 0 && allProgress.every((item) =>
    item.wordId === wordId
      ? (mode === "spelling" ? score === 100 || item.spellingPassed : score >= 90 || item.readingPassed) &&
        (mode === "spelling" ? item.readingPassed : item.spellingPassed)
      : item.spellingPassed && item.readingPassed,
  );
  if (completed && plan.status !== "completed") {
    const completedAt = new Date().toISOString();
    await db.update(dailyPlans).set({ status: "completed", completedAt }).where(eq(dailyPlans.id, planId));
    await db.insert(checkins).values({ profileId: profile.id, planDate: plan.planDate || beijingDate(), completedAt }).onConflictDoNothing();
  }
  return NextResponse.json({ ok: true, completed });
}

