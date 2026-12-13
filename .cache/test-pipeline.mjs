// .cache/test-pipeline.mjs — Day32 第2步独立探针（不经过 HTTP）
// 运行：node --env-file=.env.local .cache/test-pipeline.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { ingestFile } from '../lib/ingest/pipeline.mjs';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const events = [];
const report = e => { events.push(e); console.log('[report]', JSON.stringify(e)); };
const signal = AbortSignal.timeout(300_000);

async function stats(docId) {
  const { rows: [r] } = await pool.query(`
    SELECT count(*)::int AS chunks,
           count(embedding)::int AS vectors,
           min(vector_dims(embedding)) AS min_dim,
           max(vector_dims(embedding)) AS max_dim,
           count(*) FILTER (WHERE btrim(content) = '')::int AS empty_chunks,
           md5(string_agg(id::text, ',' ORDER BY id::text)) AS fingerprint
    FROM chunks WHERE doc_id = $1`, [docId]);
  return r;
}

try {
  // ── 第一次入库 ──
  await ingestFile({
    path: 'corpus/guide.md',
    sourceFile: 'uploads/guide.md',
    report, signal,
  });

  // 事件序列断言
  const stages = events.map(e => e.stage);
  assert.equal(stages[0], 'parsing');
  assert.equal(stages[1], 'chunking');
  assert.equal(stages[2], 'embedding');
  assert.equal(events[2].completed, 0);
  assert.equal(stages.at(-2), 'committing');
  assert.equal(stages.at(-1), 'done');
  const embedEvents = events.filter(e => e.stage === 'embedding');
  for (let i = 1; i < embedEvents.length; i++) {
    assert.ok(embedEvents[i].completed > embedEvents[i - 1].completed, '进度单调递增');
    assert.equal(embedEvents[i].total, embedEvents[0].total, '分母不变');
  }
  const done = events.at(-1);
  assert.equal(embedEvents.at(-1).completed, done.total, '最后一批进度 = total');

  // docId 身份断言：来自来源名，与临时路径无关
  const expectedDocId = createHash('sha256').update('uploads/guide.md').digest('hex').slice(0, 24);
  assert.equal(done.docId, expectedDocId, 'docId = hash(sourceFile)');

  // 数据库对账断言
  const s1 = await stats(done.docId);
  console.log('[stats#1]', s1);
  assert.equal(s1.chunks, done.total, '行数 = 页面 total');
  assert.equal(s1.vectors, done.total, '每行都有向量');
  assert.equal(s1.min_dim, 1024); assert.equal(s1.max_dim, 1024);
  assert.equal(s1.empty_chunks, 0);

  // metadata 完整性断言（Day33 引用的前提）
  const { rows: metaRows } = await pool.query(
    `SELECT metadata FROM chunks WHERE doc_id = $1`, [done.docId]);
  for (const { metadata: m } of metaRows) {
    for (const key of ['sourceFile', 'page', 'headingPath', 'start', 'end', 'offsetUnit', 'embeddingModel']) {
      assert.ok(key in m, `metadata 缺 ${key}`);
    }
    assert.equal(m.offsetUnit, 'utf16');
    assert.equal(m.embeddingModel, 'bge-m3');
  }

  // ── 同名重传：整份替换且幂等 ──
  events.length = 0;
  await ingestFile({
    path: 'corpus/guide.md',
    sourceFile: 'uploads/guide.md',
    report, signal,
  });
  const done2 = events.at(-1);
  const s2 = await stats(done2.docId);
  console.log('[stats#2]', s2);
  assert.equal(done2.docId, done.docId, '同名重传 docId 不变');
  assert.equal(s2.chunks, s1.chunks, '不累加重复块');
  assert.equal(s2.fingerprint, s1.fingerprint, '块 ID 指纹一致（内容未变）');

  console.log(`\nPASS：${s1.chunks} 块，事件 ${stages.length} 条，重传幂等，全部断言通过`);
  await pool.end();
  process.exit(0); // pipeline 内部池无法从外部关闭，显式退出防挂起
} catch (error) {
  console.error('FAIL:', error.message);
  await pool.end().catch(() => {});
  process.exit(1);
}