import test from 'node:test';
import assert from 'node:assert/strict';
import {convertShader} from '../src/import-shader.js';
test('classic GLSL',()=>{const r=convertShader('uniform vec2 u_resolution; void main(){gl_FragColor=vec4(gl_FragCoord.xy/u_resolution,0.,1.);}');assert.equal(r.format,'GLSL');assert.match(r.code,/void sl_import_main/);assert.doesNotMatch(r.code,/\bgl_FragColor\b/);});
test('Shadertoy',()=>{const r=convertShader('void mainImage(out vec4 c,in vec2 p){c=vec4(p/iResolution.xy,sin(iTime),1.);}');assert.equal(r.format,'Shadertoy');assert.match(r.code,/mainImage\(sl_import_color, uv\*1024/);});
test('reject channels',()=>assert.throws(()=>convertShader('void mainImage(out vec4 c,in vec2 p){c=texture(iChannel0,p);}'),/External textures/));
