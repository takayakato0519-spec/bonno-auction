import {notFound} from 'next/navigation';
import {supabaseServer} from '@/lib/supabase/server';
import BonnoInvest from '@/components/bonno/BonnoInvest';
import type {Route} from '@/lib/types';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:{slug:string}}){
 const {data}=await supabaseServer.from('routes').select('*').eq('event_slug',params.slug).eq('is_deleted',false).maybeSingle();
 if(!data||data.event_mode!=='bonno')notFound();
 const {bonno_console_password, ...publicRoute}=data;
 return <BonnoInvest route={{...publicRoute,bonno_console_password:null} as Route} />;
}
