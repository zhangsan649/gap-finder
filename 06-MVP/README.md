# 缺口挖掘助手 MVP（GapFinder）

选题台 GapFinder 的最小可用版本，跑通完整链路：输入文献 → 抽取证据 → 找到缺口 → 给出带证据的题目建议。

## 文件
- index.html —— 前端界面，双击用浏览器打开即可使用
- pipeline.js —— 核心规则引擎（UMD：浏览器挂 window.Pipeline，Node 可 require）
- test.js —— 单元测试脚本（`node test.js`）
- 测试报告.md —— Test 独立 agent 的测试报告

## 运行方式
1. 浏览器打开 index.html：粘贴文献正文（多篇）、上传 .txt/.md 均可离线使用。
2. PDF / 压缩包(.zip) 解析依赖在线组件 pdf.js / JSZip（cdnjs 加载），需联网，且请在真实浏览器（而非预览面板）中打开。
3. 核心逻辑回归：`node test.js`（当前 23 条用例全部通过）。

## GitHub 临时公网链接
见同目录 github链接.txt（上传完成后填入）。
