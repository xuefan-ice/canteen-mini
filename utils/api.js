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
let syncPendingPromise = null;

function cloudAvailable() {
  if (!wx.cloud) return false;
  const app = typeof getApp === 'function' ? getApp() : null;
  if (app && app.globalData && app.globalData.forceLocal) return false;
  return true;
}

function isForcedLocal() {
  const app = typeof getApp === 'function' ? getApp() : null;
  return !!(app && app.globalData && app.globalData.forceLocal);
}

function remote(action, data) {
  return wx.cloud
    .callFunction({
      name: 'api',
      data: Object.assign({ action: action }, data || {})
    })
    .then(function (res) {
      const r = (res && res.result) || {};
      if (r.code !== 0) {
        const error = new Error(r.message || ('云函数返回异常：' + action));
        error.code = r.code;
        throw error;
      }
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
        // 上云后把消息同步到本地镜像，否则红点读的还是种子数据（永远不动）
        syncMessageCache();
        // 黑名单也同步一份到本地，列表过滤是同步读的
        syncBlacklist();
        // 云端资料为准：分配「用户xxxxxx」并矫正 openid
        syncUser();
        // 若离线期间有待同步帖子，等补发完成后再返回，首屏直接能看到已同步的帖子
        if (store.getPendingPosts().length) {
          return syncPendingPosts().then(function () { return mode; });
        }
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

/**
 * 消息本地镜像
 *
 * 红点数字是同步读本地的（getUnreadCount 要在 onShow 里立刻拿到结果），
 * 所以云端拿到消息后必须写一份到 Storage，否则云端模式下角标永远是种子数据的 3。
 */
function syncMessageCache() {
  return remote('listMessages')
    .then(function (list) {
      store.saveMessages(list || []);
    })
    .catch(function () {});
}

function getMode() {
  return mode;
}

function getPendingCount() {
  return store.getPendingPosts().length;
}

function hasCloudCache() {
  return store.getCloudPostsCache().length > 0;
}

/** 联网恢复后主动重试云端连接，并自动同步离线待发帖子 */
function retryCloud() {
  if (!cloudAvailable()) return Promise.resolve('local');
  if (mode === 'cloud') {
    return syncPendingPosts().then(function () { return 'cloud'; });
  }
  mode = 'unknown';
  return boot().then(function (m) {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.globalData) app.globalData.dataMode = m;
    return m;
  });
}

function uploadPendingImages(images) {
  const list = images || [];
  if (!list.length || !wx.cloud || typeof wx.cloud.uploadFile !== 'function') {
    return Promise.resolve(list);
  }
  const tasks = list.map(function (img, idx) {
    const url = img && img.url;
    if (!url || url.indexOf('cloud://') === 0 || /^https?:\/\//.test(url)) {
      return Promise.resolve(img);
    }
    const extMatch = String(url).match(/\.(\w+)$/);
    const ext = extMatch ? extMatch[1] : 'jpg';
    const cloudPath = 'posts/offline_' + Date.now() + '_' + idx + '.' + ext;
    return wx.cloud
      .uploadFile({ cloudPath: cloudPath, filePath: url })
      .then(function (res) {
        return res && res.fileID ? { url: res.fileID } : null;
      })
      .catch(function () {
        // 离线临时图如已被系统清理，跳过该图避免整条文字帖子永远无法同步
        return null;
      });
  });
  return Promise.all(tasks).then(function (arr) {
    return arr.filter(Boolean);
  });
}

/** 将离线期间保存在本地队列里的帖子逐条补发到云端 */
function syncPendingPosts() {
  if (mode !== 'cloud') {
    return Promise.resolve({ synced: 0, failed: 0, remaining: store.getPendingPosts().length });
  }
  const queue = store.getPendingPosts();
  if (!queue.length) {
    return Promise.resolve({ synced: 0, failed: 0, remaining: 0 });
  }
  if (syncPendingPromise) return syncPendingPromise;

  const items = queue.slice().reverse(); // 按发帖先后顺序补发
  let synced = 0;
  let failed = 0;

  let chain = Promise.resolve();
  items.forEach(function (item) {
    chain = chain.then(function () {
      return uploadPendingImages(item.images)
        .then(function (imgs) {
          return remote('createPost', {
            title: item.title,
            content: item.content,
            tags: item.tags || [],
            images: imgs,
            anonymous: !!item.anonymous,
            isPrivate: !!item.isPrivate,
            commentsClosed: !!item.commentsClosed
          });
        })
        .then(function () {
          store.removePendingPost(item._id);
          synced += 1;
        })
        .catch(function (err) {
          console.warn('[api] 离线帖子补发失败，保留待重试：', err && err.message);
          failed += 1;
        });
    });
  });

  syncPendingPromise = chain
    .then(function () {
      syncPendingPromise = null;
      if (synced > 0) {
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.globalData) app.globalData.postsDirty = true;
        if (wx && typeof wx.showToast === 'function') {
          wx.showToast({ title: '已同步 ' + synced + ' 条离线帖子', icon: 'success' });
        }
      }
      return { synced: synced, failed: failed, remaining: store.getPendingPosts().length };
    })
    .catch(function () {
      syncPendingPromise = null;
      return { synced: synced, failed: failed, remaining: store.getPendingPosts().length };
    });

  return syncPendingPromise;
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

/**
 * 本地模式下没有多用户表，只能刷新「自己」的作者信息：
 * 改完昵称头像，自己发过的帖子和评论立刻跟着变。
 */
function localFillAuthors(list) {
  const me = store.getUser();
  return (list || []).map(function (x) {
    const a = x.author || {};
    if (!a.openid || a.openid !== me.openid) return x;
    if (a.nickName === '匿名同学' || x.anonymous) return x;

    return Object.assign({}, x, {
      author: Object.assign({}, a, {
        nickName: me.nickName || a.nickName,
        avatarUrl: me.avatarUrl || '',
        level: me.level || a.level || 1,
        verified: !!me.verified
      })
    });
  });
}

/** 合并离线基础帖子池：优先展示待同步帖子 + 最近联网缓存真帖；无缓存时兜底本地演示数据 */
function getOfflineBasePosts() {
  const pending = store.getPendingPosts();
  const cached = store.getCloudPostsCache();
  const base = cached.length ? cached : store.getPosts();
  const seen = {};
  const merged = [];
  pending.concat(base).forEach(function (p) {
    if (!p || !p._id || seen[p._id]) return;
    seen[p._id] = 1;
    merged.push(p);
  });
  return merged;
}

function findOfflinePost(id) {
  const hit = getOfflineBasePosts().find(function (x) { return x._id === id; });
  if (hit) return hit;
  return store.getPosts().find(function (x) { return x._id === id; }) || null;
}

function localVisiblePosts() {
  const me = store.getUser();
  const blacklist = store.getBlacklist().map(function (b) { return b.openid; });

  return getOfflineBasePosts()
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
        liked: p.liked || store.isLiked(p._id),
        timeText: util.formatTime(p.createdAt)
      });
    });
}

