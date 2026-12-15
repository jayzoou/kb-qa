// app/chat/page.tsx
'use client';

import { Fragment, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';

type Source = {
  n: number;
  chunkId: string;
  content: string;
  score: number;
  sourceFile: string;
  page: number | null;
  headingPath: string[];
  start: number;
  end: number;
};

type RagMessage = UIMessage<unknown, { sources: Source[] }>;

const transport = new DefaultChatTransport<RagMessage>({
  api: '/api/chat',
  prepareSendMessagesRequest({ messages }) {
    const last = messages.at(-1);
    const question = last?.parts
      .filter(part => part.type === 'text')
      .map(part => part.text).join('') ?? '';
    return { body: { question } };
  },
});

function Answer({ messageId, text, sources }: {
  messageId: string; text: string; sources: Source[];
}) {
  return <div style={{ whiteSpace: 'pre-wrap' }}>
    {text.split(/(\[\d+\])/g).map((part, i) => {
      const match = /^\[(\d+)\]$/.exec(part);
      if (!match) return <Fragment key={i}>{part}</Fragment>;

      const source = sources.find(s => s.n === Number(match[1]));
      if (!source) return <span key={i} title="本轮没有这个来源">{part}⚠</span>;

      const id = `src-${messageId}-${source.n}`;
      return <a key={i} href={`#${id}`} onClick={() => {
        const el = document.getElementById(id);
        if (el instanceof HTMLDetailsElement) el.open = true;
      }}>{part}</a>;
    })}
  </div>;
}

export default function ChatPage() {
  const [input, setInput] = useState('');
  const { messages, sendMessage, status, error } =
    useChat<RagMessage>({ transport });
  const busy = status === 'submitted' || status === 'streaming';

  return <main style={{ maxWidth: 760, margin: '40px auto', padding: 16 }}>
    <h1>文档问答</h1>
    <p>当前只检索配置的文档。每次请写完整问题；点击回答中的编号可核对原文。</p>

    {messages.map(m => {
      const text = m.parts.filter(p => p.type === 'text').map(p => p.text).join('');
      const part = m.parts.find(p => p.type === 'data-sources');
      const sources = part?.type === 'data-sources' ? part.data : [];

      return <article key={m.id} style={{ margin: '24px 0' }}>
        <strong>{m.role === 'user' ? '你' : '知识库助手'}</strong>
        {m.role === 'user' ? <p>{text}</p> :
          <Answer messageId={m.id} text={text} sources={sources} />}

        {sources.length > 0 && <section aria-label="本轮检索候选">
          <small>本轮候选原文；只有回答标注的编号才是它声称使用的证据。</small>
          {sources.map(s => <details key={s.chunkId} id={`src-${m.id}-${s.n}`}>
            <summary>
              [{s.n}] {s.sourceFile} · {s.page !== null
                ? `第 ${s.page} 页` : s.headingPath.join(' / ') || '无标题区'}
            </summary>
            <p style={{ whiteSpace: 'pre-wrap' }}>{s.content}</p>
            <small>chunk：{s.chunkId} · 偏移：{s.start}–{s.end}</small>
          </details>)}
        </section>}
      </article>;
    })}

    <form onSubmit={e => {
      e.preventDefault();
      const question = input.trim();
      if (!question || busy) return;
      setInput('');
      void sendMessage({ text: question });
    }}>
      <input aria-label="问题" value={input} maxLength={2000}
        onChange={e => setInput(e.target.value)}
        placeholder="输入关于这份文档的问题" />
      <button disabled={busy || !input.trim()}>发送</button>
    </form>
    <p aria-live="polite">{status === 'submitted' ? '正在检索资料…'
      : status === 'streaming' ? '正在接收回答…' : ''}</p>
    {error && <p role="alert">请求失败：{error.message}</p>}
  </main>;
}