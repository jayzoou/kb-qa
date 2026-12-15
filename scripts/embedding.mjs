import { embed, embedMany } from 'ai';
import { createOllama } from 'ollama-ai-provider-v2';
import { dimensions } from '../db/schema.mjs';

export const modelId = 'bge-m3';
const provider = createOllama({
  baseURL: process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434/api',
});
const model = provider.embeddingModel(modelId, { truncate: false });
const options = () => ({ model, maxRetries: 0, abortSignal: AbortSignal.timeout(120_000) });

// 防御性校验：非零、维度正确、全是有限数
function checked(vector) {
  if (!Array.isArray(vector) || vector.length !== dimensions ||
      !vector.every(Number.isFinite) || !vector.some(value => value !== 0)) {
    throw new Error('向量必须是非零的 ' + dimensions + ' 维有限数值数组。');
  }
  return vector;
}

// 查询与文档必须使用同一个模型，向量才处于同一空间、可比较
export async function embedQuery(value) {
  return checked((await embed({ ...options(), value })).embedding);
}

export async function embedContents(values) {
  const { embeddings } = await embedMany({ ...options(), values, maxParallelCalls: 1 });
  if (embeddings.length !== values.length) throw new Error('批量向量数量与输入不一致。');
  return embeddings.map(checked);
}