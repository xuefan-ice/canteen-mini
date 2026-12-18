/**
 * 聚合云函数 api（统一路由入口）
 *
 * 按业务领域拆分为独立模块，仍保留单云函数入口，兼顾「一次部署全通」与代码可维护性：
 *   - lib/context.js       共享数据工具、权限校验、用户去重与通知写入
 *   - lib/security.js      文本内容安全（敏感词 + msgSecCheck）与发布频控
 *   - handlers/user.js     登录、资料、学生认证、黑名单
 *   - handlers/post.js     帖子增删查、点赞、图片签名
 *   - handlers/comment.js  帖子评论与窗口评价
 *   - handlers/window.js   食堂窗口查询与星级评分
 *   - handlers/message.js  站内通知
 *   - handlers/admin.js    举报治理、管理员认证与邀请码
 */

const cloud = require('wx-server-sdk');
const { createContext } = require('./lib/context');
const { parsePositiveInt } = require('./lib/security');

const createUserHandlers = require('./handlers/user');
const createPostHandlers = require('./handlers/post');
const createCommentHandlers = require('./handlers/comment');
const createWindowHandlers = require('./handlers/window');
const createMessageHandlers = require('./handlers/message');
const createAdminHandlers = require('./handlers/admin');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

const config = {
  ADMIN_INVITE_CODE: (process.env.ADMIN_INVITE_CODE || '').trim(),
  BOOTSTRAP_OPENID: (process.env.BOOTSTRAP_OPENID || '').trim(),
  postRateLimit: parsePositiveInt(process.env.POST_RATE_LIMIT, 5),
  commentRateLimit: parsePositiveInt(process.env.COMMENT_RATE_LIMIT, 15)
};

const ctx = createContext({ cloud, db, config });

const handlers = Object.assign(
  {},
  createUserHandlers(ctx),
  createPostHandlers(ctx),
  createCommentHandlers(ctx),
  createWindowHandlers(ctx),
  createMessageHandlers(ctx),
  createAdminHandlers(ctx)
);

exports.main = async (event) => {
  const action = event && event.action;
  const handler = handlers[action];

  if (!handler) {
    return { code: 404, message: '未知 action：' + action };
  }

  try {
    return await handler(event);
  } catch (err) {
    console.error('[api] ' + action + ' 出错：', err);
    return {
      code: -1,
      message: (err && err.message) || '服务端异常'
    };
  }
};
