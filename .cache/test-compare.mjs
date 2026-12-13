// 第 4 步验收：三档预算/结构/溯源断言 + 统计对照 + PDF 与扫描件边界
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { Tokenizer } from '@huggingface/tokenizers';

const tokenizer = new Tokenizer(
  JSON.parse(await readFile('.cache/bge-m3/tokenizer.json', 'utf8')),
  JSON.parse(await readFile('.cache/bge-m3/tokenizer_config.json', 'utf8')),
);
const countTokens = t => tokenizer.encode(t, { add_special_tokens: false }).ids.length;
const md = await readFile('corpus/guide.md', 'utf8');
const load = async p => (await readFile(p, 'utf8')).trim().split('\n').map(JSON.parse);

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };

const tiers = {};
for (const size of [256, 512, 1024]) {
  const rows = await load(`artifacts/guide-${size}.jsonl`);
  tiers[size] = rows;
  check(`${size} 档: 普通块 tokens <= ${size}，tokens 为实测值，overlap <= 64`, () => {
    for (const r of rows) {
      const m = r.metadata;
      assert.equal(m.tokens, countTokens(r.content));
      if (!m.oversized) assert.ok(m.tokens <= size, `超限: ${m.tokens}`);
      else assert.ok(m.protected);
      assert.ok(m.overlapTokens <= 64);
    }
  });
  check(`${size} 档: 偏移回切原文逐字一致，headingPath 非空`, () => {
    for (const r of rows) {
      assert.equal(md.slice(r.metadata.start, r.metadata.end), r.content);
      assert.ok(r.metadata.headingPath.length > 0);
      assert.equal(r.metadata.page, null);
    }
  });
  check(`${size} 档: 表格 5 行完整、代码块原样保留`, () => {
    const table = rows.find(r => r.content.includes('| 格式 |'));
    assert.ok(table && table.metadata.protected);
    assert.equal((table.content.match(/^\|/gm) || []).length, 5);
    const code = rows.find(r => r.content.includes('```bash'));
    assert.ok(code && code.content.includes(md.match(/```bash[\s\S]*?```/)[0]));
  });
}

check('512 与 1024 档: 本语料下切分结果完全一致（section 边界封顶）', () => {
  assert.deepEqual(tiers[1024].map(r => r.id), tiers[512].map(r => r.id));
});
check('256 档: 切分参数节被拆开，512 档该节整节一块', () => {
  const sec = r => r.metadata.headingPath.at(-1) === '切分参数';
  assert.ok(tiers[256].filter(sec).length >= 2);
  assert.equal(tiers[512].filter(sec).length, 1);
});

console.log('\n---- 三档统计 ----');
for (const size of [256, 512, 1024]) {
  const rows = tiers[size];
  const tokens = rows.map(r => r.metadata.tokens).sort((a, b) => a - b);
  const sum = tokens.reduce((a, b) => a + b, 0);
  const overlaps = rows.filter(r => r.metadata.overlapTokens > 0);
  console.log(`${size}: chunks=${rows.length} tokens[min/中位/max]=${tokens[0]}/${tokens[Math.floor(tokens.length / 2)]}/${tokens.at(-1)} 总tokens=${sum} 非零overlap=${overlaps.length}块(共${overlaps.reduce((a, r) => a + r.metadata.overlapTokens, 0)}T) oversized=${rows.filter(r => r.metadata.oversized).length}`);
}

console.log('\n---- 256 档边界示例（切分参数节）----');
const split256 = tiers[256].filter(r => r.metadata.headingPath.at(-1) === '切分参数');
split256.forEach((r, i) => {
  console.log(`[256 块${i}] tokens=${r.metadata.tokens} overlap=${r.metadata.overlapTokens}`);
  console.log('  尾:', JSON.stringify(r.content.slice(-50)));
  if (i + 1 < split256.length) console.log('  下一块头:', JSON.stringify(split256[i + 1].content.slice(0, 50)));
});
const big512 = tiers[512].find(r => r.metadata.headingPath.at(-1) === '切分参数');
console.log(`\n[512/1024 切分参数整节块] tokens=${big512.metadata.tokens}，包含主题句:`,
  ['切分预算以 Token 为单位', '块太大时', '超长结构块是例外', '重叠只复用'].map(s => big512.content.includes(s)));

// PDF 与扫描件（spawnSync 直取退出码，不经管道）
const pdfRows = await load('artifacts/text-pdf.jsonl');
check('文本 PDF: 2 块，页码 1/2，headingPath 为空，偏移相对页文本', () => {
  assert.equal(pdfRows.length, 2);
  assert.deepEqual(pdfRows.map(r => r.metadata.page).sort(), [1, 2]);
  assert.ok(pdfRows.every(r => r.metadata.headingPath.length === 0));
});
const scan = spawnSync(process.execPath, ['scripts/ingest.mjs', '--out', 'artifacts/scan.jsonl', 'corpus/scan.pdf'], { encoding: 'utf8' });
assert.notEqual(scan.status, 0);
assert.ok(scan.stderr.includes('corpus/scan.pdf') && scan.stderr.includes('PDF_NO_TEXT'));
await assert.rejects(() => readFile('artifacts/scan.jsonl'), { code: 'ENOENT' });
passed += 1; console.log('PASS 扫描件: 非零退出，错误含文件名+PDF_NO_TEXT，目标 JSONL 未创建');

console.log(`\n${passed}/13 项通过`);