/** 列表出口统一刷一次作者信息 */
function localListPostsVisible() {
  return localFillAuthors(localVisiblePosts());
}

function localListPosts(params) {
  const p = params || {};
  const page = p.page || 1;
  const pageSize = p.pageSize || 8;
  const keyword = (p.keyword || '').trim();
  const tag = p.tag || '';

  let list = localFillAuthors(localVisiblePosts());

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
        (x.tags || []).some(function (tag) {
          return String(tag).toLowerCase().indexOf(kw) >= 0;
        })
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

function postAccessError() {
  const error = new Error('该内容不可见');
  error.code = 403;
  return error;
}

function checkLocalPostAccess(id) {
  const post = findOfflinePost(id);
  if (post && post.isPrivate) {
    const openid = store.getUser().openid;
    if (!openid || !post.author || post.author.openid !== openid) {
      throw postAccessError();
    }
  }
  return post;
}

function localGetPost(id) {
  const raw = checkLocalPostAccess(id);
  if (!raw) return null;

  // 帖子存在，但作者被我拉黑了：抛错让页面显示「该内容不可见」
  const blocked = store.getBlacklist().map(function (b) { return b.openid; });
  if (raw.author && blocked.indexOf(raw.author.openid) >= 0) {
    const err = new Error('该内容不可见');
    throw err;
  }

  const hit = localVisiblePosts().filter(function (x) { return x._id === id; })[0];
  if (!hit) return null;
  return localFillAuthors([hit])[0];
}

function localCreatePost(data, opts) {
  const me = store.getUser();
  const queueForSync = !!(opts && opts.pendingSync);
  const post = {
    _id: util.uid(queueForSync ? 'pending' : 'p'),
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
    createdAt: Date.now(),
    pendingSync: queueForSync
  };
  if (queueForSync) {
    store.addPendingPost(post);
  } else {
    store.upsertPost(post);
    // 发帖数 +1（等级也跟着涨）
    const postCount = (me.postCount || 0) + 1;
    const lv = util.levelInfo(postCount, me.likeCount || 0);
    store.saveUser({ postCount: postCount, level: lv.level });
  }

  return post;
}

function localToggleLike(id) {
  checkLocalPostAccess(id);
  return store.toggleLike(id);
}

function localListComments(params) {
  const p = params || {};
  const field = p.postId ? 'postId' : 'windowId';
  const id = p.postId || p.windowId;
  if (!id || (p.postId && !checkLocalPostAccess(id))) return [];
  const list = store.commentsOf(field, id).filter(function (comment) {
    return p.postId || !comment.postId;
  });
  list.sort(function (a, b) {
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  return list.map(function (c) {
    return Object.assign({}, c, { timeText: util.formatTime(c.createdAt) });
  });
}

function localAddComment(data) {
  if (data.postId) {
    const post = checkLocalPostAccess(data.postId);
    if (post && post.commentsClosed) {
      const err = new Error('作者已关闭评论');
      err.code = 403;
      throw err;
    }
  }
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
  if (data.windowRating !== undefined) comment.windowRating = data.windowRating;
  store.addComment(comment);
  return Object.assign({}, comment, { timeText: util.formatTime(comment.createdAt) });
}

function localListWindows(params) {
  const p = params || {};
  const ratings = store.getWindowRatings();
  const list = store.getWindows().filter(function (w) {
    if (p.canteen && p.canteen !== '全部' && w.canteen !== p.canteen) return false;
    if (p.category && p.category !== '全部' && w.category !== p.category) return false;
    return true;
  });
  return list.map(function (w) {
    return Object.assign({}, w, localWindowRating(ratings[w._id]));
  });
}

function localGetWindow(id) {
  const win = store.getWindows().find(function (w) { return w._id === id; });
  return win ? Object.assign({}, win, localWindowRating(store.getWindowRatings()[id])) : null;
}

function localWindowRating(score) {
  return { myRating: score || 0, ratingSum: score || 0, ratingCount: score ? 1 : 0, localOnly: true };
}

function localListMessages() {
  const list = store.getMessages().slice();
  list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  return list.map(function (m) {
    return Object.assign({}, m, { timeText: util.formatTime(m.createdAt) });
  });
}

function localSubmitReport(data) {
  let postId = data.targetId;
  if (data.targetType === 'window') postId = '';
  if (data.targetType === 'comment') {
    const comment = store.getComments().find(function (c) { return c._id === data.targetId; });
    postId = comment && comment.postId;
  }
  const post = postId && checkLocalPostAccess(postId);
  if (post && post.isPrivate) throw postAccessError();
  const me = store.getUser();
  return store.addReport(
    Object.assign({}, data, {
      _id: util.uid('r'),
      reporter: me.openid,
      status: 'pending',
      createdAt: Date.now()
    })
  );
}

/* =======================================================================
 * 对外接口
 * ===================================================================== */

function localListMyPosts() {
  const me = store.getUser();
  return localFillAuthors(
    getOfflineBasePosts()
      .filter(function (p) { return p.pendingSync || (p.author && p.author.openid === me.openid); })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
      .map(function (p) {
        return Object.assign({}, p, {
          liked: p.liked || store.isLiked(p._id),
          mine: true,
          timeText: util.formatTime(p.createdAt)
        });
      })
  );
}

function localDeletePost(id) {
  store.removePendingPost(id);
  store.savePosts(store.getPosts().filter(function (p) { return p._id !== id; }));
  store.saveCloudPostsCache(store.getCloudPostsCache().filter(function (p) { return p._id !== id; }));
  store.saveComments(store.getComments().filter(function (c) { return c.postId !== id; }));
  return { id: id, deleted: true };
}

/** 我发布的帖子 */
function listMyPosts() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listMyPosts')
        .then(function (list) {
          return resolveCloudImages(list || []).then(function (withImg) {
            return withImg.map(function (p) {
              return Object.assign({}, p, { mine: true, timeText: util.formatTime(p.createdAt) });
            });
          });
        })
        .catch(function (e) {
          // 这里不整体降级：单个接口失败不该把整个 App 打到本地模式
          console.warn('[api] listMyPosts 失败，回落本地：', e && e.message);
          return localListMyPosts();
        });
    }
    return localListMyPosts();
  });
}

