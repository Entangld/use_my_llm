import {readFileSync} from 'node:fs';
import ts from 'typescript';
function load(file,dependencies={}) {
 const source=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const result={};new Function('exports','require',source)(result,name=>{if(name in dependencies)return dependencies[name];throw Error(`Unexpected dependency ${name}`)});return result;
}
export const protocol=load('../lib/stream-protocol.ts');
export const providerStream=load('../lib/provider-stream.ts',{'./stream-protocol':protocol});
