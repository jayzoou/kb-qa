// 第 3 步自测：切分单元断言 + JSONL 导出集成断言
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { Tokenizer } from '@huggingface/tokenizers';
import { chunkSection } from '../scripts/chunk-document.mjs';
import { markdownSections } from '../scripts/read-document.mjs';

const tokenizer = new Tokenizer(
  JSON.parse(await readFile('.cache/bge-m3/tokenizer.json', 'utf8')),
  JSON.parse(await readFile('.cache/bge-m3/tokenizer_config.json', 'utf8')),
);
const countTokens = t => tokenizer.encode(t, { add_special_tokens: false }).ids.length;

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };
const run = args => spawnSync(process.execPath, ['scripts/ingest.mjs', ...args], { encoding: 'utf8' });

// ---- 单元：小预算强制多块，验证 overlap ----
const para = '知识库问答需要先把文档切成片段。检索命中的片段会作为上下文交给模型。切分预算以真实分词器测量为准。重叠可以缓解边界断句，但也会带来重复。'.repeat(3);
const text = [para, para, para].join('\n\n');
const blocks = [];
let cursor = 0;
for (const p of [para, para, para]) { blocks.push({ start: cursor, end: cursor + p.length, protected: false }); cursor += p.length + 2; }
const small = chunkSection({ text, blocks }, countTokens, { maxTokens: 60, overlap: 20 });

check('单元: 小预算下所有块 <= 60 Token', () => {
  assert.ok(small.length >= 3);
  assert.ok(small.every(c => c.tokens <= 60));
});
check('单元: 存在 0 < overlapTokens <= 20，且等于前后块交叠区的实测 Token', () => {
  const withOverlap = small.filter(c => c.overlapTokens > 0);
  assert.ok(withOverlap.length > 0, '应出现非零 overlap');
  for (let i = 1; i < small.length; i += 1) {
    const c = small[i];
    assert.ok(c.overlapTokens <= 20);
    if (c.overlapTokens > 0) {
      assert.ok(c.start < small[i - 1].end, '相邻块范围应交叠');
      assert.equal(countTokens(text.slice(c.start, small[i - 1].end)), c.overlapTokens);
    }
  }
});
check('单元: 每块 content 等于原文切片，tokens 等于实测', () => {
  for (const c of small) {
    assert.equal(c.content, text.slice(c.start, c.end));
    assert.equal(c.tokens, countTokens(c.content));
  }
});

// ---- 单元：超长代码块独占输出、打标，其后 overlap 为 0 ----
const bigCode = '```js\n' + 'const x = 1;\n'.repeat(60) + '```';
const codeText = `${para}\n\n${bigCode}\n\n${para}`;
const codeSections = markdownSections(codeText);
const codeChunks = codeSections.flatMap(s => chunkSection(s, countTokens, { maxTokens: 60, overlap: 20 }));
check('单元: 超长代码块整块输出，protected 且 oversized', () => {
  const big = codeChunks.filter(c => c.oversized);
  assert.equal(big.length, 1);
  assert.ok(big[0].protected);
  assert.ok(big[0].content.startsWith('```js') && big[0].content.endsWith('```'));
  assert.ok(big[0].tokens > 60);
});
check('单元: 超长代码块之后的 chunk overlap 为 0', () => {
  const idx = codeChunks.findIndex(c => c.oversized);
  assert.equal(codeChunks[idx + 1].overlapTokens, 0);
});