/** 删除自己的帖子（云端失败直接报错，不做本地兜底，避免"假删除"） */
function deletePost(id) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('deletePost', { id: id });
    }
    return localDeletePost(id);
  });
}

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
          if (!list || !list.length) return { list: [], hasMore: false, total: 0 };
          // 云端已经用 nin 排除了黑名单，这里再兜一次，防止指令没生效时漏出来
          return resolveCloudImages(filterBlocked(list)).then(function (withImg) {
            const decorated = util.withTimeText(withImg);
            const p = params || {};
            if (!p.keyword && !p.tag && (!p.page || p.page === 1)) {
              store.saveCloudPostsCache(decorated);
            }
            return {
              list: decorated,
              hasMore: list.length >= (p.pageSize || 8),
              total: -1
            };
          });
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
          if (!p) return localGetPost(id);
          return resolveCloudImages([p]).then(function (arr) {
            return Object.assign({}, arr[0], { timeText: util.formatTime(arr[0].createdAt) });
          });
        })
        .catch(function (e) {
          // 被拉黑的帖子不是「云端故障」，不能降级去读本地
          if (e.code === 403 || /不可见/.test(e.message || '')) throw e;
          degrade(e, 'getPost');
          return localGetPost(id);
        });
    }
    return localGetPost(id);
  });
}

