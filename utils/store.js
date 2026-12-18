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
  windowRatings: 'cm_window_ratings',
  reports: 'cm_reports',
  inviteCodes: 'cm_invite_codes',
  windowSeedVersion: 'cm_window_seed',
  cloudPostsCache: 'cm_cloud_posts_cache',
  pendingPosts: 'cm_pending_posts'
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
  if (!get(KEY.inited, false)) {
    set(KEY.posts, mock.POSTS);
    set(KEY.comments, mock.COMMENTS);
    set(KEY.messages, mock.MESSAGES);
    set(KEY.windows, mock.WINDOWS);
    set(KEY.likes, []);
    set(KEY.blacklist, []);
    set(KEY.reports, []);
    set(KEY.user, mock.DEFAULT_USER);
    set(KEY.windowSeedVersion, mock.WINDOW_SEED_VERSION);
    set(KEY.inited, true);
    return;
  }

  // 老用户：窗口是静态配置，版本变了就整体替换。
  // 只动 windows，不碰帖子 / 评论 / 黑名单这些用户数据。
  if (get(KEY.windowSeedVersion, '') !== mock.WINDOW_SEED_VERSION) {
    const previous = new Map(getWindows().map((w) => [w._id, w]));
    const windows = mock.WINDOWS.map((w) => {
      const old = previous.get(w._id);
      return old && old.canteen === w.canteen && old.name === w.name
        ? Object.assign({}, w, { commentCount: old.commentCount || 0 })
        : w;
    });
    set(KEY.windows, windows);
    set(KEY.windowSeedVersion, mock.WINDOW_SEED_VERSION);
  }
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

/* ---------------- 离线缓存与待同步队列（BUG-16 方案 B） ---------------- */

function getCloudPostsCache() {
  return get(KEY.cloudPostsCache, []);
}

function saveCloudPostsCache(list) {
  set(KEY.cloudPostsCache, (list || []).slice(0, 30));
}

function getPendingPosts() {
  return get(KEY.pendingPosts, []);
}

function savePendingPosts(list) {
  set(KEY.pendingPosts, list || []);
}

function addPendingPost(post) {
  const list = getPendingPosts();
  list.unshift(post);
  savePendingPosts(list);
  return post;
}

function removePendingPost(id) {
  const next = getPendingPosts().filter(function (p) { return p._id !== id; });
  savePendingPosts(next);
  return next;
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
  if (!set(KEY.comments, list.concat(comment))) throw new Error('本机评价保存失败');

  if (comment.postId) {
    const p = findPost(comment.postId);
    if (p) upsertPost({ _id: p._id, commentCount: (p.commentCount || 0) + 1 });
  }
  if (comment.windowId) {
    const windows = getWindows();
    const updated = windows.map((w) => w._id === comment.windowId
      ? Object.assign({}, w, { commentCount: (w.commentCount || 0) + 1 })
      : w);
    if (!set(KEY.windows, updated)) {
      set(KEY.comments, list);
      throw new Error('本机窗口评价保存失败');
    }
    if (comment.windowRating) {
      try {
        saveWindowRating(comment.windowId, comment.windowRating);
      } catch (err) {
        set(KEY.windows, windows);
        set(KEY.comments, list);
        throw err;
      }
    }
  }
  return comment;
}

/** 给评论/评价点赞：再点一次取消，返回 { id, likeCount, liked } */
function likeComment(id) {
  const me = getUser();
  const list = getComments();
  const c = list.filter(function (x) { return x._id === id; })[0];
  if (!c) return { id: id, likeCount: 0, liked: false };

  const likedBy = c.likedBy || [];
  const has = likedBy.indexOf(me.openid) >= 0;

  if (has) {
    c.likedBy = likedBy.filter(function (o) { return o !== me.openid; });
    c.likeCount = Math.max(0, (c.likeCount || 0) - 1);
  } else {
    c.likedBy = likedBy.concat([me.openid]);
    c.likeCount = (c.likeCount || 0) + 1;
  }

  set(KEY.comments, list);
  return { id: id, likeCount: c.likeCount, liked: !has };
}

