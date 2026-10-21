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
    pageSize: 8,

    keyword: '',
    tag: '全部',
    tags: ['全部'].concat(api.TAGS),

    unread: 0
  },

  onLoad() {
    this.load(true);
  },

  onShow() {
    // 从发帖页 / 详情页回来时，列表要能看到最新结果
    this.setData({ unread: api.getUnreadCount() });
    const app = getApp();
    if (app.globalData.postsDirty) {
      app.globalData.postsDirty = false;
      this.load(true);
    }
  },

  /* ---------------- 数据加载 ---------------- */

  load(reset) {
    if (reset) {
      this.setData({ loading: true, page: 1 });
    }

    const params = {
      keyword: this.data.keyword,
      tag: this.data.tag === '全部' ? '' : this.data.tag,
      page: reset ? 1 : this.data.page,
      pageSize: this.data.pageSize
    };

    api
      .listPosts(params)
      .then((res) => {
        const list = util.decoratePosts(res.list || []);
        this.setData({
          posts: reset ? list : this.data.posts.concat(list),
          hasMore: res.hasMore,
          loading: false,
          loadingMore: false,
          page: params.page
        });
      })
      .catch((err) => {
        console.error('[forum] 加载失败', err);
        this.setData({ loading: false, loadingMore: false });
      });
  },

  onPullDownRefresh() {
    this.load(true);
    setTimeout(() => wx.stopPullDownRefresh(), 400);
  },

  onReachBottom() {
    if (!this.data.hasMore || this.data.loadingMore) return;
    this.setData({ loadingMore: true, page: this.data.page + 1 });
    this.load(false);
  },

  /* ---------------- 搜索 / 筛选 ---------------- */

  onKeywordInput(e) {
    const keyword = e.detail.value;
    this.setData({ keyword: keyword });

    // 输入防抖，避免每敲一个字就打一次接口
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this.load(true);
    }, 300);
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

    api.toggleLike(id).catch((err) => {
      console.error('[forum] 点赞失败', err);
      this.setData({
        ['posts[' + idx + '].liked']: post.liked,
        ['posts[' + idx + '].likeCount']: post.likeCount
      });
    });
  },

  onMore(e) {
    const id = e.currentTarget.dataset.id;
    const post = this.data.posts.find((p) => p._id === id);
    if (!post) return;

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

  addBlacklist(post) {
    const author = post.author || {};
    if (!author.openid) return;

    wx.showModal({
      title: '加入黑名单',
      content: '拉黑「' + post.displayName + '」后，将不再看到 TA 发布的帖子。',
      confirmText: '确定拉黑',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        store.addBlacklist({ openid: author.openid, nickName: post.displayName });
        wx.showToast({ title: '已拉黑', icon: 'success' });
        this.load(true);
      }
    });
  },

  onShareAppMessage() {
    return {
      title: '校食谈记 · 同学们都在这里聊食堂',
      path: '/pages/forum/forum'
    };
  }
});
