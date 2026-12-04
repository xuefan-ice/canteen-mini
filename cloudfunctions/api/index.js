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

const crypto = require('crypto');
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

// 管理员邀请码 —— 优先从云函数环境变量 ADMIN_INVITE_CODE 读取
const ADMIN_INVITE_CODE = process.env.ADMIN_INVITE_CODE || '20261118';

// 等级门槛：与 utils/util.js 的 LEVEL_STEPS 完全一致，改一处必须改两处
const LEVEL_STEPS = [0, 20, 50, 90, 140, 200, 280, 380, 500, 650];

/** 分数 = 发帖数 × 3 + 获赞数；等级按门槛表换算 */
function levelOf(postCount, likeCount) {
  const score = (postCount || 0) * 3 + (likeCount || 0);
  let lv = 1;
  for (let i = 0; i < LEVEL_STEPS.length; i++) {
    if (score >= LEVEL_STEPS[i]) lv = i + 1;
  }
  return Math.min(lv, LEVEL_STEPS.length);
}

/**
 * 初始管理员 openid（可选，防抢位用）
 *
 * 名单为空时，默认「第一个输对邀请码的人」自动成为管理员。
 * 万一 admins 集合被清空，别人知道码就能占位。
 * 把自己的 openid 填在这里，就只有你能在空名单状态下初始化。
 * 留空 = 不限制（保持原行为）。
 */
const BOOTSTRAP_OPENID = process.env.BOOTSTRAP_OPENID || '';

/**
 * 管理员名单存在 admins 集合里，一条一个人：{ openid, nickName, createdAt }
 *
 * 规则：
 *   名单为空时，第一个输对邀请码的人自动成为管理员（初始化用）
 *   名单非空时，只有名单里的人才能通过认证
 * 加人：控制台往 admins 加一条 openid；减人：删掉那条，对方立刻失去权限
 */
async function checkAdmin(openid) {
  try {
    const hit = await db.collection('admins').where({ openid: openid }).limit(1).get();
    return hit.data.length > 0;
  } catch (e) {
    // 集合还没建：退回看 users.role，避免整个功能不可用
    try {
      const u = await db.collection('users').where({ openid: openid }).limit(1).get();
      return !!(u.data[0] && u.data[0].role === 'admin');
    } catch (e2) {
      return false;
    }
  }
}

/** 名单里有没有人（用来判断是否还处于「未初始化」状态） */
async function adminListReady() {
  try {
    const all = await db.collection('admins').limit(1).get();
    return all.data.length > 0;
  } catch (e) {
    return false;
  }
}
const _ = db.command;

/* ---------------- 小工具 ---------------- */

const ok = (data) => ({ code: 0, data: data === undefined ? null : data });
const fail = (message, code = -1) => ({ code, message });
const postUnavailable = () => fail('该内容不可见', 403);

function canReadPost(post, openid) {
  return !!post && (!post.isPrivate || !!(openid && post.author && post.author.openid === openid));
}

/** 匿名帖返回给非作者本人时脱敏，严禁下发作者真实 openid 与认证标识 */
function sanitizePostForViewer(post, openid) {
  if (!post) return post;
  const mine = !!(openid && post.author && post.author.openid === openid);
  if (!post.anonymous || mine) return post;
  return Object.assign({}, post, {
    author: Object.assign({}, post.author, {
      openid: '',
      nickName: '匿名同学',
      avatarUrl: '',
      verified: false
    })
  });
}

async function findDocument(collection, id) {
  if (typeof id !== 'string' || !id) return null;
  const res = await db.collection(collection).where({ _id: id }).limit(1).get();
  return res.data[0] || null;
}

async function readTransactionDocument(ref) {
  const { data } = await ref.get();
  return Array.isArray(data) ? data[0] : data;
}

async function saveWindowComment(comment, submissionId) {
  const windowId = comment.windowId;
  const openid = comment.author.openid;
  const nonce = typeof submissionId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(submissionId)
    ? submissionId
    : crypto.randomBytes(16).toString('hex');
  const id = crypto.createHash('sha256')
    .update(JSON.stringify([openid, windowId, nonce]))
    .digest('hex')
    .slice(0, 32);

  try {
    return await db.runTransaction(async (transaction) => {
      const windowRef = transaction.collection('windows').doc(windowId);
      const win = await readTransactionDocument(windowRef);
      if (!win) throw new Error('窗口不存在');
      const windowCommentCount = (win.commentCount || 0) + 1;
      const row = Object.assign({ _id: id }, comment);
      await transaction.collection('comments').add({ data: row });
      await windowRef.update({ data: { commentCount: windowCommentCount } });
      return Object.assign({}, row, { windowCommentCount });
    });
  } catch (err) {
    // 上次提交成功但响应丢失时，重试沿用原评价与计数。
    let recovered;
    try {
      const [saved, win] = await Promise.all([
        db.collection('comments').doc(id).get(),
        db.collection('windows').doc(windowId).get()
      ]);
      const row = saved.data;
      if (row && row.windowId === windowId && row.author && row.author.openid === openid &&
          row.content === comment.content && win.data) {
        recovered = Object.assign({}, row, { windowCommentCount: win.data.commentCount || 0 });
      }
    } catch (readError) {
      // 读取失败时保留原提交错误。
    }
    if (recovered) return recovered;
    throw err;
  }
}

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

/** 由 openid 派生一个稳定、几乎不重复的 6 位数字昵称 */
function nickFromOpenid(openid) {
  const s = String(openid || 'anon');
  let h = 7;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) % 1000000;
  }
  return '用户' + String(100000 + (h % 900000));
}

function isDefaultNickName(name) {
  return !name || /^(用户\d{6}|同学[0-9A-Za-z]{4}|我)$/.test(String(name).trim());
}

function userDocScore(u) {
  let s = 0;
  if (!isDefaultNickName(u.nickName)) s += 100;
  if (u.verified) s += 50;
  if (u.role === 'admin') s += 30;
  if (u.avatarUrl) s += 20;
  s += (u.postCount || 0) * 3 + (u.likeCount || 0);
  return s;
}

function mergeBlacklist(baseList, extraDocs) {
  const blMap = {};
  const addItems = (items) => {
    (items || []).forEach((b) => {
      if (b && b.openid && !blMap[b.openid]) blMap[b.openid] = b;
    });
  };
  addItems(baseList);
  extraDocs.forEach((u) => addItems(u.blacklist));
  return Object.keys(blMap).map((k) => blMap[k]);
}

