const api = require('../../utils/api');
const util = require('../../utils/util');
const store = require('../../utils/store');

Page({
  data: {
    post: null,
    comments: [],
    loading: true,

    commentText: '',
    replyTo: '',
    inputFocus: false,
    sending: false,

    isOwner: false,
    commentsClosed: false
  },

  onLoad(options) {
    this.postId = options.id;
    this.load();
  },

  onShow() {
    // 从举报页回来时不用刷新，这里留空即可
  },

  /* ---------------- 加载 ---------------- */

  load() {
    Promise.all([api.getPost(this.postId), api.listComments({ postId: this.postId })])
      .then((res) => {
        const post = res[0];
        if (!post) {
          this.setData({ loading: false });
          wx.showToast({ title: '帖子不存在或已删除', icon: 'none' });
          return;
        }

        const decorated = util.decoratePost(post);
        const me = store.getUser();

        this.setData({
          post: decorated,
          comments: (res[1] || []).map((c) => this.decorateComment(c)),
          loading: false,
          commentsClosed: !!post.commentsClosed,
          isOwner: !!(post.author && post.author.openid === me.openid)
        });

        wx.setNavigationBarTitle({ title: post.title.slice(0, 12) });
      })
      .catch((err) => {
        console.error('[post-detail] 加载失败', err);
        this.setData({ loading: false });
      });
  },

  decorateComment(c) {
    const a = c.author || {};
    const name = a.nickName || '同学';
    return Object.assign({}, c, {
      displayName: name,
      initial: util.avatarText(name),
      color: util.avatarColor(a.openid || name),
      timeText: c.timeText || util.formatTime(c.createdAt),
      likeText: util.shortNum(c.likeCount)
    });
  },

  /* ---------------- 图片预览 ---------------- */

  previewImage(e) {
    const index = e.currentTarget.dataset.index;
    const urls = (this.data.post.images || []).filter((i) => i.url).map((i) => i.url);
    if (!urls.length) return;
    wx.previewImage({ current: urls[index] || urls[0], urls: urls });
  },

  /* ---------------- 点赞 ---------------- */

  onLike() {
    const post = this.data.post;
    if (!post) return;

    const liked = !post.liked;
    const likeCount = Math.max(0, (post.likeCount || 0) + (liked ? 1 : -1));

    this.setData({
      'post.liked': liked,
      'post.likeCount': likeCount,
      'post.likeText': util.shortNum(likeCount)
    });
    wx.vibrateShort({ type: 'light' });

    api.toggleLike(post._id).catch((err) => {
      console.error('[post-detail] 点赞失败', err);
      this.setData({ 'post.liked': post.liked, 'post.likeCount': post.likeCount });
    });

    getApp().globalData.postsDirty = true;
  },

  onLikeComment(e) {
    const id = e.currentTarget.dataset.id;
    const count = store.likeComment(id);
    const idx = this.data.comments.findIndex((c) => c._id === id);
    if (idx >= 0) {
      this.setData({
        ['comments[' + idx + '].likeCount']: count,
        ['comments[' + idx + '].likeText']: util.shortNum(count)
      });
    }
  },

  /* ---------------- 评论 ---------------- */

  onInput(e) {
    this.setData({ commentText: e.detail.value });
  },

  onReply(e) {
    const name = e.currentTarget.dataset.name;
    this.setData({ replyTo: name, inputFocus: true });
  },

  cancelReply() {
    this.setData({ replyTo: '' });
  },

  sendComment() {
    if (this.data.commentsClosed) {
      wx.showToast({ title: '作者已关闭评论', icon: 'none' });
      return;
    }
    if (this.data.sending) return;

    const content = this.data.commentText.trim();
    if (!content) {
      wx.showToast({ title: '说点什么吧', icon: 'none' });
      return;
    }

    this.setData({ sending: true });

    api
      .addComment({
        postId: this.postId,
        content: content,
        replyTo: this.data.replyTo
      })
      .then((c) => {
        const list = [this.decorateComment(c)].concat(this.data.comments);
        this.setData({
          comments: list,
          commentText: '',
          replyTo: '',
          sending: false,
          'post.commentCount': (this.data.post.commentCount || 0) + 1,
          'post.commentText': util.shortNum((this.data.post.commentCount || 0) + 1)
        });
        getApp().globalData.postsDirty = true;
        wx.showToast({ title: '评论成功', icon: 'success' });
      })
      .catch((err) => {
        console.error('[post-detail] 评论失败', err);
        this.setData({ sending: false });
        wx.showToast({ title: '评论失败，请重试', icon: 'none' });
      });
  },

  /* ---------------- 更多操作 ---------------- */

  onMore() {
    const items = this.data.isOwner
      ? ['删除这条帖子']
      : ['举报该帖子', '加入黑名单', '复制帖子内容'];

    wx.showActionSheet({
      itemList: items,
      success: (res) => {
        if (this.data.isOwner) {
          if (res.tapIndex === 0) this.deletePost();
          return;
        }
        if (res.tapIndex === 0) this.goReport();
        else if (res.tapIndex === 1) this.addBlacklist();
        else if (res.tapIndex === 2) this.copyPost();
      }
    });
  },

  goReport() {
    wx.navigateTo({
      url:
        '/pages/report/report?targetType=post&targetId=' +
        this.postId +
        '&title=' +
        encodeURIComponent(this.data.post.title)
    });
  },

  addBlacklist() {
    const post = this.data.post;
    wx.showModal({
      title: '加入黑名单',
      content: '拉黑「' + post.displayName + '」后，将不再看到 TA 发布的帖子。',
      confirmText: '确定拉黑',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        store.addBlacklist({
          openid: post.author.openid,
          nickName: post.displayName
        });
        wx.showToast({ title: '已拉黑', icon: 'success' });
        getApp().globalData.postsDirty = true;
        setTimeout(() => wx.navigateBack(), 600);
      }
    });
  },

  copyPost() {
    wx.setClipboardData({
      data: this.data.post.title + '\n' + this.data.post.content,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  deletePost() {
    wx.showModal({
      title: '删除帖子',
      content: '删除后不可恢复，确定删除吗？',
      confirmText: '删除',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        const posts = store.getPosts().filter((p) => p._id !== this.postId);
        store.savePosts(posts);
        getApp().globalData.postsDirty = true;
        wx.showToast({ title: '已删除', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 600);
      }
    });
  },

  /* ---------------- 分享 ---------------- */

  onShareAppMessage() {
    const post = this.data.post || {};
    return {
      title: post.title || '校食谈记',
      path: '/pages/post-detail/post-detail?id=' + this.postId,
      imageUrl: (post.images && post.images[0] && post.images[0].url) || ''
    };
  },

  onShareTimeline() {
    const post = this.data.post || {};
    return {
      title: post.title || '校食谈记',
      query: 'id=' + this.postId
    };
  }
});
