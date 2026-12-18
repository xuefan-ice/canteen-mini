const api = require('../../utils/api');
const util = require('../../utils/util');
const store = require('../../utils/store');

Page({
  data: {
    posts: [],
    loading: true,
    loadingMore: false,
    hasMore: true,
    page: 1,
    pageSize: 20,

    keyword: '',
    tag: '全部',
    tags: ['全部'].concat(api.TAGS),

    unread: 0,
    isOffline: false,
    offlineText: ''
  },

  onLoad() {
    this.load(true);
  },

  onUnload() {
    this.invalidateLoad();
  },

  onShow() {
    // 从发帖页 / 详情页 / 消息页回来时，列表和红点都要看到最新结果
    this.refreshUnread();
    this.refreshOfflineState();

    const app = getApp();
    if (app.globalData.postsDirty) {
      app.globalData.postsDirty = false;
      this.refreshTop();
    }
  },

  refreshOfflineState() {
    const mode = api.getMode();
    if (mode !== 'local') {
      if (this.data.isOffline) this.setData({ isOffline: false, offlineText: '' });
      return;
    }
    const pending = api.getPendingCount();
    let text = '当前离线 · 展示本地演示数据';
    if (pending > 0) {
      text = '当前离线 · 有 ' + pending + ' 条帖子待联网同步';
    } else if (api.hasCloudCache()) {
      text = '当前离线 · 展示最近缓存的真实帖子';
    }
    this.setData({ isOffline: true, offlineText: text });
  },

  onRetryOnline() {
    wx.showLoading({ title: '正在重连…', mask: true });
    api
      .retryCloud()
      .then((mode) => {
        wx.hideLoading();
        this.refreshOfflineState();
        this.refreshUnread();
        if (mode === 'cloud') {
          this.load(true);
          wx.showToast({ title: '已恢复云端连接', icon: 'success' });
        } else {
          wx.showToast({ title: '当前仍无网络连接', icon: 'none' });
        }
      })
      .catch(() => {
        wx.hideLoading();
        wx.showToast({ title: '重连失败，请检查网络', icon: 'none' });
      });
  },

  /**
   * 静默刷新第一页：更新已有条目的赞数/评论数，把新帖插到顶部，
   * 但不重置列表长度和顺序 —— 否则从详情返回会跳回顶部。
   */
  refreshTop() {
    if (this.data.loading) return;
    const version = this._loadVersion;
    api
      .listPosts({
        keyword: this.data.keyword,
        tag: this.data.tag === '全部' ? '' : this.data.tag,
        page: 1,
        pageSize: this.data.pageSize
      })
      .then((res) => {
        if (version !== this._loadVersion) return;
        const fresh = util.decoratePosts(res.list || []);
        const byId = {};
        fresh.forEach((p) => { byId[p._id] = p; });

        // 第一页范围内的旧项：最新数据里有就更新，没有说明被删了，从列表移除
        const headCount = this.data.pageSize;
        const head = this.data.posts.slice(0, headCount);
        const tail = this.data.posts.slice(headCount);

        const headIds = {};
        head.forEach((p) => { headIds[p._id] = 1; });

        const tailIds = {};
        tail.forEach((p) => { tailIds[p._id] = 1; });

        const keptHead = head
          .filter((p) => byId[p._id])
          .map((p) => byId[p._id]);

        // 真正的新帖：不在旧头部，也不在已加载的尾部里，避免重复
        const added = fresh.filter((p) => !headIds[p._id] && !tailIds[p._id]);

        const update = { posts: added.concat(keptHead, tail) };
        if (this.data.page === 1) update.hasMore = res.hasMore;
        this.setData(update);
      })
      .catch((err) => console.error('[forum] 静默刷新失败', err));
  },

  /** 红点以云端为准：别人刚点的赞、刚发的评论，切回本页就能看到 */
  refreshUnread() {
    api
      .fetchUnread()
      .then((n) => {
        this.setData({ unread: n });
        getApp().globalData.unread = n;
      })
      .catch(() => {});
  },

  /* ---------------- 数据加载 ---------------- */

  invalidateLoad() {
    clearTimeout(this._timer);
    this._timer = null;
    this._loadVersion = (this._loadVersion || 0) + 1;
  },

  load(reset) {
    if (reset) {
      this.invalidateLoad();
      this.setData({ loading: true, loadingMore: false });
    } else {
      this.setData({ loadingMore: true });
    }

    const version = this._loadVersion;
    const params = {
      keyword: this.data.keyword.trim(),
      tag: this.data.tag === '全部' ? '' : this.data.tag,
      page: reset ? 1 : this.data.page + 1,
      pageSize: this.data.pageSize
    };

    return api
      .listPosts(params)
      .then((res) => {
        if (version !== this._loadVersion) return;
        const list = util.decoratePosts(res.list || []);
        this.setData({
          posts: reset ? list : this.data.posts.concat(list),
          hasMore: res.hasMore,
          loading: false,
          loadingMore: false,
          page: params.page
        });
        this.refreshOfflineState();
      })
      .catch((err) => {
        if (version !== this._loadVersion) return;
        console.error('[forum] 加载失败', err);
        if (reset) this.setData({ posts: [], hasMore: false, page: 1 });
        this.setData({ loading: false, loadingMore: false });
      });
  },

  onPullDownRefresh() {
    const prep = api.getMode() !== 'cloud' ? api.retryCloud().catch(() => 'local') : Promise.resolve('cloud');
    prep
      .then(() => {
        this.refreshOfflineState();
        this.refreshUnread();
        return this.load(true);
      })
      .finally(() => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    if (this.data.loading || this.data.loadingMore || !this.data.hasMore) return;
    this.load(false);
  },

  /* ---------------- 搜索 / 筛选 ---------------- */

  onKeywordInput(e) {
    this.invalidateLoad();
    this.setData({ keyword: e.detail.value, loading: true, loadingMore: false });
    this._timer = setTimeout(() => {
      this.load(true);
    }, 300);
  },

  onSearchConfirm(e) {
    this.setData({ keyword: e.detail.value.trim() });
    this.load(true);
  },

  onClearKeyword() {
    this.setData({ keyword: '' });
    this.load(true);
  },

  onTagTap(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag === this.data.tag) return;
    this.setData({ tag: tag });
    this.load(true);
  },

  /* ---------------- 交互 ---------------- */

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/post-detail/post-detail?id=' + id });
  },

  goCreate() {
    wx.navigateTo({ url: '/pages/post-create/post-create' });
  },

  goMessage() {
    wx.navigateTo({ url: '/pages/message/message' });
  },

  onLike(e) {
    const id = e.currentTarget.dataset.id;
    const idx = this.data.posts.findIndex((p) => p._id === id);
    if (idx < 0) return;

    // 上一次请求还没回来就再点，会发出两个 toggle，结果由执行顺序决定，
    // 数字就会来回跳。这里直接忽略重复点击。
    this._likePending = this._likePending || {};
    if (this._likePending[id]) return;
    this._likePending[id] = true;

    // 先本地反馈，再落库，点起来才跟手
    const post = this.data.posts[idx];
    const liked = !post.liked;
    const likeCount = Math.max(0, (post.likeCount || 0) + (liked ? 1 : -1));
    this.setData({
      ['posts[' + idx + '].liked']: liked,
      ['posts[' + idx + '].likeCount']: likeCount,
      ['posts[' + idx + '].likeText']: util.shortNum(likeCount)
    });
    wx.vibrateShort({ type: 'light' });

    const finish = () => { delete this._likePending[id]; };

    api
      .toggleLike(id)
      .then((res) => {
        // 以服务端为准：万一本地的 liked 是旧状态，这里一次性纠正
        const index = this.data.posts.findIndex((p) => p._id === id);
        if (index >= 0 && res && typeof res.likeCount === 'number') {
          this.setData({
            ['posts[' + index + '].liked']: !!res.liked,
            ['posts[' + index + '].likeCount']: res.likeCount,
            ['posts[' + index + '].likeText']: util.shortNum(res.likeCount)
          });
        }
        finish();
      })
      .catch((err) => {
        console.error('[forum] 点赞失败', err);
        const index = this.data.posts.findIndex((p) => p._id === id);
        if (index >= 0) {
          this.setData({
            ['posts[' + index + '].liked']: post.liked,
            ['posts[' + index + '].likeCount']: post.likeCount,
            ['posts[' + index + '].likeText']: util.shortNum(post.likeCount || 0)
          });
        }
        finish();
      });
  },

  onMore(e) {
    const id = e.currentTarget.dataset.id;
    const post = this.data.posts.find((p) => p._id === id);
    if (!post) return;

    // 自己的帖子：直接给删除；别人的：举报 / 拉黑
    const me = store.getUser();
    const mine = post.mine || (post.author && post.author.openid === me.openid);

    if (mine) {
      wx.showActionSheet({
        itemList: ['删除这条帖子'],
        itemColor: '#E2615F',
        success: (res) => {
          if (res.tapIndex === 0) this.confirmDelete(post);
        }
      });
      return;
    }

    wx.showActionSheet({
      itemList: ['举报该帖子', '加入黑名单'],
      success: (res) => {
        if (res.tapIndex === 0) {
          wx.navigateTo({
            url:
              '/pages/report/report?targetType=post&targetId=' +
              id +
              '&title=' +
              encodeURIComponent(post.title)
          });
        } else if (res.tapIndex === 1) {
          this.addBlacklist(post);
        }
      }
    });
  },

  confirmDelete(post) {
    wx.showModal({
      title: '删除帖子',
      content: '「' + post.title + '」删除后不可恢复，确定吗？',
      confirmText: '删除',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '删除中…', mask: true });
        api
          .deletePost(post._id)
          .then(() => {
            wx.hideLoading();
            wx.showToast({ title: '已删除', icon: 'success' });
            this.load(true);
          })
          .catch((err) => {
            console.error('[forum] 删除失败', err);
            wx.hideLoading();
            wx.showToast({ title: '删除失败，请重试', icon: 'none' });
          });
      }
    });
  },

  addBlacklist(post) {
    const author = post.author || {};
    if (!author.openid && !post._id) return;

    wx.showModal({
      title: '加入黑名单',
      content: '拉黑「' + post.displayName + '」后，将不再看到 TA 发布的帖子。',
      confirmText: '确定拉黑',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        api
          .addBlacklist({
            openid: author.openid || '',
            postId: post._id || '',
            nickName: post.displayName
          })
          .then(() => {
            wx.showToast({ title: '已拉黑', icon: 'success' });
            this.load(true);
          });
      }
    });
  },

  onShareAppMessage() {
    return {
      title: '校食坛记 · 同学们都在这里聊食堂',
      path: '/pages/forum/forum'
    };
  }
});
