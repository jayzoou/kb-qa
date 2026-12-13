// .cache/make-long-pdf.mjs — Day32 第4步验收用：50 页可复制文本 PDF
// 复用 make-pdfs.mjs 的生成器结构；每页约 40 行正文 → 每页 ≥2 块 → 总块数 >50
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

const topics = [
  'Parsing extracts text and source positions from each page.',
  'Chunking respects a token budget with bounded overlap.',
  'Embedding batches keep model requests small and checkable.',
  'A short transaction replaces the old version atomically.',
  'Advisory locks serialize commits for the same document.',
  'Progress events report facts, not invented percentages.',
  'Metadata keeps page, heading path and character offsets.',
  'Rollback preserves the previous version on any failure.',
  'The client frames SSE messages by blank lines, not packets.',
  'Done is reported only after the commit returns success.',
];

const pages = [];
for (let p = 1; p <= 50; p += 1) {
  const lines = [`Section ${p}: ingestion pipeline notes, page ${p} of 50.`];
  for (let l = 0; l < 40; l += 1) {
    lines.push(`Note ${p}.${l + 1} ${topics[(p + l) % topics.length]} Batch size eight and insert batch fifty are independent knobs.`);
  }
  pages.push(lines);
}

await writeFile('corpus/long-50.pdf', makePdf(pages));
console.log('generated: corpus/long-50.pdf (50 pages)');