# Day 32 留档 · 文档入库流水线验收（2026-12-14）

环境：本地单用户 · Next.js 16.5.1（dev）· Ollama bge-m3（1024 维）· Neon Postgres + pgvector · BATCH=8 · INSERT_BATCH=50 · 切分 512/64。
耗时均为**单次观测**，非平均值。

## 1. 上传进度截图

- 成功态：`artifacts/day32-upload-done.png`（guide.md，已提交入库，共 5 块，docId `00035c150e81dc3bb9e0fefb`）
- 错误态：`artifacts/day32-upload-error.png`（scan.pdf，处理失败 + `PDF_NO_TEXT` 原文）

## 2. SQL 对账（50 页真实文本 PDF）

测试件：`corpus/long-50.pdf`（`.cache/make-long-pdf.mjs` 生成，50 页有文本层，unpdf 复核页码与首末页文本）。
**50 页 ≠ 50 块：实测 150 块**（每页 3 块）。docId `65e4a702978745d800bcc2dd`。

```
chunks=150  vectors=150  min_dim=1024  max_dim=1024  empty_chunks=0   ← 与页面 total=150 一致
```

抽查来源（SQL②，按页码数字排序）：page 1 三块偏移 0–2079 / 1875–3934 / 3725–4173，
`start 1875 < 前块 end 2079` 可见 overlap；headingPath 为 []（PDF 无标题结构）。

进度事件：19 条 embedding 事件（18×8 + 6），`committing` 后 `done`。
**curl 总耗时 10.94s**（含 19 批模型请求 + 3 批 INSERT 的单笔事务）。

## 3. 失败边界与回滚指纹

| 场景 | 结果 | 指纹证据 |
|---|---|---|
| 同名重传（删一段） | docId 不变；n=5 不累加；删文 `leaked=0` | 原 `d3d3fa62bbdd937aad88e36a163390e0` → 删段后 `1cc94416d576b22cf45c7f1d5d352034` → 恢复原版回到原值 |
| 纯图片扫描件 | `stage:"error"` + `PDF_NO_TEXT`，无 done | docId `6c7eca804951430eeed33e53` 行数 **0** |
| 向量化第 2 批前抛错 | 第 1 批进度 8/150 可见；未进事务 | long-50 指纹 `9b52908004a79e7177ea27c0978bc849` 不变 |
| DELETE 后首批 INSERT 前抛错 | 进入 committing 后回滚，无 done | 同上指纹不变；**全库指纹与备份表 `chunks_day32_backup` 一致**（测后已 drop） |
| 移除注入后重传 | 正常 done，150 块 | 指纹仍 `9b529080…`（同内容同 ID） |

注入方式为环境变量门控的临时两行（`DAY32_FAIL=embed2 / afterDelete`），测后已删除，`pipeline.mjs` 恢复文档逐字原文。
探针：`.cache/test-pipeline.mjs`、`.cache/test-failures.mjs`、`.cache/test-trim.mjs`（均可重复跑，退出码即结论）。

另：`blank-page.pdf` 部分成功路径——`skippedPages:[2]` 如实上报，其余 1 块入库（docId `317483768a134d43c255cea1`）。
开流前校验：无文件 400 / 扩展名错 415 / 超 10 MiB 413，均已断言。

## 4. 面试三问（自己的话）

1. **为什么先生成全部向量再开事务？** 模型调用慢且会失败；外部调用全做完再用短事务替换，持锁时间只有删旧+插新的 SQL 时间，读者永远看到完整旧版或完整新版。代价：全部向量暂存内存（大语料应改暂存区+版本切换）。
2. **为什么进度走满不等于入库成功？** x/N 只统计向量化；COMMIT 仍可能因连接/约束/事务错误失败。成功判据是 COMMIT 返回，前端只认 `done` 事件。
3. **浏览器断线等于入库失败吗？** 不等于。COMMIT 可能已成功只是 done 没送达。流是通知通道，数据库是事实来源；今天用 docId+指纹对账，生产版用持久化 jobId 查终态。

## 5. 勘误与欠账

- 勘误（已同步 Day32 文档 3.1）：next 16.5.1 `cacheComponents: true` 与 `export const runtime='nodejs'` 冲突，删除该行（Route Handler 默认 Node.js）。
- 欠账：`corpus/scan.pdf` 仍是空白页模拟件，真实扫描 PDF 待换（Day31 遗留）；Day31 第 4 步三档切分对比未做。
- 未覆盖面：并发双上传（advisory lock 路径）今天只读码未实测；SSE 经 Nginx 代理的表现留待部署日（Day12 已有 buffering 实测可引用）。