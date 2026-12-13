import { defineConfig } from 'drizzle-kit';

const url = process.env.DATABASE_URL?.trim();
if (!url) throw new Error('请设置 DATABASE_URL。');
export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema.mjs',
  out: './drizzle',
  dbCredentials: { url },
});