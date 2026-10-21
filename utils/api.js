/**
 * 统一数据访问层
 *
 * 设计原则（很重要，答辩时可以直接讲）：
 *   1. 页面永远只调 api.xxx()，不关心数据到底来自云开发还是本地；
 *   2. 启动时先探测云环境（login + 帖子列表），能用就用云，不能用就整体降级到本地；
 *   3. 降级是「一次性」的：一旦发现云端不通，本次运行不再反复重试，
 *      避免每个页面都卡几秒超时——演示时这点体验很关键。
 *
 * 想看云端真实链路：把云函数 api 部署好、集合里插几条数据即可（见根目录 README）。
 * 想强制走本地演示：app.globalData.forceLocal = true。
 */

const store = require('./store');
const mock = require('./mock');
const util = require('./util');

let mode = 'unknown'; // unknown | cloud | local

function cloudAvailable() {
  if (!wx.cloud) return false;
  const app = getApp();
  if (app && app.globalData && app.globalData.forceLocal) return false;
  return true;
}

function remote(action, data) {
  return wx.cloud
    .callFunction({
      name: 'api',
      data: Object.assign({ action: action }, data || {})
    })
    .then(function (res) {
      const r = (res && res.result) || {};
      if (r.code !== 0) throw new Error(r.message || ('云函数返回异常：' + action));
      return r.data;
    });
}

/** 启动探测：只跑一次 */
function boot() {
  store.ensureSeed();
  if (mode !== 'unknown') return Promise.resolve(mode);

  if (!cloudAvailable()) {
    mode = 'local';
    console.log('[api] 未启用云开发，使用本地演示数据');
    return Promise.resolve(mode);
  }

  return remote('ping')
    .then(function () {
      // 云端通了还不够，集合里得真有数据，否则一样是白屏
      return remote('listPosts', { page: 1, pageSize: 1 });
    })
    .then(function (list) {
      if (list && list.length) {
        mode = 'cloud';
        console.log('[api] 已连接云开发');
      } else {
        mode = 'local';
        console.log('[api] 云端集合为空，使用本地演示数据');
      }
      return mode;
    })
    .catch(function (err) {
      mode = 'local';
      console.warn('[api] 云端不可用，切换本地演示数据：', err && err.message);
      return mode;
    });
}

function getMode() {
  return mode;
}

/** 云端调用失败时，整体切换到本地，保证后续操作都有反馈 */
function degrade(err, action) {
  console.warn('[api] ' + action + ' 云端失败，切换本地：', err && err.message);
  mode = 'local';
  const app = getApp();
  if (app && app.globalData) app.globalData.dataMode = 'local';
}

/* =======================================================================
 * 本地实现
 * ===================================================================== */

function localVisiblePosts() {
  const me = store.getUser();
  const blacklist = store.getBlacklist().map(function (b) { return b.openid; });

  return store
    .getPosts()
    .filter(function (p) {
      // 仅自己可见：别人看不到
      const mine = p.author && p.author.openid === me.openid;
      if (p.isPrivate && !mine) return false;
      // 拉黑的作者不展示
      if (p.author && blacklist.indexOf(p.author.openid) >= 0) return false;
      return true;
    })
    .map(function (p) {
      return Object.assign({}, p, {
        liked: store.isLiked(p._id),
        timeText: util.formatTime(p.createdAt)
      });
    });
}

