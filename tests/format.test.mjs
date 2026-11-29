
import test from 'node:test';
import assert from 'node:assert/strict';
import {BASE_GLYPHS,characters,glyphId,makeManifest,validateManifest,assertSafePath} from '../src/format.js';
test('mandatory alphabet is 62 distinct characters',()=>{
  assert.equal(BASE_GLYPHS.length,62);
  assert.equal(new Set(characters()).size,62);
  assert.deepEqual(characters().slice(0,3),['A','B','C']);
});
test('extended Latin, punctuation and Unicode IDs',()=>{
  assert.ok(characters(true,true).includes('é'));
  assert.ok(characters(false,true).includes('!'));
  assert.equal(glyphId('A'),'U0041');
  assert.equal(glyphId('é'),'U00E9');
  assert.equal(glyphId('😀'),'U1F600');
});
test('manifest roundtrip includes all selected glyphs',()=>{
  const glyphs=characters(),m=makeManifest(glyphs,{extrusion:'Bevel'},'Roboto','fonts/source.woff');
  assert.equal(validateManifest(JSON.parse(JSON.stringify(m))).glyphs.length,62);
  assert.equal(m.glyphs[0].file,'glyphs/U0041.glb');
});
test('malformed archives are rejected',()=>{
  assert.throws(()=>assertSafePath('../x'));
  assert.throws(()=>assertSafePath('/absolute'));
  const m=makeManifest(['A'],{},'Roboto');m.glyphs[0].file='../escape';
  assert.throws(()=>validateManifest(m));
});