function isBusinessReject(err) {
  return !!(err && (err.code === 400 || err.code === 403 || err.code === 429));
}

function createPost(data) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('createPost', data).catch(function (e) {
        if (isBusinessReject(e)) throw e;
        degrade(e, 'createPost');
        return localCreatePost(data, { pendingSync: !isForcedLocal() });
      });
    }
    return localCreatePost(data, { pendingSync: cloudAvailable() });
  });
}

function toggleLike(id) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      // 点赞失败不能切整体本地模式：那会让列表数据和云端数据源来回切，
      // 表现就是数字在 0/1 之间跳。失败直接抛给页面，由页面回滚。
      return remote('toggleLike', { id: id });
    }
    return localToggleLike(id);
  });
}

/* =======================================================================
 * 黑名单
 *
 * 存在 users 集合的 blacklist 字段里，换设备也跟着走；
 * 本地留一份镜像，因为列表和评论的过滤是同步做的，等不了异步。
 * ===================================================================== */

/** 把云端黑名单拉下来覆盖本地镜像（启动时调一次） */
function syncBlacklist() {
  return boot().then(function (m) {
    if (m !== 'cloud') return store.getBlacklist();

    return remote('listBlacklist')
      .then(function (list) {
        store.saveBlacklist(list || []);
        return store.getBlacklist();
      })
      .catch(function (e) {
        console.warn('[api] 黑名单同步失败：', e && e.message);
        return store.getBlacklist();
      });
  });
}

/** 同步读取，给过滤用 */
function getBlacklist() {
  return store.getBlacklist();
}

/** 过滤掉被我拉黑的人发的内容 */
function filterBlocked(list) {
  const blocked = store.getBlacklist().map(function (b) { return b.openid; });
  if (!blocked.length) return list || [];
  return (list || []).filter(function (item) {
    const openid = item.author && item.author.openid;
    return !openid || blocked.indexOf(openid) < 0;
  });
}

/** 拉黑：本地立刻生效，云端异步同步（支持通过 postId 匿名拉黑） */
function addBlacklist(user) {
  if (!user || (!user.openid && !user.postId)) return Promise.resolve(store.getBlacklist());

  let targetOpenid = user.openid || '';
  if (!targetOpenid && user.postId) {
    const localPost = store.findPost(user.postId);
    if (localPost && localPost.author && localPost.author.openid) {
      targetOpenid = localPost.author.openid;
    }
  }
  if (targetOpenid) {
    store.addBlacklist({ openid: targetOpenid, nickName: user.nickName || '' });
  }

  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('addBlacklist', {
        openid: user.openid || '',
        postId: user.postId || '',
        nickName: user.nickName || ''
      })
        .then(function (list) {
          if (Array.isArray(list)) store.saveBlacklist(list);
          return list;
        })
        .catch(function (e) {
          console.warn('[api] 黑名单同步到云端失败：', e && e.message);
          return null;
        });
    }
    return store.getBlacklist();
  });
}

/** 移出黑名单 */
function removeBlacklist(openid) {
  store.removeBlacklist(openid);

  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('removeBlacklist', { openid: openid }).catch(function (e) {
        console.warn('[api] 移出黑名单同步失败：', e && e.message);
        return null;
      });
    }
    return null;
  });
}

