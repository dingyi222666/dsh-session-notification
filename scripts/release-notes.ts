/**
 * Hand-written, per-version release notes for dsh-session-notification. The
 * GitHub release body is built from these (see release-body.ts): 新特性 and
 * 修复 & 改进 sections come from here verbatim; What's Changed is derived
 * mechanically from the commit range.
 *
 * Every entry is a complete markdown bullet (`- **<scope>**: ...`) so the
 * body builder can splice the arrays in directly.
 * @module dsh-session-notification/release-notes
 */

export interface ReleaseNotes {
  features: readonly string[]
  fixes: readonly string[]
}

/**
 * Version -> hand-written notes, keyed without the `v` prefix.
 * A version missing from this map cannot be released: release.ts fails loudly.
 */
export const RELEASE_NOTES: Record<string, ReleaseNotes> = {
  '0.1.0': {
    features: [
      '- **通知功能**: 会话完成/出错/提问/权限请求四类事件,浏览器本地偏好(设置 → 通知),零宿主改动',
      '- **浏览器通知**: 离开标签页时弹系统通知,含诚实的权限状态(已授权/已拒绝/不支持/暂停)与一键授权按钮',
      '- **测试通道**: 通知行内「测试通知」按钮,授权后立即验证系统通知通道',
      '- **网页图标**: 通知使用网页自身的 favicon(apple-touch-icon → rel=icon 回退)',
      '- **提示音**: 四种内置音效(叮咚/低鸣/轻响/警示)Web Audio 实时合成,零音频文件;每种类型可独立开关与选音',
      '- **安装方式**: 支持 npm / npx dsh / git 仓库 / dsh plugin 多种安装,补齐前后对比截图',
    ],
    fixes: [
      '- **通知权限**: 通知权限被拒或浏览器不支持时如实展示状态,不再静默失败',
    ],
  },
  '0.1.1': {
    features: [
      '- **音量范围**: 音量支持 0–200%,可放大内置提示音',
    ],
    fixes: [
      '- **发布名**: 改用完整包名做模块 id 与 bundle patch,插件可被 profile 正确加载',
      '- **文档**: README 拆分中英单语,截图移到安装说明前并排展示',
    ],
  },
  '0.1.2': {
    features: [],
    fixes: [
      '- **依赖升级**: 依赖迁移至 dsh 0.1.1-rc.2,移除已删除的 web-react,类型自包含',
    ],
  },
  '0.1.3': {
    features: [
      '- **响度增益**: 撤销 0–200% 音量方案——改用固定响度增益(约 +6 dB)加软限幅器,音量刻度回到 0–100%,声音更响且不削波',
    ],
    fixes: [],
  },
  '0.1.4': {
    features: [],
    fixes: [
      '- **harness 大更新适配**: 适配 dsh 0.1.2-alpha.1(客户端运行时拆分、会话绑定/uiConversation 重构等数据模型迁移)',
    ],
  },
  '0.1.5': {
    features: [],
    fixes: [
      '- **模块表**: 按 alpha 平台模块表加载——移除过时的 runtime/client external,bundle 只要求平台种子模块',
    ],
  },
  '0.1.6': {
    features: [],
    fixes: [
      '- **类型来源**: 全部 @deepseek-ai 类型改从 npm 解析(不再指向本地源码路径),与 0.1.2-alpha.2 一致',
    ],
  },
  '0.1.7': {
    features: [
      '- **官方控件**: 通知设置采用官方单选下拉(Selector pill)与官方 Button 组件,行布局对齐通用设置的 Setting-Cell 规范',
    ],
    fixes: [
      '- **完成通知复活**: 适配 0.1.2-alpha.2 数据模型——会话快照不再携带 chat 视图与 pendingInteraction,改读 uiConversation chat target 与 uiSession pending map;此前对话完成不再提醒的问题修复',
      '- **依赖升级**: @deepseek-ai 依赖升至 0.1.2-alpha.5',
    ],
  },
  '0.1.8': {
    features: [
      '- **只提醒主会话**: 默认只提醒主会话,并行展开的一堆子会话(subagent)不再每个都响一次;设置 → 通知 →「只提醒主会话」开关可随时关闭,关闭后所有子会话也提醒',
    ],
    fixes: [],
  },
  '0.1.9': {
    features: [],
    fixes: [
      '- **harness 0.1.3-alpha.1 适配**: dsh-client-runtime 已解散——会话/对话/待交互类型改从 api-session-controller、ui-conversation、ui-session 客户端解析;客户端注入种子更新(按实际消费的服务列 provider 包、移除 runtime),删除失效的 dshClient 旧键',
      '- **设置作用域契约**: SettingsScope 契约迁至 dsh-client-ui-settings(client 面新增 mutate);本地偏好作用域补齐 mutate(路径化 set/unset),新增相应单测;宿主半区 settings.register 在 0.1.3-alpha.1 类型下原样通过',
    ],
  },
  '0.1.10': {
    features: [],
    fixes: [
      '- **依赖升级至 0.1.3-alpha.2**: @deepseek-ai/dsh-* 依赖升到 ^0.1.3-alpha.2(npm 已发布);tsconfig 的本地检出路径映射全部移除,类型恢复从 node_modules 解析;alpha.1→alpha.2 的差异(连接恢复配置、会话事件校验等)不影响本插件的 API 面,代码零改动',
    ],
  },
  '0.1.11': {
    features: [],
    fixes: [
      '- **依赖升级至 0.1.5-alpha.2**: @deepseek-ai/dsh-* 依赖升到 ^0.1.5-alpha.2(alpha 通道最新);0.1.3-alpha.2→0.1.5-alpha.2 跨度虽大(约 774 提交),但插件消费的 API 面保持稳定——平台模块表仅新增 dockkit 种子(插件未用),settings.section 席位与 inject/external 语义均无变化,代码零改动,typecheck/96 specs/build 全绿',
    ],
  },
  '0.1.12': {
    features: [
      '- **多标签页只响一次**: 同一次完成/提问/权限事件在所有同源标签页之间只提醒一次——标签页通过 BroadcastChannel 仲裁,先到者得;你正在看的那个标签页优先,后台标签页让位,不再因为开着多个 dsh 页面而每个页面各响一遍(不同事件仍各自提醒;不同端口/实例的页面互不影响)',
    ],
    fixes: [],
  },
  '0.1.13': {
    features: [
      '- **等子会话全部结束**: 主会话先告一段落、但子会话(subagent)还在跑时不再提前提醒——等所有子会话都结束后再提醒一次(递归覆盖子会话自己再派生的孙会话);失败仍会立即提醒,不被挂起。设置 → 通知 →「等子会话全部结束」开关可关闭,关闭后恢复"主会话一结束就提醒"',
    ],
    fixes: [],
  },
  '0.1.14': {
    features: [
      '- **通知范围三选一**: 「只提醒主会话」与「等子会话全部结束」两个开关合并为一行官方单选下拉——*全部会话* / *只主会话* / *主会话 + 等子会话*(默认);旧偏好按原语义自动迁移到对应模式',
    ],
    fixes: [],
  },
  '0.1.15': {
    features: [],
    fixes: [
      '- **文案**: 「通知范围」一行补上说明文字——选哪些会话提醒,以及「主会话 + 等子会话」会等子会话全部结束再响',
    ],
  },
  '0.1.16': {
    features: [],
    fixes: [
      '- **npm 关联**: package.json 补上 repository / homepage / bugs 字段,npm 上的包由此关联回本仓库,插件市场与精选列表可据此展示下载量',
    ],
  },
  '0.1.17': {
    features: [],
    fixes: [
      '- **依赖升级至 0.1.5-rc.1**: @deepseek-ai/dsh-* 依赖升到 ^0.1.5-rc.1;alpha.2→rc.1 仅 17 个提交,唯一有实质改动的 ui-primitives 只调整了 markdown 代码块渲染,插件消费的 Button/Menu/图标导出面不变,代码零改动,typecheck/108 specs/build 全绿',
    ],
  },
  '0.1.18': {
    features: [],
    fixes: [
      '- **Windows 横幅恢复**: 通知此前共用同一个 tag 且未设 renotify,Windows/Chromium 下同 tag 通知只"静默替换"、不再弹横幅(通知中心里留着未读通知时,后续提醒全都不会弹出来);现在补上 `renotify: true`,并按事件类型分 tag——完成/失败/提问/权限/测试各自一条,同类型仍合并,但每次都会重新弹横幅,不同类型也不会互相顶掉',
    ],
  },
  '0.1.19': {
    features: [],
    fixes: [
      '- **依赖升级至 0.1.6-alpha.1**: @deepseek-ai/dsh-* 依赖升到 ^0.1.6-alpha.1(804 个提交的大版本);逐项核对插件消费的全部运行时面——SessionSnapshot(running/lastAgentError)、SessionSummary/SessionListState(id/parentId/origin/running/displayTitle/current)、uiSession 待交互表、uiConversation 的 binding().target("chat") 与 ChatSnapshot 节点(turn-error/assistant-step)、SettingsScope 契约、slots/store/primitives 导出、以及 slots/locale/sessions/uiConversation/uiSession 五个服务名——全部保持,代码零改动;平台模块表种子不变,bundle externals 仍为四个',
    ],
  },
  '0.1.20': {
    features: [],
    fixes: [
      '- **依赖升级至 0.1.7-alpha.1**: @deepseek-ai/dsh-* 依赖升到 ^0.1.7-alpha.1,并把 cordis 升到 ^4.0.3、schemastery 升到 ^3.18.3 与 dsh 包的 peer 依赖对齐(此前顶层解析到 3.18.1,与 dsh-settings 期望的 3.18.3 类型不兼容)',
      '- **会话"当前"判定**: 0.1.7 删除了 SessionListState.current——改为按主视图引用判定(retainedBy.mainView);会话列表其余字段(id/parentId/origin/running/displayTitle)与对话节点(turn-error/assistant-step)不变',
      '- **待交互订阅**: 0.1.7 把 uiSession 的待交互表合并进 sessionStatus 源(SessionStatusSnapshot:running + pendingInteraction + completionUnread),订阅与问题/权限取值逻辑同步迁移',
      '- **设置契约更名**: 客户端 SettingsScope 更名为 ConfigForm、settings.register 移除(插件配置表单改由 Loader 条目派生、写入 profile patch);本地偏好作用域改为实现官方 ConfigForm(写入返回 boolean),宿主半区保持惰性',
      '- **图标命名**: ui-primitives 图标由 16/14 尺寸命名改为 Regular/Medium 笔画命名,按原笔画与尺寸映射(含警示图标显式 size=14)',
    ],
  },
  '0.1.21': {
    features: [],
    fixes: [
      '- **依赖升级至 0.1.7-rc.2**: @deepseek-ai/dsh-* 依赖升到 ^0.1.7-rc.2,cordis/schemastery 对齐 vendor 版本(^4.0.4 / ^3.18.4);alpha.1→rc.2 的 664 个提交改动了会话快照、对话记录、图标等内部结构,但逐项核对插件消费的运行时面——SessionSnapshot.lastAgentError、SessionSummary(running/displayTitle/parentId/origin)、SessionStatus.pendingInteraction、uiConversation 的 chat target 与 assistant-step.blocks / turn-error.seq+message、settings.section 席位——全部保持,代码零改动,typecheck/110 specs/build 全绿',
    ],
  },
  '0.1.22': {
    features: [],
    fixes: [
      '- **提示音不再阻止睡眠(#6)**: 共享 AudioContext 此前创建后永不挂起,处于 running 的上下文会让系统音频流(以及 macOS 的 PreventUserIdleSystemSleep 断言)一直存活到标签页关闭——单次 0.5 秒提示音实测挂住 17 小时不断电;现在内置音效在最后一个振荡器 ended(以排程时长为兜底定时器)后挂起,自定义音频在 ended/error/自动播放被拒时挂起,并断开每次播放的 MediaElementSource(节点不再累积);插件卸载时关闭上下文;音量 0 或静音开关也不再长期占用音频流',
    ],
  },
  '0.2.0': {
    features: [
      '- **桌面端通知支持**: 插件在 dsh 桌面应用(Electron 外壳,加载同一套 Web 客户端与插件图)中原样运行;桌面通知即系统原生通知——外壳默认授予通知权限,打开开关即生效、不再弹授权框;通知使用应用图标(`dsh-app://` 与 `data:` SVG 等原生层无法栅格化的图标会被跳过,让打包应用图标生效),并在系统层标记 silent——Electron 会转发该标志,避免系统通知音与插件提示音叠加成「双响」;点击通知经外壳的应用激活恢复并聚焦窗口(关窗只是隐藏);README 补充桌面端安装方式:由桌面应用的「插件」页面安装(desktop profile 由 Electron 独占,CLI 拒绝管理)',
    ],
    fixes: [
      '- **依赖升级至 0.2.0-rc.1**: @deepseek-ai/dsh-* 依赖升到 ^0.2.0-rc.1(cordis/schemastery 对齐 ~4.0.4 / ~3.18.4 peer);0.1.7-rc.2→0.2.0-rc.1 的 261 个提交集中在会话控制器契约与 composer/draft 输入契约,插件消费的面(SessionSnapshot.lastAgentError、SessionSummary 字段、SessionStatus.pendingInteraction、chat target 与 assistant-step.blocks / turn-error.seq+message、settings.section 席位、ConfigForm 契约、平台模块表)全部保持,仅新增桌面通知的图标 scheme 处理',
    ],
  },
  '0.2.1': {
    features: [],
    fixes: [
      '- **依赖升级至 0.2.0-rc.2**: @deepseek-ai/dsh-* 依赖升到 ^0.2.0-rc.2(peer 仍为 cordis ~4.0.4 / schemastery ~3.18.4);rc.1→rc.2 的 187 个提交集中在桌面端命令安装/管理与 desktop-host CLI,通知链路(权限默认放行、dshDesktop 桥、Electron 通知转发)与插件消费的所有 API 面均未变化,图标(Regular 家族)也全部保留,代码零改动,typecheck/123 specs/build 全绿',
    ],
  },
  '0.2.2': {
    features: [
      '- **点击通知跳转到对应会话(#7)**: 通知点击时除聚焦页面外,还会经官方导航入口 `ctx.uiWorkspace.openSession(sessionId)` 打开该事件所属会话的对话——Web 与桌面端一致(桌面端关窗隐藏后,点击通知恢复窗口并直接进入那个会话);`uiWorkspace` 采用可选注入(该服务缺失时插件照常运行,点击仅聚焦),并新增两条回归测试(点击行为、分发器把会话 id 传给通知)',
    ],
    fixes: [],
  },
  '0.3.0': {
    features: [
      '- **AI 完成摘要（#28，贡献者 @Angela-lwh）**: 开启浏览器通知后，会话完成时会先立即播放提示音，同时通过宿主路由 `/__session-notification/summary` 调用 dsh 0.4 官方 **Auxiliary Model** 槽位（`session-notification-summary`，默认 `auxiliary` 模型 / `lowest` 推理强度，未配置时回退至默认 Agent 模型）把冗长回复提炼为一行结果摘要；设置栏新增「AI 完成摘要」开关与字数上限（5–60，默认 15；按 CJK 单字 / 非 CJK 单词计），模型不可用、超时（8 s）或返回空时自动回退为截断后的原始回复',
      '- **通知侧栏专属图标**: 通过 dsh 0.4 的 `settings.section.icon` 槽位为「通知」设置栏注册扬声器图标（`IconSpeakerOutlineRegular` / `IconSpeakerOutlineMedium`），不再回落到外壳默认的齿轮图标',
    ],
    fixes: [
      '- **全面适配 dsh 0.4（`>=0.4.0-alpha.1 <0.5.0-0`）**: 客户端注入迁移至 `uiSession:sessionStatus`，`SessionId` 改从 `@deepseek-ai/dsh-session/types` 导入，当前语言通过 `ctx.locale.getLocale().active` 获取；设置面板开关与数字输入改用官方 `@deepseek-ai/dsh-client-ui-primitives` 的 `Switch` 与 `Input` 原语；devDependencies 对齐 `0.4.0-alpha.1` 及 `@deepseek-ai/dsh-error` / `@deepseek-ai/cordis` peer 依赖',
      '- **架构重构与精简**: 合并路由与摘要模块为 `src/routes.ts` 与 `src/summary.ts`，移除无用的 `src/schema.ts` 及手写 `Switch` 组件与样式，设置更新统一收敛到 `patchSettings` 通路，净删减 500+ 行代码；`tsdown` HMR 样式注入改为原位更新 `<style>` 标签',
      '- **文档**: 全面美化并对齐中英文 README（`README.md` / `README.zh.md`），补充 dsh 0.4 安装要求、AI 完成摘要与 Auxiliary Model 说明，以及准确的模型体验与 KV Cache 影响说明',
    ],
  },
  '0.2.12': {
    features: [
      '- **音量滑块覆盖完整动态范围（承接 #11）**: 播放链路原本是 `音效 → 音量 → 固定响度增益(×2) → 软限幅器`，而限幅器的阈值是 −1 dB、比 20——增益 2 倍之后，音量 50% 与 100% 送进限幅器的都是远超阈值的信号，输出被钉在同一个电平（0.89 / 0.92，差 0.3 dB），滑块中高档怎么拖都听不出变化。现在改为 `音效 → 固定响度增益 → 软限幅器 → 音量`：归一化仍在音量之前完成（四种音效与自定义音频依旧同等响度、不削波），音量级缩放的是归一化之后的结果，从静音到「链路能干净播出的最大声」线性铺开。默认音量随之从 60% 上调为 100%——旧版 60% 实际输出的就是这个电平，于是不论用户有没有动过滑块，升级后的响度都与原来一致，而滑块现在向下有真实的余量可调节',
    ],
    fixes: [
      '- **适配 dsh 0.3.0-rc.1，并让 0.3.0 预发布版装上(#23，报告者 @surfishs)**: `engines.dsh` 原本是 `^0.2.3-alpha.1`——带预发布下限的 caret 会展开成 `>=0.2.3-alpha.1 <0.3.0-0`，那个 `-0` 哨兵把 0.3.0 的所有预发布版都排除在外（`0.3.0-rc.1 > 0.3.0-0`），dsh 0.3.0-rc.1 上 0.2.10/0.2.11 直接被兼容性检查挡下、装不上。现在写成显式区间 `>=0.2.3-alpha.1 <0.4.0-0`（保留 `-0` 哨兵在**上界**才是想要的：0.4.0 的预发布不该放行）。devDependencies 升到 `0.3.0-rc.1`，`@deepseek-ai/cordis` ~4.2.0、`@deepseek-ai/schemastery` ~3.20.0 与新 peer 对齐；0.2.3-alpha.3 → 0.3.0-rc.1 的运行时消费面逐项核对后全部保持——`uiConversation` 的 `chat` target 与 `turn-error.seq`/`message`、`assistant-step.blocks`、`user.source.kind` 节点形状，`conversation` retain facet 的折叠/释放语义，`uiSession.sessionStatus` 的 `pendingInteraction.key`/`kind`（`question`/`plan-review`/`approval`），`sessions.list` 的 `displayTitle`/`parentId`/`origin`/`running` 与 `inbox`/`goal` 投影键名，`ConfigForm` 契约与 `defineStore`/`BoundActions`，`settings.section` 槽位，以及 `dsh.client.inject` 里八个包名——故下限仍留在 0.2.3-alpha.1，0.2.x 的用户不必被迫升级。桌面侧 0.3.0 仍未提供窗口唤回 IPC（外壳 `ipc.ts` 只有 `windowFullscreen`，preload 没有窗口控制项），#21 的「宿主重新拉起应用」路径照旧有效',
      '- **回合正常完成不再误响「会话失败」(#24，报告者 @zuojinxin)**: 失败判定原本还有一条 `detail.lastAgentError !== null && !== baseline` 的分支，而宿主的 `lastAgentError` 是**不带位置信息的粘滞值**——只在 `prompt()` 里清空，`agent/error` 事件（工具调用报错后模型自行纠正、子任务错误被吞掉、网络抖动）写入之后不会因本轮最终成功而撤销。于是本轮只要出现过一次 agent error，即使界面上没有任何错误气泡、模型正常给出最终回答，也会被认成失败而播放 `fault` 低鸣；会话未被打开时基线取不到（`detailOf` 返回 undefined → baseline `null`）更容易命中。现在这条分支要求「本轮没有任何助手文本产出」才生效：失败信号首选 `turn-error` 节点的 `seq` 增长（有序号、可比基线，是真正的回合内失败），宿主 agent error 只在拿不到对话节点且本轮没有回答时兜底（会话在输出前就中断的形状）。新增回归测试：本轮出现 agent error 但正常给出回答 → completed；本轮没有回答文本、只有 agent error → 仍判 failed；既有的陈旧基线（回合前就存在的 error）与回合内 `turn-error.seq` 增长两条用例保持通过',
      '- **0.3.0 的 rewind 子会话不再挂起父会话的完成通知**: `SessionOrigin` 在 0.3.0 新增 `rewind`（回溯产生的子会话），而外壳把 rewind 子会话当侧栏正常行展示（`list.ts` 只过滤 `subagent`/`side`）、并给它写上 `parentId`。「主会话 + 等子会话」模式按 `parentId` 链遍历后代来决定要不要推迟完成通知，于是用户主动回溯出来的兄弟会话在跑时，会把原会话的完成通知一直压着；现在后代只在 `origin === "subagent"` 时才计入等待，与「等的是本轮 fan-out 出去的子会话」这一语义一致（回溯出来的会话本身是用户驱动的独立会话，另有自己的边沿）',
      '- **测试环境修复**: Node 24+ 在全局对象上自带一个 `localStorage` 访问器（不带 `--localstorage-file` 时恒为 `undefined`），vitest 的 jsdom 环境会把它盖到 jsdom window 的实现之上，于是首屏偏好读写本地存储的 12 + 2 条用例全部踩空。新增 `tests/setup.ts`：探测到全局 `localStorage` 不可用时，给 `globalThis` 与 `window` 装上同一个可用的内存 `Storage`，浏览器路径重新被真正覆盖；typecheck / 162 specs / build 全绿',
    ],
  },
  '0.2.11': {
    features: [
      '- **桌面端点击通知唤回最小化的窗口，不需要外壳改动(#18，思路与实测来自 @yyrocg-afk)**: 外壳给渲染进程暴露的 `dshDesktop` 里没有任何窗口入口，弹窗被 `setWindowOpenHandler` 一律拒绝、跨协议跳转被 `will-navigate` 拦下，页面自己无法 restore 一个最小化的窗口；但主进程有一条现成的路——单实例锁的 `second-instance` 回调就是 `focusPrimaryWindow()`(restore → show → focus)。桌面 Host 以「Electron Node 模式」运行、`process.execPath` 正是应用自身的可执行文件，于是插件的宿主半边去掉 `ELECTRON_RUN_AS_NODE` 把它重新拉起一次，就等价于「再次启动应用」: 新进程抢不到锁立即自退、不会多开窗口，正在运行的应用把窗口唤回。页面用 `POST /__session-notification/raise` 触发这条路由(不在外壳自己做静态响应的路径里，由外壳转发并带上它自己的会话 cookie，宿主路由默认 `auth: required`)，800ms 内的重复请求合并成一次，页面本来就聚焦时不发。拉起前还检查两道前提: `ELECTRON_RUN_AS_NODE` 存在(命令行 `dsh web` 下可执行文件是普通 node，拉起没有意义)且 `DSH_DESKTOP_DEV_APP` 不为 1(开发用外壳带私有 `--user-data-dir`，锁按该目录区分，重新拉起只会多开一个完整应用)',
    ],
    fixes: [
      '- **外壳唤回入口的探测放宽(#21,#22)**: 只认 `dshDesktop.window.focus` 一个名字，等于把插件绑在上游尚未确定的命名上；现在外壳窗口项里 `raise` / `restore` / `show` / `focus` 哪个存在就按这个顺序调用存在的项(与外壳内部的 restore → show → focus 等价)，上游哪天补上入口本插件都能直接命中，无需再发一版。但只有 `focus` 的入口不算唤回——那正是 #18 的起因，命中它窗口依旧最小化——所以这种情况改走宿主重新拉起;一个 callable 都没有时同样走宿主路由，非桌面环境下点击路径保持同步(不丢这次点击的用户手势)',
      '- **唤回失败不影响这次点击(#18)**: 路由被拒(405 的非 POST、503 的非打包桌面环境)、`fetch` 失败或外壳入口抛错，都只记一条 warn，之后照常打开会话并关闭卡片;宿主半边新增 8 条测试覆盖拉起参数与环境、800ms 合并、两种拒绝、路由注册与卸载，客户端新增 6 条覆盖外壳入口优先、只有 `focus` 时改走宿主、宿主路由回退、已聚焦时不发请求、失败仍导航',
      '- **文档与实现重新对齐**: 中英 README 的桌面端一节原先写「外壳没有入口就只能在后台打开」，现在写清三级顺序(外壳入口 → 宿主重新拉起 → 聚焦页面)以及开发模式为何排除;宿主半边也不再是惰性的——它唯一的工作就是这条路由，`src/index.ts` 的说明同步改正',
    ],
  },
  '0.2.10': {
    features: [],
    fixes: [
      '- **桌面端点击通知先把窗口唤回再导航(#18)**: 最小化的窗口对渲染进程里的 `window.focus()` 没有反应(restore + show 是主进程的活),点击因此只能在后台打开会话;现在点击会优先使用外壳暴露的窗口唤回入口 `dshDesktop.window.focus()`,等它落地之后再导航——外壳没有该入口时保持原来的同步路径(不丢这次点击的用户手势),唤回失败也照样打开会话并关闭卡片;新增三条回归测试(先唤回后导航、无入口时的同步路径、唤回失败)。0.2.3-alpha.3 的外壳尚未提供这个入口(它暴露的 `dshDesktop` 里没有 `window` 一项),插件侧已就绪,故 #18 保持 open;README 里原先「点击会恢复最小化窗口」的不准确说法也一并改正(中英两边)',
      '- **适配 dsh 0.2.3-alpha.3(#17)**: @deepseek-ai/dsh-* 升到 ^0.2.3-alpha.3,cordis ~4.2.0-alpha.2 / schemastery ^3.20.0-alpha.2;alpha.2→alpha.3 的 1150 个提交逐项核对本插件消费的全部运行时面——chat 视图的 target 键 `chat`、`turn-error`/`assistant-step` 节点及其 `seq`/`message`/`blocks`、`conversation` retain facet、`pendingInteraction.kind`、`settings.section` 槽位与注册项、`byId[].displayTitle`、注入的服务名——均无变化,源码零改动;`ui-slots`/`ui-primitives`/`ui-dockkit` 从静态 seed 移到各自 `immediately: true` 的 Client 行注册,外部依赖照旧解析,与官方一方包一致地不写进 `dsh.client.inject`',
      '- **`engines.dsh` 允许 0.2.3 的预发布版**: 上一版声明的 `^0.2.3` 即便按 `includePrerelease` 判断也不接受任何 `0.2.3-alpha.x`,而 dsh 0.2.3 还没有稳定版——用 alpha 的用户会被兼容性检查挡下,现在改成 `^0.2.3-alpha.1`',
      '- **清理无人引用的代码(#20)**: 删掉没有任何调用点的 `isNotificationType`、三条没人按此路径导入的 `export type` 再导出、七个只在自己模块内使用的 `export`(含 `isDesktopShell`)、`TypeRow` 那个永远读不到的 `kind` prop(全项目唯一的 `TS6133`)与一处被后续提交压在下面的 JSDoc;`SoundMenu` 折叠进它所复制的 `SelectMenu`(只差一个 aria-label),`writeCustomSound` 改为复用 `withCustomSound`;`schema.ts` 头部说持久化形状「不会存 `custom`」与上传时 `persistType(kind, { sound: "custom" })` 的实际行为相反,已改正;`build` 现在先 `clean`——声明是增量生成的,发布包里因此一直带着一个已删除模块的 `lib/types/client/icons.d.ts`;另外停止跟踪 yarn 每次安装都会重写的 `.yarn/install-state.gz`,并删掉 pnpm 时代残留的 `pnpm-workspace.yaml` 与已完成使命的 `scripts/backfill-releases.ts`(其表内版本如今都已有 GitHub Release)',
    ],
  },
  '0.2.9': {
    features: [],
    fixes: [
      '- **适配 dsh 0.2.3：客户端半区重新激活(#13,贡献者 @liam-hyl)**: 0.2.3 把会话状态表从 `uiSession` 拆成独立服务 `uiSession.sessionStatus`(由 `@deepseek-ai/dsh-client-ui-session-status` 提供),而插件仍只声明 `uiSession`,读该属性时抛 `cannot get property "uiSession.sessionStatus" without inject`,整个客户端半区挂载失败——设置里没有「通知」分区,页面提示「本页面的插件未能完成同步」;现在 `inject` 显式声明该服务,状态表的类型(`SessionStatusSnapshot`)与类型合并也改从新包导入。Cordis 会等待注入的服务出现,因此最低支持版本上调到 dsh 0.2.3(README 已写明)',
      '- **完成/失败判定在 0.2.3 的 `conversation` facet 下继续可见**: 0.2.3 让会话对话装配只在有引用持有 `conversation` retain facet 时才跟随事件窗口(最后一个持有者释放后立即丢弃折叠并发布空结果),而本插件此前用 `sessions.using(id, { source })` 打开未打开的会话却没请求该 facet,chat 快照恒为空——#9 修好的「标题取最后一条用户消息」与失败判定都会退化。现在改为在持有 `facets: { conversation: true }` 期间完成读取(新端口 `detailWithin`),释放后再读不会发生;读取失败仍回落到无对话快照的判定',
      '- **依赖升级至 0.2.3-alpha.2**: @deepseek-ai/dsh-* 升到 ^0.2.3-alpha.2,cordis ~4.2.0-alpha.1 / schemastery ^3.20.0-alpha.1,并在包的 `dsh.client.inject` 里登记 `@deepseek-ai/dsh-client-ui-session-status`(与官方 ui-workspace / ui-conversation 的声明方式一致);rc.5→0.2.3-alpha.2 的消费面逐项核对:会话状态表迁出、`pendingInteractions` 移到 `uiSession` 自身、sessions 的 retain 增加 facet 维度、ui-conversation 的 `apply` 改收 `SyncedConfig`、settings 分区的 `close` 成为 owner props——本插件只读取 `uiSession.sessionStatus` 的 `pendingInteraction`/`running` 边沿与 `sessions.list` / `uiConversation` 的既有面,其余不受影响;typecheck/143 specs/build 全绿',
    ],
  },
  '0.2.8': {
    features: [],
    fixes: [
      '- **音量滑块对自定义音频生效(#11,贡献者 @weissfl)**: 自定义音频经 `MediaElementSource` 接入共享增益链后,`master.gain` 只在内置音效 `play()` 时更新,导致自定义音效始终以上一次内置播放遗留的增益发声(首次播放即 100%);现在 `playCustom` 在接入后立即把 clamp 后的当前音量写入共享 gain,滑块对自定义文件与内置音效一致缩放;新增两条回归测试(写共享 gain、覆盖上一次 `play()` 留下的旧值)',
      '- **依赖升级至 0.2.2-rc.1**: @deepseek-ai/dsh-* 升到 ^0.2.2-rc.1,cordis ^4.1.0 / schemastery ^3.19.0;rc.2→rc.1 消费面逐项核对后无需改动——`SessionListEntry.projectionValues` 收窄为 `SessionProjectionSummaryValues`(仅会话行摘要投影,插件不读该字段),`projectionsBySession` 改为 `SessionProjectionViewValues`(仅剥掉 summary 标记,值与键集不变)且仍由全会话广播的 control frame + 逐会话投影读填充,`inbox`/`goal` 投影未标记 `summary: false`,未打开会话的完成判定信号依旧可达;`ChatNode` 的 `kind: "user"` / `source`、`sessionStatus.pendingInteraction`、`uiWorkspace.openSession`、`ConfigFormSnapshot` 与五个 OutlineRegular 图标全部保持;typecheck/143 specs/build 全绿',
    ],
  },
  '0.2.7': {
    features: [],
    fixes: [
      '- **依赖升级至 0.2.1-rc.2**: @deepseek-ai/dsh-* 依赖升到 ^0.2.1-rc.2,cordis/schemastery 对齐转为正式版的 peer(^4.0.5 / ^3.18.5);alpha.2→rc.2 的 990 个提交逐项核对后改了 3 处——① `ConfigFormSnapshot.mode`(memory 模式概念)被移除,本地偏好作用域的快照不再带该字段;② 平台模块表新增 `zod` 与 `@tanstack/react-virtual`,tsdown 的外置模块表同步补齐(连同此前遗漏的 `dsh-client-ui-dockkit`);③ 其余插件消费面全部保持:五个 Regular 图标、`turn-error.seq/message`、`ChatSnapshot.nodes` 与 `chat` target、`activate("chat")`/target 读取语义、`SessionStatus.pendingInteraction`/`sessionStatus`、sessions 的 retain/using 契约、`uiWorkspace.openSession(target)`;桌面端差异(仅更新通道 manifest)不涉及通知权限、preload 与 `dshDesktop` 桥;typecheck/141 specs/build 全绿',
      '- **完成通知不再在会话自续跑时误响(#9,贡献者 @j62268781-alt)**: 空闲边沿不再直接判定完成——宿主仍持有会自动开启下一轮的工作时(排队中的后续输入、`active` 且未到轮次上限的 goal)不触发「完成」,由续跑自身结束后的边沿通知;失败仍然立即通知。信号读自会话列表快照的 `inbox` / `goal` projection,用户从未打开过的会话同样覆盖;不延长 settle 窗口,也不暂存通知',
      '- **完成/失败通知标题取本轮最后一条用户消息(#9)**: 会话标题由首条消息生成后不再变化,长会话的「已完成」会一直报第一句;现在改取本轮最后一条真人用户消息(`source.kind === "user"`,与会话标题的判定口径一致),折叠空白并截断到 60 字符,没有用户消息时回落到会话标题',
    ],
  },
  '0.2.6': {
    features: [
      '- **当前会话提醒时机三档(#8,贡献者 @RushMove)**: 原来的「当前会话也提醒」布尔开关升级为三档选择器——「仅后台或最小化」(默认)、「切到其他应用时」、「始终提醒」;新增基于 `document.hasFocus()` 的失焦检测,解决分屏/多屏场景下窗口仍然可见、但你已经切到别的应用时当前会话完全不提醒的问题;旧偏好自动迁移(`notifyCurrent: true` → 「始终提醒」),中英文文案与 README 防打扰对照表同步更新',
    ],
    fixes: [],
  },
  '0.2.5': {
    features: [],
    fixes: [
      '- **依赖升级至 0.2.1-alpha.2**: @deepseek-ai/dsh-* 依赖升到 ^0.2.1-alpha.2(peer 仍为 cordis ~4.0.5-alpha.1 / schemastery ~3.18.5-alpha.1);alpha.1→alpha.2 的 669 个提交逐项核对后无需改代码——插件消费的结构化面全部保持:五个 Regular 图标、`turn-error.seq/message`、`ChatSnapshot.nodes`(新增的 `ChatNodeStore.bottomSource` 是增量)、`chat` target 与 `AssistantChatData.blocks`、`activate("chat")`/target 读取语义、`ConfigForm` 契约、`SessionStatus.pendingInteraction`、`SessionSnapshot.lastAgentError`、平台模块表;ui-workspace 的改动是 `forkSession` 选项/文档与内部重构(`openSession(target)` 签名未变),sessions 契约新增 `fork` 的 `allowMigration`(与本插件无关),桌面端通知链路(权限默认放行、`dshDesktop` 桥)无变化;typecheck/128 specs/build 全绿',
    ],
  },
  '0.2.4': {
    features: [],
    fixes: [
      '- **移除 invariant 伴生模块**: dsh 0.2.1-alpha.1 通过 "refactor: remove runtime invariant plugins" 删除了 `@deepseek-ai/dsh-invariants` 与整套运行时 invariant 插件机制(loader/app-boot 不再有 invariant 相关查找、该包也未随本版发布)——本包随之删除 `src/invariant.ts`、`./invariant` 导出与 `lib/invariant.js` 产物(现在只构建 `lib/index.js` + `lib/client.js`),并移除该 devDependency;宿主半区本就惰性、无任何 invariant 依赖',
      '- **依赖升级至 0.2.1-alpha.1**: @deepseek-ai/dsh-* 依赖升到 ^0.2.1-alpha.1,cordis/schemastery 对齐新 peer(^4.0.5-alpha.1 / ^3.18.5-alpha.1);rc.2→0.2.1-alpha.1 的 266 个提交逐项核对:插件消费的所有结构化面均保持——五个 Regular 图标、`turn-error.seq/message`、`ChatSnapshot.nodes`、`chat` target 与 `AssistantChatData.blocks`(text block)、`activate("chat")`/target 读取语义、平台模块表(web/src/platform.ts 无改动)、settings 的 ConfigForm 契约;ui-conversation 的改动是工具节点增量字段(ToolResultNode 新增 `name`/`args`)、client-modules 的改动是 HMR 样式归属,桌面端通知链路(preload `dshDesktop` 桥、权限默认放行)也无变化',
    ],
  },
  '0.2.3': {
    features: [
      '- **点击通知跳转到对应会话(#7)**: 通知点击时除聚焦页面外,还会打开该事件所属会话的对话——桌面端关窗隐藏后,点击通知会恢复窗口并直接进入那个会话;v0.2.2 引入该能力,本版修复了它在实际 GUI(尤其桌面端)中未生效的问题(见下)',
    ],
    fixes: [
      '- **点击跳转修复(#7 后续)**: 上一版的可选注入在实际 GUI 里可能未生效——改为与官方 ui-chat 一致的**硬注入 `uiWorkspace`**,打开失败时打印告警;同时把通知对象保持**强引用**(Chromium/Electron 下点击回调可能因 JS 包装对象被回收而丢失),点击回调抛错也不影响关闭通知卡片',
      '- **通知正文缺少助手回复修复**: 0.1.7+ 起读取 chat target 不会激活视图,未选中的会话拿不到对话节点;现在读取前显式 `activate("chat")`,并在结算前按需用 `sessions.using()` 打开该会话历史——从未打开过的会话也能拿到最终回复文本(桌面端隐藏窗口、只提醒「完成」的场景同样生效);该加载仅在有提醒可能时执行,失败不影响完成/失败分类',
    ],
  },
}
