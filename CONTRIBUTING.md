# 参与贡献

感谢你愿意为 `compact-region` 做出贡献。

## 开始之前

- 提交新 Issue 前，请先搜索是否已有相同或相关的 Issue、Pull Request。
- 报告 Bug 时，请提供 DSH 版本、操作系统、复现步骤、预期结果、实际结果和相关日志。截图与日志中请删除私人对话内容、凭据和 API Key。
- 提出新功能前，请先说明要解决的用户问题和期望的交互方式，避免在需求尚未讨论清楚时投入大量实现工作。

## 开发与测试

插件源码使用 JavaScript ES Modules，测试用 Node.js 内置的断言库。建议使用 Node.js 22.19.0 或更新版本。

在插件目录运行：

```sh
npm ci
npm run build
npm test
```

- Host 从 `lib/index.js` 接入 DSH，功能模块在 `lib/host/`；轮次与区间计算在 `lib/stats.js`。
- Web Client 源码在 `src/client/`，入口负责 DSH 注册；`selection/` 下分开维护选区状态、浮层绘制、快速选择地图、面板和预览。
- `lib/client.js` 是 DSH 单入口产物，不要手改。修改 Client 源码后用 `npm run build` 重新生成并一同提交；`npm test` 会检查产物是否过期。安装插件包不需要运行构建。

测试是独立的 Node.js 脚本，使用 Node 内置的 `node:assert` 和合成会话事件，覆盖以下内容：

- `stats.test.mjs`：显轮次槽位、隐轮次、检查点和摘要文本的计算；
- `archive.test.mjs`：存档数据、工具调用与结果、嵌套检查点及无效范围；
- `deep-nest.test.mjs`：多层嵌套存档行为，以及防止被遮蔽的原始内容泄漏。
- `client.test.mjs`：DSH Client 加载协议、选区状态、卡片数据和新旧归档地址。
- `host-fixes.test.mjs`：预览过期、摘要失败提示、选区扫描次数、冷会话读写边界。
- `client-lifecycle.test.mjs`：会话视图解绑、两个窗口并存、回到会话恢复、精确定位新卡和重绘条件。
- `workflows.test.mjs`：半选、后台生成、加载失败、编辑草稿、重生成、应用和显式取消按会话隔离。

`npm test` 不会启动 DSH、渲染 Web UI 或调用模型。Windows 安装了 DSH Desktop 时，可另外运行 `npm run test:web`：它将打包后的插件装到一次性 Web profile，用合成 Session 和进程内固定摘要走 HTTP 压缩链路，结束后移除临时目录。它不测试浏览器中的点击或视觉效果；涉及这些行为的改动仍需用临时会话手测。测试夹具不要使用包含私人信息的真实对话。

## Pull Request

- 请让每个修改聚焦，并说明它对用户有什么影响以及为什么需要这项修改。
- 行为发生变化时，请新增或更新对应测试。测试数据应为合成数据，不包含密钥或个人对话内容。
- 请运行 `npm test`，并在 Pull Request 中说明测试结果。
- 如果改动涉及界面，条件允许时请附截图或简短的复现/验证说明。
- 新增面向用户的行为、兼容性要求或已知限制，请同步更新 `README.md`。
- 不要提交本地备份、构建产物、凭据、会话日志或与本插件无关的 DSH 工作区文件。

## 项目范围

Git 仓库应只包含 `compact-region` 插件本身，不应包含它所在的整个开发工作区。工作区中的其他实验、生成的检查文件、本地备份、日志和第三方安装包都不属于本项目。
