import pg from 'pg';

// 数据库连接池：懒创建、全局复用；max:3 防止上传并发时占满连接
let pool;
export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL_MISSING');
  return pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL, max: 3,
  });
}