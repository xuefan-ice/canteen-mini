/**
 * 聚合云函数 api 共享上下文与公共数据工具
 * 由入口 index.js 注入 cloud / db / 环境变量，确保每次加载上下文完全隔离。
 */

const crypto = require('crypto');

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

function createContext({ cloud, db, config }) {
  const _ = db.command;

  async function checkAdmin(openid) {
    try {
      const hit = await db.collection('admins').where({ openid: openid }).limit(1).get();
      return hit.data.length > 0;
    } catch (e) {
      try {
        const u = await db.collection('users').where({ openid: openid }).limit(1).get();
        return !!(u.data[0] && u.data[0].role === 'admin');
      } catch (e2) {
        return false;
      }
    }
  }

  async function adminListReady() {
    try {
      const all = await db.collection('admins').limit(1).get();
      return all.data.length > 0;
    } catch (e) {
      return false;
    }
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

  async function prepareWindowRating(transaction, win, userId, score) {
    const userRef = transaction.collection('users').doc(userId);
    const user = await readTransactionDocument(userRef);
    const ratings = user.windowRatings || {};
    const key = 'w_' + win._id;
    const previous = ratings[key] || 0;
    return {
      userRef,
      userPatch: previous === score ? null : { windowRatings: _.set({ ...ratings, [key]: score }) },
      totals: {
        ratingCount: (win.ratingCount || 0) + (previous ? 0 : 1),
        ratingSum: (win.ratingSum || 0) - previous + score
      }
    };
  }

  async function saveWindowComment(comment, submissionId, userId) {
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
        const rating = comment.windowRating
          ? await prepareWindowRating(transaction, win, userId, comment.windowRating)
          : null;
        const windowPatch = { commentCount: windowCommentCount };
        await transaction.collection('comments').add({ data: row });
        if (rating) {
          if (rating.userPatch) await rating.userRef.update({ data: rating.userPatch });
          Object.assign(windowPatch, rating.totals);
        }
        await windowRef.update({ data: windowPatch });
        const result = Object.assign({}, row, { windowCommentCount });
        if (rating) Object.assign(result, rating.totals, { myRating: comment.windowRating });
        return result;
      });
    } catch (err) {
      let recovered;
      try {
        const [saved, win] = await Promise.all([
          db.collection('comments').doc(id).get(),
          db.collection('windows').doc(windowId).get()
        ]);
        const row = saved.data;
        if (row && row.windowId === windowId && row.author && row.author.openid === openid &&
            row.content === comment.content && row.windowRating === comment.windowRating && win.data) {
          const result = Object.assign({}, row, { windowCommentCount: win.data.commentCount || 0 });
          if (row.windowRating) {
            const user = await readTransactionDocument(db.collection('users').doc(userId));
            Object.assign(result, {
              ratingCount: win.data.ratingCount || 0,
              ratingSum: win.data.ratingSum || 0,
              myRating: (user.windowRatings || {})['w_' + windowId] || 0
            });
          }
          recovered = result;
        }
      } catch (readError) {
        // 读取失败时保留原提交错误。
      }
      if (recovered) return recovered;
      throw err;
    }
  }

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

  async function addToAdminList(openid, nickName, note) {
    try {
      const hit = await db.collection('admins').where({ openid: openid }).limit(1).get();
      if (hit.data.length) return false;
    } catch (e) {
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
    try {
      const after = await db.collection('users').where({ openid: openid }).limit(20).get();
      if (after.data.length > 1) {
        return await deduplicateUsers(after.data, openid);
      }
    } catch (e) {}
    return Object.assign({ _id: add._id }, user);
  }

  async function pushMessage(opts) {
    try {
      if (!opts.toOpenid) return null;
      if (!opts.system && opts.toOpenid === opts.fromOpenid) return null;

      let fromUser = { openid: 'system', nickName: '校食坛记', level: 1 };
      if (!opts.system) {
        const me = await ensureUser(opts.fromOpenid);
        fromUser = { openid: opts.fromOpenid, nickName: me.nickName, level: me.level };
      }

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

  return {
    cloud,
    db,
    _,
    config,
    ok,
    fail,
    postUnavailable,
    levelOf,
    checkAdmin,
    adminListReady,
    canReadPost,
    sanitizePostForViewer,
    findDocument,
    readTransactionDocument,
    prepareWindowRating,
    saveWindowComment,
    withTime,
    fillLatestAuthors,
    addToAdminList,
    bumpAuthorLike,
    ensureUser,
    pushMessage
  };
}

module.exports = {
  LEVEL_STEPS,
  levelOf,
  ok,
  fail,
  postUnavailable,
  canReadPost,
  sanitizePostForViewer,
  withTime,
  nickFromOpenid,
  createContext
};
