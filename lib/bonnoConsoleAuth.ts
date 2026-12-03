// 煩悩オークション運営コンソールの認証。
// サイト全体のADMIN_PASSWORD（checkAdmin）に加えて、イベント単位で発行できる
// 専用パスワード（routes.bonno_console_password）でもログインできるようにする。
// これにより「このイベントの煩悩オークションだけ運営する人」に、サイト全体の
// 管理権限（他イベントの削除・顧客情報等）を渡さずにコンソール操作を任せられる。
import type { NextRequest } from 'next/server';
import { checkAdmin } from '@/lib/adminAuth';

export interface BonnoConsoleAuthResult {
  authorized: boolean;
  isMaster: boolean;
}

export async function checkBonnoConsoleAuth(req: NextRequest, eventSlug: string): Promise<BonnoConsoleAuthResult> {
  if (checkAdmin(req)) return { authorized: true, isMaster: true };

  const provided = req.headers.get('x-admin-password');
  if (!provided || !eventSlug) return { authorized: false, isMaster: false };

  const { supabaseServer } = await import('@/lib/supabase/server');
  const { data } = await supabaseServer
    .from('routes')
    .select('bonno_console_password')
    .eq('event_slug', eventSlug)
    .maybeSingle();

  const scopedPassword = data?.bonno_console_password as string | null | undefined;
  const authorized = Boolean(scopedPassword) && provided === scopedPassword;
  return { authorized, isMaster: false };
}