function pickPrimaryUser(docs, openid) {
  const list = (docs || []).filter(Boolean);
  if (!list.length) return null;
  if (list.length === 1) return { primary: list[0], extras: [], mergedPatch: null };

  const sorted = list.slice().sort((a, b) => {
    const diff = userDocScore(b) - userDocScore(a);
    return diff !== 0 ? diff : (a.createdAt || 0) - (b.createdAt || 0);
  });
  const primary = sorted[0];
  const extras = sorted.slice(1);

  const patch = {
    nickName: primary.nickName || nickFromOpenid(openid),
    avatarUrl: primary.avatarUrl || '',
    verified: !!primary.verified,
    role: primary.role || 'student',
    realName: primary.realName || '',
    studentId: primary.studentId || '',
    email: primary.email || '',
    postCount: primary.postCount || 0,
    likeCount: primary.likeCount || 0,
    blacklist: mergeBlacklist(primary.blacklist, extras),
    windowRatings: Object.assign({}, primary.windowRatings || {})
  };
  let verifiedAt = primary.verifiedAt || 0;

  extras.forEach((u) => {
    if (isDefaultNickName(patch.nickName) && !isDefaultNickName(u.nickName)) patch.nickName = u.nickName;
    if (!patch.avatarUrl && u.avatarUrl) patch.avatarUrl = u.avatarUrl;
    if (u.verified) patch.verified = true;
    if (u.role === 'admin') patch.role = 'admin';
    if (!patch.realName && u.realName) patch.realName = u.realName;
    if (!patch.studentId && u.studentId) patch.studentId = u.studentId;
    if (!patch.email && u.email) patch.email = u.email;
    if (!verifiedAt && u.verifiedAt) verifiedAt = u.verifiedAt;
    patch.postCount = Math.max(patch.postCount, u.postCount || 0);
    patch.likeCount = Math.max(patch.likeCount, u.likeCount || 0);
    Object.assign(patch.windowRatings, u.windowRatings || {});
  });

  patch.level = levelOf(patch.postCount, patch.likeCount);
  if (verifiedAt) patch.verifiedAt = verifiedAt;

  return {
    primary: Object.assign({}, primary, patch),
    extras: extras,
    mergedPatch: patch
  };
}

/**
 * 把列表里的作者信息替换成「当前最新」的昵称 / 头像 / 等级
 *
 * 帖子存的是发帖那一刻的快照，用户改了昵称头像，旧帖还挂着老的。
 * 这里按 openid 批量查一次 users，读的时候统一盖成最新的，不用改历史数据。
 * 若云端存在同一 openid 的并发重复文档，按 pickPrimaryUser 合并取值，
 * 防止旧默认昵称/未认证脏文档覆盖最新资料。
 * 匿名帖保持「匿名同学」，不能被还原成真名。
 */
async function fillLatestAuthors(list, fieldName) {
  const field = fieldName || 'author';
  const arr = (list || []).filter(Boolean);
  if (!arr.length) return list;

  const openids = [];
  arr.forEach((x) => {
    const a = x[field] || {};
    if (a.openid && openids.indexOf(a.openid) < 0) openids.push(a.openid);
  });
  if (!openids.length) return list;

  const map = {};
  try {
    const res = await db
      .collection('users')
      .where({ openid: _.in(openids) })
      .limit(100)
      .get();
    const grouped = {};
    (res.data || []).forEach((u) => {
      if (!u || !u.openid) return;
      if (!grouped[u.openid]) grouped[u.openid] = [];
      grouped[u.openid].push(u);
    });
    Object.keys(grouped).forEach((oid) => {
      const picked = pickPrimaryUser(grouped[oid], oid);
      if (picked && picked.primary) map[oid] = picked.primary;
    });
  } catch (e) {
    return list;
  }

  return arr.map((x) => {
    const a = x[field] || {};
    const u = map[a.openid];
    if (!u) return x;
    // 匿名发布的不还原
    if (a.nickName === '匿名同学' || x.anonymous) return x;

    const next = Object.assign({}, x);
    next[field] = Object.assign({}, a, {
      nickName: u.nickName || a.nickName,
      avatarUrl: u.avatarUrl || '',
      level: levelOf(u.postCount, u.likeCount),
      verified: !!u.verified
    });
    return next;
  });
}

/** 往管理员名单里加一个人（已存在就跳过） */
async function addToAdminList(openid, nickName, note) {
  try {
    const hit = await db.collection('admins').where({ openid: openid }).limit(1).get();
    if (hit.data.length) return false;
  } catch (e) {
    // 集合还不存在，先建
    try { await db.createCollection('admins'); } catch (e2) {}
  }

  await db.collection('admins').add({
    data: {
      openid: openid,
      nickName: nickName || '',
      note: note || '',
      createdAt: Date.now()
    }
  });
  return true;
}

/** 点赞 / 取消时同步作者的获赞数与等级 */
async function bumpAuthorLike(openid, delta) {
  if (!openid) return;
  try {
    const res = await db.collection('users').where({ openid: openid }).limit(20).get();
    if (!res.data.length) return;

    const picked = pickPrimaryUser(res.data, openid);
    const u = picked.primary;
    const next = Math.max(0, (u.likeCount || 0) + delta);
    await db
      .collection('users')
      .doc(u._id)
      .update({ data: { likeCount: next, level: levelOf(u.postCount, next) } });
  } catch (e) {
    // 统计失败不影响点赞本身
  }
}

async function deduplicateUsers(docs, openid) {
  const picked = pickPrimaryUser(docs, openid);
  if (!picked) return null;
  const u = picked.primary;
  if (picked.extras.length && picked.mergedPatch) {
    try {
      await db.collection('users').doc(u._id).update({ data: picked.mergedPatch });
    } catch (e) {}
    for (const ex of picked.extras) {
      try {
        await db.collection('users').doc(ex._id).remove();
      } catch (e) {}
    }
  }
  return u;
}

async function ensureUser(openid) {
  const res = await db.collection('users').where({ openid: openid }).limit(20).get();
  if (res.data.length) {
    const u = await deduplicateUsers(res.data, openid);
    // 兼容老数据：早期按 openid 后 4 位生成「同学xxxx」，这里自动迁移成「用户xxxxxx」
    if (/^同学[0-9A-Za-z]{4}$/.test(u.nickName || '')) {
      const nickName = nickFromOpenid(openid);
      await db.collection('users').doc(u._id).update({ data: { nickName: nickName } });
      u.nickName = nickName;
    }
    if (!u.role) u.role = 'student';
    if (!u.blacklist) u.blacklist = [];
    return u;
  }
  const user = {
    openid: openid,
    nickName: nickFromOpenid(openid),
    avatarUrl: '',
    level: 1,
    verified: false,
    role: 'student',
    postCount: 0,
    likeCount: 0,
    blacklist: [],
    createdAt: Date.now()
  };
  const add = await db.collection('users').add({ data: user });
  // 并发保护：首次启动并发调用 login/listPosts/listMessages 可能同时插入多条，立刻去重
  try {
    const after = await db.collection('users').where({ openid: openid }).limit(20).get();
    if (after.data.length > 1) {
      return await deduplicateUsers(after.data, openid);
    }
  } catch (e) {}
  return Object.assign({ _id: add._id }, user);
}

