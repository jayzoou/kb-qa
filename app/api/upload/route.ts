// app/api/upload/route.ts
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { ingestFile } from '../../../lib/ingest/pipeline.mjs';

const LIMIT = 10 * 1024 * 1024;

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || !file.size) {
    return Response.json({ error: '请选择非空文件。' }, { status: 400 });
  }
  if (file.size > LIMIT) {
    return Response.json({ error: '本地练习每份文件最多 10 MiB。' }, { status: 413 });
  }
  const name = file.name.split(/[\\/]/).at(-1)!.normalize('NFC');
  const ext = extname(name).toLowerCase();
  if (!['.pdf', '.md', '.markdown'].includes(ext)) {
    return Response.json({ error: '只支持 PDF 和 Markdown。' }, { status: 415 });
  }

  const encoder = new TextEncoder();
  const localAbort = new AbortController();
  const signal = AbortSignal.any([request.signal, localAbort.signal]);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const report = (event: Record<string, unknown>) => {
        if (!signal.aborted) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
      };
      void (async () => {
        let dir: string | undefined;
        try {
          dir = await mkdtemp(join(tmpdir(), 'kb-qa-'));
          const path = join(dir, `input${ext}`);
          await writeFile(path, new Uint8Array(await file.arrayBuffer()));
          await ingestFile({ path, sourceFile: `uploads/${name}`, report, signal });
        } catch (error) {
          console.error('[upload]', name, error);
          const raw = error instanceof Error ? error.message : '';
          // 已知业务错误可以展示；数据库细节等内部错误只记服务端日志。
          const message = /^(PDF_NO_TEXT|OVERSIZED_BLOCK|EMPTY_DOCUMENT|EMBED_HTTP_|EMBED_COUNT_MISMATCH|INVALID_VECTOR)/.test(raw)
            ? raw : '处理失败，请检查服务端日志、模型服务和数据库连接。';
          report({ stage: 'error', message: `${name}：${message}` });
        } finally {
          if (dir) await rm(dir, { recursive: true, force: true }).catch(console.error);
          if (!localAbort.signal.aborted) controller.close();
        }
      })();
    },
    cancel() { localAbort.abort(); },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}