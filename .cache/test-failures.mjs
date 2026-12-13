// .cache/test-failures.mjs — Day32 4.2 失败边界探针
// 运行：node --env-file=.env.local .cache/test-failures.mjs
import assert from 'node:assert/strict';
import pg from 'pg';
import { ingestFile } from '../lib/ingest/pipeline.mjs';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const DOC = '65e4a702978745d800bcc2dd'; // uploads/long-50.pdf
const fp = async (table, docId) => {
  const { rows: [r] } = await pool.query(
    `SELECT count(*)::int AS n, md5(string_agg(id::text, ',' ORDER BY id::text)) AS f
     FROM ${table} WHERE doc_id = $1`, [docId]);
  return r;
};

try {
  // 备份全库作独立对照基线（测试库纪律）
  await pool.query('DROP TABLE IF EXISTS chunks_day32_backup');
  await pool.query('CREATE TABLE chunks_day32_backup AS SELECT * FROM chunks');

  const before = await fp('chunks', DOC);
  const backupBefore = await fp('chunks_day32_backup', DOC);
  assert.equal(before.f, backupBefore.f);
  console.log('[before]', before);

  // 场景4：向量化第2批前抛错（150块 > 8，第1批进度应可见）
  process.env.DAY32_FAIL = 'embed2';
  let events = [];
  await assert.rejects(
    ingestFile({ path: 'corpus/long-50.pdf', sourceFile: 'uploads/long-50.pdf',
      report: e => events.push(e), signal: AbortSignal.timeout(300_000) }),
    /INJECTED_EMBED_FAIL/);
  assert.ok(events.some(e => e.stage === 'embedding' && e.completed === 8), '第1批进度可见');
  assert.ok(!events.some(e => e.stage === 'committing' || e.stage === 'done'), '未进入事务');
  const afterA = await fp('chunks', DOC);
  assert.equal(afterA.f, before.f, '场景4：块ID指纹不变');
  assert.equal(afterA.n, before.n);
  console.log('[scenario4] PASS 指纹不变', afterA.f);

  // 场景5：DELETE 后、首批 INSERT 前抛错 → 回滚
  process.env.DAY32_FAIL = 'afterDelete';
  events = [];
  await assert.rejects(
    ingestFile({ path: 'corpus/long-50.pdf', sourceFile: 'uploads/long-50.pdf',
      report: e => events.push(e), signal: AbortSignal.timeout(300_000) }),
    /INJECTED_COMMIT_FAIL/);
  assert.ok(events.some(e => e.stage === 'committing'), '已进入事务');
  assert.ok(!events.some(e => e.stage === 'done'), '无 done');
  const afterB = await fp('chunks', DOC);
  assert.equal(afterB.f, before.f, '场景5：回滚后块ID指纹不变');
  console.log('[scenario5] PASS 回滚保住旧版', afterB.f);

  // 全库对照：其他文档也未受波及
  const liveAll = await pool.query(
    `SELECT md5(string_agg(id::text, ',' ORDER BY id::text)) AS f FROM chunks`);
  const backupAll = await pool.query(
    `SELECT md5(string_agg(id::text, ',' ORDER BY id::text)) AS f FROM chunks_day32_backup`);
  assert.equal(liveAll.rows[0].f, backupAll.rows[0].f, '全库指纹与备份一致');
  console.log('[whole-db] PASS 与备份一致');

  // 移除注入后正常重传：链路恢复，同内容指纹仍不变
  delete process.env.DAY32_FAIL;
  events = [];
  await ingestFile({ path: 'corpus/long-50.pdf', sourceFile: 'uploads/long-50.pdf',
    report: e => events.push(e), signal: AbortSignal.timeout(300_000) });
  assert.equal(events.at(-1).stage, 'done');
  const afterC = await fp('chunks', DOC);
  assert.equal(afterC.f, before.f, '恢复后同内容指纹不变');
  console.log('[recovery] PASS 正常提交', afterC.n, '块');

  await pool.query('DROP TABLE chunks_day32_backup');
  console.log('\nPASS 4.2：两个失败场景 + 全库对照 + 恢复重传');
  await pool.end();
  process.exit(0);
} catch (error) {
  console.error('FAIL:', error.message);
  await pool.end().catch(() => {});
  process.exit(1);
}