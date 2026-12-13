// 生成自测用 PDF：text.pdf（两页有文本）、blank-page.pdf（第 2 页空白）、
// scan.pdf（整份无文本层，模拟扫描件走 PDF_NO_TEXT 分支；真实扫描件是图片页，代码路径相同）
import { writeFile } from 'node:fs/promises';

function makePdf(pages) {
  const objects = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((lines, i) => {
    const pageId = 4 + i * 2;
    const streamId = pageId + 1;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`;
    const esc = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const body = lines
      ? 'BT /F1 12 Tf 72 720 Td 16 TL\n' + lines.map(l => `(${esc(l)}) Tj T*`).join('\n') + '\nET'
      : '';
    objects[streamId] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });

  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefStart = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    out += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
  }
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

await writeFile('corpus/text.pdf', makePdf([
  ['Page one: the knowledge base pipeline.', 'Parsing turns files into sections.', 'Chunking splits sections by token budget.'],
  ['Page two: metadata keeps provenance.', 'Each chunk records page and offsets.', 'Retrieval can trace back to the source.'],
]));
await writeFile('corpus/blank-page.pdf', makePdf([
  ['Only the first page has text.'],
  null,
]));
await writeFile('corpus/scan.pdf', makePdf([null]));
console.log('generated: corpus/text.pdf corpus/blank-page.pdf corpus/scan.pdf');