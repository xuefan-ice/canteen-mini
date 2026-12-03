# 校食坛记 · 校园食堂交流与评价小程序

> 软件工程课程作业 · 第二周版本（v0.2.0）
> 产品形态参考「校园集市」：本校专属社区 + 公开论坛 + 真实身份认证 + 分类信息 + 举报治理。

---

## 一、这一版做了什么

原型图上的 7 个页面，现在全部可交互：

| 原型编号 | 页面 | 路径 | 状态 |
|---|---|---|---|
| ① | 论坛列表（搜索 / 标签 / 点赞） | `pages/forum` | ✅ 重做 |
| ② | 窗口页（一/二食堂切换 + 左侧分类） | `pages/window` | ✅ 重做 |
| ③ | 我的（等级 + 统计 + 设置） | `pages/profile` | ✅ 重做 |
| ④ | 消息通知（赞 / 评论 双 tab） | `pages/message` | ✅ 新增 |
| ⑤ | 帖子详情（点赞 / 评论 / 回复） | `pages/post-detail` | ✅ 重做 |
| ⑥ | 发帖（标题 / 正文 / 图片 / 标签 / 开关） | `pages/post-create` | ✅ 新增 |
| ⑦ | 举报（原因 / 描述 / 截图） | `pages/report` | ✅ 新增 |
| — | 窗口详情（菜单 / 我有话说 / 评价流） | `pages/window-detail` | ✅ 新增 |
| — | 学生身份认证 | `pages/auth` | ✅ 新增 |
| — | 黑名单管理 | `pages/blacklist` | ✅ 新增 |
| — | 谈论规范 / 隐私协议 / 关于我们 | `pages/info` | ✅ 新增 |

对照方案里的 MVP 清单（3.1 第一阶段），除「微信登录换成默认昵称」外已经全部闭环：
登录 → 看窗口 → 看菜单 → 发帖（图文 + 标签）→ 列表 → 详情 → 评论 → 回复 → 点赞 → 消息通知。

---

## 二、怎么跑起来

1. 微信开发者工具 → 导入项目 → 选择本文件夹（`canteen-mini`）；
2. AppID 用你自己的（`project.config.json` 里现在是 `wx5b3870e5cb108906`）；
3. 直接点「编译」。

**不需要任何额外配置就能看到完整数据。** 原因见下一节。

---

## 三、数据模式：云优先 + 本地兜底（重点，答辩可以讲）

`utils/api.js` 里做了一套统一数据层：

```
页面（只调 api.xxx()）
        ↓
   utils/api.js
   ├── 云开发可用 → 调云函数 api（action 分发）
   └── 云开发不可用 / 集合为空 / 网络失败 → 自动降级到本地 Storage
```

启动时会先发一次 `ping` + `listPosts` 探测：
- 云端通了、集合里也有数据 → 走云端（`我的`页面底部会显示「云开发已连接」）；
- 任何一步失败 → **整体**切到本地，本次运行不再重试，避免每个页面都卡几秒超时。

本地模式不是"假数据展示"，发帖、评论、点赞、拉黑、举报都能真的写进 Storage，
关掉小程序再打开数据还在。所以**答辩现场断网也能完整演示**。

演示前想恢复到初始状态：`我的 → 重置演示数据`。

---

## 四、目录结构

```
canteen-mini/
├── app.js                  # 启动：灌种子数据 → 初始化云开发 → 探测数据链路
├── app.json                # 11 个页面 + 3 个 tab
├── app.wxss                # 设计系统：颜色变量 / 卡片 / 标签 / 按钮 / 骨架屏
├── utils/
│   ├── api.js              # 统一数据访问层（云 + 本地降级）
│   ├── store.js            # 本地 Storage 持久化
│   ├── mock.js             # 种子数据：14 个窗口 / 8 篇帖子 / 18 条评论 / 5 条消息
│   └── util.js             # 相对时间、等级计算、头像色、帖子装饰
├── pages/                  # 11 个页面（见上表）
├── cloudfunctions/
│   ├── api/                # ⭐ 聚合云函数（本次新增，一个入口走全部接口）
│   ├── login/              # 第一周写的，已被 api 的 login 取代
│   ├── getPostList/        # 同上
│   └── seedPosts/          # 同上
└── images/                 # tabBar 图标
```

数据模型（云开发集合同名）：

| 集合 | 关键字段 |
|---|---|
| `posts` | title / content / tags / images / author / anonymous / isPrivate / commentsClosed / likeCount / commentCount / createdAt |
| `comments` | postId 或 windowId / content / author / replyTo / likeCount / createdAt |
| `likes` | openid + postId（一人一赞，防重复） |
| `windows` | canteen / category / name / emoji / desc / phone / rating / avgPrice / menu[] / commentCount |
| `messages` | type(like\|comment) / from / toOpenid / postId / read |
| `reports` | targetType / targetId / reason / desc / images / status |
| `users` | openid / nickName / level / verified / postCount |

