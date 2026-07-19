import { asc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "../../../db/index";
import { checkins } from "../../../db/schema";
import { getProfileFromRequest } from "../_shared";

export async function GET(request: NextRequest) {
  const profile = await getProfileFromRequest(request);
  if (!profile) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const rows = await getDb().select().from(checkins).where(eq(checkins.profileId, profile.id)).orderBy(asc(checkins.planDate));
  return NextResponse.json({ checkins: rows.map((row) => ({ date: row.planDate, completedAt: row.completedAt })) });
}