/** 删除评论，同时把帖子 / 窗口的评论数减回去 */
function deleteComment(id) {
  const list = getComments();
  const c = list.filter(function (x) { return x._id === id; })[0];
  if (!c) return false;

  saveComments(list.filter(function (x) { return x._id !== id; }));

  if (c.postId) {
    const p = findPost(c.postId);
    if (p) {
      upsertPost({
        _id: p._id,
        commentCount: Math.max(0, (p.commentCount || 0) - 1)
      });
    }
  }
  if (c.windowId) {
    const ws = getWindows();
    const w = ws.filter(function (x) { return x._id === c.windowId; })[0];
    if (w) {
      w.commentCount = Math.max(0, (w.commentCount || 0) - 1);
      set(KEY.windows, ws);
    }
  }
  return true;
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

/** 云端黑名单同步下来后整体覆盖本地镜像 */
function saveBlacklist(list) {
  set(KEY.blacklist, (list || []).map(function (x) {
    return {
      openid: x.openid,
      nickName: x.nickName || '',
      createdAt: x.createdAt || 0
    };
  }));
  return getBlacklist();
}

function addBlacklist(user) {
  const list = getBlacklist();
  if (list.some(function (x) { return x.openid === user.openid; })) return list;
  const next = list.concat([
    { openid: user.openid, nickName: user.nickName, createdAt: Date.now() }
  ]);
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

/** 逐条已读：只把指定 id 的消息标为已读，其余保持原状 */
function markMessageRead(id) {
  const list = getMessages().map(function (m) {
    return m._id === id ? Object.assign({}, m, { read: true }) : m;
  });
  saveMessages(list);
  return list;
}

/* ---------------- 窗口 ---------------- */

function getWindows() {
  return get(KEY.windows, []);
}

function getWindowRatings() {
  return get(KEY.windowRatings, {});
}

function saveWindowRating(id, score) {
  const ratings = Object.assign({}, getWindowRatings(), { [id]: score });
  if (!set(KEY.windowRatings, ratings)) throw new Error('本机评分保存失败');
}

/* ---------------- 举报 ---------------- */

function addReport(report) {
  const list = get(KEY.reports, []);
  list.unshift(report);
  set(KEY.reports, list);
  return report;
}

/* ---------------- 邀请码（本地演示用） ---------------- */

function getInviteCodes() {
  return get(KEY.inviteCodes, []);
}

function saveInviteCodes(list) {
  set(KEY.inviteCodes, list || []);
}

function getReports() {
  return get(KEY.reports, []);
}

function saveReports(list) {
  set(KEY.reports, list || []);
}

/** 改一条举报的状态（本地模式用） */
function updateReport(id, patch) {
  const list = getReports().map(function (r) {
    return r._id === id ? Object.assign({}, r, patch || {}) : r;
  });
  saveReports(list);
  return list.filter(function (r) { return r._id === id; })[0] || null;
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
  getCloudPostsCache: getCloudPostsCache,
  saveCloudPostsCache: saveCloudPostsCache,
  getPendingPosts: getPendingPosts,
  savePendingPosts: savePendingPosts,
  addPendingPost: addPendingPost,
  removePendingPost: removePendingPost,
  getComments: getComments,
  saveComments: saveComments,
  commentsOf: commentsOf,
  addComment: addComment,
  likeComment: likeComment,
  deleteComment: deleteComment,
  getLikes: getLikes,
  isLiked: isLiked,
  toggleLike: toggleLike,
  getBlacklist: getBlacklist,
  saveBlacklist: saveBlacklist,
  addBlacklist: addBlacklist,
  removeBlacklist: removeBlacklist,
  getMessages: getMessages,
  saveMessages: saveMessages,
  markAllRead: markAllRead,
  markMessageRead: markMessageRead,
  getWindows: getWindows,
  getWindowRatings: getWindowRatings,
  saveWindowRating: saveWindowRating,
  addReport: addReport,
  getReports: getReports,
  getInviteCodes: getInviteCodes,
  saveInviteCodes: saveInviteCodes,
  saveReports: saveReports,
  updateReport: updateReport
};
