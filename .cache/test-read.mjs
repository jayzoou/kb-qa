// 第 2 步自测：逐项断言读取层的标题归属、保护块、偏移、页码和三种 PDF 状态
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readDocument, markdownSections } from '../scripts/read-document.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('PASS', name); };

const md = await readFile('corpus/guide.md', 'utf8');
const { sections, skippedPages } = await readDocument('corpus/guide.md');

check('MD: 有 sections 且 skippedPages 为空', () => {
  assert.ok(sections.length > 0);
  assert.deepEqual(skippedPages, []);
});
check('MD: 首节标题路径正确', () => {
  assert.deepEqual(sections[0].headingPath, ['kb-qa 知识库指南']);
});
check('MD: 三级标题栈完整（配置 > 数据源）', () => {
  const s = sections.find(x => x.headingPath.join('>') === 'kb-qa 知识库指南>配置>数据源');
  assert.ok(s, '找不到 数据源 节');
  assert.equal(s.page, null);
});
check('MD: 表格块被保护且切片就是原表格', () => {
  const s = sections.find(x => x.headingPath.at(-1) === '数据源');
  const table = s.blocks.find(b => b.protected);
  assert.ok(table, '数据源节应有保护块');
  assert.ok(md.slice(table.start, table.end).startsWith('| 格式 |'));
});
check('MD: 代码围栏块被保护且围栏完整', () => {
  const s = sections.find(x => x.headingPath.at(-1) === '安装与依赖');
  const code = s.blocks.find(b => b.protected);
  const slice = md.slice(code.start, code.end);
  assert.ok(slice.startsWith('```bash') && slice.endsWith('```'));
});
check('MD: 所有块偏移可回切原文且非空', () => {
  for (const s of sections) for (const b of s.blocks) {
    assert.equal(s.text, md);
    assert.ok(md.slice(b.start, b.end).trim().length > 0);
  }
});
check('MD: 普通段落块不带保护标记', () => {
  const s = sections.find(x => x.headingPath.at(-1) === '切分参数');
  assert.ok(s.blocks.length >= 3);
  assert.ok(s.blocks.every(b => !b.protected));
});

const textPdf = await readDocument('corpus/text.pdf');
check('PDF: 两页正文与页码（从 1 开始）', () => {
  assert.deepEqual(textPdf.sections.map(s => s.page), [1, 2]);
  assert.ok(textPdf.sections[0].text.includes('Page one'));
  assert.ok(textPdf.sections[1].text.includes('Page two'));
  assert.deepEqual(textPdf.skippedPages, []);
  assert.deepEqual(textPdf.sections[0].headingPath, []);
});

const blank = await readDocument('corpus/blank-page.pdf');
check('PDF: 部分空页记录页码，文本页照常产出', () => {
  assert.deepEqual(blank.skippedPages, [2]);
  assert.equal(blank.sections.length, 1);
  assert.equal(blank.sections[0].page, 1);
});

await assert.rejects(
  () => readDocument('corpus/scan.pdf'),
  err => err.message.includes('PDF_NO_TEXT'),
);
passed += 1; console.log('PASS PDF: 整份无文本抛 PDF_NO_TEXT');

await assert.rejects(
  () => readDocument('corpus/guide.txt'),
  err => err.message.includes('支持 .pdf'),
);
passed += 1; console.log('PASS 不支持的扩展名报错');

console.log(`\n${passed}/11 项通过`);