function localListPosts(params) {
  const p = params || {};
  const page = p.page || 1;
  const pageSize = p.pageSize || 8;
  const keyword = (p.keyword || '').trim();
  const tag = p.tag || '';

  let list = localVisiblePosts();

  if (tag) {
    list = list.filter(function (x) {
      return (x.tags || []).indexOf(tag) >= 0;
    });
  }

  if (keyword) {
    const kw = keyword.toLowerCase();
    list = list.filter(function (x) {
      return (
        String(x.title || '').toLowerCase().indexOf(kw) >= 0 ||
        String(x.content || '').toLowerCase().indexOf(kw) >= 0 ||
        (x.tags || []).join(' ').toLowerCase().indexOf(kw) >= 0
      );
    });
  }

  list.sort(function (a, b) {
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  const start = (page - 1) * pageSize;
  const slice = list.slice(start, start + pageSize);

  return {
    list: slice,
    hasMore: start + slice.length < list.length,
    total: list.length
  };
}

function localGetPost(id) {
  const p = localVisiblePosts().filter(function (x) { return x._id === id; })[0];
  return p || null;
}

function localCreatePost(data) {
  const me = store.getUser();
  const post = {
    _id: util.uid('p'),
    title: data.title,
    content: data.content,
    tags: data.tags || [],
    images: data.images || [],
    author: {
      openid: me.openid,
      nickName: data.anonymous ? '匿名同学' : (me.nickName || '我'),
      level: me.level || 1,
      verified: !data.anonymous && !!me.verified
    },
    anonymous: !!data.anonymous,
    isPrivate: !!data.isPrivate,
    commentsClosed: !!data.commentsClosed,
    likeCount: 0,
    commentCount: 0,
    createdAt: Date.now()
  };
  store.upsertPost(post);

  // 发帖数 +1（等级也跟着涨）
  const postCount = (me.postCount || 0) + 1;
  const lv = util.levelInfo(postCount, me.likeCount || 0);
  store.saveUser({ postCount: postCount, level: lv.level });

  return post;
}

function localToggleLike(id) {
  return store.toggleLike(id);
}

function localListComments(params) {
  const p = params || {};
  const field = p.postId ? 'postId' : 'windowId';
  const id = p.postId || p.windowId;
  const list = store.commentsOf(field, id);
  list.sort(function (a, b) {
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  return list.map(function (c) {
    return Object.assign({}, c, { timeText: util.formatTime(c.createdAt) });
  });
}

function localAddComment(data) {
  const me = store.getUser();
  const comment = {
    _id: util.uid('c'),
    postId: data.postId || '',
    windowId: data.windowId || '',
    content: data.content,
    author: {
      openid: me.openid,
      nickName: me.nickName || '我',
      level: me.level || 1,
      verified: !!me.verified
    },
    replyTo: data.replyTo || '',
    likeCount: 0,
    createdAt: Date.now()
  };
  store.addComment(comment);
  return Object.assign({}, comment, { timeText: util.formatTime(comment.createdAt) });
}

function localListWindows(params) {
  const p = params || {};
  const list = store.getWindows().filter(function (w) {
    if (p.canteen && p.canteen !== '全部' && w.canteen !== p.canteen) return false;
    if (p.category && p.category !== '全部' && w.category !== p.category) return false;
    return true;
  });
  return list;
}

function localGetWindow(id) {
  return store.getWindows().filter(function (w) { return w._id === id; })[0] || null;
}

function localListMessages() {
  const list = store.getMessages().slice();
  list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  return list.map(function (m) {
    return Object.assign({}, m, { timeText: util.formatTime(m.createdAt) });
  });
}

function localSubmitReport(data) {
  return store.addReport(
    Object.assign({}, data, {
      _id: util.uid('r'),
      status: 'pending',
      createdAt: Date.now()
    })
  );
}

/* =======================================================================
 * 对外接口
 * ===================================================================== */

function login() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('login').catch(function (e) {
        degrade(e, 'login');
        return { openid: store.getUser().openid };
      });
    }
    return { openid: store.getUser().openid };
  });
}

function listPosts(params) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listPosts', params)
        .then(function (list) {
          if (!list || !list.length) return localListPosts(params);
          return {
            list: util.withTimeText(list),
            hasMore: list.length >= ((params && params.pageSize) || 8),
            total: -1
          };
        })
        .catch(function (e) {
          degrade(e, 'listPosts');
          return localListPosts(params);
        });
    }
    return localListPosts(params);
  });
}

