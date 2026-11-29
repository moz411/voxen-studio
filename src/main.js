import { initAI } from './ai.js?v=9';
import { DEFAULT_SHADER, PLASMA_SHADER } from './presets.js?v=9';

const $ = id => document.getElementById(id);
const source = $('source'), status = $('status'), errors = $('errors'), canvas = $('canvas');
const STORAGE_KEY = 'voxen-studio:shaders:v1';
const builtin = { 'Cosmic Vortex': DEFAULT_SHADER, 'Plasma': PLASMA_SHADER };
let saved;
try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); if (!saved || Array.isArray(saved) || typeof saved !== 'object') saved = {}; }
catch { saved = {}; }
const MATERIAL_NEUTRAL = 'vec4 material(vec3 position, vec2 uv, float time){return vec4(vec3(0.18),1.0);}';
const isMaterial = code => /\bvec4\s+material\s*\(/.test(code);
function materialFragment(code){return 'precision highp float;\nuniform vec2 iResolution;\nuniform float iTime;\nout vec4 fragColor;\n'+code+'\nvoid main(){vec2 uv=gl_FragCoord.xy/iResolution;fragColor=material(vec3(uv,0.),uv,iTime);}';}
const NEUTRAL = 'precision highp float;\nuniform vec2 iResolution;\nuniform float iTime;\nout vec4 fragColor;\nvoid main(){fragColor=vec4(vec3(0.18),1.0);}';
builtin['Untitled']=NEUTRAL;
let name = 'Untitled';
source.value = NEUTRAL;
function options() {
  const all = { ...builtin, ...saved };
  $('presets').replaceChildren(...Object.keys(all).map(key => {
    const opt = document.createElement('option'); opt.value = key; opt.textContent = key; return opt;
  }));
  $('presets').value = name;
}
function persist() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch (error) { alert('Local storage unavailable: ' + error.message); } }
options();
$('presets').onchange = event => { name = event.target.value; source.value = saved[name] ?? builtin[name]; compile(); };
$('new').onclick = () => { name = 'Untitled'; source.value = $('mode').value==='Texture'?MATERIAL_NEUTRAL:NEUTRAL; options(); compile(); };
$('save').onclick = () => { const choice = prompt('Shader name', name); if (!choice?.trim()) return; name = choice.trim(); saved[name] = source.value; persist(); options(); };
$('export').onclick = () => {
  const material=$('mode').value==='Texture';
  if(material && (!isMaterial(source.value)||/\bvoid\s+main\s*\(/.test(source.value)||errors.textContent)){errors.textContent='Compile a portable material function before exporting VXMAT.';showStep(3);return;}
  const payload=JSON.stringify(material?{format:'voxen-material',version:1,name,domain:'surface',language:'glsl',projection:'uv',animated:$('animation').value!=='None',seamless:$('seamless').checked,parameters:{scale:1,speed,roughness:.5,metallic:0},source:source.value}:{format:'voxen-studio/v1',name,target:'fragment-webgl2',source:source.value},null,2);
  const url = URL.createObjectURL(new Blob([payload], {type:'application/json'}));
  const link = document.createElement('a'); link.href = url; link.download = name.toLowerCase().replace(/[^a-z0-9-]+/g,'-') + (material?'.vxmat':'.json'); link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async event => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const text = await file.text();
    const data = /\.(json|vxmat)$/i.test(file.name) ? JSON.parse(text) : { name:file.name.replace(/\.[^.]+$/,''), source:text };
    if (typeof data.source !== 'string') throw Error('Missing shader source');
    if(data.format==='voxen-material'){if(data.version!==1||!isMaterial(data.source))throw Error('Unsupported VXMAT');$('mode').value='Texture';configure();$('animation').value=data.animated?'Dynamic':'None';$('animation').onchange();$('seamless').checked=!!data.seamless;}
    name = String(data.name || file.name); source.value = data.source; compile(); options();
  } catch (error) { errors.textContent = String(error); }
  event.target.value = '';
};

