import { createClient } from '@supabase/supabase-js';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
const key=process.env.SUPABASE_SERVICE_ROLE_KEY || 'local-placeholder';
export const supabaseServer=createClient(url,key,{auth:{persistSession:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})}});
export const supabaseServerFresh = supabaseServer;
