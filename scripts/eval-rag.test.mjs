import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { runBatch, askQuestion, parseSSE, mergeIntervals, isEvidenceCovered, evaluateRetrieval, extractCitations } from './eval-rag.mjs';

const frame = event => 'data: ' + JSON.stringify(event) + '\n\n';
const sources = [{ n: 1, content: '数据大屏' }];
const start = frame({ type: 'data-sources', data: sources });
const delta = text => frame({ type: 'text-delta', delta: text });
const partial = start + delta('数据');
const finish = frame({ type: 'finish' });
const done = 'data: [DONE]\n\n';

function stream(text, split = false) {
  return new ReadableStream({
    start(controller) {
      const bytes = new TextEncoder().encode(text);
      if (split) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      } else controller.enqueue(bytes);
      controller.close();
    },
  });
}

for (const split of [true, false]) {
  test(split ? '逐字节读取中文和 CRLF' : '同一数据块含多个事件', async () => {
    const text = partial + frame({ type: 'finish-step' }) + delta('大屏') + finish + done;
    const r = await parseSSE(stream(split ? text.replaceAll('\n', '\r\n') : text, split));
    assert.equal(r.status, 'success');
    assert.deepEqual(r.sources, sources);
    assert.equal(r.answer, '数据大屏');
    assert.equal(r.metrics.deltaCount, 2);
    const { sourcesMs, ttftMs, totalMs } = r.metrics;
    assert.ok(sourcesMs !== null && ttftMs !== null && sourcesMs <= ttftMs && ttftMs <= totalMs);
  });
}

for (const [name, tail, status] of [
  ['无 DONE', finish, 'interrupted'],
  ['无 finish', done, 'interrupted'],
  ['半个事件断流', 'data: {', 'interrupted'],
  ['服务端主动中止', frame({ type: 'abort' }), 'interrupted'],
  ['错误事件后收到 DONE', frame({ type: 'error', errorText: '生成失败' }) + done, 'stream_error'],
  ['非法 JSON', 'data: bad\n\n', 'stream_error'],
]) {
  test(name + '，保留已有数据', async () => {
    const r = await parseSSE(stream(partial + tail));
    assert.equal(r.status, status);
    assert.ok(r.error);
    assert.equal(r.answer, '数据');
    assert.deepEqual(r.sources, sources);
  });
}

test('空白文本不算首个有效增量', async () => {
  const r = await parseSSE(stream(start + delta('  ') + finish + done));
  assert.equal(r.metrics.ttftMs, null);
  assert.equal(r.status, 'stream_error');
});

for (const [name, response, status] of [
  ['HTTP 503', new Response('CHAT_CONFIG_MISSING', { status: 503 }), 'http_error'],
  ['空响应', new Response(null, { status: 204 }), 'interrupted'],
  ['非 SSE', new Response('html'), 'stream_error'],
  ['网络错误', null, 'network_error'],
]) {
  test(name, async t => {
    t.mock.method(globalThis, 'fetch', async () => {
      if (!response) throw new TypeError('offline');
      return response;
    });
    const r = await askQuestion('测试');
    assert.equal(r.status, status);
    assert.equal(r.httpStatus, response?.status ?? null);
    assert.equal(r.metrics.ttftMs, null);
    assert.ok(r.metrics.totalMs >= 0);
  });
}

for (const timeout of [true, false]) {
  test(timeout ? '收到部分文本后超时' : '读取期间网络断开', async t => {
    t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
      const body = new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(partial));
          const timer = setTimeout(() => c.error(new Error('断开')), timeout ? 500 : 5);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            c.error(signal.reason);
          }, { once: true });
        },
      });
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
    });
    const r = await askQuestion('测试', { timeoutMs: timeout ? 20 : 1000 });
    assert.equal(r.status, timeout ? 'timeout' : 'interrupted');
    assert.equal(r.httpStatus, 200);
    assert.equal(r.answer, '数据');
    assert.deepEqual(r.sources, sources);
  });
}

const doc = { sourceFile: 'test.md' };
const headingPath = ['规范', '规则'];
const raw = '0123456789'.repeat(60);
const evidence = (start, end) => ({ start, end, headingPath, text: raw.slice(start, end) });
const chunk = (start, end) => ({
  ...doc, start, end, headingPath: [...headingPath], content: raw.slice(start, end),
});
const target = evidence(100, 200);
const covered = candidates => isEvidenceCovered(target, candidates, doc);