const gl = canvas.getContext('webgl2', {antialias:false, alpha:false});
let program = null, positionBuffer = null, uniforms = {}, positionLocation = -1;
let elapsed = 0, previous = performance.now(), paused = true, speed = 1;
$('speed').oninput = event => { speed = Number(event.target.value); $('speed-value').textContent = speed.toFixed(1) + '×'; };
$('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; };
$('reset').onclick = () => { elapsed = 0; };
if (!gl) { status.textContent = 'WebGL2 unsupported'; errors.textContent = 'This browser does not support WebGL2.'; }
else {
  positionBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
}
function makeShader(type, code) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, code);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || 'Unknown GLSL compilation error';
    gl.deleteShader(shader); throw Error(message);
  }
  return shader;
}
function compile() {
  if (!gl) return;
  let vertex, fragment, candidate;
  try {
    const content = (isMaterial(source.value)?materialFragment(source.value):source.value).replace(/^\s*#version\s+300\s+es\s*\n/, '');
    vertex = makeShader(gl.VERTEX_SHADER, '#version 300 es\nin vec2 aPosition; void main(){gl_Position=vec4(aPosition,0.,1.);}');
    fragment = makeShader(gl.FRAGMENT_SHADER, '#version 300 es\n' + content);
    candidate = gl.createProgram(); gl.attachShader(candidate, vertex); gl.attachShader(candidate, fragment); gl.linkProgram(candidate);
    if (!gl.getProgramParameter(candidate, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(candidate) || 'Link failed');
    if (program) gl.deleteProgram(program);
    program = candidate; candidate = null;
    positionLocation = gl.getAttribLocation(program, 'aPosition');
    uniforms = { res:gl.getUniformLocation(program,'iResolution'), time:gl.getUniformLocation(program,'iTime') };
    errors.textContent = ''; status.textContent = 'Compiled ✓';
  } catch (error) { errors.textContent = error.message; status.textContent = 'Compilation failed'; }
  finally { if (candidate) gl.deleteProgram(candidate); if (vertex) gl.deleteShader(vertex); if (fragment) gl.deleteShader(fragment); }
}
let debounce;
source.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(compile, 230); });
source.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return; e.preventDefault();
  const at = source.selectionStart; source.setRangeText('  ', at, source.selectionEnd, 'end');
  source.dispatchEvent(new Event('input'));
});
compile();
$('pause').textContent='Resume';
let step=0;
function showStep(n){step=Math.max(0,Math.min(4,n));document.querySelectorAll('[data-panel]').forEach(p=>p.hidden=Number(p.dataset.panel)!==step);document.querySelectorAll('[data-step]').forEach(b=>b.setAttribute('aria-current',Number(b.dataset.step)===step?'step':'false'));$('prev-step').disabled=step===0;$('next-step').disabled=step===4;}
document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>showStep(Number(b.dataset.step)));
$('prev-step').onclick=()=>showStep(step-1);$('next-step').onclick=()=>showStep(step+1);showStep(0);
function configure(){const texture=$('mode').value==='Texture';const projections=texture?['UV']:['360°','Plane','MR surface'];const kinds=texture?['Procedural','Organic','Geometric']:['Procedural','Fractal','Raymarching','Gradient'];for(const [id,values] of [['projection',projections],['kind',kinds]]){$(id).replaceChildren(...values.map(v=>new Option(v,v)));}$('export').textContent=texture?'Export VXMAT':'Export Voxen JSON';$('seamless-label').hidden=!texture;$('reference-panel').hidden=!texture;}
$('mode').onchange=()=>{configure();if($('mode').value==='Texture'&&!isMaterial(source.value))source.value=MATERIAL_NEUTRAL;else if($('mode').value==='Background'&&isMaterial(source.value))source.value=NEUTRAL;compile();};configure();
$('animation').onchange=()=>{paused=$('animation').value==='None';elapsed=0;$('pause').textContent=paused?'Resume':'Pause';};
function configuration(){return Object.fromEntries(['mode','projection','kind','palette','style','animation'].map(id=>[id,$(id).value]).concat([['seamless',$('mode').value==='Texture'&&$('seamless').checked]]));}
$('export-glsl').onclick=()=>{const url=URL.createObjectURL(new Blob(['#version 300 es\n'+(isMaterial(source.value)?materialFragment(source.value):source.value).replace(/^\s*#version[^\n]*\n/, '')],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download=name+'.glsl';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
initAI({source,errors,compile,configuration,onSuccess:()=>showStep(3)});
function frame(now) {
  if (!gl) return;
  const delta = Math.min((now - previous) / 1000, .1); previous = now;
  if (!paused) elapsed += delta * speed;
  const scale = Math.min(devicePixelRatio || 1, 2);
  const width = Math.max(2, Math.round(canvas.clientWidth * scale));
  const height = Math.max(2, Math.round(canvas.clientHeight * scale));
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  gl.viewport(0, 0, width, height);
  if (program) {
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    if (positionLocation >= 0) { gl.enableVertexAttribArray(positionLocation); gl.vertexAttribPointer(positionLocation,2,gl.FLOAT,false,0,0); }
    if (uniforms.res) gl.uniform2f(uniforms.res,width,height);
    if (uniforms.time) gl.uniform1f(uniforms.time,elapsed);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const fullscreenButton = $('fullscreen');
const fullscreenExit = $('fullscreen-exit');
function exitFallback(){canvas.classList.remove('shader-fullscreen');fullscreenExit.hidden=true;fullscreenButton.textContent='Fullscreen';}
fullscreenExit.onclick=exitFallback;
fullscreenButton.onclick=async()=>{
 if(document.fullscreenElement){await document.exitFullscreen();return;}
 if(canvas.classList.contains('shader-fullscreen')){exitFallback();return;}
 try{if(!canvas.requestFullscreen)throw Error('Unsupported');await canvas.requestFullscreen();}
 catch{canvas.classList.add('shader-fullscreen');fullscreenExit.hidden=false;fullscreenButton.textContent='Exit fullscreen';}
};
document.addEventListener('fullscreenchange',()=>{fullscreenButton.textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';});
document.addEventListener('keydown',e=>{if(e.key==='Escape')exitFallback();});
canvas.addEventListener('dblclick',()=>{if(document.fullscreenElement===canvas)document.exitFullscreen();else if(canvas.classList.contains('shader-fullscreen'))exitFallback();});

let installPrompt;
const installButton = $('install-app');
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();installPrompt=event;installButton.hidden=false;
});
installButton.onclick=async()=>{
 if(!installPrompt)return;
 const prompt=installPrompt;installPrompt=undefined;installButton.hidden=true;
 try{await prompt.prompt();await prompt.userChoice;}catch(error){console.warn('Install prompt:',error);}
};
window.addEventListener('appinstalled',()=>{installPrompt=undefined;installButton.hidden=true;});
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Offline setup failed:',error));
}
