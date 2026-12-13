import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

export function openDb() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error('请设置 DATABASE_URL。');
  const client = postgres(url, { prepare: false, max: 1 });
  return { db: drizzle(client), close: () => client.end() };
}