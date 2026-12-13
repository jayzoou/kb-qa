CREATE TABLE "chunks" (
	"id" text PRIMARY KEY NOT NULL,
	"doc_id" text NOT NULL,
	"content" text NOT NULL,
	"embedding" vector(1024) NOT NULL,
	"metadata" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "chunks_embedding_cosine_idx" ON "chunks" USING hnsw ("embedding" vector_cosine_ops);