test('乱序、嵌套、相邻、空区间，不修改输入', () => {
  const input = Object.freeze([
    Object.freeze({ start: 4, end: 8 }), Object.freeze({ start: 0, end: 4 }),
    Object.freeze({ start: 1, end: 3 }), Object.freeze({ start: 9, end: 9 }),
  ]);
  assert.deepEqual(mergeIntervals(input), [{ start: 0, end: 8 }]);
  assert.deepEqual(mergeIntervals([]), []);
});

test('单块完整覆盖、相邻和重叠拼接', () => {
  assert(covered([chunk(97, 222)]));
  assert(covered([chunk(88, 155), chunk(155, 222)]));
  assert(covered([chunk(91, 178), chunk(151, 203)]));
  assert(!covered([chunk(91, 150), chunk(151, 203)]));
});

test('同位置不同文件、标题层级或正文均不能命中', () => {
  const original = chunk(100, 200);
  for (const change of [
    { sourceFile: 'other.md' }, { headingPath: ['规则'] },
    { headingPath: ['规则', '规范'] }, { content: 'x'.repeat(100) },
  ]) assert(!covered([{ ...original, ...change }]));
});

test('中文和 emoji 使用 UTF-16 偏移，校验交集内容', () => {
  const e = { headingPath, start: 2, end: 6, text: '甲😀乙' };
  const a = { ...doc, headingPath, start: 0, end: 5, content: '原文甲😀' };
  const b = { ...doc, headingPath, start: 5, end: 7, content: '乙。' };
  assert(isEvidenceCovered(e, [a, b], doc));
  assert(!isEvidenceCovered(e, [a, { ...b, content: '丙。' }], doc));
});

test('两段证据，第 4 名补齐缺口，后续候选不改变首次排名', () => {
  const q = { expectedEvidence: [target, evidence(500, 600)] };
  const hits = [chunk(80, 160), chunk(480, 600), chunk(170, 230), chunk(150, 180), chunk(0, 600)];
  assert.deepEqual(evaluateRetrieval(q, hits.slice(0, 3), doc),
    { hit: false, rank: null, expectedCount: 2, coveredCount: 1 });
  assert.deepEqual(evaluateRetrieval(q, hits, doc),
    { hit: true, rank: 4, expectedCount: 2, coveredCount: 2 });
  assert.equal(evaluateRetrieval(q, [], doc).hit, false);
  assert.equal(evaluateRetrieval(q, [hits[4]], doc).rank, 1);
});

test('拒答题不参与命中率，文档内空标注报错', () => {
  const q = { expectedEvidence: [], shouldRefuse: true };
  assert.deepEqual(evaluateRetrieval(q, [], doc),
    { hit: null, rank: null, expectedCount: 0, coveredCount: 0 });
  assert.throws(() => evaluateRetrieval({ ...q, shouldRefuse: false }, [], doc));
});

test('连续、多位、重复、非法和未完成的引用，按实际 n 判断', () => {
  assert.deepEqual(extractCitations('[1][10][1] 说明[2][99][0][3', [{ n: 1 }, { n: 10 }]), {
    citations: [1, 10, 2, 99, 0], validCitations: [1, 10], invalidCitations: [2, 99, 0],
  });
  assert.deepEqual(extractCitations('资料中未提及', []),
    { citations: [], validCitations: [], invalidCitations: [] });
});

test('正常收到 DONE 但模型因长度限制截断，保留候选与部分回答', async () => {
  const r = await parseSSE(stream(partial + frame({ type: 'finish', finishReason: 'length' }) + done));
  assert.equal(r.status, 'truncated');
  assert.equal(r.finishReason, 'length');
  assert.deepEqual(r.sources, sources);
  assert.equal(r.answer, '数据');
});

test('正常停止时记录 finishReason', async () => {
  const r = await parseSSE(stream(partial + frame({ type: 'finish', finishReason: 'stop' }) + done));
  assert.equal(r.status, 'success');
  assert.equal(r.finishReason, 'stop');
});

