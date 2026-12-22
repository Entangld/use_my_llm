import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../app/api/endpoints/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let result,connected=false;
const api={};const mocks={
 '../../../lib/auth':{isAdmin:async()=>true},
 '../../../lib/db':{pool:{connect:async()=>{connected=true;throw Error('unexpected connection')}}},
 '../../../lib/endpoint-execution':{validateExecution:()=>({executionProvider:'openai',executionModel:'test'})},
 '../../../lib/common':{validDomain:()=>true,normalizeDomain:x=>x,digest:()=>'',key:()=>'',newId:()=>'',domainVariants:()=>[]},
 '../../../lib/models':{modelExists:async()=>true},
 '../../../lib/terms-review':{checkTerms:async()=>{if(result instanceof Error)throw result;return result}},
};
new Function('exports','require',source)(api,name=>{if(name in mocks)return mocks[name];throw Error(name)});
const request=()=>({headers:new Headers(),json:async()=>({domain:'example.com',terms:'Any prompt about cats'})});
test('endpoint creation waits for acknowledgement and does not revoke keys when review fails',async()=>{
 result={ambiguities:['The direction is unclear'],reviewToken:'review'};connected=false;
 const ambiguous=await api.POST(request());assert.equal(ambiguous.status,422);assert.equal((await ambiguous.json()).reviewToken,'review');assert.equal(connected,false);
 result=new Error('provider unavailable');const unavailable=await api.POST(request());assert.equal(unavailable.status,503);assert.equal(connected,false);
});
