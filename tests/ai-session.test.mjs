import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {initAI} from '../src/ai.js';

function harness() {
 const nodes=new Map(),windowEvents={},requests=[];
 function node(id) {
   if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',dataset:{},events:{},
     showModal(){this.open=true;},close(){this.open=false;this.events.close?.();},
     addEventListener(type,callback){this.events[type]=callback;},
     setAttribute(){},removeAttribute(){}});
   return nodes.get(id);
 }
 const originals=new Map();
 for(const [name,value] of Object.entries({
   document:{getElementById:node},
   window:{PasswordCredential:true,addEventListener:(name,cb)=>{windowEvents[name]=cb;}},
   navigator:{get credentials(){throw Error('Must not access stored passwords');}},
   localStorage:{getItem(){throw Error('Must not read storage');},setItem(){throw Error('Must not write storage');}},
   sessionStorage:{getItem(){throw Error('Must not read storage');},setItem(){throw Error('Must not write storage');}},
   fetch:async (url,options)=>{requests.push({url,options});return {ok:true,json:async()=>({})};}
 })) {
   originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
   Object.defineProperty(globalThis,name,{configurable:true,value});
 }
 const start=()=>initAI({source:{value:''},errors:{textContent:''},compile(){},
   configuration:()=>({}),onSuccess(){}});
 const click=id=>node(id).onclick({currentTarget:node(id)});
 const enter=value=>{node('key-password').value=value;node('key-form').events.submit({preventDefault(){}});};
 const restore=()=>{for(const [name,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}};
 return {node,requests,windowEvents,start,click,enter,restore};
}

test('AI is optional, connects in page memory, and clears on disconnect or navigation',async()=>{
 const h=harness();
 try {
   h.start();
   assert.ok(!h.node('key-dialog').open);
   assert.equal(h.requests.length,0);
   await h.click('ai-generate');
   assert.ok(h.node('key-dialog').open);
   await h.click('key-skip');
   assert.ok(!h.node('key-dialog').open);
   assert.equal(h.requests.length,0);
   await h.click('key-connect');
   h.enter('fake-test-key');
   assert.equal(h.node('key-password').value,'');
   assert.ok(!h.node('key-dialog').open);
   await h.click('ai-test');
   assert.equal(h.requests[0].url,'https://api.openai.com/v1/responses');
   assert.equal(h.requests[0].options.headers.Authorization,'Bearer fake-test-key');
   assert.equal(h.requests[0].options.cache,'no-store');
   assert.equal(JSON.parse(h.requests[0].options.body).store,false);
   await h.click('ai-clear');
   await h.click('ai-test');
   assert.equal(h.requests.length,1);
   assert.ok(h.node('key-dialog').open);
   h.enter('second-fake-test-key');
   h.windowEvents.pagehide();
   await h.click('ai-test');
   assert.equal(h.requests.length,1);
   assert.ok(h.node('key-dialog').open);
   await h.click('key-skip');
   h.start();
   await h.click('ai-test');
   assert.equal(h.requests.length,1);
 }finally{h.restore();}
});

test('browser dialog does not offer password-manager enrollment',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<form id="key-form" method="dialog" autocomplete="off">/);
 assert.match(html,/<input id="key-password" autocomplete="off"/);
 assert.doesNotMatch(html,/key-remember|key-account|current-password/);
});
