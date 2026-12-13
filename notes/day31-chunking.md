# Day 31 · 切分三档对照与失败边界记录

日期：2026-12-14。语料：`corpus/guide.md`（中文，两级以上标题 + GFM 表格 + 代码围栏 + 多段正文）、`corpus/text.pdf`（两页文本）、`corpus/blank-page.pdf`（第 2 页空白）、`corpus/scan.pdf`（真实照片纯图片页）。tokenizer：BGE-M3 官方文件，commit `80087bf0`，经 hf-mirror.com 下载（16MB + 444B）。

## 三档统计

同一份 guide.md，overlap 上限固定 64：

| 档 | 块数 | Token min/中位/max | 总 Token | 非零 overlap | oversized |
|---|---|---|---|---|---|
| 256 | 6 | 93 / 178 / 190 | 910 | 0 块 | 0 |
| 512 | 5 | 93 / 180 / 352 | 910 | 0 块 | 0 |
| 1024 | 5 | 93 / 180 / 352 | 910 | 0 块 | 0 |

复跑命令：

```bash
for size in 256 512 1024; do
  node scripts/ingest.mjs --size "$size" --overlap 64 \
    --out "artifacts/guide-$size.jsonl" corpus/guide.md || break
done
```

## 同一段对照：切分参数节

256 档拆成两块（174 + 178 Token），边界落在段落之间：

- 块 0 尾："……此需要在检索精度和上下文完整性之间权衡，256、512、1024 三档对照实验就是为了观察这个权衡。"
- 块 1 头："超长结构块是例外。表格和代码块如果被拦腰切断，表头和数据行分离、代码围栏不完整，片段就失去了可读性。"

"例外"指代块 0 的权衡讨论；检索命中块 1 时前文不在场，且 overlap=0 没有桥接——256 丢上下文的具体形态。

512/1024 档该节整节一块（352 Token），同含四个子主题句：切分预算以 Token 为单位 / 块太大时 / 超长结构块是例外 / 重叠只复用。问"overlap 设多少"会召回整块，约 3/4 内容无关——大块混主题的具体形态（本语料 512 同样如此）。

**发现 1**：512 与 1024 逐行 id 完全相同。切分以 section 为独立单元，最大节 352 Token 两档都装得下；1024 的额外混入要等单节 >512 Token 才显形，标题边界封顶了档位差异。

**发现 2**：三档非零 overlap 全为 0。多数节一块装下；256 档两块的尾段本身超 64 Token，倒序取尾部第一步即 break。机制本身已用单元测试验证：60 Token 预算、20 上限时出现非零 overlap，且 `overlapTokens` 等于前后块交叠区的实测 Token 数。

## 扫描件错误（真实素材）

`corpus/scan.pdf` 为 Vue 官方文档"渐进式框架"页的手机照片（3024×3135 JPEG，`DCTDecode` 嵌入单页，无文本层；生成脚本 `.cache/make-scan-pdf.mjs`）。unpdf 校验：1 页、各页提取文本长度 0。

```bash
node scripts/ingest.mjs --out artifacts/scan.jsonl corpus/scan.pdf
# exit 1
# stderr: corpus/scan.pdf：PDF_NO_TEXT：抽取不到文本。请检查是否为扫描件或空白页，必要时先 OCR。
# artifacts/scan.jsonl 未创建
```

对照：`blank-page.pdf` 记 `skippedPages: [2]`、第 1 页照常产出；`text.pdf` 产出 2 块、页码 1/2、`headingPath` 为空。三类空 PDF 行为各验一遍。

## 超长结构块记录

真实语料 512 档 oversized=0（表格与代码都小于预算）。超长行为用单元测试取证：60 Token 预算下，60 行 `const x = 1;` 的代码块实测 **365 Token**，整块独占输出，`protected: true` 且 `oversized: true`，围栏首尾完整；其后第一个 chunk 的 `overlapTokens` 为 0（保护块尾部不参与 overlap）。拆表 / 摘要 / 跳过的决策留给 Day 32。

另一行为记录：保护块会与相邻段落合并进同一 chunk（总 Token 不超预算时），所以 chunk 不一定以表格/代码开头或结尾——检查结构完整性要看"包含完整结构"，不能看首尾。

## 验收与复跑

- `.cache/test-read.mjs`：读取层 11/11（标题栈、保护块、偏移回切、页码、三类 PDF、扩展名报错）
- `.cache/test-chunk.mjs`：切分 + 导出 18/18（预算、overlap 实测、确定性 ID 重跑一致、wx 防覆盖、参数校验、失败不写输出）
- `.cache/test-compare.mjs`：三档验收 13/13（预算、结构、溯源、512=1024、256 拆节、PDF 页码、扫描件边界）

勘误：文档原 `await document.destroy()` 在 unpdf@2.2.3 不存在（`PDFDocumentProxy` 只有 `cleanup()`），已改为 `await document.loadingTask.destroy()`，脚本与 Day31 文档均已同步。

## Day 32 交接

512 档作为起点（`artifacts/guide-512.jsonl`）。每行保留 `sourceFile`、`headingPath` 或 `page`、UTF-16 偏移与确定性 `id`/`docId`，供入库幂等与溯源复用；文档更新或换档后的旧块清理由入库环节负责。