/** 本地评论列表，过滤黑名单后补时间文案 */
function localVisibleComments(params) {
  const me = store.getUser();
  const list = localFillAuthors(filterBlocked(localListComments(params))).map(function (c) {
    const likedBy = c.likedBy || [];
    const out = Object.assign({}, c, { liked: likedBy.indexOf(me.openid) >= 0 });
    delete out.likedBy;
    return out;
  });

  // 和云端保持一致：赞多的在前，同赞按时间倒序
  list.sort(function (a, b) {
    const d = (b.likeCount || 0) - (a.likeCount || 0);
    return d !== 0 ? d : (b.createdAt || 0) - (a.createdAt || 0);
  });

  return util.withTimeText(list);
}

function listComments(params) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listComments', params)
        .then(function (list) { return util.withTimeText(filterBlocked(list)); })
        .catch(function (e) {
          if (e.code === 403) throw e;
          degrade(e, 'listComments');
          return localVisibleComments(params);
        });
    }
    return localVisibleComments(params);
  });
}

/** 给评论点赞（云模式走云端，一人一次） */
function likeComment(id, requireCloud) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('likeComment', { id: id }).catch(function (e) {
        if (e.code === 403) throw e;
        console.warn('[api] 评论点赞失败：', e && e.message);
        return null;
      });
    }
    if (requireCloud) throw new Error('云端连接不可用');
    const comment = store.getComments().find(function (c) { return c._id === id; });
    if (comment && comment.postId) checkLocalPostAccess(comment.postId);
    return store.likeComment(id);
  });
}

function addComment(data, requireCloud) {
  const score = data.windowRating;
  if (score !== undefined && (data.postId || !data.windowId || !Number.isInteger(score) || score < 1 || score > 5)) {
    return Promise.reject(new Error('窗口评分应为 1 到 5 星'));
  }
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('addComment', data)
        .then(function (c) { return Object.assign({}, c, { timeText: '刚刚' }); })
        .catch(function (e) {
          if (isBusinessReject(e) || (data.windowId && !data.postId)) throw e;
          degrade(e, 'addComment');
          return localAddComment(data);
        });
    }
    if (requireCloud) throw new Error('云端连接不可用');
    if (data.windowId && !data.postId) {
      if (!localGetWindow(data.windowId)) throw new Error('云端连接不可用');
      const comment = localAddComment(data);
      const win = localGetWindow(data.windowId);
      return Object.assign({}, comment, localWindowRating(win.myRating), { windowCommentCount: win.commentCount });
    }
    return localAddComment(data);
  });
}

/** 删除自己的评论（云端会校验 openid，删不了别人的） */
function deleteComment(id) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('deleteComment', { id: id }).catch(function (e) {
        if (e.code === 403) throw e;
        degrade(e, 'deleteComment');
        return { id: id, ok: store.deleteComment(id) };
      });
    }
    const comment = store.getComments().find(function (c) { return c._id === id; });
    if (comment && comment.postId) checkLocalPostAccess(comment.postId);
    return { id: id, ok: store.deleteComment(id) };
  });
}

function listWindows(params) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listWindows', params)
        .then(function (list) {
          if (!list || !list.length) return localListWindows(params);
          return list.map(function (win) {
            if (win.cover && win.cover !== win.photo) return win;

            // 新封面随小程序打包，云端旧路径仍可供之前的版本使用。
            const bundled = mock.WINDOWS.find(function (item) {
              return item.canteen === win.canteen && item.name === win.name;
            });
            if (!bundled || !bundled.cover || bundled.cover === bundled.photo) return win;
            return Object.assign({}, win, { cover: bundled.cover });
          });
        })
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

function rateWindow(id, score, requireCloud) {
  return boot().then(function (m) {
    if (!Number.isInteger(score) || score < 1 || score > 5) throw new Error('请选择 1 到 5 星');
    if (m === 'cloud') return remote('rateWindow', { id: id, score: score });
    if (requireCloud) throw new Error('云端连接不可用');
    if (!localGetWindow(id)) throw new Error('云端连接不可用');
    store.saveWindowRating(id, score);
    return localWindowRating(score);
  });
}

function listMessages() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listMessages')
        .then(function (list) {
          // 同步本地镜像，保证红点数字与云端一致
          store.saveMessages(list || []);
          return util.withTimeText(list);
        })
        .catch(function (e) {
          degrade(e, 'listMessages');
          return localListMessages();
        });
    }
    return localListMessages();
  });
}

/** 逐条已读：点开哪条就把哪条标为已读 */
function markMessageRead(id) {
  if (!id) return Promise.resolve(null);
  // 先写本地：红点是同步读本地的，先落本地才能立刻变
  store.markMessageRead(id);
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('markMessageRead', { id: id }).catch(function (e) {
        degrade(e, 'markMessageRead');
        return null;
      });
    }
    return null;
  });
}

