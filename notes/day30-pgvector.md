# Day 30 · pgvector 实验记录
日期：____　Node：____　Ollama 是否预热：____

## 1 数据库
版本 PostgreSQL 18.7 (1a43115) on aarch64-unknown-linux-gnu, compiled by gcc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0, 64-bit（SELECT version();）｜Neon/本机 __Neon__｜region ____｜branch ____｜db ____（SELECT current_database();）｜迁移连接：直连/池化 ____

## 2 扩展与模型
pgvector __0.8.7__（SELECT extversion FROM pg_extension WHERE extname='vector';）
embedding：bge-m3 / Ollama ____（ollama list）｜ollama-ai-provider-v2@4.0.1｜ai@7.1.1｜truncate:false

## 3 行数与维度
rows ____ / min_dim ____ / max_dim ____（应 50 / 1024 / 1024）
重跑第二遍后 rows ____（应仍 50）

## 4 预期命中问题
问题：____　事先标的 gold id：____
字面命中数：____　Top-5（id/名次/distance）：____
判定：gold 是否进前 5、排第几 ____

## 5 库外问题
问题：____　Top-5 id/distance：____
观察：仍返回 5 条？____　距离偏大/内容无关？____
结论：Top-K 是相对排名 ≠ 有证据；拒答分支待设计

## 6 默认与索引计划
A（--explain）Scan 行原文：____　有无 Sort：____
B（--explain --force-index）Scan 行原文：____　有无 Sort：____
结论：默认顺序扫描的原因 ____；B 证明索引可被采用（可用性，非性能结论）

## 7 异常与未测
报错 / 回退 / 未测项：____（无收益照实记，不写成提升）