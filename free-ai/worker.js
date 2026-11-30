// JARVIS Free AI — dedicated Worker; never falls back to OpenAI.
const MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const ORIGIN = "https://mkbmh.github.io";
const PROVIDER = "jarvis-workers-ai-v1";
const headers = {"Access-Control-Allow-Origin": ORIGIN,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Max-Age":"600","Vary":"Origin","Cache-Control":"no-store","Content-Type":"application/json; charset=utf-8"};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers});}
async function equal(a,b){
  const enc=new TextEncoder();
  const x=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(a)));
  const y=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(b)));
  let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
export default {async fetch(request,env){
  const url=new URL(request.url),origin=request.headers.get("Origin");
  if(origin && origin!==ORIGIN)return json({error:"Origin not allowed"},403);
  if(request.method==="OPTIONS"){
    if(origin!==ORIGIN || !["/api/chat","/api/health"].includes(url.pathname))return json({error:"Not allowed"},403);
    return new Response(null,{status:204,headers});
  }
  const ready=env.FREE_PLAN_CONFIRMED==="yes" && typeof env.JARVIS_ACCESS_TOKEN==="string" && env.JARVIS_ACCESS_TOKEN.length>=16 && !!env.AI;
  if(request.method==="GET" && url.pathname==="/api/health"){
    // Report only configuration status; never expose secret values or lengths.
    const checks={freePlanConfirmation:env.FREE_PLAN_CONFIRMED==="yes",accessTokenConfigured:typeof env.JARVIS_ACCESS_TOKEN==="string" && env.JARVIS_ACCESS_TOKEN.length>=16,aiBinding:!!env.AI};
    return json({provider:PROVIDER,ready,model:MODEL,paidFallback:false,checks},ready?200:503);
  }
  if(url.pathname!=="/api/chat")return json({error:"Not found"},404);
  if(request.method!=="POST")return json({error:"Method not allowed"},405);
  if(origin!==ORIGIN)return json({error:"Origin not allowed"},403);
  if(!ready)return json({error:"Confirm Workers Free plan, set AI binding and strong access token"},503);
  const auth=request.headers.get("Authorization")||"";
  if(auth.length>1024 || !auth.startsWith("Bearer ") || !await equal(auth.slice(7),env.JARVIS_ACCESS_TOKEN))return json({error:"Unauthorized"},401);
  const contentType=request.headers.get("Content-Type")||"";
  if(!contentType.toLowerCase().startsWith("application/json"))return json({error:"JSON required"},415);
  const reader=request.body?.getReader();if(!reader)return json({error:"Missing body"},400);
  let bytes=0,body="";const decoder=new TextDecoder();
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>20000){await reader.cancel();return json({error:"Request too large"},413);}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}catch{return json({error:"Invalid body"},400);}
  let input;try{input=JSON.parse(body);}catch{return json({error:"Invalid JSON"},400);}
  if(typeof input?.message!=="string"||!input.message.trim()||input.message.length>4000)return json({error:"Message must be 1–4000 characters"},400);
  try{
    const result=await env.AI.run(MODEL,{messages:[{role:"system",content:"You are JARVIS, a concise personal assistant. Be truthful about uncertainty. You have no live device access, tools, or current data unless supplied."},{role:"user",content:input.message}],max_tokens:512,temperature:0.3});
    if(typeof result?.response!=="string"||!result.response.trim())return json({error:"No model reply"},502);
    return json({reply:result.response,provider:PROVIDER,model:MODEL});
  }catch(e){
    const code=Number(e?.code),status=Number(e?.status||e?.statusCode);
    if(status===429||code===3036||/quota|rate limit|allocation|3036/i.test(String(e?.message||"")))return json({error:"Free allowance or rate limit reached; no paid fallback"},429);
    return json({error:"Workers AI unavailable; no paid fallback"},502);
  }
}};

// Initial Git-connected deployment: 2026-11-30.
