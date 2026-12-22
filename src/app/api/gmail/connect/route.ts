import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createState, GMAIL_SCOPE, googleOAuthReady } from "@/lib/gmail/oauth";

export async function GET(){
  const supabase=await createClient();if(!supabase)return NextResponse.redirect(new URL("/settings?gmail=unconfigured",process.env.NEXT_PUBLIC_APP_URL??"http://localhost:3000"));
  const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.redirect(new URL("/login",process.env.NEXT_PUBLIC_APP_URL??"http://localhost:3000"));
  if(!googleOAuthReady())return NextResponse.redirect(new URL("/settings?gmail=unconfigured",process.env.NEXT_PUBLIC_APP_URL??"http://localhost:3000"));
  const state=createState(user.id);const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id",process.env.GOOGLE_OAUTH_CLIENT_ID!);url.searchParams.set("redirect_uri",process.env.GOOGLE_OAUTH_REDIRECT_URI!);url.searchParams.set("response_type","code");url.searchParams.set("scope",GMAIL_SCOPE);url.searchParams.set("access_type","offline");url.searchParams.set("prompt","consent");url.searchParams.set("state",state);
  const response=NextResponse.redirect(url);response.cookies.set("fintrack_gmail_oauth_state",state,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/api/gmail/callback",maxAge:600});return response;
}
