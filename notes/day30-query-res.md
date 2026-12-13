(base) jay@Mac kb-qa % node --env-file=.env.local scripts/search.mjs '怎么避免不必要的 re-render'
Embedding 查询：怎么避免不必要的 re-render
完整字面命中数：0
┌─────────┬─────────────────────┬──────────────────────────────┬───────────────────┬──────────┬────────────┐
│ (index) │ id                  │ title                        │ source            │ distance │ similarity │
├─────────┼─────────────────────┼──────────────────────────────┼───────────────────┼──────────┼────────────┤
│ 0       │ 'css-aspect'        │ '图片怎么避免加载前后跳动'   │ 'day30-faq-css'   │ '0.4214' │ '0.5786'   │
│ 1       │ 'css-motion'        │ '怎样照顾减少动态效果的用户' │ 'day30-faq-css'   │ '0.4340' │ '0.5660'   │
│ 2       │ 'react-callback'    │ 'useCallback 和函数引用'     │ 'day30-faq-react' │ '0.4516' │ '0.5484'   │
│ 3       │ 'react-state-scope' │ '状态应该放在哪里'           │ 'day30-faq-react' │ '0.4631' │ '0.5369'   │
│ 4       │ 'web-virtual'       │ '大列表如何降低 DOM 成本'    │ 'day30-faq-web'   │ '0.5001' │ '0.4999'   │
└─────────┴─────────────────────┴──────────────────────────────┴───────────────────┴──────────┴────────────┘
最靠前的原文：
问题：图片怎么避免加载前后跳动
回答：预设宽高或 aspect-ratio，为图片提前保留布局空间。

(base) jay@Mac kb-qa % node --env-file=.env.local scripts/search.mjs '怎么避免不必要的 re-render' --rewrite
Embedding 查询：怎么避免不必要的 React 组件重复渲染
完整字面命中数：0
┌─────────┬─────────────────────┬────────────────────────────┬───────────────────┬──────────┬────────────┐
│ (index) │ id                  │ title                      │ source            │ distance │ similarity │
├─────────┼─────────────────────┼────────────────────────────┼───────────────────┼──────────┼────────────┤
│ 0       │ 'react-callback'    │ 'useCallback 和函数引用'   │ 'day30-faq-react' │ '0.4348' │ '0.5652'   │
│ 1       │ 'react-memo'        │ 'React.memo 有什么用'      │ 'day30-faq-react' │ '0.4511' │ '0.5489'   │
│ 2       │ 'react-batching'    │ 'React 批处理有什么作用'   │ 'day30-faq-react' │ '0.4627' │ '0.5373'   │
│ 3       │ 'css-aspect'        │ '图片怎么避免加载前后跳动' │ 'day30-faq-css'   │ '0.4766' │ '0.5234'   │
│ 4       │ 'react-state-scope' │ '状态应该放在哪里'         │ 'day30-faq-react' │ '0.4816' │ '0.5184'   │
└─────────┴─────────────────────┴────────────────────────────┴───────────────────┴──────────┴────────────┘
最靠前的原文：
问题：useCallback 和函数引用
回答：在依赖不变时复用回调引用，让接收回调的 memo 子组件有机会跳过重复渲染。


(base) jay@Mac kb-qa % node --env-file=.env.local scripts/search.mjs '缓存派生对象，避免组件反复更新'
Embedding 查询：缓存派生对象，避免组件反复更新
完整字面命中数：0
┌─────────┬─────────────────────┬────────────────────────────┬───────────────────┬──────────┬────────────┐
│ (index) │ id                  │ title                      │ source            │ distance │ similarity │
├─────────┼─────────────────────┼────────────────────────────┼───────────────────┼──────────┼────────────┤
│ 0       │ 'react-callback'    │ 'useCallback 和函数引用'   │ 'day30-faq-react' │ '0.4143' │ '0.5857'   │
│ 1       │ 'web-etag'          │ 'ETag 如何用于缓存'        │ 'day30-faq-web'   │ '0.4603' │ '0.5397'   │
│ 2       │ 'react-state-scope' │ '状态应该放在哪里'         │ 'day30-faq-react' │ '0.4691' │ '0.5309'   │
│ 3       │ 'react-usememo'     │ 'useMemo 适合什么场景'     │ 'day30-faq-react' │ '0.4722' │ '0.5278'   │
│ 4       │ 'css-aspect'        │ '图片怎么避免加载前后跳动' │ 'day30-faq-css'   │ '0.4778' │ '0.5222'   │
└─────────┴─────────────────────┴────────────────────────────┴───────────────────┴──────────┴────────────┘
最靠前的原文：
问题：useCallback 和函数引用
回答：在依赖不变时复用回调引用，让接收回调的 memo 子组件有机会跳过重复渲染。

