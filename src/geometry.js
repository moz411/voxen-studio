
import * as THREE from 'three';
import opentype from 'opentype.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const DEFAULT_FONT_URL='https://cdn.jsdelivr.net/npm/@fontsource/roboto@5.2.8/files/roboto-latin-400-normal.woff';
export const FONT_OPTIONS=[
 ['Roboto · Regular',DEFAULT_FONT_URL],
 ['Roboto · Bold','https://cdn.jsdelivr.net/npm/@fontsource/roboto@5.2.8/files/roboto-latin-700-normal.woff'],
 ['Roboto · Italic','https://cdn.jsdelivr.net/npm/@fontsource/roboto@5.2.8/files/roboto-latin-400-italic.woff'],
 ['Inter · Regular','https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.8/files/inter-latin-400-normal.woff'],
 ['Inter · Bold','https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.8/files/inter-latin-700-normal.woff']
];
export function parseFont(buffer, name='Imported font') {
  const bytes=buffer.slice(0);
  const font=opentype.parse(bytes.slice(0));
  return {font,bytes,name};
}
export async function loadFont(url=DEFAULT_FONT_URL) {
  const response=await fetch(url,{mode:'cors'});
  if(!response.ok)throw Error('Font download failed ('+response.status+')');
  return parseFont(await response.arrayBuffer(),FONT_OPTIONS.find(x=>x[1]===url)?.[0]||'Font');
}
function contourPaths(font,char) {
  const commands=font.getPath(char,0,0,1,{kerning:false}).commands;
  const paths=[];let path=null;
  for(const c of commands) {
    if(c.type==='M') {if(path)paths.push(path);path=new THREE.Path();path.moveTo(c.x,c.y);}
    else if(!path)continue;
    else if(c.type==='L')path.lineTo(c.x,c.y);
    else if(c.type==='Q')path.quadraticCurveTo(c.x1,c.y1,c.x,c.y);
    else if(c.type==='C')path.bezierCurveTo(c.x1,c.y1,c.x2,c.y2,c.x,c.y);
    else if(c.type==='Z'){path.closePath();paths.push(path);path=null;}
  }
  if(path)paths.push(path);
  return paths.filter(p=>p.getPoints(8).length>=3);
}
function polygonArea(points){
  let a=0;for(let i=0;i<points.length;i++){const p=points[i],q=points[(i+1)%points.length];a+=p.x*q.y-q.x*p.y;}return a/2;
}
function pointInside(p,polygon){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    if((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}
export function glyphShapes(font,char) {
  const entries=contourPaths(font,char).map(path=>({
    path,points:path.getPoints(12),parent:-1,depth:0
  })).filter(e=>Math.abs(polygonArea(e.points))>1e-9)
    .sort((a,b)=>Math.abs(polygonArea(b.points))-Math.abs(polygonArea(a.points)));
  for(let i=0;i<entries.length;i++){
    for(let j=i-1;j>=0;j--){
      if(pointInside(entries[i].points[0],entries[j].points)){entries[i].parent=j;entries[i].depth=entries[j].depth+1;break;}
    }
  }
  const shapes=[];
  for(let i=0;i<entries.length;i++){
    const e=entries[i];if(e.depth%2===0){
      const shape=new THREE.Shape();shape.curves=e.path.curves.slice();shape.autoClose=true;
      e.shape=shape;shapes.push(shape);
    }else{
      let parent=e.parent;while(parent>=0&&entries[parent].depth%2!==0)parent=entries[parent].parent;
      if(parent>=0)entries[parent].shape.holes.push(e.path);
    }
  }
  return {shapes,contours:entries.map(e=>e.path)};
}
function assignMaterials(raw, mode) {
  const pos=raw.getAttribute('position'),uv=raw.getAttribute('uv'),normal=raw.getAttribute('normal');
  if(!pos||!normal||!uv)return raw;
  const buckets=[[],[],[]];
  for(let i=0;i<pos.count;i+=3){
    let z=0;for(let j=0;j<3;j++)z+=normal.getZ(i+j);
    const group=mode==='Flat'?0:z>2.7?0:z< -2.7?1:2;
    for(let j=0;j<3;j++) {
      const index=i+j;
      buckets[group].push([pos.getX(index),pos.getY(index),pos.getZ(index),
        normal.getX(index),normal.getY(index),normal.getZ(index),uv.getX(index),uv.getY(index)]);
    }
  }
  const values=[],groups=[];
  for(let k=0;k<3;k++){
    const start=values.length/8;
    for(const vertex of buckets[k])values.push(...vertex);
    if(buckets[k].length)groups.push({start,count:buckets[k].length,materialIndex:k});
  }
  raw.dispose();
  const g=new THREE.BufferGeometry(),p=[],n=[],t=[];
  for(let i=0;i<values.length;i+=8){p.push(values[i],values[i+1],values[i+2]);n.push(values[i+3],values[i+4],values[i+5]);t.push(values[i+6],values[i+7]);}
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(t,2));
  for(const group of groups)g.addGroup(group.start,group.count,group.materialIndex);
  return g;
}
export function buildGeometry(font,char,settings) {
  const {shapes,contours}=glyphShapes(font,char);
  if(!shapes.length)throw Error('No outline for '+char);
  const mode=settings.extrusion;
  const depth=Math.max(.001,Number(settings.depth)||.24),radius=Math.max(.002,Number(settings.radius)||.06);
  const segments=Math.max(2,Math.min(32,Math.round(Number(settings.segments)||8)));
  let g;
  if(mode==='Flat'){
    g=new THREE.ShapeGeometry(shapes,Math.max(4,segments));
    g.computeVertexNormals();
  }else if(mode==='Outline'){
    const tubes=[];
    for(const contour of contours){
      const points=contour.getPoints(Math.max(8,segments));
      if(points.length<3)continue;
      if(points[0].distanceTo(points[points.length-1])<1e-6)points.pop();
      const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p.x,p.y,0)),true);
      tubes.push(new THREE.TubeGeometry(curve,Math.min(256,Math.max(24,points.length*2)),radius,6,true));
    }
    if(!tubes.length)throw Error('Empty contour');
    g=mergeGeometries(tubes,false);
    tubes.forEach(t=>t.dispose());
  }else{
    const bevel=mode==='Bevel'||mode==='Inflated';
    const bevelSize=mode==='Inflated'?Math.min(radius,depth*.45):Math.min(Number(settings.bevel)||.04,depth*.4);
    g=new THREE.ExtrudeGeometry(shapes,{
      depth,steps:mode==='Twist'?segments:1,curveSegments:Math.max(4,segments),
      bevelEnabled:bevel,bevelThickness:bevel?mode==='Inflated'?depth*.45:bevelSize:0,
      bevelSize:bevel?bevelSize:0,bevelSegments:bevel?segments:0
    });
    if(mode==='Twist'){
      const a=g.getAttribute('position');
      g.computeBoundingBox();
      const cx=(g.boundingBox.min.x+g.boundingBox.max.x)/2,cy=(g.boundingBox.min.y+g.boundingBox.max.y)/2;
      for(let i=0;i<a.count;i++){
        const ang=(a.getZ(i)/depth)*Number(settings.twist||0)*Math.PI/180;
        const x=a.getX(i)-cx,y=a.getY(i)-cy;
        a.setXY(i,cx+x*Math.cos(ang)-y*Math.sin(ang),cy+x*Math.sin(ang)+y*Math.cos(ang));
      }
      a.needsUpdate=true;g.computeVertexNormals();
    }
  }
  g.computeBoundingBox();const center=new THREE.Vector3();g.boundingBox.getCenter(center);
  g.translate(-center.x,-center.y,-center.z);
  if(mode==='Outline') {
    g.clearGroups();g.addGroup(0,g.getAttribute('position').count,2);
    g.computeBoundingSphere();return g;
  }
  if(g.index)g=g.toNonIndexed();
  const assigned=assignMaterials(g,mode);assigned.computeBoundingSphere();return assigned;
}
