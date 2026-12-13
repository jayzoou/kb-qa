import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { Tokenizer } from '@huggingface/tokenizers';
import { chunkSection } from './chunk-document.mjs';
import { readDocument } from './read-document.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const parseJson = async path => JSON.parse(await readFile(path, 'utf8'));

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      size: { type: 'string', default: '512' },
      overlap: { type: 'string', default: '64' },
      out: { type: 'string' },
    },
  });
  const maxTokens = Number(values.size);
  const overlap = Number(values.overlap);
  if (!values.out || !positionals.length || !/^\d+$/.test(values.size) ||
      !/^\d+$/.test(values.overlap) || !Number.isSafeInteger(maxTokens) ||
      !Number.isSafeInteger(overlap) || maxTokens < 1 || overlap >= maxTokens) {
    throw new Error('用法：node scripts/ingest.mjs --size 512 --overlap 64 --out artifacts/chunks512.jsonl corpus/guide.md');
  }

  const tokenizer = new Tokenizer(
    await parseJson('.cache/bge-m3/tokenizer.json'),
    await parseJson('.cache/bge-m3/tokenizer_config.json'),
  );
  const countTokens = text => tokenizer.encode(text, { add_special_tokens: false }).ids.length;
  const rows = [];

  for (const path of new Set(positionals.map(value => resolve(value)))) {
    const sourceFile = relative(process.cwd(), path).split(sep).join('/');
    const docId = hash(sourceFile).slice(0, 24);
    try {
      const { sections, skippedPages } = await readDocument(path);
      if (skippedPages.length) console.warn(sourceFile + ' 未提取到文本的页：' + skippedPages.join(', '));
      const before = rows.length;
      for (const section of sections) {
        const chunks = chunkSection(section, countTokens, { maxTokens, overlap });
        for (const chunk of chunks) {
          const { content, ...location } = chunk;
          const id = hash(JSON.stringify([docId, section.page, chunk.start, chunk.end, content])).slice(0, 32);
          rows.push({
            id, docId, content,
            metadata: {
              sourceFile, page: section.page, headingPath: section.headingPath,
              offsetUnit: 'utf16', ...location,
            },
          });
        }
      }
      if (rows.length === before) throw new Error('正文为空，无法生成 chunk。');
    } catch (error) {
      throw new Error(sourceFile + '：' + error.message, { cause: error });
    }
  }
  await writeFile(values.out, rows.map(row => JSON.stringify(row)).join('\n') + '\n', { flag: 'wx' });
  console.log({ file: values.out, chunks: rows.length, oversized: rows.filter(row => row.metadata.oversized).length });
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});