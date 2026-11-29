
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {DEFAULT_SETTINGS,NEUTRAL_MATERIAL,characters,glyphId} from './format.js';
import {FONT_OPTIONS,loadFont,parseFont,buildGeometry} from './geometry.js';
import {download,glbForGeometry,exportPackage,importPackage} from './package.js';
import {initAI} from './ai.js';

const $=id=>document.getElementById(id);
const status=$('status'),source=$('source'),sourceRefine=$('source-refine');
const errors=$('errors'),errorsRefine=$('errors-refine');
let settings={...DEFAULT_SETTINGS},glyphs=characters(),selected='A';
let fontData=null,geometryCache=new Map(),loadedPackage=null,fontRequest=0;
let activeSource=NEUTRAL_MATERIAL,activeMaterials=[],mesh=null,step=0,playing=false,clock=0,previous=performance.now();
source.value=NEUTRAL_MATERIAL;sourceRefine.value=source.value;

function announce(message,isError=false){
 status.textContent=message;status.style.color=isError?'#ffa5af':'#aaf3d7';
}
function showStep(index){
 step=Math.max(0,Math.min(4,index));
 document.querySelectorAll('[data-panel]').forEach(p=>p.hidden=Number(p.dataset.panel)!==step);
 document.querySelectorAll('[data-step]').forEach(b=>b.setAttribute('aria-current',Number(b.dataset.step)===step?'step':'false'));
 $('prev-step').disabled=step===0;$('next-step').disabled=step===4;
}
document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>showStep(Number(b.dataset.step)));
$('prev-step').onclick=()=>showStep(step-1);
$('next-step').onclick=()=>showStep(step+1);
showStep(0);

const canvas=$('canvas');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
const scene=new THREE.Scene();scene.background=new THREE.Color('#111827');
const camera=new THREE.PerspectiveCamera(45,1,.01,100);
camera.position.set(0,0,2.5);
const orbit=new OrbitControls(camera,renderer.domElement);
orbit.enableDamping=true;orbit.minDistance=.5;orbit.maxDistance=9;
scene.add(new THREE.AmbientLight(0xffffff,.7));
const light=new THREE.DirectionalLight(0xffffff,1.5);light.position.set(2,3,4);scene.add(light);

