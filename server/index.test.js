import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from './index.js';

function request(method, path, body='', origin) {
  return new Promise((resolve,reject) => {
    const req = new (class {
      constructor() {
        this.method=method;this.url=path;
        this.headers={ ...(origin?{origin}:{}), ...(body?{'content-length':String(body.length)}:{}) };
      }
      async *[Symbol.asyncIterator]() { if(body) yield body; }
    })();
    const res={
      headers:{},status:0,
      writeHead(status,headers){this.status=status;this.headers=headers;},
      end(text){try{resolve({status:this.status,headers:this.headers,body:JSON.parse(text||'{}')});}catch(error){reject(error);}}
    };
    Promise.resolve(handler(req,res)).catch(reject);
  });
}
test('session endpoint is available without configuration',async()=>{
  const result=await request('GET','/api/ai/session');
  assert.equal(result.status,200);
  assert.equal(result.body.ssoConfigured,false);
});
test('unknown paths respond 404',async()=>{
  assert.equal((await request('GET','/unexpected')).status,404);
});
test('AI refuses missing API key',async()=>{
  const result=await request('POST','/api/ai/generate','{}');
  assert.equal(result.status,503);
});
test('OAuth endpoint refuses unconfigured SSO',async()=>{
  assert.equal((await request('GET','/auth/openai')).status,503);
});