function getPost(id) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('getPost', { id: id })
        .then(function (p) {
          return p ? Object.assign({}, p, { timeText: util.formatTime(p.createdAt) }) : localGetPost(id);
        })
        .catch(function (e) {
          degrade(e, 'getPost');
          return localGetPost(id);
        });
    }
    return localGetPost(id);
  });
}

function createPost(data) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('createPost', data).catch(function (e) {
        degrade(e, 'createPost');
        return localCreatePost(data);
      });
    }
    return localCreatePost(data);
  });
}

function toggleLike(id) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('toggleLike', { id: id }).catch(function (e) {
        degrade(e, 'toggleLike');
        return localToggleLike(id);
      });
    }
    return localToggleLike(id);
  });
}

function listComments(params) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listComments', params)
        .then(function (list) { return util.withTimeText(list); })
        .catch(function (e) {
          degrade(e, 'listComments');
          return localListComments(params);
        });
    }
    return localListComments(params);
  });
}

function addComment(data) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('addComment', data)
        .then(function (c) { return Object.assign({}, c, { timeText: '刚刚' }); })
        .catch(function (e) {
          degrade(e, 'addComment');
          return localAddComment(data);
        });
    }
    return localAddComment(data);
  });
}

function listWindows(params) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listWindows', params)
        .then(function (list) { return list && list.length ? list : localListWindows(params); })
        .catch(function (e) {
          degrade(e, 'listWindows');
          return localListWindows(params);
        });
    }
    return localListWindows(params);
  });
}

function getWindow(id) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('getWindow', { id: id })
        .then(function (w) { return w || localGetWindow(id); })
        .catch(function (e) {
          degrade(e, 'getWindow');
          return localGetWindow(id);
        });
    }
    return localGetWindow(id);
  });
}

function listMessages() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listMessages')
        .then(function (list) { return util.withTimeText(list); })
        .catch(function (e) {
          degrade(e, 'listMessages');
          return localListMessages();
        });
    }
    return localListMessages();
  });
}

function markMessagesRead() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('markMessagesRead')
        .then(function (list) { return util.withTimeText(list); })
        .catch(function (e) {
          degrade(e, 'markMessagesRead');
          return util.withTimeText(store.markAllRead());
        });
    }
    return util.withTimeText(store.markAllRead());
  });
}

function submitReport(data) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('createReport', data).catch(function (e) {
        degrade(e, 'createReport');
        return localSubmitReport(data);
      });
    }
    return localSubmitReport(data);
  });
}

/** 未读数，给 tabBar / 论坛页红点用 */
function getUnreadCount() {
  const list = store.getMessages();
  return list.filter(function (x) { return !x.read; }).length;
}

/** 我的数据：发帖数、获赞数、等级 */
function getMyStats() {
  const me = store.getUser();
  const mine = store.getPosts().filter(function (p) {
    return p.author && p.author.openid === me.openid;
  });
  const likeCount = mine.reduce(function (s, p) { return s + (p.likeCount || 0); }, 0);
  const postCount = mine.length || me.postCount || 0;
  const lv = util.levelInfo(postCount, likeCount);
  return {
    postCount: postCount,
    likeCount: likeCount,
    level: lv.level,
    progress: lv.progress,
    remain: lv.remain,
    isMax: lv.isMax,
    score: lv.score
  };
}

module.exports = {
  boot: boot,
  getMode: getMode,
  login: login,
  listPosts: listPosts,
  getPost: getPost,
  createPost: createPost,
  toggleLike: toggleLike,
  listComments: listComments,
  addComment: addComment,
  listWindows: listWindows,
  getWindow: getWindow,
  listMessages: listMessages,
  markMessagesRead: markMessagesRead,
  submitReport: submitReport,
  getUnreadCount: getUnreadCount,
  getMyStats: getMyStats,
  CATEGORIES: mock.CATEGORIES,
  TAGS: mock.TAGS,
  REPORT_REASONS: mock.REPORT_REASONS
};
