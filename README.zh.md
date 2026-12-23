<div align="center">

# dsh-session-notification

**为 dsh Web 与桌面端打造的会话状态提示音、系统通知与 AI 完成摘要插件。**

[![npm version](https://img.shields.io/npm/v/@dingyi222666/dsh-session-notification.svg?style=flat-square)](https://www.npmjs.com/package/@dingyi222666/dsh-session-notification)
[![dsh](https://img.shields.io/badge/dsh-0.4.x-2563eb?style=flat-square)](https://www.npmjs.com/package/@dingyi222666/dsh-session-notification)
[![license](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)](LICENSE)

[English](README.md) · **中文**

</div>

---

让 Agent 专注干活，你无需一直盯着屏幕。当会话完成、出错、向你提问或请求授权时，`dsh-session-notification` 会用实时合成或自定义提示音及时提醒，并在你离开页面时推送可点击跳转的系统通知——同时默认不打扰你正在查看的会话。

## 核心特性

- **四种独立事件提醒** — 为「会话完成」「会话失败」「问问题」「权限请求」分别配置开关与音效。
- **AI 完成摘要** — 接入 dsh 0.4 的 Auxiliary Model 槽位，将冗长的最终回复提炼为一行结果摘要放进系统通知；提示音即时播放，摘要失败自动回退截断原文。
- **零资源 Web Audio + 自定义音频** — 四种内置音效均由 Web Audio 实时合成并经归一化音量链路（0–100%）输出，同时支持为每种类型上传本地音频（`mp3`/`ogg`/`wav`，最大 1 MB）。
- **默认静默 & 感知子会话** — 正在阅读的会话默认不打断，且默认等主会话派生的子会话全部完成后再通知。
- **Web 与桌面端原生体验** — 同时适配 `dsh web` 与 Electron 桌面应用，支持点击通知直达会话与最小化窗口唤回。
- **原生设置面板集成** — 通过官方 slot 与原语体系注册独立的「**通知**」设置栏及专属扬声器侧栏图标，无需改动宿主代码。

## 截图

| 「通知」设置栏目 | 每种类型的音效选择器 |
| :---: | :---: |
| ![通知设置栏目](screenshots/01-notifications-section.png) | ![音效选择器](screenshots/02-sound-menu-open.png) |

## 安装

> [!NOTE]
> 需要 **dsh `>= 0.4.0-alpha.1 < 0.5.0`**。如果你仍在使用 dsh 0.2.x / 0.3.x，请安装 `0.2.12`。

### Web CLI

```sh
dsh plugin --profile web add @dingyi222666/dsh-session-notification
dsh web
```

### 桌面应用（Desktop）

桌面端独占 `$DSH_HOME/profiles/desktop`，请直接在应用内的 **设置 → 插件（Plugins）** 页面安装 `@dingyi222666/dsh-session-notification`。

## 四种通知类型与音效

| 类型 | 触发时机 | 默认音效 |
| :--- | :--- | :---: |
| **会话完成** | 一轮会话正常结束（`turn/end` completed） | 叮咚（`chime`） |
| **会话失败** | 一轮以 `turn-error` 节点结束，或宿主上报 `agent-error` 且本轮无回答 | 低鸣（`fault`） |
| **问问题** | Agent 正在等待你的回答（`question/requested`） | 轻响（`pop`） |
| **权限请求** | Agent 请求执行需要授权的操作（`approval/requested`） | 警示（`alert`） |

### 内置合成音效与自定义音频

- 四种内置音效全部用 Web Audio 实时合成，不携带任何音频文件。
- 播放链路先经固定响度增益（约 +6 dB）与软限幅器归一化，再由**音量滑块（0–100%）**线性缩放，保证滑块全程有效；自定义音频走同一条链路。
- 共享 `AudioContext` 在播完后立即挂起、下次响铃再恢复，不占用系统音频流或 macOS 防睡眠断言。
- 在任意类型的音效菜单中选择「**自定义**」即可上传本地 `mp3`/`ogg`/`wav` 文件（最大 1 MB），保存在浏览器本地并支持「更换」与「移除」。

## AI 完成摘要

同时开启「**浏览器通知**」与「**AI 完成摘要**」（默认开启）时：

1. 完成提示音立即播放，不会被模型请求阻塞。
2. 插件的宿主路由（`/__session-notification/summary`）通过 dsh 0.4 的 **Auxiliary Model** 槽位（`session-notification-summary`，默认使用 `auxiliary` 模型、`lowest` 推理强度，未配置时回落至默认 Agent 模型）对任务标题与最终回复生成一句话结果摘要。
3. 摘要会自动去除 Markdown 与引号，并严格限制在设定的「**摘要字数上限**」（`5–60`，默认 `15`；按 1 个中日韩字符或 1 个非中日韩单词计 1 单位）。
4. 若模型不可用、超时（8 秒）或返回空内容，通知正文会自动回退为截断后的原始最终回复。

> [!TIP]
> 你可以随时在 dsh 的辅助模型（Auxiliary Model）设置里为「**通知摘要**」单独指定模型或推理强度。

## 「不打扰」默认与通知范围

浏览器（系统级）通知**默认关闭**；打开开关时会在当前点击手势内请求权限（桌面应用默认已授权）。点击任意通知都会聚焦窗口并直接切换到对应会话。

### 当前会话提醒时机

你正在查看的会话默认保持静默，可通过「**当前会话提醒时机**」按需放宽：

| 你正在读的会话，而你…… | 仅后台或最小化 *（默认）* | 切到其他应用时 | 始终提醒 |
| :--- | :---: | :---: | :---: |
| DSH 在前台、正看着它 | 🔕 静默 | 🔕 静默 | ✅ 提醒 |
| 切到了其他 App（DSH 仍露在屏幕上） | 🔕 静默 | ✅ **提醒** | ✅ 提醒 |
| 标签页切后台 / 窗口最小化 | ✅ 提醒 | ✅ 提醒 | ✅ 提醒 |

### 通知范围

| 模式 | 行为 |
| :--- | :--- |
| **主会话 + 等子会话** *（默认）* | 等主会话派生的所有子会话都跑完后再提醒一次，避免多波次执行中途过早打扰（失败仍立即提醒）。 |
| **只主会话** | 主会话一空闲就立即提醒。 |
| **全部会话** | 包括子会话在内的每个会话都提醒。 |

## 设置栏目一览

打开 **设置 → 通知** 即可集中配置：

- **浏览器通知** — 总开关、权限状态 / 授权按钮，以及「**测试通知**」。
- **AI 完成摘要** — 总开关与「**摘要字数上限**」（`5–60`）输入框。
- **当前会话提醒时机** — 仅后台或最小化 / 切到其他应用时 / 始终提醒。
- **通知范围** — 全部会话 / 只主会话 / 主会话 + 等子会话。
- **提示音**与**音量** — 总开关与 0–100% 滑块。
- **逐类配置行** — 独立开关、音效选择器（内置 / 自定义 / 静音）、自定义音频上传与更换、以及「**试听**」按钮。

全部偏好存在浏览器本地 `localStorage`（`dsh-session-notification`）并在同配置标签页间实时同步。

## 架构与技术细节

<details>
<summary><strong>事件判定原理</strong></summary>

客户端监听会话状态表（`uiSession:sessionStatus`）与已打开会话的对话快照，无需轮询也不新增链路：

- 会话 `running` 由 `true → false` 表示一轮运行结束：期间若出现新的 `turn-error` 节点或宿主 `agent-error`，判定为**失败**，否则为**完成**（被重试挽回的失败按完成处理）。
- 当宿主仍持有会自动续跑的任务（排队中的后续输入或活跃的 goal 轮次）时，空闲边沿会被抑制，直到续跑真正结束再通知。
- 完成 / 失败通知标题优先取本轮最后一条用户消息，无消息时回落到会话标题。
- 待交互边沿（`question` / `approval`）会携带问题文本或工具名与原因。
- 插件加载时已经空闲或已处于等待状态的会话不会触发通知。

</details>

<details>
<summary><strong>桌面端集成与最小化窗口唤回</strong></summary>

在 Electron 桌面应用中：

- 系统通知会显式标记 `silent: true`，避免系统提示音与插件的 Web Audio 音效叠加。
- 在 `dsh-app://` 下跳过页面 favicon，由操作系统直接显示打包后的应用图标。
- 唤回**最小化**窗口需要主进程配合（页面内的 `window.focus()` 无法恢复最小化窗口）。点击通知时，插件优先调用外壳暴露的窗口唤回入口；若无则请求自身宿主路由（`/__session-notification/raise`），由宿主重新拉起打包后的应用可执行文件，借助 Electron 单实例锁触发 `restore → show → focus`。开发模式（`DSH_DESKTOP_DEV_APP=1`）会跳过重拉起以避免多开，会话仍会在后台打开。

</details>

<details>
<summary><strong>已知限制</strong></summary>

- **未打开会话的失败判定**：失败判定依赖会话对话快照，而客户端只为打开过的会话维护快照；从未打开过的后台会话若运行失败，会按「完成」通知。
- **浏览器授权与自动播放策略**：系统通知需要授予权限，Web Audio 播放需要页面获得一次用户交互。
- **自定义音频仅限本地**：上传的音频文件保存在 `localStorage`，不跨浏览器或 profile 同步。
- **快照边沿驱动**：事件来自会话列表快照而非原始事件流（宿主对每次状态翻转都会下发帧，实际不会漏报）。
- **进程内 goal 激活态**：重启后保持 `active` 但未重新武装的 goal 仍会被视作待续跑，直到其状态变更或被恢复。
- **后台任务列表**：仅针对当前查看的会话加载，后台任务唤醒未查看的空闲会话时可能提前发出一次完成通知。

</details>

<details>
<summary><strong>本地开发</strong></summary>

```sh
yarn install
yarn run typecheck   # TypeScript 类型门禁
yarn test            # Vitest 全量单测（宿主 + 客户端 + UI）
yarn run build       # 构建 lib/index.js (ESM) 与 lib/client.js (CJS)
```

核心模块：

- `src/index.ts` — Node 宿主入口（桌面窗口唤回路由 + 完成摘要辅助模型槽位与路由）
- `src/summary.ts` — Auxiliary Model 槽位绑定、LLM 流式调用、摘要规范化与 HTTP 处理器
- `src/desktop-raise.ts` — 桌面端最小化窗口唤回路由
- `src/settings.ts` / `src/routes.ts` — 共享设置结构、默认值与路由契约
- `src/client/index.ts` — Cordis 客户端入口（`uiSession:sessionStatus`、`settings.section`、`settings.section.icon`）
- `src/client/notification-service.ts` — 事件判定引擎与异步摘要分发器
- `src/client/NotificationsSection.tsx` — 基于官方 `@deepseek-ai/dsh-client-ui-primitives` 的设置栏 UI
- `src/client/sounds.ts` / `src/client/custom-audio.ts` — Web Audio 合成音效与自定义音频存储

宿主侧改动需重启 `dsh web`；客户端改动运行 `yarn run build` 即可（`dsh web --dev` 下自动热更新）。

</details>

## 模型体验

当开启「**AI 完成摘要**」且某个已完成会话触发了带非空回复的浏览器通知时，插件会发起一次独立的辅助模型请求（`purpose: 'session-notification-summary'`，绑定到 dsh 的 Auxiliary Model 槽位，默认 `defaultModel: 'auxiliary'`、`defaultEffort: 'lowest'`、`maxTokens: 160`）。它不会修改活跃会话的任何提示词、工具或消息历史；关闭「AI 完成摘要」或关闭浏览器通知后不会产生任何模型调用。

### KV Cache 影响

对活跃 Agent 会话无影响。完成摘要作为独立的单轮请求发往辅助模型槽位，不会触碰或破坏任何会话的对话前缀与 KV Cache。

## 许可证

[MIT](LICENSE) © 2026 [dingyi222666](https://github.com/dingyi222666)