function markMessagesRead() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('markMessagesRead')
        .then(function (list) {
          store.saveMessages(list || []);
          return util.withTimeText(list);
        })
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
        if (e.code === 403) throw e;
        degrade(e, 'createReport');
        return localSubmitReport(data);
      });
    }
    return localSubmitReport(data);
  });
}

/* =======================================================================
 * 权限认证：学生 / 管理员
 *
 * 线上云端模式统一走云函数校验（支持云函数环境变量 ADMIN_INVITE_CODE）；
 * 本地离线演示模式使用独立演示码，避免与生产邀请码混用。
 * ===================================================================== */
const LOCAL_ADMIN_CODE = 'LOCAL2026';

function verifyStudent(data) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('verifyStudent', data).then(function (u) {
        const patch = {
          verified: true,
          role: u.role || 'student',
          realName: u.realName || data.realName,
          studentId: u.studentId || data.studentId,
          email: u.email || data.email
        };
        store.saveUser(patch);
        return patch;
      });
    }

    const patch = {
      verified: true,
      role: 'student',
      realName: data.realName,
      studentId: data.studentId,
      email: data.email
    };
    store.saveUser(patch);
    return Promise.resolve(patch);
  });
}

function verifyAdmin(code) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('verifyAdmin', { code: code }).then(function (u) {
        const patch = { verified: true, role: 'admin' };
        store.saveUser(patch);
        return patch;
      });
    }

    const input = String(code || '').trim();

    // 本地也支持一次性码：用过就作废
    const list = store.getInviteCodes().slice();
    const idx = list.findIndex(function (x) { return x.code === input && !x.used; });
    if (idx >= 0) {
      list[idx] = Object.assign({}, list[idx], { used: true, usedAt: Date.now() });
      store.saveInviteCodes(list);
      const patch = { verified: true, role: 'admin' };
      store.saveUser(patch);
      return Promise.resolve(patch);
    }

    if (input !== LOCAL_ADMIN_CODE) {
      throw new Error('邀请码无效或已被使用');
    }
    const patch = { verified: true, role: 'admin' };
    store.saveUser(patch);
    return Promise.resolve(patch);
  });
}

/** 我是不是管理员（同步读本地，启动时已从云端同步下来） */
function isAdmin() {
  return store.getUser().role === 'admin';
}

/**
 * 上传头像到云存储，并把 fileID 写回 users.avatarUrl
 *
 * 之前头像只存了 wxfile:// 本地路径：换设备就没了，帖子里的作者头像也拿不到。
 * 现在走云存储，fileID 是全局可访问的，历史帖子读 users 就能显示。
 */
function uploadAvatar(filePath) {
  if (!filePath) return Promise.resolve('');

  return boot().then(function (m) {
    if (m !== 'cloud' || !wx.cloud) return '';

    const m1 = String(filePath).match(/\.(\w+)$/);
    const ext = m1 ? m1[1] : 'jpg';
    const cloudPath = 'avatars/' + Date.now() + '_' + Math.floor(Math.random() * 100000) + '.' + ext;

    return wx.cloud
      .uploadFile({ cloudPath: cloudPath, filePath: filePath })
      .then(function (res) {
        const fileID = res && res.fileID;
        if (!fileID) return '';
        return updateProfile({ avatarUrl: fileID }).then(function () {
          return fileID;
        });
      })
      .catch(function (e) {
        console.warn('[api] 头像上传失败：', e && e.message);
        return '';
      });
  });
}

/** 生成一次性邀请码（管理员） */
function createInviteCode() {
  return boot().then(function (m) {
    if (m === 'cloud') return remote('createInviteCode');

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = Date.now() + 24 * 3600 * 1000;
    const list = store.getInviteCodes();
    list.unshift({
      code: code,
      createdAt: Date.now(),
      expiresAt: expiresAt,
      used: false,
      usedBy: '',
      usedByName: ''
    });
    store.saveInviteCodes(list);
    return { code: code, expiresAt: expiresAt };
  });
}

/** 最近的邀请码（管理员） */
function listInviteCodes() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listInviteCodes').catch(function () { return []; });
    }
    return store.getInviteCodes();
  });
}

/** 手动按 openid 加管理员 */
function addAdmin(openid) {
  return boot().then(function (m) {
    if (m === 'cloud') return remote('addAdmin', { openid: openid });
    throw new Error('本地模式不支持多管理员，请在云环境下操作');
  });
}

/** 移除管理员 */
function removeAdmin(openid) {
  return boot().then(function (m) {
    if (m === 'cloud') return remote('removeAdmin', { openid: openid });
    throw new Error('本地模式不支持多管理员，请在云环境下操作');
  });
}

