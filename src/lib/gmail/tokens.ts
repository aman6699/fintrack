import type { createClient } from "@/lib/supabase/server";
import { decryptTokens, encryptTokens } from "@/lib/gmail/oauth";

type SupabaseServerClient=NonNullable<Awaited<ReturnType<typeof createClient>>>;
type Tokens={access_token:string;refresh_token?:string;expires_at:number;scope?:string};
const log=(event:string,fields:Record<string,unknown>)=>console.info("[gmail-token]",JSON.stringify({event,...fields}));

export async function getGmailAccessToken(db:SupabaseServerClient,userId:string,forceRefresh=false){
 const {data,error}=await db.from("gmail_connections").select("encrypted_tokens").eq("user_id",userId).maybeSingle();
 if(error){console.error("[gmail-token]",JSON.stringify({event:"connection_read_failed",code:error.code,message:error.message.slice(0,200)}));throw new Error("gmail_connection_unavailable");}if(!data)throw new Error("gmail_disconnected");
 let tokens=decryptTokens<Tokens>(data.encrypted_tokens);
 if(!forceRefresh&&tokens.expires_at>Date.now()+60_000)return tokens.access_token;
 if(!tokens.refresh_token)throw new Error("gmail_reconnect_required");
 log("refresh_attempt",{forced:forceRefresh});let response:Response;
 try{response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.GOOGLE_OAUTH_CLIENT_ID!,client_secret:process.env.GOOGLE_OAUTH_CLIENT_SECRET!,refresh_token:tokens.refresh_token,grant_type:"refresh_token"}),cache:"no-store",signal:AbortSignal.timeout(10_000)});}catch(error){log("refresh_failed",{reason:error instanceof Error?error.name:"unknown",network:true});throw new Error("gmail_refresh_failed");}
 if(!response.ok){let code="";try{const body=await response.json() as {error?:string};code=body.error??"";}catch{/* Ignore non-JSON upstream errors. */}log("refresh_failed",{httpStatus:response.status,reason:code||"unavailable"});if(code==="invalid_grant")throw new Error("gmail_reconnect_required");throw new Error("gmail_refresh_failed");}
 const refreshed=await response.json() as {access_token:string;expires_in:number;scope?:string};
 tokens={...tokens,...refreshed,expires_at:Date.now()+refreshed.expires_in*1000};
 const {error:updateError}=await db.from("gmail_connections").update({encrypted_tokens:encryptTokens(tokens),updated_at:new Date().toISOString()}).eq("user_id",userId);
 if(updateError){console.error("[gmail-token]",JSON.stringify({event:"refresh_token_persist_failed",code:updateError.code,message:updateError.message.slice(0,200)}));throw new Error("gmail_refresh_save_failed");}log("refresh_succeeded",{forced:forceRefresh});return tokens.access_token;
}
