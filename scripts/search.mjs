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
  // --rewrite：演示“查询改写”——把简称/英文说法改成更完整的语义，提高召回
  const semanticQuery = args.includes('--rewrite')
    ? query.replace(/\bre[- ]?render\b/gi, 'React 组件重复渲染')
    : query;
  console.log('Embedding 查询：' + semanticQuery);
  // 先把问题变成向量，再交给数据库找最近的块；JSON 数组文本即 pgvector 可接受的字面量
  const vectorLiteral = JSON.stringify(await embedQuery(semanticQuery));
  // 检索核心：<=> 是 pgvector 的余弦距离（越小越相似），ORDER BY + LIMIT 即 top-5 近邻；
  // 相似度 = 1 - 距离。命中 HNSW 索引时走近似检索（见 db/schema.mjs）
  const nearest = sql`
    SELECT id, doc_id, content, metadata, embedding <=> ${vectorLiteral}::vector AS distance
    FROM chunks
    ORDER BY embedding <=> ${vectorLiteral}::vector
    LIMIT 5
  `;
  const { db, close } = openDb();
  try {
    if (explain) {
      // --explain：查看执行计划，观察是走 HNSW 索引还是全表扫描；
      // SET LOCAL 只在本事务内生效，--force-index 关闭顺序扫描以强制走索引
      const plan = await db.transaction(async tx => {
        if (forceIndex) await tx.execute(sql`SET LOCAL enable_seqscan = off`);
        return tx.execute(sql`EXPLAIN (ANALYZE, BUFFERS) ${nearest}`);
      });
      console.log(plan.map(row =>
        String(row['QUERY PLAN']).replace(/'\[[^\]]+\]'::vector/g, "'[查询向量]'::vector"),
      ).join('\n'));
    }

    const rows = await db.execute(nearest);
    // 对照实验：统计字面包含查询原文的块数，用来体会“语义检索”与“关键词匹配”的差异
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