const VERTEX='out vec2 vUv; out vec3 vPosition; void main(){vUv=uv;vPosition=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
function fragment(code){
 return 'precision highp float;\n'+
 'in vec2 vUv;\nin vec3 vPosition;\nuniform float iTime;\n'+
 'uniform vec3 uPrimary;\nuniform vec3 uSecondary;\nuniform float uScale;\n'+
 'uniform vec3 uFaceTint;\nout vec4 outColor;\n'+code+
 '\nvoid main(){vec4 c=material(vPosition,vUv,iTime);outColor=vec4(c.rgb*uFaceTint,c.a);}\n';
}
const testGL=document.createElement('canvas').getContext('webgl2');
function checkShader(code){
 if(!testGL)throw Error('WebGL2 indisponible.');
 if(!/\bvec4\s+material\s*\(/.test(code))throw Error('Fonction vec4 material(vec3, vec2, float) manquante.');
 if(/#version|\bvoid\s+main\s*\(/.test(code))throw Error('La source doit définir uniquement material(), sans main ou #version.');
 const gl=testGL,shaders=[];
 try{
   for(const [type,body] of [[gl.VERTEX_SHADER,
     '#version 300 es\nin vec3 position;out vec2 vUv;out vec3 vPosition;void main(){vUv=position.xy;vPosition=position;gl_Position=vec4(position,1.0);}'],
     [gl.FRAGMENT_SHADER,'#version 300 es\n'+fragment(code)]]){
       const shader=gl.createShader(type);shaders.push(shader);gl.shaderSource(shader,body);gl.compileShader(shader);
       if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)||'Compilation GLSL invalide.');
   }
   const program=gl.createProgram();try{
     shaders.forEach(s=>gl.attachShader(program,s));gl.linkProgram(program);
     if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Édition de liens GLSL invalide.');
   }finally{gl.deleteProgram(program);}
 }finally{shaders.forEach(s=>gl.deleteShader(s));}
}
function updateUniforms(){
 for(let i=0;i<activeMaterials.length;i++){
   const u=activeMaterials[i].uniforms;
   u.uPrimary.value.set(settings.front);u.uSecondary.value.set(settings.side);
   u.uScale.value=Number(settings.scale);u.uFaceTint.value.set([settings.front,settings.back,settings.side][i]);
   u.iTime.value=clock;
 }
}
function makeMaterials(code){
 return [0,1,2].map((index)=>new THREE.ShaderMaterial({
  glslVersion:THREE.GLSL3,vertexShader:VERTEX,fragmentShader:fragment(code),
  transparent:true,side:THREE.DoubleSide,
  uniforms:{
   iTime:{value:clock},uScale:{value:Number(settings.scale)},
   uPrimary:{value:new THREE.Color(settings.front)},uSecondary:{value:new THREE.Color(settings.side)},
   uFaceTint:{value:new THREE.Color([settings.front,settings.back,settings.side][index])}
  }
 }));
}
function compile(){
 try{
   checkShader(source.value);
   const materials=makeMaterials(source.value),old=activeMaterials;
   activeMaterials=materials;activeSource=source.value;
   if(mesh)mesh.material=materials;
   old.forEach(m=>m.dispose());
   errors.textContent='';errorsRefine.textContent='';
   sourceRefine.value=source.value;
   announce('GLSL compilé ✓');
   return true;
 }catch(e){
   errors.textContent=String(e.message);errorsRefine.textContent=String(e.message);
   announce('GLSL invalide — dernier shader conservé',true);
   return false;
 }
}
let compileTimer;
source.addEventListener('input',()=>{
 sourceRefine.value=source.value;clearTimeout(compileTimer);compileTimer=setTimeout(compile,300);
});
sourceRefine.addEventListener('input',()=>{
 source.value=sourceRefine.value;clearTimeout(compileTimer);compileTimer=setTimeout(compile,300);
});
for(const editor of [source,sourceRefine])editor.addEventListener('keydown',e=>{
 if(e.key!=='Tab')return;e.preventDefault();
 editor.setRangeText('  ',editor.selectionStart,editor.selectionEnd,'end');
 editor.dispatchEvent(new Event('input'));
});
compile();

