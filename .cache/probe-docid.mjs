import pg from 'pg';
import { createHash } from 'node:crypto';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const { rows } = await pool.query(`
  SELECT doc_id, count(*)::int AS chunks,
         min(metadata->>'sourceFile') AS file
  FROM chunks GROUP BY doc_id
`);
console.table(rows);
console.log('sha256("guide.md") 前24位:',
  createHash('sha256').update('guide.md').digest('hex').slice(0, 24));
await pool.end();