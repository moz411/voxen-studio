
import JSZip from 'jszip';
import * as THREE from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {glyphId,makeManifest,validateManifest,assertSafePath} from './format.js';

export function download(blob,filename) {
  const u=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),2000);
}
export async function glbForGeometry(geometry,character,settings) {
  const colors=[settings.front,settings.back,settings.side].map(color=>
    new THREE.MeshStandardMaterial({color:color||'#aaaaaa',roughness:.8,metalness:0,side:THREE.DoubleSide}));
  const mesh=new THREE.Mesh(geometry,colors);mesh.name='glyph-'+glyphId(character);
  const glb=await new GLTFExporter().parseAsync(mesh,{binary:true,onlyVisible:true});
  colors.forEach(m=>m.dispose());
  return glb;
}
export async function exportPackage({glyphs,geometryFor,settings,fontData,source,full=false,onProgress=()=>{}}) {
  const zip=new JSZip();
  const fontFile=fontData?.bytes?'fonts/source.'+(fontData.name?.toLowerCase().endsWith('.otf')?'otf':
    fontData.name?.toLowerCase().endsWith('.ttf')?'ttf':'woff'):null;
  const manifest=makeManifest(glyphs,settings,fontData?.name||'Unknown',fontFile);
  zip.file('manifest.json',JSON.stringify(manifest,null,2));
  zip.file('materials/surface.glsl',source);
  zip.file('materials/parameters.json',JSON.stringify({
    contract:'voxen-material/v1',animation:settings.animation,
    speed:settings.speed,scale:settings.scale,
    palette:settings.palette,style:settings.style,
    faceColors:{front:settings.front,back:settings.back,side:settings.side},
    uniforms:{uPrimary:settings.baseColor||settings.front,uSecondary:settings.side,uScale:settings.scale}
  },null,2));
  if(fontFile)zip.file(fontFile,fontData.bytes);
  for(let i=0;i<glyphs.length;i++){
    const char=glyphs[i];zip.file('glyphs/'+glyphId(char)+'.glb',await glbForGeometry(geometryFor(char),char,settings));
    onProgress(i+1,glyphs.length);
    if(i%4===3)await new Promise(resolve=>setTimeout(resolve,0));
  }
  const name=full?'alphabet-vxa-v1.zip':glyphId(glyphs[0])+'.vxa.zip';
  download(await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}}),name);
}
export async function importPackage(file) {
  const zip=await JSZip.loadAsync(file);
  const manifestFile=zip.file('manifest.json');
  if(!manifestFile)throw Error('Missing manifest.json');
  const manifest=validateManifest(JSON.parse(await manifestFile.async('string')));
  const materialFile=assertSafePath(manifest.material?.source||'');
  const shader=zip.file(materialFile);if(!shader)throw Error('Missing GLSL source');
  const params=zip.file(assertSafePath(manifest.material?.parameters||''));
  const fontFile=manifest.font?.file?zip.file(manifest.font.file):null;
  const geometry=new Map();
  for(const g of manifest.glyphs)if(!zip.file(g.file))throw Error('Missing '+g.file);
  async function readGeometry(char) {
    const id=glyphId(char);if(geometry.has(id))return geometry.get(id);
    const bytes=await zip.file('glyphs/'+id+'.glb').async('arraybuffer');
    const scene=(await new GLTFLoader().parseAsync(bytes,'')).scene;
    let mesh;scene.traverse(o=>{if(o.isMesh&&!mesh)mesh=o;});
    if(!mesh)throw Error('GLB has no mesh');
    const result=mesh.geometry.clone();geometry.set(id,result);return result;
  }
  return {manifest,source:await shader.async('string'),
    parameters:params?JSON.parse(await params.async('string')):{},
    font:fontFile?await fontFile.async('arraybuffer'):null,readGeometry};
}