---

## 五、接入云开发（进阶，可选）

不接也能答辩。想让「云开发已连接」亮起来，按下面做：

1. 开发者工具左上角「云开发」→ 开通 → 新建环境，复制环境 ID；
2. 把环境 ID 填到 `app.js` 的 `envId`；
3. 数据库里建集合：`posts`、`comments`、`likes`、`windows`、`messages`、`reports`、`users`；
   - `posts`、`comments`、`likes`、`messages` 通过云函数访问。集合权限设为「仅管理员可读写」，由云函数检查帖子与消息的可见范围。
4. 右键 `cloudfunctions/api` → **上传并部署：云端安装依赖**；
5. 在 `posts` 集合里手动插 **至少 1 条** 记录（否则探测判定为空，会回落本地）。
   最小字段：`title`、`content`、`author`（对象：`{openid, nickName, level, verified}`）、`createdAt`（数字，如 `Date.now()`）；
6. 重新编译，`我的`页底部应显示「云开发已连接」。

> 一个坑：云函数用的是 `createdAt` **数字时间戳**（`Date.now()`），不是 Date 对象。
> 两种都存会让排序错乱，统一用数字。

`cloudfunctions/api/index.js` 支持这些 action：
`ping` `login` `listPosts` `getPost` `createPost` `toggleLike`
`listComments` `addComment` `listWindows` `getWindow`
`listMessages` `markMessagesRead` `createReport`

---

## 六、下周汇报演示脚本（约 5 分钟）

1. **开场 30s**：一台手机/模拟器打开小程序，先展示论坛列表——有搜索、有标签、有图文卡片。
2. **窗口 60s**：切到「窗口」→ 一食堂/二食堂切换 → 左栏点「面食」筛选 → 进「兰州拉面」详情 → 看菜单、点电话、在「我有话说」发一条评价。
   *讲：这是把原型第②屏做完整了，窗口从静态列表变成可评价的实体。*
3. **发帖 90s**：回论坛 → 右下角 ＋ → 写标题正文 → 选标签 → 打开「匿名发布」→ 发布 → 列表立刻出现，作者显示「匿名同学」。
   *讲：匿名是校园集市这类产品的标配，后台仍保留 openid 便于追责。*
4. **互动 60s**：进帖子详情 → 点赞（数字跳动）→ 发评论 → 回复别人 → 返回列表看评论数同步。
5. **消息 30s**：点论坛右上角铃铛 → 赞 / 评论两个 tab。
6. **个人中心 60s**：等级进度条随发帖数增长 → 学生认证（填学号邮箱）→ 帖子出现「已认证」→ 黑名单 → 举报流程。
7. **收尾 30s**：抛出技术亮点——「云优先 + 本地兜底」的数据层，断网也能演示；云函数用 action 分发，一次部署全通。

> 演示前务必点一次「我的 → 重置演示数据」，保证评论数、点赞数、等级都是干净起点。

---

## 七、组员分工建议（可直接写进汇报）

| 角色 | 负责内容 |
|---|---|
| A（论坛） | `pages/forum`、`pages/post-create`、点赞/标签/搜索逻辑 |
| B（窗口） | `pages/window`、`pages/window-detail`、窗口与菜单数据结构 |
| C（社区治理 + 我的） | `pages/profile`、`pages/auth`、`pages/blacklist`、`pages/report`、`pages/message` |
| D（组长） | `utils/*` 数据层、`cloudfunctions/api`、联调、演示脚本 |

---

## 八、已知限制 / 下一步

- **未接真实微信登录**：现在用本地默认昵称「我」，可以改昵称换头像；云模式下 `login` action 已能拿到 openid，下一步接 `wx.getUserProfile` / 头像昵称填写能力。
- **消息是种子数据**：点赞评论产生的通知还没写回 `messages`（需要云函数里加一步），本地模式下是静态列表。
- **帖子图片**：种子数据用「渐变色块 + emoji」代替照片，保证永远不会出现加载失败的裂图；用户自己发的图会真实显示。
- **身份认证是前端格式校验**：真实项目需要后端对接学籍库。
- **管理后台**：目前用云开发控制台手动看 `reports` 集合，方案第四阶段再做页面。

---

## 九、上一版留下的云函数

`cloudfunctions/login`、`getPostList`、`seedPosts` 是第一周汇报时写的，功能和 `api` 有重叠。
留着是为了对照汇报进度，确认 `api` 部署成功后可以删掉，减少混淆。
