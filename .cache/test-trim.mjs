// .cache/test-trim.mjs — 4.2 同名重传（删段）断言 + 恢复原版
import assert from 'node:assert/strict';
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const DOC = '00035c150e81dc3bb9e0fefb';
const ORIG_FP = 'd3d3fa62bbdd937aad88e36a163390e0';
const GONE = '256、512、1024 三档对照实验就是为了观察这个权衡';

const stats = async () => {
  const { rows: [r] } = await pool.query(`
    SELECT count(*)::int AS n,
           md5(string_agg(id::text, ',' ORDER BY id::text)) AS f,
           count(*) FILTER (WHERE content LIKE '%' || $2 || '%')::int AS leaked
    FROM chunks WHERE doc_id = $1`, [DOC, GONE]);
  return r;
};

try {
  const mode = process.argv[2];
  const s = await stats();
  console.log(mode, s);
  if (mode === 'trimmed') {
    assert.equal(s.n, 5, '不累加重复块');
    assert.equal(s.leaked, 0, '已删正文不再出现');
    assert.notEqual(s.f, ORIG_FP, '内容变了指纹必须变');
  } else if (mode === 'restored') {
    assert.equal(s.n, 5);
    assert.equal(s.leaked, 1, '原版段落回来了');
    assert.equal(s.f, ORIG_FP, '恢复原版指纹回到原值');
  }
  console.log('PASS', mode);
  await pool.end();
  process.exit(0);
} catch (e) {
  console.error('FAIL:', e.message);
  await pool.end().catch(() => {});
  process.exit(1);
}