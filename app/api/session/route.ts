import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "../../../db/index";
import { profiles } from "../../../db/schema";
import {
  createLearningCode, createSessionValue, getProfileFromRequest, hashLearningCode, normalizeCode,
  profileJson, safeNickname, SESSION_COOKIE, SESSION_SECONDS,
} from "../_shared";

function setSession(response: NextResponse, value: string) {
  response.cookies.set(SESSION_COOKIE, value, {
    httpOnly: true, secure: true, sameSite: "lax", maxAge: SESSION_SECONDS, path: "/",
  });
}

export async function GET(request: NextRequest) {
  const profile = await getProfileFromRequest(request);
  return profile
    ? NextResponse.json({ profile: profileJson(profile) })
    : NextResponse.json({ profile: null }, { status: 401 });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const db = getDb();

  if (body.action === "create") {
    const code = createLearningCode();
    const profile = {
      id: crypto.randomUUID(), codeHash: await hashLearningCode(code), nickname: safeNickname(body.nickname),
      accent: "en-US" as const, codeVersion: 1,
    };
    await db.insert(profiles).values(profile);
    const response = NextResponse.json({ profile: profileJson({ ...profile, createdAt: new Date().toISOString() }), learningCode: code });
    setSession(response, await createSessionValue(profile.id, profile.codeVersion));
    return response;
  }

  if (body.action === "unlock") {
    const code = normalizeCode(body.code);
    if (code.length !== 10) return NextResponse.json({ error: "请输入10位学习码" }, { status: 400 });
    const [profile] = await db.select().from(profiles).where(eq(profiles.codeHash, await hashLearningCode(code))).limit(1);
    if (!profile) return NextResponse.json({ error: "学习码不正确，请再检查一次" }, { status: 401 });
    const response = NextResponse.json({ profile: profileJson(profile) });
    setSession(response, await createSessionValue(profile.id, profile.codeVersion));
    return response;
  }

  if (body.action === "rotate") {
    const current = await getProfileFromRequest(request);
    if (!current) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    const code = createLearningCode();
    const nextVersion = current.codeVersion + 1;
    await db.update(profiles).set({ codeHash: await hashLearningCode(code), codeVersion: nextVersion }).where(eq(profiles.id, current.id));
    const response = NextResponse.json({ learningCode: code });
    setSession(response, await createSessionValue(current.id, nextVersion));
    return response;
  }

  return NextResponse.json({ error: "不支持的操作" }, { status: 400 });
}

export async function PATCH(request: NextRequest) {
  const profile = await getProfileFromRequest(request);
  if (!profile) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const accent = body.accent === "en-GB" ? "en-GB" : "en-US";
  const nickname = safeNickname(body.nickname ?? profile.nickname);
  await getDb().update(profiles).set({ accent, nickname }).where(eq(profiles.id, profile.id));
  return NextResponse.json({ profile: { id: profile.id, nickname, accent } });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", maxAge: 0, path: "/" });
  return response;
}

