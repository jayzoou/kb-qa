// 这个脚本是一个「文本向量化（Embedding）+ 余弦相似度」的小实验：
// 用本地 Ollama 跑的 bge-m3 模型，把几句中文转成向量，
// 再用向量夹角的余弦值衡量语义是否相近，并验证结果是否符合直觉
// （比如「React 性能优化」应该比「今天天气不错」更接近「如何减少重渲染」）。

// Node.js 内置的高精度计时器，比 Date.now() 精度更高，常用于测量耗时（毫秒级，带小数）。
import { performance } from 'node:perf_hooks';
// Vercel AI SDK 提供的三个工具函数：
// - embed：把单个字符串转换成一个向量（embedding）。
// - embedMany：批量把多个字符串一次性转换成多个向量，效率更高。
// - cosineSimilarity：计算两个向量之间的余弦相似度（范围通常是 -1 到 1，越接近 1 表示越相似）。
import { cosineSimilarity, embed, embedMany } from 'ai';
// ollama-ai-provider-v2 让 AI SDK 能够对接本地运行的 Ollama 服务，
// 这样 embed/embedMany 就可以调用 Ollama 里跑的模型来生成向量。
import { createOllama } from 'ollama-ai-provider-v2';

// 要使用的 embedding 模型名称，需要提前在本地 Ollama 中 `ollama pull bge-m3`。
const modelId = 'bge-m3';
// 创建一个指向本地 Ollama 服务的 provider（提供方）。
// baseURL 优先读取环境变量 OLLAMA_BASE_URL（去除首尾空白），
// 如果没有设置，就回退到 Ollama 默认的本地地址 http://127.0.0.1:11434/api。
const provider = createOllama({
  baseURL: process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434/api',
});
// 从 provider 里拿到具体的「embedding 模型」实例。
// { truncate: false } 表示：如果输入文本超过模型能处理的长度，不要自动截断，
// 而是让它报错，这样可以及时发现「输入太长」的问题，而不是悄悄丢失信息。
const model = provider.embeddingModel(modelId, { truncate: false });
// 用于实验的三句话：前两句语义相关（都和 React 重渲染有关），
// 第三句语义无关（聊天气），用来验证相似度计算是否符合预期。
const values = ['React 性能优化', '如何减少重渲染', '今天天气不错'];

// 校验一个向量是否「健康」：
// - vector：待校验的向量（数字数组）
// - dimensions：期望的维度数，默认取当前向量自身的长度
//   （第一次调用时用单个向量的长度当作基准维度，后续调用时传入这个基准来做一致性检查）
function validateVector(vector, dimensions = vector?.length) {
  if (!Array.isArray(vector) || !dimensions || vector.length !== dimensions ||
      // Number.isFinite 确保向量里没有 NaN / Infinity 这种非法数字。
      !vector.every(Number.isFinite) ||
      // 如果向量里所有分量都是 0（零向量），说明模型没有正确生成有效的语义表示。
      !vector.some(value => value !== 0)) {
    throw new Error('收到空向量、零向量、非有限值或维度不一致。');
  }
  // 校验通过后返回这个维度数，方便外部复用（比如后续向量都要满足同样的维度）。
  return dimensions;
}

// 生成一份通用的请求参数：
// - model：上面创建好的 embedding 模型
// - maxRetries: 0：失败后不自动重试，便于第一时间看到真实错误
// - abortSignal：设置 120 秒超时，防止请求卡死挂起
// 用函数包一层而不是直接写成对象常量，是因为每次调用都需要一个全新的 AbortSignal.timeout，
// 否则多个请求会共用同一个已经开始计时甚至已超时的信号。
const options = () => ({ model, maxRetries: 0, abortSignal: AbortSignal.timeout(120_000) });

// 主流程：异步函数，里面用到了 await，所以必须是 async。
async function main() {
  // ---------- 第一步：单条文本向量化（embed） ----------
  const startedSingle = performance.now();
  // 调用 embed，对 values[0]（"React 性能优化"）生成向量。
  // ...options() 展开上面定义的公共参数（model/maxRetries/abortSignal），
  // 再加上本次独有的 value 字段。
  const single = await embed({ ...options(), value: values[0] });
  // 计算这次单条请求耗时（毫秒）。
  const singleMs = performance.now() - startedSingle;
  // 校验返回的向量是否合法，并记录下这个模型输出向量的维度数，
  // 后面批量请求的每个向量都要跟这个维度数保持一致。
  const dimensions = validateVector(single.embedding);

  // ---------- 第二步：批量文本向量化（embedMany） ----------
  const startedBatch = performance.now();
  // 一次性把 values 里的三句话都转成向量。
  // maxParallelCalls: 1 表示不并发发送多个请求，一个接一个地跑
  // （本地 Ollama 单卡/单进程场景下，并发反而可能更慢或出错，所以这里串行）。
  const batch = await embedMany({ ...options(), values, maxParallelCalls: 1 });
  const batchMs = performance.now() - startedBatch;
  // 防御性检查：返回的向量个数必须和输入的句子个数一一对应。
  if (batch.embeddings.length !== values.length) throw new Error('批量结果数量与输入不符。');
  // 对批量返回的每一个向量都做同样的健康检查，并且要求维度与单条请求时一致。
  for (const vector of batch.embeddings) validateVector(vector, dimensions);

  // ---------- 第三步：计算两两之间的余弦相似度 ----------
  // 按顺序解构出三句话各自对应的向量。
  const [react, render, weather] = batch.embeddings;
  // "React 性能优化" 与 "如何减少重渲染"：预期语义最接近，相似度应该最高。
  const related = cosineSimilarity(react, render);
  // "React 性能优化" 与 "今天天气不错"：语义无关，相似度应该较低。
  const reactWeather = cosineSimilarity(react, weather);
  // "如何减少重渲染" 与 "今天天气不错"：同样语义无关，相似度应该较低。
  const renderWeather = cosineSimilarity(render, weather);
  // 用 console.table 把三组相似度打印成表格，便于人眼直观对比。
  // toFixed(4) 把数字格式化成保留 4 位小数的字符串。
  console.table([
    { pair: 'React / 重渲染', similarity: related.toFixed(4) },
    { pair: 'React / 天气', similarity: reactWeather.toFixed(4) },
    { pair: '重渲染 / 天气', similarity: renderWeather.toFixed(4) },
  ]);
  // 打印本次实验的关键信息：模型名、向量维度、单条/批量请求耗时（四舍五入取整）、
  // 批量大小，以及模型返回的 token 用量（如果没有则记为 null，避免访问 undefined 报错）。
  console.log({
    model: modelId,
    dimensions,
    singleMs: Math.round(singleMs),
    batchMs: Math.round(batchMs),
    batchSize: values.length,
    singleTokens: single.usage?.tokens ?? null,
    batchTokens: batch.usage?.tokens ?? null,
  });
  // 最终断言：验证「相关句子对」的相似度确实比「不相关句子对」更高。
  // 如果模型表现不符合预期（比如模型效果差、输入出错），就抛错提醒去人工检查。
  if (!(related > reactWeather && related > renderWeather)) {
    throw new Error('这组三句未得到预期排序，请检查模型与输入并记录实际结果。');
  }
}

// 执行主流程，并捕获任何未处理的异常：
// - 打印错误信息（优先取 Error 的 message，否则强制转成字符串）
// - 设置非零退出码 process.exitCode = 1，让脚本在 CI / 命令行中能正确反映「失败」状态，
//   同时不会像 process.exit() 那样粗暴地立即终止进程（允许已排队的日志正常输出完）。
main().catch(error => {
  console.error('Embedding 实验失败。', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});