/** 管理员名单（只读；增删在云开发控制台的 admins 集合里做） */
function listAdmins() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listAdmins').catch(function () { return []; });
    }
    const me = store.getUser();
    return me.role === 'admin'
      ? [{ openid: me.openid, nickName: me.nickName || '我', createdAt: Date.now() }]
      : [];
  });
}

/** 管理员：全部举报 */
function listAllReports(status) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listAllReports', { status: status || 'all' }).then(function (list) {
        return util.withTimeText(list || []);
      });
    }

    let list = store.getReports().slice();
    if (status && status !== 'all') {
      list = list.filter(function (r) { return r.status === status; });
    }
    list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    return list.map(function (r) {
      return Object.assign({}, r, { timeText: util.formatTime(r.createdAt) });
    });
  });
}

/** 管理员：处理举报（可同时删掉内容） */
function updateReportStatus(id, status, removeContent) {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('updateReportStatus', {
        id: id,
        status: status,
        removeContent: !!removeContent
      });
    }

    const report = store.updateReport(id, {
      status: status,
      handledAt: Date.now(),
      removed: !!removeContent
    });

    if (removeContent && report && report.targetId) {
      if (report.targetType === 'post') {
        store.savePosts(
          store.getPosts().filter(function (p) { return p._id !== report.targetId; })
        );
        store.saveComments(
          store.getComments().filter(function (c) { return c.postId !== report.targetId; })
        );
      } else if (report.targetType === 'comment') {
        store.deleteComment(report.targetId);
      }
    }

    return { id: id, status: status, removed: !!removeContent };
  });
}

/** 我提交过的举报 */
function localMyReports() {
  const me = store.getUser();
  return store
    .getReports()
    .filter(function (r) { return !r.reporter || r.reporter === me.openid; })
    .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
    .map(function (r) {
      return Object.assign({}, r, { timeText: util.formatTime(r.createdAt) });
    });
}

function listMyReports() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listMyReports')
        .then(function (list) {
          return util.withTimeText(list || []);
        })
        .catch(function (e) {
          console.warn('[api] 我的举报读取失败：', e && e.message);
          return localMyReports();
        });
    }
    return localMyReports();
  });
}

/** 未读数，给论坛页的小铃铛用（同步，读本地镜像） */
function getUnreadCount() {
  const list = store.getMessages();
  return list.filter(function (x) { return !x.read; }).length;
}

/**
 * 未读数（异步，云端为准）
 *
 * 论坛页 onShow 必须用这个：铃铛红点要反映「别人刚给你点的赞」，
 * 只读本地镜像的话，除非你进过消息页，否则永远是 0。
 */
function fetchUnread() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listMessages')
        .then(function (list) {
          store.saveMessages(list || []);
          return (list || []).filter(function (x) { return !x.read; }).length;
        })
        .catch(function () {
          return getUnreadCount();
        });
    }
    return getUnreadCount();
  });
}

/**
 * 把帖子里的 cloud:// 文件换成临时 https 链接
 *
 * 云存储里别人上传的图片，直接用 cloud:// 渲染在部分权限配置下会白屏，
 * 统一换一次临时链接最稳（同一批链接 2 小时内有效）。
 */
function resolveCloudImages(list) {
  const posts = list || [];
  if (!posts.length) return Promise.resolve(posts);

  const ids = [];
  posts.forEach(function (p) {
    (p.images || []).forEach(function (im) {
      const u = im && im.url;
      if (typeof u === 'string' && u.indexOf('cloud://') === 0 && ids.indexOf(u) < 0) {
        ids.push(u);
      }
    });
  });
  if (!ids.length) return Promise.resolve(posts);

  const applyMap = function (map) {
    return posts.map(function (p) {
      if (!p.images || !p.images.length) return p;
      return Object.assign({}, p, {
        images: p.images.map(function (im) {
          return im && map[im.url] ? Object.assign({}, im, { url: map[im.url] }) : im;
        })
      });
    });
  };

  return boot().then(function (m) {
    if (m !== 'cloud') return posts;

    // 走云函数签名：管理员权限，不受存储安全规则限制
    return remote('signImages', { ids: ids.slice(0, 50) })
      .then(function (arr) {
        const map = {};
        (arr || []).forEach(function (f) {
          if (f && f.tempFileURL) map[f.fileID] = f.tempFileURL;
        });
        if (Object.keys(map).length) return applyMap(map);
        return applyMap({});
      })
      .catch(function (e) {
        console.warn('[api] 图片签名失败：', e && e.message);
        return posts;
      });
  });
}