Embedding 查询：深圳周末天气怎么样
完整字面命中数：0
┌─────────┬───────────────────────┬──────────────────────────────┬─────────────────────────┬──────────┬────────────┐
│ (index) │ id                    │ title                        │ source                  │ distance │ similarity │
├─────────┼───────────────────────┼──────────────────────────────┼─────────────────────────┼──────────┼────────────┤
│ 0       │ 'js-debounce'         │ '防抖适用于什么'             │ 'day30-faq-js'          │ '0.7067' │ '0.2933'   │
│ 1       │ 'engineering-flaky'   │ '怎样排查不稳定测试'         │ 'day30-faq-engineering' │ '0.7138' │ '0.2862'   │
│ 2       │ 'engineering-feature' │ '功能开关有什么用'           │ 'day30-faq-engineering' │ '0.7180' │ '0.2820'   │
│ 3       │ 'react-state-scope'   │ '状态应该放在哪里'           │ 'day30-faq-react'       │ '0.7210' │ '0.2790'   │
│ 4       │ 'css-motion'          │ '怎样照顾减少动态效果的用户' │ 'day30-faq-css'         │ '0.7224' │ '0.2776'   │
└─────────┴───────────────────────┴──────────────────────────────┴─────────────────────────┴──────────┴────────────┘
最靠前的原文：
问题：防抖适用于什么
回答：等输入暂停一段时间后重新执行，适合搜索提示与合并密集输入。


(base) jay@Mac kb-qa % node --env-file=.env.local scripts/search.mjs '怎么避免不必要的 re-render' --explain
Embedding 查询：怎么避免不必要的 re-render
Limit  (cost=6.58..6.59 rows=5 width=318) (actual time=0.323..0.324 rows=5.00 loops=1)
  Buffers: shared hit=237
  ->  Sort  (cost=6.58..6.71 rows=50 width=318) (actual time=0.322..0.323 rows=5.00 loops=1)
        Sort Key: ((embedding <=> '[查询向量]'::vector))
        Sort Method: top-N heapsort  Memory: 29kB
        Buffers: shared hit=237
        ->  Seq Scan on chunks  (cost=0.00..5.75 rows=50 width=318) (actual time=0.044..0.304 rows=50.00 loops=1)
              Buffers: shared hit=237
Planning:
  Buffers: shared hit=1
Planning Time: 0.080 ms
Execution Time: 0.347 ms
完整字面命中数：0
┌─────────┬─────────────────────┬──────────────────────────────┬───────────────────┬──────────┬────────────┐
│ (index) │ id                  │ title                        │ source            │ distance │ similarity │
├─────────┼─────────────────────┼──────────────────────────────┼───────────────────┼──────────┼────────────┤
│ 0       │ 'css-aspect'        │ '图片怎么避免加载前后跳动'   │ 'day30-faq-css'   │ '0.4214' │ '0.5786'   │
│ 1       │ 'css-motion'        │ '怎样照顾减少动态效果的用户' │ 'day30-faq-css'   │ '0.4340' │ '0.5660'   │
│ 2       │ 'react-callback'    │ 'useCallback 和函数引用'     │ 'day30-faq-react' │ '0.4516' │ '0.5484'   │
│ 3       │ 'react-state-scope' │ '状态应该放在哪里'           │ 'day30-faq-react' │ '0.4631' │ '0.5369'   │
│ 4       │ 'web-virtual'       │ '大列表如何降低 DOM 成本'    │ 'day30-faq-web'   │ '0.5001' │ '0.4999'   │
└─────────┴─────────────────────┴──────────────────────────────┴───────────────────┴──────────┴────────────┘
最靠前的原文：
问题：图片怎么避免加载前后跳动
回答：预设宽高或 aspect-ratio，为图片提前保留布局空间。


(base) jay@Mac kb-qa % node --env-file=.env.local scripts/search.mjs '怎么避免不必要的 re-render' --explain --force-index
Embedding 查询：怎么避免不必要的 re-render
Limit  (cost=204.38..206.45 rows=5 width=318) (actual time=29.214..29.245 rows=5.00 loops=1)
  Buffers: shared hit=81 read=51 dirtied=2
  ->  Index Scan using chunks_embedding_cosine_idx on chunks  (cost=204.38..225.12 rows=50 width=318) (actual time=29.212..29.242 rows=5.00 loops=1)
        Order By: (embedding <=> '[查询向量]'::vector)
        Index Searches: 1
        Buffers: shared hit=81 read=51 dirtied=2
Planning:
  Buffers: shared hit=1
Planning Time: 0.076 ms
Execution Time: 29.272 ms
完整字面命中数：0
┌─────────┬─────────────────────┬──────────────────────────────┬───────────────────┬──────────┬────────────┐
│ (index) │ id                  │ title                        │ source            │ distance │ similarity │
├─────────┼─────────────────────┼──────────────────────────────┼───────────────────┼──────────┼────────────┤
│ 0       │ 'css-aspect'        │ '图片怎么避免加载前后跳动'   │ 'day30-faq-css'   │ '0.4214' │ '0.5786'   │
│ 1       │ 'css-motion'        │ '怎样照顾减少动态效果的用户' │ 'day30-faq-css'   │ '0.4340' │ '0.5660'   │
│ 2       │ 'react-callback'    │ 'useCallback 和函数引用'     │ 'day30-faq-react' │ '0.4516' │ '0.5484'   │
│ 3       │ 'react-state-scope' │ '状态应该放在哪里'           │ 'day30-faq-react' │ '0.4631' │ '0.5369'   │
│ 4       │ 'web-virtual'       │ '大列表如何降低 DOM 成本'    │ 'day30-faq-web'   │ '0.5001' │ '0.4999'   │
└─────────┴─────────────────────┴──────────────────────────────┴───────────────────┴──────────┴────────────┘
最靠前的原文：
问题：图片怎么避免加载前后跳动
回答：预设宽高或 aspect-ratio，为图片提前保留布局空间。