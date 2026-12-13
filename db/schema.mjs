import { index, jsonb, pgTable, text, vector } from 'drizzle-orm/pg-core';

export const dimensions = 1024;
export const chunks = pgTable('chunks', {
  id: text('id').primaryKey(),
  docId: text('doc_id').notNull(),
  content: text('content').notNull(),
  embedding: vector('embedding', { dimensions }).notNull(),
  metadata: jsonb('metadata').notNull(),
}, table => [
  index('chunks_embedding_cosine_idx').using('hnsw', table.embedding.op('vector_cosine_ops')),
]);