function readControls(){
 settings={
  ...settings,extras:$('extra-accents').checked,punctuation:$('extra-punctuation').checked,
  weight:$('font-weight').value,italic:$('font-italic').checked,
  palette:$('palette').value,style:$('texture-style').value,
  scale:Number($('texture-scale').value),animation:$('animation').value,
  speed:Number($('speed').value),extrusion:$('extrusion').value,
  depth:Number($('depth').value),bevel:Number($('bevel').value),
  radius:Number($('radius').value),segments:Number($('segments').value),
  twist:Number($('twist').value),front:$('front').value,back:$('back').value,side:$('side').value
 };
}
function writeControls(){
 for(const [id,value] of [['extra-accents',settings.extras],['extra-punctuation',settings.punctuation],
 ['font-weight',settings.weight],['font-italic',settings.italic],['palette',settings.palette],
 ['texture-style',settings.style],['texture-scale',settings.scale],['animation',settings.animation],
 ['speed',settings.speed],['extrusion',settings.extrusion],['depth',settings.depth],
 ['bevel',settings.bevel],['radius',settings.radius],['segments',settings.segments],
 ['twist',settings.twist],['front',settings.front],['back',settings.back],['side',settings.side]]){
  const element=$(id);if(element.type==='checkbox')element.checked=Boolean(value);else element.value=value;
 }
 $('texture-scale-value').textContent=Number(settings.scale).toFixed(1);
 $('speed-value').textContent=Number(settings.speed).toFixed(1)+'×';
 updateParameters();
}
function updateParameters(){
 const mode=$('extrusion').value;
 for(const label of document.querySelectorAll('[data-for]')){
   const key=label.dataset.for;
   label.hidden=(key==='depth'&&mode==='Flat')||(key==='bevel'&&mode!=='Bevel')||
     (key==='radius'&&!['Outline','Inflated'].includes(mode))||
     (key==='twist'&&mode!=='Twist')||
     (key==='segments'&&mode==='Flat');
 }
}
function clearCache(){
 if(mesh){scene.remove(mesh);mesh=null;}
 for(const geometry of geometryCache.values())geometry.dispose();
 geometryCache.clear();
}
function geometryFor(character){
 if(geometryCache.has(character))return geometryCache.get(character);
 if(!fontData)throw Error('Police non chargée');
 const geo=buildGeometry(fontData.font,character,settings);
 geometryCache.set(character,geo);return geo;
}
async function renderSelected(){
 try{
  const geometry=geometryFor(selected),next=new THREE.Mesh(geometry,activeMaterials);
  if(mesh)scene.remove(mesh);
  mesh=next;scene.add(next);
  $('selected-title').textContent=selected+' · '+glyphId(selected);
  document.querySelectorAll('#glyph-grid button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.char===selected)));
  announce('Prêt · '+glyphs.length+' caractères');
 }catch(e){announce(String(e.message),true);}
}
function renderGrid(){
 const container=$('glyph-grid');container.replaceChildren();
 $('glyph-count').textContent=glyphs.length+' glyphes';$('grid-count').textContent=String(glyphs.length);
 for(const char of glyphs){
  const button=document.createElement('button');button.type='button';button.dataset.char=char;
  button.textContent=char;button.title=glyphId(char);button.setAttribute('aria-pressed',String(char===selected));
  button.style.fontFamily='ShaderLabActive, sans-serif';
  button.onclick=()=>{selected=char;renderSelected();};container.append(button);
 }
}
function rebuildAlphabet(){
 readControls();
 glyphs=characters(settings.extras,settings.punctuation,$('custom-chars').value).slice(0,512);
 if(!glyphs.includes(selected))selected='A';
 clearCache();renderGrid();renderSelected();
}
let fontFace;
async function installGridFont(data){
 try{
   if(fontFace)document.fonts.delete(fontFace);
   fontFace=new FontFace('ShaderLabActive',data.bytes.slice(0));
   await fontFace.load();document.fonts.add(fontFace);
 }catch(e){console.warn('FontFace preview fallback',e);}
}
async function chooseFont(url){
 const ticket=++fontRequest;announce('Chargement de la police…');
 try{
  const data=await loadFont(url);if(ticket!==fontRequest)return;
  fontData=data;loadedPackage=null;
  await installGridFont(data);if(ticket!==fontRequest)return;
  settings.family=data.name;clearCache();renderSelected();
 }catch(e){announce('Police non disponible : '+e.message,true);}
}
const fontSelector=$('font-family');
for(const [label,url] of FONT_OPTIONS)fontSelector.add(new Option(label,url));
fontSelector.add(new Option('Police importée','__import__'));
fontSelector.onchange=()=>{if(fontSelector.value!=='__import__')chooseFont(fontSelector.value);};
$('font-upload').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  if(file.size>16*1024*1024)throw Error('Police limitée à 16 Mo');
  ++fontRequest;
  const data=parseFont(await file.arrayBuffer(),file.name);
  fontData=data;settings.family=data.name;fontSelector.value='__import__';loadedPackage=null;
  await installGridFont(data);clearCache();renderSelected();
 }catch(error){announce(error.message,true);}
 e.target.value='';
};
$('font-weight').onchange=()=>{
 const isInter=fontSelector.value.includes('/inter'),prefix=isInter?'Inter':'Roboto';
 const bold=$('font-weight').value==='700',italic=$('font-italic').checked;
 const found=FONT_OPTIONS.find(o=>o[0].startsWith(prefix)&&o[0].includes(italic?'Italic':bold?'Bold':'Regular'));
 if(found){fontSelector.value=found[1];chooseFont(found[1]);}
 readControls();
};
$('font-italic').onchange=()=>{$('font-weight').onchange();};
for(const id of ['extra-accents','extra-punctuation','custom-chars'])$(id).addEventListener('change',rebuildAlphabet);
for(const id of ['extrusion','depth','bevel','radius','segments','twist']){
 $(id).addEventListener('change',()=>{
  readControls();updateParameters();clearCache();renderSelected();
 });
}
for(const id of ['palette','texture-style','texture-scale','animation','speed','front','back','side']){
 $(id).addEventListener('input',()=>{
   readControls();$('texture-scale-value').textContent=Number(settings.scale).toFixed(1);
   $('speed-value').textContent=Number(settings.speed).toFixed(1)+'×';
   if(settings.animation==='None'){playing=false;clock=0;$('pause').textContent='Lecture';}
   else if(!playing){playing=true;$('pause').textContent='Pause';}
   updateUniforms();
 });
}
$('pause').onclick=()=>{
 playing=!playing;$('pause').textContent=playing?'Pause':'Lecture';
};
$('reset-camera').onclick=()=>{camera.position.set(0,0,2.5);orbit.target.set(0,0,0);orbit.update();};
function frame(now){
 const dt=Math.min(.1,(now-previous)/1000);previous=now;
 if(playing&&settings.animation!=='None'){
  clock+=dt*Number(settings.speed)*(settings.animation==='Slow'?.35:1);
  for(const material of activeMaterials)material.uniforms.iTime.value=clock;
 }
 const width=Math.max(2,Math.floor(canvas.clientWidth)),height=Math.max(2,Math.floor(canvas.clientHeight));
 const pixelRatio=Math.min(window.devicePixelRatio||1,2);
 if(renderer.domElement.width!==Math.round(width*pixelRatio)||renderer.domElement.height!==Math.round(height*pixelRatio)){
  renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();
 }
 orbit.update();renderer.render(scene,camera);requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
initAI({source,errors,compile,configuration:()=>({...settings,mode:'Texture',
 fontName:fontData?.name,characters:glyphs.length,referenceUsed:Boolean($('reference-preview').src)}),
 onSuccess:()=>{sourceRefine.value=source.value;showStep(3);}});
async function doExport(type){
 const button=$(type);button.disabled=true;
 const progress=$('export-status');
 try{
  if(!fontData)throw Error('La police doit être chargée');
  if(source.value!==activeSource||errors.textContent)throw Error('Corrige le GLSL avant export.');
  readControls();
  const set=type==='export-all'?glyphs:[selected];
  if(type==='export-glb'){
   download(new Blob([await glbForGeometry(geometryFor(selected),selected,settings)],
     {type:'model/gltf-binary'}),glyphId(selected)+'.glb');
  }else{
   await exportPackage({glyphs:set,geometryFor,settings,fontData,source:activeSource,
     full:type==='export-all',onProgress:(done,total)=>{progress.textContent='GLB '+done+'/'+total;}});
  }
  progress.textContent='Export terminé · '+set.length+' caractère(s).';
 }catch(e){progress.textContent='Erreur export : '+e.message;console.error(e);}
 finally{button.disabled=false;}
}
for(const id of ['export-glb','export-glyph','export-all'])$(id).onclick=()=>doExport(id);
$('import-package').onclick=()=>$('package-file').click();
$('package-file').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  const result=await importPackage(file);
  loadedPackage=result;settings={...DEFAULT_SETTINGS,...result.manifest.settings};
  glyphs=result.manifest.glyphs.map(g=>g.character);selected=glyphs[0]||'A';
  if(result.font){
   fontData=parseFont(result.font,result.manifest.font?.name||'Imported font');
   fontSelector.value='__import__';await installGridFont(fontData);
  }else{
   throw Error('Ce package ne contient pas la police source : édition paramétrique indisponible.');
  }
  source.value=result.source;sourceRefine.value=result.source;compile();
  writeControls();clearCache();renderGrid();renderSelected();showStep(3);
  $('export-status').textContent='Package VXA importé : '+glyphs.length+' caractère(s).';
 }catch(error){$('export-status').textContent='Import impossible : '+error.message;}
 e.target.value='';
};
let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{
 e.preventDefault();deferredInstall=e;$('install-app').hidden=false;
});
$('install-app').onclick=async()=>{if(!deferredInstall)return;await deferredInstall.prompt();deferredInstall=null;$('install-app').hidden=true;};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
writeControls();renderGrid();chooseFont(FONT_OPTIONS[0][1]);