/**
 * 把云端用户资料同步到本地
 *
 * 云模式下 openid / 昵称都由云端说了算：
 *   - 昵称统一成「用户 + 6 位数字」，不再各自显示「我」
 *   - openid 对齐后，拉黑、我的发帖这些按 openid 判断的逻辑才不会错
 */
function syncUser() {
  if (mode !== 'cloud') return Promise.resolve(null);
  return remote('login')
    .then(function (res) {
      if (!res || !res.user) return null;
      const patch = {
        openid: res.openid,
        nickName: res.user.nickName,
        level: res.user.level,
        verified: !!res.user.verified,
        role: res.user.role || 'student',
        realName: res.user.realName || '',
        studentId: res.user.studentId || '',
        email: res.user.email || ''
      };
      if (res.user.avatarUrl) patch.avatarUrl = res.user.avatarUrl;
      store.saveUser(patch);
      return patch;
    })
    .catch(function (e) {
      console.warn('[api] 同步用户资料失败：', e && e.message);
      return null;
    });
}

/** 改昵称 / 头像：本地先存，云端异步同步 */
function updateProfile(patch) {
  store.saveUser(patch || {});
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('updateProfile', patch || {}).catch(function (e) {
        console.warn('[api] 资料同步到云端失败：', e && e.message);
        return null;
      });
    }
    return null;
  });
}

/** 我的数据：发帖数、获赞数、等级 */
function buildStats(postCount, likeCount) {
  const lv = util.levelInfo(postCount, likeCount);
  return {
    postCount: postCount,
    likeCount: likeCount,
    level: lv.level,
    progress: lv.progress,
    remain: lv.remain,
    isMax: lv.isMax,
    score: lv.score,
    maxLevel: lv.maxLevel
  };
}

function localStats() {
  const me = store.getUser();
  const mine = store.getPosts().filter(function (p) {
    return p.author && p.author.openid === me.openid;
  });
  const likeCount = mine.reduce(function (s, p) { return s + (p.likeCount || 0); }, 0);
  return buildStats(mine.length, likeCount);
}

/**
 * 我的数据（返回 Promise）
 * 云模式下按 openid 从云端统计，否则发帖数永远是本地那 0 条。
 */
function getMyStats() {
  return boot().then(function (m) {
    if (m === 'cloud') {
      return remote('listMyPosts')
        .then(function (list) {
          const mine = list || [];
          const likeCount = mine.reduce(function (s, p) { return s + (p.likeCount || 0); }, 0);
          return buildStats(mine.length, likeCount);
        })
        .catch(function (e) {
          console.warn('[api] 云端统计失败，回落本地：', e && e.message);
          return localStats();
        });
    }
    return localStats();
  });
}

module.exports = {
  boot: boot,
  getMode: getMode,
  retryCloud: retryCloud,
  syncPendingPosts: syncPendingPosts,
  getPendingCount: getPendingCount,
  hasCloudCache: hasCloudCache,
  login: login,
  syncUser: syncUser,
  updateProfile: updateProfile,
  uploadAvatar: uploadAvatar,
  listPosts: listPosts,
  getPost: getPost,
  createPost: createPost,
  listMyPosts: listMyPosts,
  deletePost: deletePost,
  toggleLike: toggleLike,
  listComments: listComments,
  addComment: addComment,
  likeComment: likeComment,
  deleteComment: deleteComment,
  listWindows: listWindows,
  getWindow: getWindow,
  rateWindow: rateWindow,
  listMessages: listMessages,
  markMessageRead: markMessageRead,
  markMessagesRead: markMessagesRead,
  submitReport: submitReport,
  listMyReports: listMyReports,
  verifyStudent: verifyStudent,
  verifyAdmin: verifyAdmin,
  isAdmin: isAdmin,
  listAllReports: listAllReports,
  listAdmins: listAdmins,
  createInviteCode: createInviteCode,
  listInviteCodes: listInviteCodes,
  addAdmin: addAdmin,
  removeAdmin: removeAdmin,
  updateReportStatus: updateReportStatus,
  fetchUnread: fetchUnread,
  getUnreadCount: getUnreadCount,
  syncBlacklist: syncBlacklist,
  getBlacklist: getBlacklist,
  addBlacklist: addBlacklist,
  removeBlacklist: removeBlacklist,
  getMyStats: getMyStats,
  CATEGORIES: mock.CATEGORIES,
  TAGS: mock.TAGS,
  REPORT_REASONS: mock.REPORT_REASONS
};
