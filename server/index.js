import http from 'node:http';
import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const PORT = Number(process.env.PORT || 3000);
const CLIENT_ID = process.env.OPENAI_CLIENT_ID || '';
const CLIENT_SECRET = process.env.OPENAI_CLIENT_SECRET || '';
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const MODELS = (process.env.OPENAI_MODELS || 'gpt-5.1-mini,gpt-5.1').split(',').map(s => s.trim()).filter(Boolean);
const ORIGIN = process.env.PUBLIC_ORIGIN || 'http://localhost:8080';
const SSO = !!CLIENT_ID && !!SESSION_SECRET;
const callback = new URL('/auth/openai/callback', ORIGIN).href;
const pending = new Map();
const keys = createRemoteJWKSet(new URL('https://auth.openai.com/.well-known/jwks.json'));
const issuer = 'https://auth.openai.com';

if (CLIENT_ID && !SESSION_SECRET) throw new Error('SESSION_SECRET must be set with OPENAI_CLIENT_ID');
if (CLIENT_ID && !OPENAI_API_KEY) console.warn('SSO identity is enabled but generation requires OPENAI_API_KEY.');
if (OPENAI_API_KEY && !SSO && process.env.ALLOW_ANONYMOUS_AI !== 'true') console.warn('Anonymous AI generation is disabled unless ALLOW_ANONYMOUS_AI=true.');
const b64 = data => Buffer.from(data).toString('base64url');
const rand = () => b64(crypto.randomBytes(32));
const hash = data => b64(crypto.createHash('sha256').update(data).digest());
const sign = value => b64(crypto.createHmac('sha256', SESSION_SECRET).update(value).digest());
const cookie = (req, key) => (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(key+'='))?.slice(key.length+1);
const sameOrigin = req => {
  const origin = req.headers.origin;
  return !origin || origin === ORIGIN.replace(/\/$/,'');
};
const send = (res, code, payload, headers={}) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', ...headers });
  res.end(JSON.stringify(payload));
};
const redirect = (res, url, headers={}) => { res.writeHead(302,{Location:url,'Cache-Control':'no-store',...headers});res.end(); };
const secure = ORIGIN.startsWith('https:') ? '; Secure' : '';
const sessionCookie = value => 'voxen_session='+value+'; Path=/; HttpOnly; SameSite=Lax'+secure;
function session(req) {
  if (!SSO) return null;
  const token = cookie(req,'voxen_session');
  if (!token) return null;
  const [payload,mac] = token.split('.');
  if (!payload || !mac || !/^[\w-]+$/.test(payload)) return null;
  const expected = sign(payload);
  const a = Buffer.from(mac); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return null;
  try {
    const result = JSON.parse(Buffer.from(payload,'base64url'));
    if (result.exp < Date.now() || result.iss !== issuer || result.aud !== CLIENT_ID || !result.sub) return null;
    return result;
  } catch { return null; }
}
function createSession(claims) {
  const payload = b64(JSON.stringify({iss:issuer,aud:CLIENT_ID,sub:claims.sub,email:claims.email || '',exp:Date.now()+8*3600*1000}));
  return payload+'.'+sign(payload);
}
function cleanup() { for (const [k,v] of pending) if (v.expires < Date.now()) pending.delete(k); }
async function begin(req,res) {
  if (!SSO) return send(res,503,{error:'ChatGPT SSO is not configured'});
  cleanup();
  if (pending.size >= 1000) return send(res,429,{error:'Too many sign-in requests'});
  const state=rand(), verifier=rand(), nonce=rand(), csrf=rand();
  const url = new URL('https://auth.openai.com/api/accounts/authorize');
  url.search = new URLSearchParams({
    response_type:'code',client_id:CLIENT_ID,redirect_uri:callback,scope:'openid profile email',
    state, nonce, code_challenge:hash(verifier),code_challenge_method:'S256'
  }).toString();
  pending.set(state,{verifier,nonce,csrf,expires:Date.now()+300000});
  redirect(res,url.href,{'Set-Cookie':'voxen_oauth='+csrf+'; Max-Age=300; Path=/auth/openai; HttpOnly; SameSite=Lax'+secure});
}
async function finish(req,res,url) {
  if (!SSO) return send(res,503,{error:'ChatGPT SSO is not configured'});
  const state=url.searchParams.get('state'), code=url.searchParams.get('code');
  const tx=state&&pending.get(state);
  if (state) pending.delete(state);
  if (!tx || !code || tx.expires<Date.now() || cookie(req,'voxen_oauth')!==tx.csrf) return send(res,400,{error:'Invalid OAuth transaction'});
  const body=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:callback,client_id:CLIENT_ID,code_verifier:tx.verifier});
  const headers={'Content-Type':'application/x-www-form-urlencoded'};
  if (CLIENT_SECRET) {
    headers.Authorization='Basic '+Buffer.from(CLIENT_ID+':'+CLIENT_SECRET).toString('base64');
    body.delete('client_id');
  }
  try {
    const tokenResponse=await fetch('https://auth.openai.com/api/accounts/oauth/token',{method:'POST',headers,body,signal:AbortSignal.timeout(15000)});
    if (!tokenResponse.ok) return send(res,401,{error:'OAuth code exchange failed'});
    const token=await tokenResponse.json();
    if (!token.id_token) throw Error('Missing ID token');
    const {payload}=await jwtVerify(token.id_token,keys,{issuer,audience:CLIENT_ID,requiredClaims:['sub','nonce','exp','iat']});
    if (payload.nonce!==tx.nonce) throw Error('Nonce mismatch');
    redirect(res,'/',{'Set-Cookie':[sessionCookie(createSession(payload)),'voxen_oauth=; Max-Age=0; Path=/auth/openai; HttpOnly; SameSite=Lax'+secure]});
  } catch(error) {
    console.error('OAuth callback failed:',error.message);
    send(res,401,{error:'ChatGPT sign-in failed'});
  }
}
function extractText(data) {
  if (typeof data.output_text==='string') return data.output_text;
  return (data.output||[]).flatMap(item=>(item.content||[]).filter(part=>part.type==='output_text').map(part=>part.text||'')).join('\n');
}
function cleanShader(text) {
  const fenced=text.match(/```(?:glsl|glsl300|frag)?\s*([\s\S]*?)```/i);
  return (fenced?fenced[1]:text).trim().replace(/^#version\s+300\s+es\s*/,'').trim();
}
async function generate(req,res) {
  if (!OPENAI_API_KEY) return send(res,503,{error:'AI API key is not configured'});
  if (!SSO && process.env.ALLOW_ANONYMOUS_AI !== 'true') return send(res,403,{error:'Anonymous AI is disabled; set ALLOW_ANONYMOUS_AI=true for trusted local testing'});
  if (SSO && !session(req)) return send(res,401,{error:'Sign in with ChatGPT first'});
  if (!sameOrigin(req)) return send(res,403,{error:'Cross-origin request rejected'});
  if (Number(req.headers['content-length'] || 0)>50000) return send(res,413,{error:'Request too large'});
  let raw='';
  try {
    for await(const part of req) {raw+=part;if(raw.length>50000) return send(res,413,{error:'Request too large'});}
    const data=JSON.parse(raw);
    const prompt=String(data.prompt||'').slice(0,4000);
    const source=String(data.source||'').slice(0,18000);
    const errors=String(data.errors||'').slice(0,4000);
    if (!prompt.trim() && !errors.trim()) return send(res,400,{error:'Prompt or compiler errors required'});
    const model=MODELS.includes(data.model)?data.model:MODELS[0];
    const instructions=[
      'You generate fragment shaders for Voxen Studio WebGL2, GLSL ES 3.0.',
      'Return ONLY GLSL source without markdown or explanation.',
      'No #version directive (the editor prepends #version 300 es).',
      'Declare precision highp float; uniform vec2 iResolution; uniform float iTime; out vec4 fragColor;',
      'Implement void main() and write fragColor. No external textures, includes, extensions, mouse or other uniforms.',
      'Use bounded loops, avoid undefined behavior, keep mobile GPU efficiency in mind.',
      'Preserve user intent. On repair requests, fix the compiler diagnostics.'
    ].join(' ');
    const response=await fetch('https://api.openai.com/v1/responses',{
      method:'POST',
      headers:{'Authorization':'Bearer '+OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model,instructions,input:JSON.stringify({prompt,source,compilerErrors:errors}),max_output_tokens:5000}),
      signal:AbortSignal.timeout(60000)
    });
    const output=await response.json().catch(()=>({}));
    if (!response.ok) {
      console.error('OpenAI API failed:', response.status, output.error?.code || '');
      return send(res,502,{error:'OpenAI request failed ('+response.status+')'});
    }
    const shader=cleanShader(extractText(output));
    if (!shader || !shader.includes('void main') || !shader.includes('fragColor')) return send(res,502,{error:'AI returned an invalid or incomplete shader'});
    send(res,200,{shader,model});
  } catch(error) {
    console.error('AI request failed:',error.message);
    send(res,502,{error:'Shader generation failed or timed out'});
  }
}
export function handler(req,res) {
  const url = new URL(req.url,'http://localhost');
  if (req.method==='GET' && url.pathname==='/api/ai/session') {
    const s=session(req);
    return send(res,200,{available:!!OPENAI_API_KEY && (SSO || process.env.ALLOW_ANONYMOUS_AI === 'true'),authenticated:SSO?!!s:(!!OPENAI_API_KEY && process.env.ALLOW_ANONYMOUS_AI === 'true'),ssoConfigured:SSO,email:s?.email||'',models:OPENAI_API_KEY?MODELS:[]});
  }
  if (req.method==='GET' && url.pathname==='/auth/openai') return begin(req,res);
  if (req.method==='GET' && url.pathname==='/auth/openai/callback') return finish(req,res,url);
  if (req.method==='POST' && url.pathname==='/auth/logout') {
    if (!sameOrigin(req)) return send(res,403,{error:'Cross-origin request rejected'});
    return send(res,200,{ok:true},{'Set-Cookie':sessionCookie('')+'; Max-Age=0'});
  }
  if (req.method==='POST' && url.pathname==='/api/ai/generate') return generate(req,res);
  send(res,404,{error:'Not found'});
}
if (process.env.NODE_ENV!=='test') http.createServer((req,res)=>{Promise.resolve(handler(req,res)).catch(error=>{console.error(error);if(!res.headersSent)send(res,500,{error:'Server error'});});}).listen(PORT,'0.0.0.0',()=>console.log('Voxen AI backend on '+PORT));
