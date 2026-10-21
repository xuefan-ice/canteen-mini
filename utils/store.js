/**
 * 本地数据层（Storage 持久化）
 *
 * 作用：当云开发环境不可用（没开通 / 云函数没部署 / 网络不通）时，
 * 整个小程序依然可以完整地跑起来——发帖、评论、点赞、举报全都能存下来，
 * 关掉小程序再打开数据还在。这样答辩现场绝对不会「点了没反应」。
 *
 * 注意：这里的数据只存在本机，不会同步给别人。它是一条兜底链路，
 * 不代表我们放弃了云开发（见 utils/api.js，云环境正常时会优先走云端）。
 */

const mock = require('./mock');

const KEY = {
  inited: 'cm_inited_v2',
  user: 'cm_user',
  posts: 'cm_posts',
  comments: 'cm_comments',
  likes: 'cm_likes',
  blacklist: 'cm_blacklist',
  messages: 'cm_messages',
  windows: 'cm_windows',
  reports: 'cm_reports'
};

function get(key, def) {
  try {
    const v = wx.getStorageSync(key);
    if (v === '' || v === null || v === undefined) return def;
    return v;
  } catch (e) {
    return def;
  }
}

function set(key, value) {
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch (e) {
    console.error('[store] 写入失败', key, e);
    return false;
  }
}

/** 首次启动时把种子数据灌进本地存储 */
function ensureSeed() {
  if (get(KEY.inited, false)) return;
  set(KEY.posts, mock.POSTS);
  set(KEY.comments, mock.COMMENTS);
  set(KEY.messages, mock.MESSAGES);
  set(KEY.windows, mock.WINDOWS);
  set(KEY.likes, []);
  set(KEY.blacklist, []);
  set(KEY.reports, []);
  set(KEY.user, mock.DEFAULT_USER);
  set(KEY.inited, true);
}

/** 重置为初始演示数据（"我的"页里有个入口） */
function resetDemoData() {
  try {
    Object.keys(KEY).forEach(function (k) {
      wx.removeStorageSync(KEY[k]);
    });
  } catch (e) {}
  ensureSeed();
}

/* ---------------- 用户 ---------------- */

function getUser() {
  const u = get(KEY.user, null);
  return u || Object.assign({}, mock.DEFAULT_USER);
}

function saveUser(patch) {
  const next = Object.assign({}, getUser(), patch || {});
  set(KEY.user, next);
  return next;
}

/* ---------------- 帖子 ---------------- */

function getPosts() {
  return get(KEY.posts, []);
}

function savePosts(list) {
  set(KEY.posts, list || []);
}

function findPost(id) {
  return getPosts().filter(function (p) { return p._id === id; })[0] || null;
}

function upsertPost(post) {
  const list = getPosts();
  const idx = list.findIndex(function (p) { return p._id === post._id; });
  if (idx >= 0) list[idx] = Object.assign({}, list[idx], post);
  else list.unshift(post);
  savePosts(list);
  return post;
}

/* ---------------- 评论 ---------------- */

function getComments() {
  return get(KEY.comments, []);
}

function saveComments(list) {
  set(KEY.comments, list || []);
}

function commentsOf(field, id) {
  return getComments().filter(function (c) { return c[field] === id; });
}

function addComment(comment) {
  const list = getComments();
  list.push(comment);
  saveComments(list);

  // 同步更新计数
  if (comment.postId) {
    const p = findPost(comment.postId);
    if (p) upsertPost({ _id: p._id, commentCount: (p.commentCount || 0) + 1 });
  }
  if (comment.windowId) {
    const ws = getWindows();
    const w = ws.filter(function (x) { return x._id === comment.windowId; })[0];
    if (w) {
      w.commentCount = (w.commentCount || 0) + 1;
      set(KEY.windows, ws);
    }
  }
  return comment;
}

/** 给评论点赞（纯本地，演示用） */
function likeComment(id) {
  const list = getComments();
  const c = list.filter(function (x) { return x._id === id; })[0];
  if (!c) return 0;
  c.likeCount = (c.likeCount || 0) + 1;
  set(KEY.comments, list);
  return c.likeCount;
}

/* ---------------- 点赞 ---------------- */

function getLikes() {
  return get(KEY.likes, []);
}

function isLiked(id) {
  return getLikes().indexOf(id) >= 0;
}

/** 返回 { liked, likeCount } */
function toggleLike(id) {
  const likes = getLikes();
  const post = findPost(id);
  if (!post) return { liked: false, likeCount: 0 };

  const liked = likes.indexOf(id) >= 0;
  let next;
  if (liked) {
    next = likes.filter(function (x) { return x !== id; });
    upsertPost({ _id: id, likeCount: Math.max(0, (post.likeCount || 0) - 1) });
  } else {
    next = likes.concat([id]);
    upsertPost({ _id: id, likeCount: (post.likeCount || 0) + 1 });
  }
  set(KEY.likes, next);
  const updated = findPost(id);
  return { liked: !liked, likeCount: updated ? updated.likeCount : 0 };
}

/* ---------------- 黑名单 ---------------- */

function getBlacklist() {
  return get(KEY.blacklist, []);
}

function addBlacklist(user) {
  const list = getBlacklist();
  if (list.some(function (x) { return x.openid === user.openid; })) return list;
  const next = list.concat([{ openid: user.openid, nickName: user.nickName }]);
  set(KEY.blacklist, next);
  return next;
}

function removeBlacklist(openid) {
  const next = getBlacklist().filter(function (x) { return x.openid !== openid; });
  set(KEY.blacklist, next);
  return next;
}

/* ---------------- 消息 ---------------- */

function getMessages() {
  return get(KEY.messages, []);
}

function saveMessages(list) {
  set(KEY.messages, list || []);
}

function markAllRead() {
  const list = getMessages().map(function (m) {
    return Object.assign({}, m, { read: true });
  });
  saveMessages(list);
  return list;
}

/* ---------------- 窗口 ---------------- */

function getWindows() {
  return get(KEY.windows, []);
}

/* ---------------- 举报 ---------------- */

function addReport(report) {
  const list = get(KEY.reports, []);
  list.unshift(report);
  set(KEY.reports, list);
  return report;
}

function getReports() {
  return get(KEY.reports, []);
}

module.exports = {
  KEY: KEY,
  ensureSeed: ensureSeed,
  resetDemoData: resetDemoData,
  getUser: getUser,
  saveUser: saveUser,
  getPosts: getPosts,
  savePosts: savePosts,
  findPost: findPost,
  upsertPost: upsertPost,
  getComments: getComments,
  saveComments: saveComments,
  commentsOf: commentsOf,
  addComment: addComment,
  likeComment: likeComment,
  getLikes: getLikes,
  isLiked: isLiked,
  toggleLike: toggleLike,
  getBlacklist: getBlacklist,
  addBlacklist: addBlacklist,
  removeBlacklist: removeBlacklist,
  getMessages: getMessages,
  saveMessages: saveMessages,
  markAllRead: markAllRead,
  getWindows: getWindows,
  addReport: addReport,
  getReports: getReports
};
