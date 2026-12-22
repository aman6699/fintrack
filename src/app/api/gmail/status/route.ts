import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { decryptTokens, encryptTokens } from "@/lib/gmail/oauth";

export async function GET(){
 const db=await createClient();if(!db)return NextResponse.json({configured:false,connected:false});
 const {data:{user}}=await db.auth.getUser();if(!user)return NextResponse.json({error:"unauthorized"},{status:401});
 const {data,error}=await db.from("gmail_connections").select("connected_at,encrypted_tokens").eq("user_id",user.id).maybeSingle();
 if(error)return NextResponse.json({error:"status_unavailable"},{status:500});
 const configured=Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID&&process.env.GOOGLE_OAUTH_CLIENT_SECRET&&process.env.GOOGLE_OAUTH_REDIRECT_URI&&process.env.GMAIL_TOKEN_ENCRYPTION_KEY&&process.env.GMAIL_OAUTH_STATE_SECRET);
 if(!data)return NextResponse.json({configured,connected:false});
 try{
  const tokens=decryptTokens<{access_token:string;refresh_token?:string;expires_at:number}>(data.encrypted_tokens);
  if(tokens.expires_at<Date.now()+60_000){
   if(!tokens.refresh_token)return NextResponse.json({configured,connected:false,reauthorizationRequired:true});
   console.info("[gmail-status]",JSON.stringify({event:"refresh_attempt",stage:"token_refresh"}));let refreshed:Response;try{refreshed=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.GOOGLE_OAUTH_CLIENT_ID!,client_secret:process.env.GOOGLE_OAUTH_CLIENT_SECRET!,refresh_token:tokens.refresh_token,grant_type:"refresh_token"}),cache:"no-store",signal:AbortSignal.timeout(10_000)});}catch(error){console.warn("[gmail-status]",JSON.stringify({event:"refresh_failed",stage:"token_refresh",reason:error instanceof Error?error.name:"unknown",temporary:true}));return NextResponse.json({configured,connected:true,refreshPending:true});}
   if(!refreshed.ok){let code="";try{const body=await refreshed.json() as {error?:string};code=body.error??"";}catch{/* Keep the connection on an unparseable upstream error. */}console.warn("[gmail-status]",JSON.stringify({event:"refresh_failed",stage:"token_refresh",httpStatus:refreshed.status,reason:code||"unavailable",reauthorizationRequired:code==="invalid_grant"}));return NextResponse.json({configured,connected:code!=="invalid_grant",reauthorizationRequired:code==="invalid_grant"});}
   const update=await refreshed.json() as {access_token:string;expires_in:number;scope?:string};
   const {error:updateError}=await db.from("gmail_connections").update({encrypted_tokens:encryptTokens({...tokens,...update,expires_at:Date.now()+update.expires_in*1000}),updated_at:new Date().toISOString()}).eq("user_id",user.id);
   console.info("[gmail-status]",JSON.stringify({event:updateError?"refresh_token_persist_failed":"refresh_succeeded",stage:"token_refresh",databaseCode:updateError?.code??null}));
   if(updateError)return NextResponse.json({configured,connected:true,refreshPending:true});
  }
  return NextResponse.json({configured,connected:true,connectedAt:data.connected_at});
 }catch{return NextResponse.json({error:"status_unavailable"},{status:500});}
}
