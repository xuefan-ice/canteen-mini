/**
 * 聚合云函数 api
 *
 * 为什么把所有接口塞进一个云函数？
 *   - 小程序云函数每部署一个都要单独「上传并部署」，8 个接口要点 8 次，容易漏；
 *   - 一个入口用 action 分发，部署一次全通，改动也只需重传一个；
 *   - 部署完成后，前端 utils/api.js 会自动从本地演示数据切到云端，页面代码一行都不用改。
 *
 * 部署步骤见根目录 README.md「接入云开发」一节。
 */

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

/* ---------------- 小工具 ---------------- */

const ok = (data) => ({ code: 0, data: data === undefined ? null : data });
const fail = (message) => ({ code: -1, message: message });

/** 统一加相对时间字段，前端直接显示 */
function withTime(list) {
  const now = Date.now();
  return (list || []).map((item) => {
    const ts = item.createdAt || now;
    const diff = now - ts;
    let text = '';
    if (diff < 60000) text = '刚刚';
    else if (diff < 3600000) text = Math.floor(diff / 60000) + '分钟前';
    else if (diff < 86400000) text = Math.floor(diff / 3600000) + '小时前';
    else if (diff < 604800000) text = Math.floor(diff / 86400000) + '天前';
    else {
      const d = new Date(ts);
      text = d.getMonth() + 1 + '月' + d.getDate() + '日';
    }
    return Object.assign({}, item, { timeText: text });
  });
}

async function ensureUser(openid) {
  const res = await db.collection('users').where({ openid: openid }).limit(1).get();
  if (res.data.length) return res.data[0];
  const user = {
    openid: openid,
    nickName: '同学' + openid.slice(-4),
    avatarUrl: '',
    level: 1,
    verified: false,
    postCount: 0,
    likeCount: 0,
    createdAt: Date.now()
  };
  const add = await db.collection('users').add({ data: user });
  return Object.assign({ _id: add._id }, user);
}

/* ---------------- 各 action 实现 ---------------- */