// ---- 集成：512 档 JSONL ----
const rows = (await readFile('artifacts/step3-512.jsonl', 'utf8')).trim().split('\n').map(JSON.parse);
const md = await readFile('corpus/guide.md', 'utf8');
check('集成: 每行含 id/docId/content 与完整 metadata', () => {
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.match(r.id, /^[0-9a-f]{32}$/);
    assert.match(r.docId, /^[0-9a-f]{24}$/);
    assert.ok(r.content.length > 0);
    const m = r.metadata;
    assert.equal(m.sourceFile, 'corpus/guide.md');
    assert.equal(m.page, null);
    assert.ok(Array.isArray(m.headingPath) && m.headingPath.length > 0);
    assert.equal(m.offsetUnit, 'utf16');
    assert.equal(m.content, undefined);
    for (const k of ['start', 'end', 'tokens', 'overlapTokens', 'protected', 'oversized']) assert.ok(k in m, k);
  }
});
check('集成: 普通块 tokens <= 512，oversized 仅出现在保护块', () => {
  for (const r of rows) {
    const m = r.metadata;
    assert.equal(m.tokens, countTokens(r.content));
    if (!m.oversized) assert.ok(m.tokens <= 512);
    else assert.ok(m.protected);
    assert.ok(m.overlapTokens <= 64);
  }
});
check('集成: 按偏移回切 guide.md 原文逐字一致', () => {
  for (const r of rows) assert.equal(md.slice(r.metadata.start, r.metadata.end), r.content);
});
check('集成: 表格与代码围栏在输出中完整（可与相邻段落合并）', () => {
  const table = rows.find(r => r.content.includes('| 格式 |'));
  assert.ok(table && table.metadata.protected);
  assert.ok(table.content.includes('| 扫描 PDF |'));
  assert.equal((table.content.match(/^\|/gm) || []).length, 5, '表头+分隔行+3 数据行');
  const code = rows.find(r => r.content.includes('```bash'));
  assert.ok(code && code.metadata.protected);
  const sourceFence = md.match(/```bash[\s\S]*?```/)[0];
  assert.ok(code.content.includes(sourceFence), '源码中的完整代码块原样保留');
});

// ---- 集成：确定性与失败边界 ----
const rerun = run(['--size', '512', '--overlap', '64', '--out', 'artifacts/step3-rerun.jsonl', 'corpus/guide.md']);
check('集成: 同输入重跑 ID 完全一致', () => {
  assert.equal(rerun.status, 0, rerun.stderr);
});
const rows2 = (await readFile('artifacts/step3-rerun.jsonl', 'utf8')).trim().split('\n').map(JSON.parse);
check('集成: 两次输出逐行 id 相同', () => {
  assert.deepEqual(rows2.map(r => r.id), rows.map(r => r.id));
});
const wx = run(['--out', 'artifacts/step3-512.jsonl', 'corpus/guide.md']);
check('集成: wx 拒绝覆盖已有输出（非零退出）', () => {
  assert.notEqual(wx.status, 0);
  assert.ok(wx.stderr.includes('EEXIST'));
});
const badArgs = run(['--size', '512', '--overlap', '512', '--out', 'artifacts/bad.jsonl', 'corpus/guide.md']);
check('集成: overlap >= size 参数校验失败', () => {
  assert.notEqual(badArgs.status, 0);
  assert.ok(badArgs.stderr.includes('用法'));
});
const scan = run(['--out', 'artifacts/step3-scan.jsonl', 'corpus/scan.pdf']);
assert.notEqual(scan.status, 0);
assert.ok(scan.stderr.includes('corpus/scan.pdf') && scan.stderr.includes('PDF_NO_TEXT'));
await assert.rejects(() => readFile('artifacts/step3-scan.jsonl'), { code: 'ENOENT' });
passed += 1; console.log('PASS 集成: 扫描件失败含文件名与 PDF_NO_TEXT，输出未创建');

await writeFile('.cache/empty.md', '');
const empty = run(['--out', 'artifacts/step3-empty.jsonl', '.cache/empty.md']);
check('集成: 空文档报正文为空，输出未创建', () => {
  assert.notEqual(empty.status, 0);
  assert.ok(empty.stderr.includes('正文为空'));
});
await assert.rejects(() => readFile('artifacts/step3-empty.jsonl'), { code: 'ENOENT' });
passed += 1; console.log('PASS 集成: 空文档输出文件确未创建');

const pdf = run(['--out', 'artifacts/step3-textpdf.jsonl', 'corpus/text.pdf']);
check('集成: 文本 PDF 导出带页码', () => {
  assert.equal(pdf.status, 0, pdf.stderr);
});
const pdfRows = (await readFile('artifacts/step3-textpdf.jsonl', 'utf8')).trim().split('\n').map(JSON.parse);
check('集成: PDF 行 page 为 1/2，headingPath 为空', () => {
  assert.deepEqual([...new Set(pdfRows.map(r => r.metadata.page))].sort(), [1, 2]);
  assert.ok(pdfRows.every(r => r.metadata.headingPath.length === 0));
});

console.log(`\n${passed}/18 项通过`);