import { sql } from 'drizzle-orm';
import { openDb } from './db.mjs';
import { embedQuery } from './embedding.mjs';

const args = process.argv.slice(2);
const flags = new Set(['--explain', '--force-index', '--rewrite']);
const explain = args.includes('--explain');
const forceIndex = args.includes('--force-index');
const query = args.filter(arg => !flags.has(arg)).join(' ').trim();

async function main() {
  if (!query) throw new Error('用法：node --env-file=.env.local scripts/search.mjs "问题" [--rewrite] [--explain] [--force-index]');
  if (forceIndex && !explain) throw new Error('--force-index 请与 --explain 配合。');
  const semanticQuery = args.includes('--rewrite')
    ? query.replace(/\bre[- ]?render\b/gi, 'React 组件重复渲染')
    : query;
  console.log('Embedding 查询：' + semanticQuery);
  const vectorLiteral = JSON.stringify(await embedQuery(semanticQuery));
  const nearest = sql`
    SELECT id, doc_id, content, metadata, embedding <=> ${vectorLiteral}::vector AS distance
    FROM chunks
    ORDER BY embedding <=> ${vectorLiteral}::vector
    LIMIT 5
  `;
  const { db, close } = openDb();
  try {
    if (explain) {
      const plan = await db.transaction(async tx => {
        if (forceIndex) await tx.execute(sql`SET LOCAL enable_seqscan = off`);
        return tx.execute(sql`EXPLAIN (ANALYZE, BUFFERS) ${nearest}`);
      });
      console.log(plan.map(row =>
        String(row['QUERY PLAN']).replace(/'\[[^\]]+\]'::vector/g, "'[查询向量]'::vector"),
      ).join('\n'));
    }

    const rows = await db.execute(nearest);
    const [literal] = await db.execute(sql`
      SELECT count(*)::integer AS count FROM chunks
      WHERE strpos(lower(content), lower(${query})) > 0
    `);
    console.log('完整字面命中数：' + literal.count);
    if (!rows.length) throw new Error('题库为空，请先入库。');
    console.table(rows.map(row => ({
      id: row.id,
      title: row.metadata.title,
      source: row.doc_id,
      distance: Number(row.distance).toFixed(4),
      similarity: (1 - Number(row.distance)).toFixed(4),
    })));
    console.log('最靠前的原文：\n' + rows[0].content);
  } finally {
    await close();
  }
}

main().catch(error => {
  console.error('检索失败。', error.cause?.message ?? error.message);
  process.exitCode = 1;
});