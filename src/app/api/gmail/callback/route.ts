import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { decryptTokens, encryptTokens, googleOAuthReady, validateState } from "@/lib/gmail/oauth";

const settings=(request:NextRequest,status:string)=>new URL(`/settings?gmail=${status}`,request.url);
export async function GET(request:NextRequest){
  const supabase=await createClient();const {data:{user}}=supabase?await supabase.auth.getUser():{data:{user:null}};
  const state=request.nextUrl.searchParams.get("state")??"";const cookie=request.cookies.get("fintrack_gmail_oauth_state")?.value;
  const response=(status:string)=>{const r=NextResponse.redirect(settings(request,status));r.cookies.delete("fintrack_gmail_oauth_state");return r;};
  if(!user||!cookie||cookie!==state||!validateState(state,user.id))return response("state_error");
  if(request.nextUrl.searchParams.has("error"))return response(request.nextUrl.searchParams.get("error")==="access_denied"?"cancelled":"error");
  if(!supabase||!googleOAuthReady())return response("unconfigured");
  const code=request.nextUrl.searchParams.get("code");if(!code)return response("error");
  try{
    const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:process.env.GOOGLE_OAUTH_CLIENT_ID!,client_secret:process.env.GOOGLE_OAUTH_CLIENT_SECRET!,redirect_uri:process.env.GOOGLE_OAUTH_REDIRECT_URI!,grant_type:"authorization_code"}),cache:"no-store"});
    if(!tokenResponse.ok)return response("error");const tokens=await tokenResponse.json() as {access_token:string;refresh_token?:string;expires_in:number;scope:string;token_type:string};
    if(!tokens.scope?.split(" ").includes("https://www.googleapis.com/auth/gmail.readonly"))return response("scope_error");
    const {data:existing}=await supabase.from("gmail_connections").select("encrypted_tokens").eq("user_id",user.id).maybeSingle();
    const old=existing?decryptTokens<{refresh_token?:string}>(existing.encrypted_tokens):{};
    if(!tokens.refresh_token&&!old.refresh_token)return response("token_error");
    const {error}=await supabase.from("gmail_connections").upsert({user_id:user.id,encrypted_tokens:encryptTokens({...tokens,refresh_token:tokens.refresh_token??old.refresh_token,expires_at:Date.now()+tokens.expires_in*1000}),updated_at:new Date().toISOString()});
    if(error)return response("save_error");return response("connected");
  }catch{return response("error");}
}