const handlers = {
  /** 连通性探测：前端启动时先打这个 */
  async ping() {
    return ok({ pong: true, ts: Date.now() });
  },

  async login() {
    const { OPENID } = cloud.getWXContext();
    const user = await ensureUser(OPENID);
    return ok({
      openid: OPENID,
      user: {
        nickName: user.nickName,
        avatarUrl: user.avatarUrl,
        level: user.level,
        verified: user.verified
      }
    });
  },

  /** 帖子列表：支持关键词、标签、分页 */
  async listPosts(event) {
    const page = Math.max(1, event.page || 1);
    const pageSize = Math.min(20, event.pageSize || 8);
    const { OPENID } = cloud.getWXContext();

    const where = {};
    if (event.tag) where.tags = _.all([event.tag]);

    let query = db.collection('posts').where(where);

    if (event.keyword) {
      const reg = db.RegExp({ regexp: String(event.keyword), options: 'i' });
      query = db
        .collection('posts')
        .where(
          _.and([
            where,
            _.or([{ title: reg }, { content: reg }])
          ])
        );
    }

    const res = await query
      .orderBy('createdAt', 'desc')
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .get();

    // 过滤掉别人的私密帖
    const list = res.data.filter((p) => {
      if (!p.isPrivate) return true;
      return p.author && p.author.openid === OPENID;
    });

    // 标记当前用户是否点过赞
    const ids = list.map((p) => p._id);
    let likedIds = [];
    if (ids.length) {
      const likes = await db
        .collection('likes')
        .where({ openid: OPENID, postId: _.in(ids) })
        .get();
      likedIds = likes.data.map((l) => l.postId);
    }

    return ok(
      list.map((p) =>
        Object.assign({}, p, { liked: likedIds.indexOf(p._id) >= 0 })
      )
    );
  },

  async getPost(event) {
    const { OPENID } = cloud.getWXContext();
    const res = await db.collection('posts').doc(event.id).get();
    const post = res.data;
    const liked = await db
      .collection('likes')
      .where({ openid: OPENID, postId: event.id })
      .count();
    return ok(Object.assign({}, post, { liked: liked.total > 0 }));
  },

  async createPost(event) {
    const { OPENID } = cloud.getWXContext();
    const user = await ensureUser(OPENID);

    if (!event.title || !event.content) return fail('标题和正文不能为空');

    const post = {
      title: String(event.title).slice(0, 40),
      content: String(event.content).slice(0, 800),
      tags: event.tags || [],
      images: event.images || [],
      author: {
        openid: OPENID,
        nickName: event.anonymous ? '匿名同学' : user.nickName,
        avatarUrl: event.anonymous ? '' : user.avatarUrl,
        level: user.level,
        verified: !!user.verified
      },
      anonymous: !!event.anonymous,
      isPrivate: !!event.isPrivate,
      commentsClosed: !!event.commentsClosed,
      likeCount: 0,
      commentCount: 0,
      createdAt: Date.now()
    };

    const add = await db.collection('posts').add({ data: post });

    await db
      .collection('users')
      .doc(user._id)
      .update({ data: { postCount: _.inc(1), level: Math.min(6, (user.postCount || 0) + 1) } });

    return ok(Object.assign({ _id: add._id }, post));
  },

  /** 点赞 / 取消点赞，用 likes 集合保证一人一赞 */
  async toggleLike(event) {
    const { OPENID } = cloud.getWXContext();
    const postId = event.id;

    const exist = await db
      .collection('likes')
      .where({ openid: OPENID, postId: postId })
      .limit(1)
      .get();

    if (exist.data.length) {
      await db.collection('likes').doc(exist.data[0]._id).remove();
      await db.collection('posts').doc(postId).update({ data: { likeCount: _.inc(-1) } });
      const after = await db.collection('posts').doc(postId).get();
      return ok({ liked: false, likeCount: Math.max(0, after.data.likeCount || 0) });
    }

    await db.collection('likes').add({ data: { openid: OPENID, postId: postId, createdAt: Date.now() } });
    await db.collection('posts').doc(postId).update({ data: { likeCount: _.inc(1) } });
    const after = await db.collection('posts').doc(postId).get();
    return ok({ liked: true, likeCount: after.data.likeCount || 0 });
  },

  /** 评论：传 postId 或 windowId，二选一 */
  async listComments(event) {
    const where = event.postId ? { postId: event.postId } : { windowId: event.windowId };
    const res = await db.collection('comments').where(where).orderBy('createdAt', 'desc').limit(100).get();
    return ok(withTime(res.data));
  },

  async addComment(event) {
    const { OPENID } = cloud.getWXContext();
    const user = await ensureUser(OPENID);

    if (!event.content) return fail('评论内容不能为空');

    const comment = {
      postId: event.postId || '',
      windowId: event.windowId || '',
      content: String(event.content).slice(0, 300),
      author: {
        openid: OPENID,
        nickName: user.nickName,
        avatarUrl: user.avatarUrl,
        level: user.level,
        verified: !!user.verified
      },
      replyTo: event.replyTo || '',
      likeCount: 0,
      createdAt: Date.now()
    };

    const add = await db.collection('comments').add({ data: comment });

    if (event.postId) {
      await db.collection('posts').doc(event.postId).update({ data: { commentCount: _.inc(1) } });
    }
    if (event.windowId) {
      await db.collection('windows').doc(event.windowId).update({ data: { commentCount: _.inc(1) } });
    }

    return ok(Object.assign({ _id: add._id }, comment));
  },

  async listWindows(event) {
    const where = {};
    if (event.canteen && event.canteen !== '全部') where.canteen = event.canteen;
    if (event.category && event.category !== '全部') where.category = event.category;

    const res = await db.collection('windows').where(where).limit(100).get();
    return ok(res.data);
  },

  async getWindow(event) {
    const res = await db.collection('windows').doc(event.id).get();
    return ok(res.data);
  },

  async listMessages() {
    const { OPENID } = cloud.getWXContext();
    const res = await db
      .collection('messages')
      .where({ toOpenid: OPENID })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return ok(withTime(res.data));
  },

  async markMessagesRead() {
    const { OPENID } = cloud.getWXContext();
    await db
      .collection('messages')
      .where({ toOpenid: OPENID, read: false })
      .update({ data: { read: true } });
    const res = await db
      .collection('messages')
      .where({ toOpenid: OPENID })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return ok(withTime(res.data));
  },

  async createReport(event) {
    const { OPENID } = cloud.getWXContext();
    const report = {
      reporter: OPENID,
      targetType: event.targetType || 'post',
      targetId: event.targetId || '',
      targetTitle: event.targetTitle || '',
      reason: event.reason || '',
      desc: event.desc || '',
      images: event.images || [],
      status: 'pending',
      createdAt: Date.now()
    };
    const add = await db.collection('reports').add({ data: report });
    return ok(Object.assign({ _id: add._id }, report));
  }
};

/* ---------------- 入口 ---------------- */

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
