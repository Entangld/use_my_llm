import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/markdown-math.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const helpers={};new Function('exports',source)(helpers);
const render=text=>renderToStaticMarkup(React.createElement(ReactMarkdown,{remarkPlugins:[remarkGfm,remarkMath,helpers.protectCurrencyMath],rehypePlugins:[rehypeKatex],skipHtml:true},text));
test('renders the provided formula, inline math and display math',()=>{
 for(const text of [String.raw`$$\text{Free Cash Flow} = \text{Net Cash from Operating Activities} - \text{Capital Expenditures (Purchase of Property, Plant and Equipment, CWIP, and Capital Advances)}$$`,String.raw`Value $x^2$`,String.raw`$$
x^2 + y^2
$$`])assert.match(render(text),/class="katex/);
});
test('preserves dollar-denominated amounts and skips raw HTML',()=>{
 const html=render('Revenue was $10 and $20. <script>alert(1)</script>');
 assert.match(html,/\$10 and \$20/);assert.doesNotMatch(html,/<script/);assert.doesNotMatch(html,/class="katex/);
});