const dataset = {
  document: doc, topK: 5,
  questions: Array.from({ length: 10 }, (_, i) => ({
    id: 'q' + i, question: 'test' + i, shouldRefuse: i >= 8, expectedEvidence: i < 8 ? [target] : [],
  })),
};
const config = { topK: 5, timeoutMs: 1000 };
function response(status = 'success', rank = 1) {
  const hits = Array.from({ length: 5 }, (_, i) => ({
    ...chunk(i + 1 === rank ? 100 : 0, i + 1 === rank ? 200 : 50), n: i + 1,
  }));
  return {
    status, sources: hits, answer: '文字 [1][1][9]',
    metrics: { ttftMs: 10, sourcesMs: 1, totalMs: 11 },
  };
}
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'rag-batch-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { file: join(dir, 'run.json'), dataset, config, ask: async () => response() };
}

test('串行执行并保存十题，支持完整恢复，不覆盖首次结果', async t => {
  const opts = await fixture(t);
  const run = await runBatch(opts);
  assert.equal(run.summary.successRate.rate, 1);
  assert.equal(run.summary.hitAt1.total, 8);
  assert.equal(run.summary.invalidCitations, 10);
  assert.ok(run.metadata.finishedAt);
  await assert.rejects(runBatch(opts), /已有基线/);
  assert.deepEqual(await runBatch({ ...opts, resume: true }), run);
});

test('模拟十题统计，区分无来源超时和有证据的截断', async t => {
  const opts = await fixture(t);
  const ranks = [1, 2, 5, 1, null, 0, 1, 2, 0, 0];
  const times = [1000, 1200, 1500, 900, null, 1800, 1100, 2500, 800, 1000];
  let i = 0;
  opts.ask = async () => {
    const index = i++;
    if (index === 4) return { status: 'timeout', sources: [], answer: '',
      metrics: { sourcesMs: null, ttftMs: null, totalMs: 5000 } };
    const r = response(index === 7 ? 'truncated' : 'success', ranks[index]);
    r.metrics.ttftMs = times[index];
    return r;
  };
  const { summary: s, results } = await runBatch(opts);
  assert.equal(results[4].retrieval, null);
  assert.equal(results[7].retrieval.rank, 2);
  assert.equal(s.successRate.rate, 0.8);
  assert.equal(s.timeoutCount, 1);
  assert.equal(s.truncatedCount, 1);
  assert.deepEqual([s.hitAt1.count, s.hitAt3.count, s.hitAt5.count], [3, 5, 6]);
  assert.equal(s.hitAt5.rate, 6 / 8);
  assert.equal(s.observedHitAt5.rate, 6 / 7);
  assert.deepEqual(s.avgTtftMs, { count: 9, mean: 11800 / 9 });
});

test('单题抛错不阻塞后续，全部失败时无有效耗时', async t => {
  const opts = await fixture(t);
  opts.ask = async () => { throw Error('offline'); };
  const { summary } = await runBatch(opts);
  assert.equal(summary.failedCount, 10);
  assert.equal(summary.avgTtftMs.mean, null);
  assert.equal(summary.observedHitAt5.rate, null);
  assert.equal(summary.citationValidity.rate, null);
});

test('模拟保存第八题后中断，恢复时只发剩余两题，失败题也不重试', async t => {
  const opts = await fixture(t);
  const calls = [];
  opts.ask = async q => {
    calls.push(q);
    if (q === 'test2') throw Error('offline');
    return response();
  };
  await assert.rejects(runBatch({ ...opts, onProgress(_, i) {
    if (i === 8) throw Error('模拟中断');
  } }), /模拟中断/);
  const saved = JSON.parse(await readFile(opts.file, 'utf8'));
  assert.equal(saved.results.length, 8);
  assert.equal(saved.metadata.finishedAt, null);
  const resumed = await runBatch({ ...opts, resume: true });
  assert.equal(resumed.metadata.runId, saved.metadata.runId);
  assert.deepEqual(calls, dataset.questions.map(q => q.question));
  assert.equal(resumed.summary.failedCount, 1);
});

test('配置变更及快照损坏时拒绝恢复，保留原文件', async t => {
  const opts = await fixture(t);
  await runBatch(opts);
  const before = await readFile(opts.file, 'utf8');
  await assert.rejects(runBatch({ ...opts, resume: true, config: { ...config, topK: 10 } }), /配置不一致/);
  assert.equal(await readFile(opts.file, 'utf8'), before);
  for (const bad of ['{', JSON.stringify({ config, results: [] })]) {
    await writeFile(opts.file, bad);
    await assert.rejects(runBatch({ ...opts, resume: true }));
    assert.equal(await readFile(opts.file, 'utf8'), bad);
  }
});
