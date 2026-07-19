import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { getDb } from "../../db/index";
import { profiles } from "../../db/schema";

export const SESSION_COOKIE = "word_sprout_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 30;
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const encoder = new TextEncoder();

function secret() {
  const value = (env as unknown as { SESSION_SECRET?: string }).SESSION_SECRET;
  if (!value) throw new Error("SESSION_SECRET is not configured");
  return value;
}

async function hmac(value: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashLearningCode(code: string) {
  return hmac(code.replace(/[\s-]/g, "").toUpperCase());
}

export function createLearningCode() {
  const random = new Uint8Array(10);
  crypto.getRandomValues(random);
  return [...random].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

export async function createSessionValue(profileId: string, codeVersion: number) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const body = `${profileId}.${codeVersion}.${expires}`;
  return `${body}.${await hmac(body)}`;
}

export async function getProfileFromRequest(request: NextRequest) {
  const raw = request.cookies.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const [profileId, versionText, expiresText, signature] = raw.split(".");
  if (!profileId || !versionText || !expiresText || !signature) return null;
  if (Number(expiresText) <= Math.floor(Date.now() / 1000)) return null;
  const expected = await hmac(`${profileId}.${versionText}.${expiresText}`);
  if (expected !== signature) return null;
  const [profile] = await getDb().select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!profile || profile.codeVersion !== Number(versionText)) return null;
  return profile;
}

export function profileJson(profile: typeof profiles.$inferSelect) {
  return { id: profile.id, nickname: profile.nickname, accent: profile.accent };
}

export function normalizeCode(code: unknown) {
  return typeof code === "string" ? code.replace(/[\s-]/g, "").toUpperCase() : "";
}

export function safeNickname(value: unknown) {
  const nickname = typeof value === "string" ? value.trim().slice(0, 16) : "";
  return nickname || "小小学习家";
}
