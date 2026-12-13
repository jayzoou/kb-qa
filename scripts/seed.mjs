import { sql } from 'drizzle-orm';
import { faq } from '../data/faq.mjs';
import { chunks } from '../db/schema.mjs';
import { openDb } from './db.mjs';
import { embedContents, modelId } from './embedding.mjs';

let connection;
try {
  const rows = [];
  for (let offset = 0; offset < faq.length; offset += 10) {
    const batch = faq.slice(offset, offset + 10);
    const embeddings = await embedContents(batch.map(row => row.content));
    rows.push(...batch.map((row, index) => ({
      ...row,
      embedding: embeddings[index],
      metadata: { ...row.metadata, embeddingModel: modelId },
    })));
  }
  connection = openDb();
  const written = await connection.db.transaction(async tx => {
    let count = 0;
    for (let offset = 0; offset < rows.length; offset += 4) {
      const batch = await tx.insert(chunks).values(rows.slice(offset, offset + 4)).onConflictDoUpdate({
        target: chunks.id,
        set: {
          docId: sql`excluded.doc_id`,
          content: sql`excluded.content`,
          embedding: sql`excluded.embedding`,
          metadata: sql`excluded.metadata`,
        },
      }).returning({ id: chunks.id });
      count += batch.length;
    }
    return count;
  });
  console.log('本次写入或更新：' + written + ' 条。');
} catch (error) {
  console.error('题库入库失败。', error.cause?.message ?? error.message);
  process.exitCode = 1;
} finally {
  await connection?.close();
}