/** 写一条站内通知（自己操作自己不发通知） */
async function pushMessage(opts) {
  try {
    if (!opts.toOpenid) return null;
    // 系统通知用固定身份，且允许发给自己（管理员处理自己被举报的帖子时就是这样）
    if (!opts.system && opts.toOpenid === opts.fromOpenid) return null;

    let fromUser = { openid: 'system', nickName: '校食坛记', level: 1 };
    if (!opts.system) {
      const me = await ensureUser(opts.fromOpenid);
      fromUser = { openid: opts.fromOpenid, nickName: me.nickName, level: me.level };
    }

    // 点赞这种幂等动作要防重复；评论每一条都该通知，所以传 dedup: false
    if (opts.dedup !== false) {
      const dup = await db
        .collection('messages')
        .where({
          type: opts.type,
          toOpenid: opts.toOpenid,
          postId: opts.postId,
          'from.openid': opts.fromOpenid
        })
        .limit(1)
        .get();
      if (dup.data.length) return null;
    }

    const add = await db.collection('messages').add({
      data: {
        type: opts.type,
        // target 区分这条「赞」是赞帖子还是赞评论，消息页据此换文案
        target: opts.target || 'post',
        targetId: opts.targetId || '',
        from: fromUser,
        toOpenid: opts.toOpenid,
        postId: opts.postId || '',
        windowId: opts.windowId || '',
        postTitle: opts.postTitle || '',
        content: opts.content || '',
        isReply: !!opts.isReply,
        read: false,
        createdAt: Date.now()
      }
    });
    return add._id;
  } catch (err) {
    console.warn('[api] 写通知失败：', err && err.message);
    return null;
  }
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
    const isAdminNow = await checkAdmin(OPENID);
    return ok({
      openid: OPENID,
      user: {
        nickName: user.nickName,
        avatarUrl: user.avatarUrl,
        level: user.level,
        verified: user.verified,
        role: isAdminNow ? 'admin' : 'student',
        realName: user.realName || '',
        studentId: user.studentId || '',
        email: user.email || ''
      }
    });
  },

  /** 修改昵称 / 头像（云端为准，换设备也能带过去） */
  async updateProfile(event) {
    const { OPENID } = cloud.getWXContext();
    const user = await ensureUser(OPENID);

    const patch = {};
    if (event.nickName) patch.nickName = String(event.nickName).trim().slice(0, 12);
    if (event.avatarUrl) patch.avatarUrl = String(event.avatarUrl).slice(0, 500);
    // 只允许「取消认证」，不允许自己把 verified 改成 true（那得走 verifyStudent / verifyAdmin）
    if (event.verified === false) {
      patch.verified = false;
      patch.role = 'student';
      patch.realName = '';
      patch.studentId = '';
      patch.email = '';
      // 取消认证时同步从管理员名单移出，确保 login() 与 checkAdmin() 状态一致
      try {
        await db.collection('admins').where({ openid: OPENID }).remove();
      } catch (e) {}
    }
    if (!Object.keys(patch).length) return ok({ updated: 0 });

    await db.collection('users').doc(user._id).update({ data: patch });
    return ok(Object.assign({}, user, patch));
  },

  /** 我的黑名单（存在 users.blacklist，跨设备同步） */
  async listBlacklist() {
    const { OPENID } = cloud.getWXContext();
    const me = await ensureUser(OPENID);
    return ok(me.blacklist || []);
  },

  async addBlacklist(event) {
    const { OPENID } = cloud.getWXContext();
    let target = (event && event.openid) || '';
    if (!target && event && event.postId) {
      const post = await findDocument('posts', event.postId);
      if (post && canReadPost(post, OPENID) && post.author && post.author.openid) {
        target = post.author.openid;
      }
    }
    if (!target) return fail('缺少拉黑对象');
    if (target === OPENID) return fail('不能拉黑自己');

    const me = await ensureUser(OPENID);
    const list = me.blacklist || [];
    if (list.some((x) => x.openid === target)) return ok(list);

    const next = list.concat([
      { openid: target, nickName: event.nickName || '', createdAt: Date.now() }
    ]);
    await db.collection('users').doc(me._id).update({ data: { blacklist: next } });
    return ok(next);
  },

  async removeBlacklist(event) {
    const { OPENID } = cloud.getWXContext();
    const target = event && event.openid;

    const me = await ensureUser(OPENID);
    const next = (me.blacklist || []).filter((x) => x.openid !== target);
    await db.collection('users').doc(me._id).update({ data: { blacklist: next } });
    return ok(next);
  },

  /** 帖子列表：支持关键词、标签、分页 */
  async listPosts(event) {
    const page = Math.max(1, event.page || 1);
    const pageSize = Math.min(20, event.pageSize || 8);
    const { OPENID } = cloud.getWXContext();

    // 我拉黑的人，帖子不该出现在列表里（以前只在本地过滤，云端照样返回）
    const me = await ensureUser(OPENID);
    const blocked = (me.blacklist || []).map((x) => x.openid);

    // 先按可见性过滤，再分页，避免私密帖占用可见帖的分页名额。
    const visible = _.or([{ isPrivate: _.neq(true) }, { 'author.openid': OPENID }]);
    const conditions = [visible];
    if (event.tag) conditions.push({ tags: _.all([event.tag]) });
    if (blocked.length) conditions.push({ 'author.openid': _.nin(blocked) });

    const keyword = String(event.keyword || '').trim().slice(0, 140);
    if (keyword) {
      const literal = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reg = db.RegExp({ regexp: literal, options: 'i' });
      conditions.push(_.or([{ title: reg }, { content: reg }, { tags: reg }]));
    }

    const res = await db.collection('posts')
      .where(conditions.length === 1 ? visible : _.and(conditions))
      .orderBy('createdAt', 'desc')
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .get();

    // 过滤掉别人的私密帖
    const list = res.data.filter((p) => canReadPost(p, OPENID));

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

    const fresh = await fillLatestAuthors(list, 'author');

    return ok(
      fresh.map((p) => {
        const mine = !!(p.author && p.author.openid === OPENID);
        return Object.assign({}, sanitizePostForViewer(p, OPENID), {
          liked: likedIds.indexOf(p._id) >= 0,
          mine: mine
        });
      })
    );
  },

  /** 我发布的帖子（按时间倒序） */
  async listMyPosts() {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) return ok([]);
    const res = await db
      .collection('posts')
      .where({ 'author.openid': OPENID })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    const fresh = await fillLatestAuthors(res.data, 'author');
    const ids = fresh.map((p) => p._id);
    let likedIds = [];
    if (ids.length) {
      const likes = await db
        .collection('likes')
        .where({ openid: OPENID, postId: _.in(ids) })
        .get();
      likedIds = likes.data.map((l) => l.postId);
    }
    return ok(
      fresh.map((p) =>
        Object.assign({}, p, { liked: likedIds.indexOf(p._id) >= 0, mine: true })
      )
    );
  },

  /** 删除自己的帖子，连带清掉它的评论与点赞 */
  async deletePost(event) {
    const { OPENID } = cloud.getWXContext();
    const id = event && event.id;
    if (!id) return fail('缺少帖子 id');

    let post = null;
    try {
      const doc = await db.collection('posts').doc(id).get();
      post = doc.data;
    } catch (e) {
      return fail('帖子不存在');
    }
    if (!post.author || post.author.openid !== OPENID) {
      return fail('只能删除自己发布的帖子');
    }

    await db.collection('posts').doc(id).remove();
    await db.collection('comments').where({ postId: id }).remove();
    await db.collection('likes').where({ postId: id }).remove();
    try {
      await db.collection('messages').where({ postId: id }).remove();
    } catch (e) {}
    try {
      const uRes = await db.collection('users').where({ openid: OPENID }).limit(1).get();
      if (uRes.data.length) {
        const u = uRes.data[0];
        const nextPosts = Math.max(0, (u.postCount || 0) - 1);
        const nextLikes = Math.max(0, (u.likeCount || 0) - (post.likeCount || 0));
        await db.collection('users').doc(u._id).update({
          data: { postCount: nextPosts, likeCount: nextLikes, level: levelOf(nextPosts, nextLikes) }
        });
      }
    } catch (e) {}

    return ok({ id: id, deleted: true });
  },

  /** 删除自己的评论：只能删自己的，删完把计数减回去，顺带撤掉那条通知 */
  async deleteComment(event) {
    const { OPENID } = cloud.getWXContext();
    const id = event && event.id;
    if (!id) return fail('缺少评论 id');

    let comment = null;
    try {
      const doc = await db.collection('comments').doc(id).get();
      comment = doc.data;
    } catch (e) {
      return fail('评论不存在');
    }
    if (!comment.author || comment.author.openid !== OPENID) {
      return fail('只能删除自己的评论');
    }
    if (comment.postId) {
      const post = await findDocument('posts', comment.postId);
      if (post && !canReadPost(post, OPENID)) return postUnavailable();
    }

    await db.collection('comments').doc(id).remove();

    if (comment.postId) {
      try {
        await db
          .collection('posts')
          .doc(comment.postId)
          .update({ data: { commentCount: _.inc(-1) } });
      } catch (e) {
        // 帖子已被删掉时不用管
      }
    }
    if (comment.windowId) {
      try {
        await db
          .collection('windows')
          .doc(comment.windowId)
          .update({ data: { commentCount: _.inc(-1) } });
      } catch (e) {
        // 同上
      }
    }

    // 撤掉这条评论产生的通知，免得点进去是空的
    try {
      await db
        .collection('messages')
        .where({ type: 'comment', targetId: id })
        .remove();
    } catch (e) {
      // 老数据没有 targetId，忽略
    }

    return ok({ id: id, deleted: true });
  },

  async getPost(event) {
    const { OPENID } = cloud.getWXContext();
    const post = await findDocument('posts', event.id);
    if (!canReadPost(post, OPENID)) return postUnavailable();

    // 拉黑之后，就算拿到链接也打不开
    const me = await ensureUser(OPENID);
    const blocked = (me.blacklist || []).map((x) => x.openid);
    if (post.author && blocked.indexOf(post.author.openid) >= 0) {
      return postUnavailable();
    }

    const liked = await db
      .collection('likes')
      .where({ openid: OPENID, postId: event.id })
      .count();

    const fresh = await fillLatestAuthors([post], 'author');
    const mine = !!(OPENID && post.author && post.author.openid === OPENID);
    return ok(Object.assign({}, sanitizePostForViewer(fresh[0] || post, OPENID), {
      liked: liked.total > 0,
      mine: mine
    }));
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
        verified: !event.anonymous && !!user.verified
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
      .update({
        data: {
          postCount: _.inc(1),
          level: levelOf((user.postCount || 0) + 1, user.likeCount || 0)
        }
      });

    return ok(Object.assign({ _id: add._id }, post));
  },

  /** 点赞 / 取消点赞，用 likes 集合保证一人一赞 */
  async toggleLike(event) {
    const { OPENID } = cloud.getWXContext();
    const postId = event.id;
    const post = await findDocument('posts', postId);
    if (!canReadPost(post, OPENID)) return postUnavailable();

    const exist = await db
      .collection('likes')
      .where({ openid: OPENID, postId: postId })
      .limit(1)
      .get();

    // 取消点赞：顺手把自己点出来的那条通知删掉，避免「取消了通知还在」
    if (exist.data.length) {
      await db.collection('likes').doc(exist.data[0]._id).remove();
      await db.collection('posts').doc(postId).update({ data: { likeCount: _.inc(-1) } });
      await bumpAuthorLike(post.author && post.author.openid, -1);
      if (post && post.author && post.author.openid !== OPENID) {
        await db
          .collection('messages')
          .where({
            type: 'like',
            toOpenid: post.author.openid,
            postId: postId,
            'from.openid': OPENID
          })
          .remove();
      }
      const after = await db.collection('posts').doc(postId).get();
      return ok({ liked: false, likeCount: Math.max(0, after.data.likeCount || 0) });
    }

    await db.collection('likes').add({ data: { openid: OPENID, postId: postId, createdAt: Date.now() } });
    await db.collection('posts').doc(postId).update({ data: { likeCount: _.inc(1) } });
    await bumpAuthorLike(post.author && post.author.openid, 1);

    // 通知作者（自己赞自己不通知）
    if (post && post.author) {
      await pushMessage({
        type: 'like',
        target: 'post',
        targetId: postId,
        fromOpenid: OPENID,
        toOpenid: post.author.openid,
        postId: postId,
        postTitle: post.title || ''
      });
    }

    const after = await db.collection('posts').doc(postId).get();
    return ok({ liked: true, likeCount: after.data.likeCount || 0 });
  },

  /** 只为当前用户可见的帖子图片生成临时链接。 */
  async signImages(event) {
    const { OPENID } = cloud.getWXContext();
    const ids = Array.isArray(event.ids)
      ? event.ids.slice(0, 50).filter((id) => typeof id === 'string' && id.startsWith('cloud://'))
      : [];
    if (!ids.length) return ok([]);

    const posts = await db.collection('posts')
      .where({ 'images.url': _.in(ids) })
      .field({ images: true, isPrivate: true, author: true })
      .limit(100)
      .get();
    const allowed = new Set();
    posts.data.filter((post) => canReadPost(post, OPENID)).forEach((post) => {
      (post.images || []).forEach((image) => {
        if (image && image.url) allowed.add(image.url);
      });
    });
    const fileList = ids.filter((id) => allowed.has(id));
    if (!fileList.length) return ok([]);
    const res = await cloud.getTempFileURL({ fileList });
    return ok(
      (res.fileList || []).map((f) => ({
        fileID: f.fileID,
        tempFileURL: f.tempFileURL || '',
        status: f.status
      }))
    );
  },

  async listComments(event) {
    const { OPENID } = cloud.getWXContext();
    if (event.postId) {
      const post = await findDocument('posts', event.postId);
      if (!canReadPost(post, OPENID)) return postUnavailable();
    } else if (typeof event.windowId !== 'string' || !event.windowId) {
      return ok([]);
    }
    const where = event.postId ? { postId: event.postId } : { windowId: event.windowId };
    const res = await db.collection('comments').where(where).limit(100).get();

    // 排序：赞多的在前，赞数相同再按时间倒序
    // 用内存排序而不是 orderBy，避免为「likeCount + createdAt」建复合索引
    const list = res.data.filter((c) => event.postId || !c.postId).sort((a, b) => {
      const d = (b.likeCount || 0) - (a.likeCount || 0);
      return d !== 0 ? d : (b.createdAt || 0) - (a.createdAt || 0);
    });

    const fresh = await fillLatestAuthors(list, 'author');

    return ok(
      withTime(
        fresh.map((c) => {
          const likedBy = c.likedBy || [];
          const out = Object.assign({}, c, { liked: likedBy.indexOf(OPENID) >= 0 });
          delete out.likedBy; // 别把别人的 openid 列表发到前端
          return out;
        })
      )
    );
  },

  async addComment(event) {
    const { OPENID } = cloud.getWXContext();
    if (!event.content) return fail('评论内容不能为空');
    if (!!event.postId === !!event.windowId) return fail('请选择一条帖子或一个窗口');

    const post = event.postId ? await findDocument('posts', event.postId) : null;
    if (event.postId && !canReadPost(post, OPENID)) return postUnavailable();
    if (post && post.commentsClosed) return fail('作者已关闭评论', 403);
    const user = await ensureUser(OPENID);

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
      replyToOpenid: event.replyToOpenid || '',
      likeCount: 0,
      likedBy: [],
      createdAt: Date.now()
    };

    if (comment.windowId) {
      return ok(await saveWindowComment(comment, event.submissionId));
    }

    const add = await db.collection('comments').add({ data: comment });

    await db.collection('posts').doc(comment.postId).update({ data: { commentCount: _.inc(1) } });
    if (!post.isPrivate) {
      // 回复某条评论 -> 通知被回复的人；否则通知帖子作者
      const authorOpenid = post.author ? post.author.openid : '';
      const replyOpenid = event.replyToOpenid || '';
      const toOpenid = replyOpenid && replyOpenid !== OPENID ? replyOpenid : authorOpenid;

      await pushMessage({
        type: 'comment',
        target: 'comment',
        targetId: add._id,        // 记下评论 id，删评论时好撤通知
        fromOpenid: OPENID,
        toOpenid: toOpenid,
        postId: event.postId,
        postTitle: post.title || '',
        content: String(event.content).slice(0, 40),
        isReply: !!replyOpenid,
        dedup: false // 评论每条都要通知，不能像点赞那样去重
      });
    }
    return ok(Object.assign({ _id: add._id }, comment));
  },

  /** 给评论点赞：一人一次，靠 likedBy 去重 */
  /** 评论/评价点赞：再点一次取消（和帖子点赞行为一致） */
  async likeComment(event) {
    const { OPENID } = cloud.getWXContext();
    const id = event && event.id;
    if (!id) return fail('缺少评论 id');

    let doc = null;
    try {
      const res = await db.collection('comments').doc(id).get();
      doc = res.data;
    } catch (e) {
      return fail('评论不存在');
    }
    if (!doc) return fail('评论不存在');
    const post = doc.postId ? await findDocument('posts', doc.postId) : null;
    if (doc.postId && !canReadPost(post, OPENID)) return postUnavailable();

    const likedBy = doc.likedBy || [];
    const has = likedBy.indexOf(OPENID) >= 0;

    // 取消点赞：计数减一，顺手撤掉之前发出去的那条通知
    if (has) {
      await db
        .collection('comments')
        .doc(id)
        .update({ data: { likeCount: _.inc(-1), likedBy: _.pull(OPENID) } });

      try {
        await db
          .collection('messages')
          .where({ type: 'like', target: 'comment', targetId: id, 'from.openid': OPENID })
          .remove();
      } catch (e) {
        // 老数据没有 targetId，忽略
      }

      const after = await db.collection('comments').doc(id).get();
      return ok({ id: id, liked: false, likeCount: Math.max(0, after.data.likeCount || 0) });
    }

    await db
      .collection('comments')
      .doc(id)
      .update({ data: { likeCount: _.inc(1), likedBy: _.push(OPENID) } });

    // 通知被赞的人：和帖子点赞共用 type='like'，用 target='comment' 区分文案
    const toOpenid = doc.author && doc.author.openid;
    if (toOpenid && toOpenid !== OPENID && !(post && post.isPrivate)) {
      await pushMessage({
        type: 'like',
        target: 'comment',
        targetId: id,
        fromOpenid: OPENID,
        toOpenid: toOpenid,
        postId: doc.postId || '',
        windowId: doc.windowId || '',
        postTitle: post ? post.title || '一条帖子' : '窗口评价',
        content: String(doc.content || '').slice(0, 40),
        dedup: false
      });
    }

    const after = await db.collection('comments').doc(id).get();
    return ok({ id: id, liked: true, likeCount: after.data.likeCount || 0 });
  },

  async listWindows(event) {
    const where = {};
    if (event.canteen && event.canteen !== '全部') where.canteen = event.canteen;
    if (event.category && event.category !== '全部') where.category = event.category;

    const res = await db.collection('windows').where(where).limit(100).get();
    return ok(res.data);
  },

  async getWindow(event) {
    const { OPENID } = cloud.getWXContext();
    if (typeof event.id !== 'string' || !event.id) return ok(null);
    const [windowResult, userResult] = await Promise.all([
      db.collection('windows').where({ _id: event.id }).limit(1).get(),
      OPENID
        ? db.collection('users').where({ openid: OPENID }).field({ windowRatings: true }).limit(20).get()
        : { data: [] }
    ]);
    const ratings = {};
    (userResult.data || []).forEach((u) => {
      Object.assign(ratings, (u && u.windowRatings) || {});
    });
    const win = windowResult.data[0];
    return ok(win && Object.assign({}, win, { myRating: ratings['w_' + win._id] || 0 }));
  },

  async rateWindow(event) {
    const { OPENID } = cloud.getWXContext();
    const id = event.id;
    const score = event.score;
    if (!OPENID) return fail('请登录后再评分');
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return fail('窗口不存在');
    if (!Number.isInteger(score) || score < 1 || score > 5) return fail('请选择 1 到 5 星');

    const user = await ensureUser(OPENID);
    const key = 'w_' + id;
    const result = await db.runTransaction(async (transaction) => {
      const windowRef = transaction.collection('windows').doc(id);
      const userRef = transaction.collection('users').doc(user._id);
      const win = await readTransactionDocument(windowRef);
      if (!win) throw new Error('窗口不存在');
      const currentUser = await readTransactionDocument(userRef);
      const ratings = currentUser.windowRatings || {};
      const previous = ratings[key] || 0;
      const ratingCount = (win.ratingCount || 0) + (previous ? 0 : 1);
      const ratingSum = (win.ratingSum || 0) - previous + score;

      if (previous !== score) {
        await userRef.update({ data: { windowRatings: _.set({ ...ratings, [key]: score }) } });
        await windowRef.update({ data: { ratingCount, ratingSum } });
      }
      return { ratingCount, ratingSum, myRating: score };
    });
    return ok(result);
  },

  async listMessages() {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) return ok([]);
    const res = await db
      .collection('messages')
      .where({ toOpenid: OPENID })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    let messages = res.data;
    const postIds = Array.from(new Set(messages.map((m) => m.postId).filter(Boolean)));
    if (postIds.length) {
      const privatePosts = await db.collection('posts')
        .where({ _id: _.in(postIds), isPrivate: _.neq(false) })
        .field({ _id: true, isPrivate: true, author: true })
        .limit(postIds.length)
        .get();
      const hidden = new Set(privatePosts.data.filter((p) => !canReadPost(p, OPENID)).map((p) => p._id));
      messages = messages.filter((m) => !hidden.has(m.postId));
    }

    // 旧的窗口评价点赞通知只保存了评价 ID，读取时补齐窗口 ID。
    const legacy = messages.filter((m) =>
      m.type === 'like' && m.target === 'comment' && !m.postId && !m.windowId && m.targetId
    );
    if (legacy.length) {
      try {
        const ids = Array.from(new Set(legacy.map((m) => m.targetId)));
        const comments = await db.collection('comments')
          .where({ _id: _.in(ids), 'author.openid': OPENID })
          .field({ _id: true, windowId: true })
          .limit(ids.length)
          .get();
        const windowIds = new Map(comments.data.map((c) => [c._id, c.windowId]));
        legacy.forEach((m) => {
          const windowId = windowIds.get(m.targetId);
          if (windowId) m.windowId = windowId;
        });
      } catch (err) {
        console.warn('[api] 读取旧通知的窗口失败：', err && err.message);
      }
    }
    return ok(withTime(messages));
  },

  async markMessagesRead() {
    const { OPENID } = cloud.getWXContext();
    await db
      .collection('messages')
      .where({ toOpenid: OPENID, read: false })
      .update({ data: { read: true } });
    return handlers.listMessages();
  },

  /** 逐条已读：只动一条，并把剩余未读数回给前端 */
  async markMessageRead(event) {
    const { OPENID } = cloud.getWXContext();
    const id = event && event.id;
    if (!id) throw new Error('缺少消息 id');

    // 带上 toOpenid，避免改到别人的消息
    await db
      .collection('messages')
      .where({ _id: id, toOpenid: OPENID })
      .update({ data: { read: true } });

    const cnt = await db
      .collection('messages')
      .where({ toOpenid: OPENID, read: false })
      .count();

    return ok({ id: id, unread: cnt.total });
  },

  async createReport(event) {
    const { OPENID } = cloud.getWXContext();
    const targetType = event.targetType || 'post';
    let postId = '';
    if (targetType === 'post') {
      postId = event.targetId;
    } else if (targetType === 'comment') {
      const comment = await findDocument('comments', event.targetId);
      postId = comment && comment.postId;
    }
    if (postId) {
      const post = await findDocument('posts', postId);
      if (post && post.isPrivate) return postUnavailable();
    }

    const report = {
      reporter: OPENID,
      targetType,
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
  },

  /** 学生认证：姓名 + 学号 + 邮箱，落库后带认证标 */
  async verifyStudent(event) {
    const { OPENID } = cloud.getWXContext();
    const me = await ensureUser(OPENID);

    const patch = {
      verified: true,
      role: me.role || 'student',
      realName: String(event.realName || '').slice(0, 20),
      studentId: String(event.studentId || '').slice(0, 20),
      email: String(event.email || '').slice(0, 60),
      verifiedAt: Date.now()
    };
    await db.collection('users').doc(me._id).update({ data: patch });
    return ok(Object.assign({}, me, patch));
  },

  /** 管理员认证：只认邀请码，码不对一律拒绝 */
  async verifyAdmin(event) {
    const { OPENID } = cloud.getWXContext();
    const code = String(event.code || '').trim();
    if (!code) return fail('请输入邀请码');

    const me = await ensureUser(OPENID);
    const ready = await adminListReady();

    // ---------- A. 一次性邀请码：管理员生成，用一次就作废 ----------
    let invite = null;
    try {
      const res = await db
        .collection('invite_codes')
        .where({ code: code, used: false })
        .limit(1)
        .get();
      invite = (res.data || [])[0] || null;
    } catch (e) {
      invite = null;
    }

    if (invite) {
      if (invite.expiresAt && Date.now() > invite.expiresAt) {
        return fail('这个邀请码已过期，请向管理员再要一个');
      }

      await db
        .collection('invite_codes')
        .doc(invite._id)
        .update({
          data: { used: true, usedBy: OPENID, usedByName: me.nickName, usedAt: Date.now() }
        });

      await addToAdminList(OPENID, me.nickName, '一次性邀请码邀请');
      await db
        .collection('users')
        .doc(me._id)
        .update({ data: { role: 'admin', verified: true, verifiedAt: Date.now() } });

      return ok({ role: 'admin', verified: true, nickName: me.nickName, via: 'invite' });
    }

    // ---------- B. 名单为空：固定码用来做首次初始化 ----------
    if (!ready) {
      if (code !== ADMIN_INVITE_CODE) return fail('邀请码不正确');
      if (BOOTSTRAP_OPENID && BOOTSTRAP_OPENID !== OPENID) {
        return fail('管理员名单还未初始化，只有指定账号可以完成初始化');
      }

      try { await db.createCollection('admins'); } catch (e) {}
      try {
        await addToAdminList(OPENID, me.nickName, '首位管理员（自动）');
      } catch (e) {
        return fail('管理员名单初始化失败：' + (e && e.message));
      }

      await db
        .collection('users')
        .doc(me._id)
        .update({ data: { role: 'admin', verified: true, verifiedAt: Date.now() } });

      return ok({ role: 'admin', verified: true, nickName: me.nickName, via: 'init' });
    }

    // ---------- C. 名单已建立 ----------
    // 固定码对「名单内的人」仍然有效：用于管理员误退出后恢复权限。
    // 名单外的人拿固定码也进不来，所以不破坏「只认名单」这条线。
    if (code === ADMIN_INVITE_CODE) {
      const inList = await checkAdmin(OPENID);
      if (!inList) {
        return fail('你不在管理员名单里，请向管理员索取一次性邀请码');
      }

      await db
        .collection('users')
        .doc(me._id)
        .update({ data: { role: 'admin', verified: true, verifiedAt: Date.now() } });

      return ok({ role: 'admin', verified: true, nickName: me.nickName, via: 'restore' });
    }

    return fail('邀请码无效或已被使用，请向管理员索取新的邀请码');
  },

  /** 管理员生成一次性邀请码（默认 24 小时有效） */
  async createInviteCode() {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    let code = '';
    for (let i = 0; i < 5; i++) {
      const candidate = String(crypto.randomInt(100000, 1000000));
      try {
        const dup = await db
          .collection('invite_codes')
          .where({ code: candidate, used: false })
          .limit(1)
          .get();
        if (!dup.data.length) { code = candidate; break; }
      } catch (e) {
        code = candidate; // 集合不存在，直接用
        break;
      }
    }
    if (!code) return fail('生成失败，请重试');

    const expiresAt = Date.now() + 24 * 3600 * 1000;
    try {
      await db.createCollection('invite_codes');
    } catch (e) {}

    await db.collection('invite_codes').add({
      data: {
        code: code,
        createdBy: OPENID,
        createdAt: Date.now(),
        expiresAt: expiresAt,
        used: false,
        usedBy: '',
        usedByName: '',
        usedAt: 0
      }
    });

    return ok({ code: code, expiresAt: expiresAt });
  },

  /** 管理员看最近发出去的邀请码 */
  async listInviteCodes() {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    try {
      const res = await db.collection('invite_codes').limit(20).get();
      const list = (res.data || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return ok(list);
    } catch (e) {
      return ok([]);
    }
  },

  /** 管理员直接按 openid 加人 */
  async addAdmin(event) {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    const target = String((event && event.openid) || '').trim();
    if (!target) return fail('缺少 openid');

    const u = await db.collection('users').where({ openid: target }).limit(1).get();
    if (!u.data.length) return fail('这个 openid 还没用过小程序，让他先打开一次');

    await addToAdminList(target, u.data[0].nickName, '管理员手动添加');

    // 顺手把他的角色也改过来，和名单保持一致
    await db
      .collection('users')
      .doc(u.data[0]._id)
      .update({ data: { role: 'admin', verified: true } });

    return ok({ openid: target, nickName: u.data[0].nickName });
  },

  /** 移除管理员：自己不能移除自己，初始管理员也不能被移除 */
  async removeAdmin(event) {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    const target = String((event && event.openid) || '').trim();
    if (!target) return fail('缺少 openid');
    if (target === OPENID) return fail('不能移除自己');
    if (BOOTSTRAP_OPENID && target === BOOTSTRAP_OPENID) return fail('初始管理员不能被移除');

    await db.collection('admins').where({ openid: target }).remove();

    // 顺手把他的角色降回学生，入口下次打开就消失
    try {
      const u = await db.collection('users').where({ openid: target }).limit(1).get();
      if (u.data.length) {
        await db.collection('users').doc(u.data[0]._id).update({ data: { role: 'student' } });
      }
    } catch (e) {}

    return ok({ openid: target });
  },

  /** 管理员名单（只读，增删在云开发控制台的 admins 集合里做） */
  async listAdmins() {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    try {
      const res = await db.collection('admins').limit(50).get();
      const list = (res.data || [])
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
        .map((a) =>
          Object.assign({}, a, {
            isRoot:
              (!!BOOTSTRAP_OPENID && a.openid === BOOTSTRAP_OPENID) ||
              String(a.note || '').indexOf('首位') >= 0
          })
        );
      return ok(list);
    } catch (e) {
      return ok([]);
    }
  },

  /**
   * 重算所有用户的发帖数、获赞数与等级。
   * 等级以前被错写成「发帖数」，这个接口用来一次性校正历史数据。
   * 云开发控制台 → 云函数 api → 云端测试：{ "action": "recalcLevels" }
   */
  async recalcLevels() {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    const users = await db.collection('users').limit(100).get();
    let updated = 0;

    for (const u of users.data || []) {
      const posts = await db
        .collection('posts')
        .where({ 'author.openid': u.openid })
        .limit(100)
        .get();

      const postCount = (posts.data || []).length;
      const likeCount = (posts.data || []).reduce((sum, p) => sum + (p.likeCount || 0), 0);
      const level = levelOf(postCount, likeCount);

      await db
        .collection('users')
        .doc(u._id)
        .update({ data: { postCount: postCount, likeCount: likeCount, level: level } });
      updated += 1;
    }

    return ok({ updated: updated });
  },

  /** 我提交过的举报（按时间倒序，最多 50 条） */
  async listMyReports() {
    const { OPENID } = cloud.getWXContext();
    const res = await db
      .collection('reports')
      .where({ reporter: OPENID })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    return ok(withTime(res.data));
  },

  /** 管理员：全部举报，可按状态筛（同步签发云存储证据图临时链接） */
  async listAllReports(event) {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    const status = event && event.status;
    let query = db.collection('reports');
    if (status && status !== 'all') query = query.where({ status: status });

    const res = await query.limit(50).get();
    let list = (res.data || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const cloudIds = [];
    list.forEach((r) => {
      (r.images || []).forEach((u) => {
        if (typeof u === 'string' && u.startsWith('cloud://') && cloudIds.indexOf(u) < 0) {
          cloudIds.push(u);
        }
      });
    });
    if (cloudIds.length) {
      try {
        const signed = await cloud.getTempFileURL({ fileList: cloudIds.slice(0, 50) });
        const urlMap = {};
        (signed.fileList || []).forEach((f) => {
          if (f && f.tempFileURL) urlMap[f.fileID] = f.tempFileURL;
        });
        list = list.map((r) =>
          Object.assign({}, r, {
            images: (r.images || []).map((u) => urlMap[u] || u)
          })
        );
      } catch (e) {}
    }

    return ok(withTime(list));
  },

  /**
   * 改举报状态 —— 管理端用的。
   * 课程阶段没有后台页面，在云开发控制台或「云端测试」里调这个 action。
   * status: pending 待处理 / handled 已处理 / rejected 已驳回
   */
  async updateReportStatus(event) {
    const { OPENID } = cloud.getWXContext();
    if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

    const id = event && event.id;
    const status = event && event.status;
    if (!id) return fail('缺少举报 id');
    if (['pending', 'handled', 'rejected'].indexOf(status) < 0) {
      return fail('状态只能是 pending / handled / rejected');
    }

    let report = null;
    try {
      const doc = await db.collection('reports').doc(id).get();
      report = doc.data;
    } catch (e) {
      return fail('举报不存在');
    }

    // 删内容之前先把原记录和作者记下来，删完就查不到了
    let authorOpenid = '';
    let targetDoc = null;
    if (report && report.targetId) {
      try {
        if (report.targetType === 'post') {
          const d = await db.collection('posts').doc(report.targetId).get();
          targetDoc = d.data;
          authorOpenid = (d.data.author && d.data.author.openid) || '';
        } else if (report.targetType === 'comment') {
          const d = await db.collection('comments').doc(report.targetId).get();
          targetDoc = d.data;
          authorOpenid = (d.data.author && d.data.author.openid) || '';
        }
      } catch (e) {
        authorOpenid = '';
        targetDoc = null;
      }
    }

    await db
      .collection('reports')
      .doc(id)
      .update({
        data: {
          status: status,
          handledAt: Date.now(),
          handledBy: OPENID,
          removed: !!event.removeContent
        }
      });

    // 判定违规时可以顺手把内容删掉，形成真正的治理闭环
    let removed = false;
    if (event.removeContent && report && report.targetId) {
      try {
        if (report.targetType === 'post') {
          await db.collection('posts').doc(report.targetId).remove();
          await db.collection('comments').where({ postId: report.targetId }).remove();
          await db.collection('likes').where({ postId: report.targetId }).remove();
          try {
            await db.collection('messages').where({ postId: report.targetId }).remove();
          } catch (e) {}
          if (authorOpenid && targetDoc) {
            try {
              const uRes = await db.collection('users').where({ openid: authorOpenid }).limit(1).get();
              if (uRes.data.length) {
                const u = uRes.data[0];
                const nextPosts = Math.max(0, (u.postCount || 0) - 1);
                const nextLikes = Math.max(0, (u.likeCount || 0) - (targetDoc.likeCount || 0));
                await db.collection('users').doc(u._id).update({
                  data: { postCount: nextPosts, likeCount: nextLikes, level: levelOf(nextPosts, nextLikes) }
                });
              }
            } catch (e) {}
          }
          removed = true;
        } else if (report.targetType === 'comment') {
          await db.collection('comments').doc(report.targetId).remove();
          if (targetDoc && targetDoc.postId) {
            try {
              await db.collection('posts').doc(targetDoc.postId).update({ data: { commentCount: _.inc(-1) } });
            } catch (e) {}
          }
          if (targetDoc && targetDoc.windowId) {
            try {
              await db.collection('windows').doc(targetDoc.windowId).update({ data: { commentCount: _.inc(-1) } });
            } catch (e) {}
          }
          try {
            await db.collection('messages').where({ type: 'comment', targetId: report.targetId }).remove();
          } catch (e) {}
          removed = true;
        }
      } catch (e) {
        removed = false;
      }
    }

    // 通知被举报内容的作者：他只知道帖子没了，得告诉为什么
    if (authorOpenid && authorOpenid !== report.reporter && status === 'handled') {
      try {
        const title = report.targetTitle || '你发布的内容';
        await pushMessage({
          type: 'system',
          system: true,
          target: 'moderation',
          targetId: id,
          fromOpenid: OPENID,
          toOpenid: authorOpenid,
          postId: report.targetType === 'post' ? report.targetId || '' : '',
          postTitle: title,
          content:
            '你发布的《' + title + '》因违反谈论规范' +
            (removed ? '已被删除。' : '已被标记处理。') +
            '如有疑问可在「谈论规范」里查看社区规则。',
          dedup: false
        });
      } catch (e) {
        // 通知失败不影响处理结果
      }
    }

    // 通知举报人：闭环最后一环，别让人自己回来翻状态
    if (report && report.reporter && report.reporter !== OPENID) {
      try {
        const title = report.targetTitle || '你举报的内容';
        await pushMessage({
          type: 'system',
          system: true,
          target: 'report',
          targetId: id,
          fromOpenid: OPENID,
          toOpenid: report.reporter,
          postId: report.targetType === 'post' ? report.targetId || '' : '',
          postTitle: title,
          content:
            status === 'handled'
              ? '你举报的《' + title + '》已核实处理' + (removed ? '，相关内容已删除。' : '。')
              : '你举报的《' + title + '》经核实不构成违规，已驳回。',
          dedup: false
        });
      } catch (e) {
        // 通知失败不影响处理结果
      }
    }

    return ok({ id: id, status: status, removed: removed });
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
