// lib/ingest/pipeline.mjs
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Tokenizer } from '@huggingface/tokenizers';
import { readDocument } from '../../scripts/read-document.mjs';
import { chunkSection } from '../../scripts/chunk-document.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const model = process.env.OLLAMA_EMBED_MODEL || 'bge-m3';
const BATCH = 8;          // 起点，不是服务商的通用上限
const INSERT_BATCH = 50;
const DIM = 1024;

let tokenizerPromise;
function getTokenizer() {
  if (!tokenizerPromise) {
    const load = async name =>
      JSON.parse(await readFile(`.cache/bge-m3/${name}`, 'utf8'));
    tokenizerPromise = Promise.all([
      load('tokenizer.json'), load('tokenizer_config.json'),
    ]).then(([vocab, config]) => new Tokenizer(vocab, config))
      .catch(error => { tokenizerPromise = undefined; throw error; });
  }
  return tokenizerPromise;
}

let pool;
function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL_MISSING');
  return pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL, max: 3,
  });
}

async function prepare(path, sourceFile, report) {
  report({ stage: 'parsing' });
  const { sections, skippedPages } = await readDocument(path);
  report({ stage: 'chunking', skippedPages });

  const tokenizer = await getTokenizer();
  const count = text =>
    tokenizer.encode(text, { add_special_tokens: false }).ids.length;
  const docId = hash(sourceFile).slice(0, 24);
  const rows = [];

  for (const section of sections) {
    for (const chunk of chunkSection(section, count, {
      maxTokens: 512, overlap: 64,
    })) {
      const { content, ...location } = chunk;
      if (chunk.oversized) {
        const where = section.page !== null
          ? `第 ${section.page} 页`
          : section.headingPath.join(' / ') || '无标题区';
        throw new Error(
          `OVERSIZED_BLOCK：${where}，偏移 ${chunk.start}–${chunk.end}，` +
          `${chunk.tokens} Token。请拆分长表格或代码后重传。`
        );
      }
      const id = hash(JSON.stringify([
        docId, section.page, chunk.start, chunk.end, content,
      ])).slice(0, 32);
      rows.push({
        id, docId, content,
        metadata: {
          sourceFile, page: section.page, headingPath: section.headingPath,
          offsetUnit: 'utf16', ...location, embeddingModel: model,
        },
      });
    }
  }
  if (!rows.length) throw new Error('EMPTY_DOCUMENT：没有可入库的正文。');
  return { rows, docId, skippedPages };
}

async function embedBatch(texts, signal) {
  const base = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const response = await fetch(`${base}/api/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: texts, truncate: false }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
  });
  if (!response.ok) throw new Error(`EMBED_HTTP_${response.status}`);
  const { embeddings } = await response.json();
  if (!Array.isArray(embeddings) || embeddings.length !== texts.length) {
    throw new Error('EMBED_COUNT_MISMATCH：返回向量数与本批正文数不一致。');
  }
  for (const vector of embeddings) {
    if (!Array.isArray(vector) || vector.length !== DIM ||
        !vector.every(Number.isFinite) || !vector.some(x => x !== 0)) {
      throw new Error('INVALID_VECTOR：维度、数值或向量长度异常。');
    }
  }
  return embeddings;
}

async function replaceDocument(docId, rows, signal) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // 同一 docId 的两次提交串行，避免交错删除、插入。
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [docId]
    );
    signal.throwIfAborted();
    await client.query('DELETE FROM chunks WHERE doc_id = $1', [docId]);

    for (let start = 0; start < rows.length; start += INSERT_BATCH) {
      signal.throwIfAborted();
      const args = [];
      const tuples = rows.slice(start, start + INSERT_BATCH).map(row => {
        const n = args.length;
        args.push(row.id, docId, row.content,
          JSON.stringify(row.embedding), JSON.stringify(row.metadata));
        return `($${n+1},$${n+2},$${n+3},$${n+4}::vector,$${n+5}::jsonb)`;
      });
      await client.query(
        `INSERT INTO chunks (id, doc_id, content, embedding, metadata)
         VALUES ${tuples.join(',')}`, args
      );
    }
    signal.throwIfAborted();
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function ingestFile({ path, sourceFile, report, signal }) {
  const { rows, docId, skippedPages } = await prepare(path, sourceFile, report);
  const total = rows.length;
  report({ stage: 'embedding', completed: 0, total });

  for (let start = 0; start < total; start += BATCH) {
    signal.throwIfAborted();
    const batch = rows.slice(start, start + BATCH);
    const vectors = await embedBatch(batch.map(row => row.content), signal);
    batch.forEach((row, i) => { row.embedding = vectors[i]; });
    report({ stage: 'embedding', completed: start + batch.length, total });
  }

  report({ stage: 'committing', total });
  await replaceDocument(docId, rows, signal);
  report({ stage: 'done', docId, total, skippedPages });
}