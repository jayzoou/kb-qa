// 把真实照片嵌入为纯图片 PDF（无文本层），替换 corpus/scan.pdf
import { readFile, writeFile } from 'node:fs/promises';

const jpg = await readFile(process.argv[2]);

// 解析 JPEG SOF 标记取真实宽高
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('未找到 JPEG SOF 标记');
}
const { width, height } = jpegSize(jpg);

const pageW = 612, pageH = 792;
const scale = Math.min(pageW / width, pageH / height);
const drawW = width * scale, drawH = height * scale;
const x = (pageW - drawW) / 2, y = (pageH - drawH) / 2;
const content = `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im1 Do Q`;

const objects = [];
objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
objects[2] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
objects[3] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>`;
objects[4] = `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`;
objects[5] = `<< /Length ${content.length} >>`;

let out = Buffer.from('%PDF-1.4\n', 'latin1');
const offsets = [0];
const push = s => { out = Buffer.concat([out, Buffer.from(s, 'latin1')]); };
for (let id = 1; id <= 5; id += 1) {
  offsets[id] = out.length;
  push(`${id} 0 obj\n${objects[id]}\n`);
  if (id === 4) { push('stream\n'); out = Buffer.concat([out, jpg]); push('\nendstream\n'); }
  else if (id === 5) { push(`stream\n${content}\nendstream\n`); }
  push('endobj\n');
}
const xrefStart = out.length;
push(`xref\n0 6\n0000000000 65535 f \n`);
for (let id = 1; id <= 5; id += 1) push(String(offsets[id]).padStart(10, '0') + ' 00000 n \n');
push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

await writeFile('corpus/scan.pdf', out);
console.log(`corpus/scan.pdf 已生成：1 页纯图片（JPEG ${width}x${height}），无文本层`);