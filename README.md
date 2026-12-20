# 校食坛记 · 校园食堂交流与评价微信小程序

> 软件工程课程小组项目 · `v1.0.0`
> 面向本校师生的食堂交流与评价社区：公开论坛、52 个真实食堂窗口与实拍菜单、学生/管理员身份认证、举报治理闭环、云优先 + 本地离线兜底。

---

## 一、核心功能与页面清单（14 个页面）

| 模块 | 页面 | 路径 | 说明 |
|---|---|---|---|
| 论坛社区 | 论坛首页 | `pages/forum` | 搜索、标签筛选、分页加载、点赞、匿名/私密标识、未读铃铛 |
| 论坛社区 | 发布帖子 | `pages/post-create` | 标题/正文/多图/标签、匿名发布、仅自己可见、关闭评论、离线队列 |
| 论坛社区 | 帖子详情 | `pages/post-detail` | 评论与楼中楼回复、评论点赞/删除、拉黑、举报 |
| 食堂窗口 | 窗口列表 | `pages/window` | 一食堂（23 个）/ 二食堂（29 个）共 **52 个真实窗口** + 分类筛选 |
| 食堂窗口 | 窗口详情 | `pages/window-detail` | 实拍店招与菜单、1–5 星事务幂等评分、窗口评价流 |
| 消息通知 | 消息中心 | `pages/message` | 点赞、评论/回复、系统治理通知、逐条/一键已读 |
| 个人中心 | 我的 | `pages/profile` | 成长等级（发帖×3 + 获赞×1）、资料编辑、认证状态、数据模式指示 |
| 个人中心 | 我的发布 | `pages/my-posts` | 个人历史帖子管理与删除 |
| 个人中心 | 身份认证 | `pages/auth` | 学生认证 + 管理员邀请码认证 |
| 个人中心 | 黑名单 | `pages/blacklist` | 服务端同步拉黑过滤（含匿名帖按 `postId` 拉黑）与移出恢复 |
| 社区治理 | 举报提交 | `pages/report` | 举报帖子/评论原因、说明与证据截图 |
| 社区治理 | 我的举报 | `pages/my-reports` | 举报处理进度追踪 |
| 社区治理 | 举报管理后台 | `pages/admin-reports` | 管理员审核举报、删违规内容并双端通知、一次性邀请码与名单管理 |
| 信息规范 | 规范与关于 | `pages/info` | 谈论规范、隐私协议、关于我们 |

---

## 二、技术架构亮点

### 1. 云优先 + 本地兜底 + 离线补发（`utils/api.js`）
- 启动时探测云函数 `api` 连通性：云端可用则走微信云开发；无网/云端异常时自动降级到本地 `Storage` 完整闭环。
- 监听 `wx.onNetworkStatusChange`：离线期间发帖自动入队，网络恢复后自动重连云端并补发上云。

### 2. 模块化聚合云函数（`cloudfunctions/api/`）
保持单一聚合云函数入口（一次部署全通），内部按业务领域拆分为清晰模块：

```text
cloudfunctions/api/
├── index.js                # 统一 action 路由与环境配置入口
├── config.json             # 声明微信 openapi（security.msgSecCheck）权限
├── lib/
│   ├── context.js          # 共享数据层、权限校验、用户并发去重、站内通知
│   └── security.js         # 敏感词过滤 + 微信 msgSecCheck + 滑动窗口频控
└── handlers/
    ├── user.js             # ping / login / updateProfile / blacklist / verifyStudent
    ├── post.js             # listPosts / listMyPosts / getPost / createPost / deletePost / toggleLike / signImages
    ├── comment.js          # listComments / addComment / deleteComment / likeComment
    ├── window.js           # listWindows / getWindow / rateWindow
    ├── message.js          # listMessages / markMessagesRead / markMessageRead
    └── admin.js            # createReport / verifyAdmin / inviteCodes / admins / recalcLevels / reports
```

### 3. 内容安全与安全边界
- **内容安全**：发帖与评论前置本地违禁词过滤（抗空白/标点混淆）+ 微信云调用 `security.msgSecCheck` 检测。
- **发布频控与防重**：基于滑动窗口限制高频刷屏与短时重复内容（默认 60 秒内发帖 ≤ 3、评论 ≤ 5，可通过环境变量 `POST_RATE_LIMIT` / `COMMENT_RATE_LIMIT` 调整，超限返回 `429`，60 秒内重复内容返回 `400`）。
- **权限与隐私隔离**：私密帖全链路隔离（列表、详情、评论、点赞、举报、图片签名）、匿名帖对非作者严格脱敏、管理员接口服务端鉴权。

---

## 三、快速运行与云端部署

### 本地预览（免配置）
1. 微信开发者工具 → 导入项目 → 选择 `canteen-mini` 目录；
2. 点击「编译」，即使未配置云环境也会自动进入本地演示模式。

### 接入微信云开发
1. 开通云开发并在 `app.js` 填入 `envId`；
2. 创建集合：`posts`、`comments`、`likes`、`windows`、`messages`、`reports`、`users`、`admins`、`invite_codes`；
3. 为云函数 `api` 配置环境变量：
   - `ADMIN_INVITE_CODE`：管理员初始化/恢复邀请码
   - `BOOTSTRAP_OPENID`：首位管理员微信 `openid`
   - （可选）`POST_RATE_LIMIT`、`COMMENT_RATE_LIMIT`
4. 右键 `cloudfunctions/api` → **上传并部署：云端安装依赖**。

---

## 四、自动化测试与 CI

项目内置 3 套零依赖 Node.js 自动化校验脚本（位于 `tests/`），并已配置 GitHub Actions（`.github/workflows/ci.yml`）在每次 push / PR 时自动运行：

```bash
# 运行全部检查（静态审计 + 27 项单测/集成测试 + 5 项安全与频控专项测试）
npm test

# 分项运行
npm run audit            # 主包 2MB 体积红线、全量 JS 语法、WXML 绑定、52 窗口资源一致性
npm run test:acceptance  # 本地数据层单元测试（13 项）+ 云函数多角色安全集成测试（14 项）
npm run test:security    # 内容安全过滤、msgSecCheck 拦截/降级与 429 频控测试（5 项）
```
