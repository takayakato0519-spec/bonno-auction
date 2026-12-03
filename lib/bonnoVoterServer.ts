// 煩悩オークション：BONNO投資の匿名識別子（voter_token）をサーバー側で解決する共通ロジック。
// httpOnly cookieを正として使う：一度発行したらクライアントが何を送ってきても
// cookieの値を優先する（localStorageが効かない環境やリセットされた場合に、
// 予算が無限にリセットされてしまうのを防ぐ）。cookie未設定の初回のみ、
// クライアント提示のtoken（またはランダム生成）を採用してcookieに固定する。
import type { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';

export const BONNO_VOTER_COOKIE = 'bonno_voter_token';
const VOTER_COOKIE_MAX_AGE = 60 * 60 * 24 * 180; // 180日

export function resolveVoterToken(req: NextRequest, clientToken: string | undefined): { token: string; isNew: boolean } {
  const cookieToken = req.cookies.get(BONNO_VOTER_COOKIE)?.value;
  if (cookieToken) return { token: cookieToken, isNew: false };
  const token = clientToken && clientToken.length > 0 ? clientToken : randomUUID();
  return { token, isNew: true };
}

export function withVoterCookie<T extends NextResponse>(res: T, token: string, isNew: boolean): T {
  if (isNew) {
    res.cookies.set(BONNO_VOTER_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: VOTER_COOKIE_MAX_AGE,
      path: '/',
    });
  }
  return res;
}
