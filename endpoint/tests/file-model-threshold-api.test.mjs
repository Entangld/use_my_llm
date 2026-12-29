import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../app/api/context/[id]/model/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let saved;
const mocks={
 '../../../../../lib/auth':{isAdmin:async()=>true},
 '../../../../../lib/providers':{available:()=>true},
 '../../../../../lib/db':{pool:{query:async(sql,args)=>{if(sql.startsWith('INSERT'))saved=args;return {rowCount:1}}}},
};
const api={};new Function('exports','require',source)(api,name=>mocks[name]);
const params={params:Promise.resolve({id:'12f4eb24-a094-4da1-9ba5-c46d036af0ad'})};
const request=thresholdPercent=>new Request('https://example.com',{method:'PUT',body:JSON.stringify({provider:'openai',model:'model',thresholdPercent})});
test('saves disabled and enabled thresholds and rejects invalid values',async()=>{
 assert.equal((await api.PUT(request(null),params)).status,200);assert.equal(saved[3],null);
 assert.equal((await api.PUT(request(35),params)).status,200);assert.equal(saved[3],35);
 assert.equal((await api.PUT(request(101),params)).status,400);
});
