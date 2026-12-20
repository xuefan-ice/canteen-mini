const api = require('../../utils/api');
const util = require('../../utils/util');
const store = require('../../utils/store');

Page({
  data: {
    post: null,
    comments: [],
    loading: true,
    unavailable: false,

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
        if (post.isPrivate) wx.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] });

        this.setData({
          post: decorated,
          comments: (res[1] || []).map((c) => this.decorateComment(c)),
          loading: false,
          commentsClosed: !!post.commentsClosed,
          isOwner: typeof post.mine === 'boolean'
            ? post.mine
            : !!(post.author && post.author.openid === me.openid)
        });

        wx.setNavigationBarTitle({ title: post.title.slice(0, 12) });
      })
      .catch((err) => {
        if (err && (err.code === 403 || /不可见/.test(err.message || ''))) {
          this.setData({ post: null, comments: [], loading: false, unavailable: true });
          return;
        }
        console.error('[post-detail] 加载失败', err);
        this.setData({ loading: false });
      });
  },

  decorateComment(c) {
    const a = c.author || {};
    const name = a.nickName || '同学';
    const me = store.getUser();
    return Object.assign({}, c, {
      displayName: name,
      initial: util.avatarText(name),
      color: util.avatarColor(a.openid || name),
      timeText: c.timeText || util.formatTime(c.createdAt),
      likeText: util.shortNum(c.likeCount || 0),
      liked: !!c.liked,
      // 只有自己的评论才显示删除
      mine: !!a.openid && a.openid === me.openid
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

    // 请求未返回时忽略再次点击，避免两个 toggle 打架
    if (this._likePending) return;
    this._likePending = true;

    const liked = !post.liked;
    const likeCount = Math.max(0, (post.likeCount || 0) + (liked ? 1 : -1));

    this.setData({
      'post.liked': liked,
      'post.likeCount': likeCount,
      'post.likeText': util.shortNum(likeCount)
    });
    wx.vibrateShort({ type: 'light' });

    api
      .toggleLike(post._id)
      .then((res) => {
        if (res && typeof res.likeCount === 'number') {
          this.setData({
            'post.liked': !!res.liked,
            'post.likeCount': res.likeCount,
            'post.likeText': util.shortNum(res.likeCount)
          });
        }
        this._likePending = false;
        getApp().globalData.postsDirty = true;
      })
      .catch((err) => {
        console.error('[post-detail] 点赞失败', err);
        this.setData({
          'post.liked': post.liked,
          'post.likeCount': post.likeCount,
          'post.likeText': util.shortNum(post.likeCount || 0)
        });
        this._likePending = false;
      });
  },

  onLikeComment(e) {
    const id = e.currentTarget.dataset.id;
    const idx = this.data.comments.findIndex((c) => c._id === id);
    if (idx < 0) return;

    this._cmtLikePending = this._cmtLikePending || {};
    if (this._cmtLikePending[id]) return;
    this._cmtLikePending[id] = true;

    const item = this.data.comments[idx];
    const finish = () => { delete this._cmtLikePending[id]; };

    // 状态未知时不做乐观更新，直接等服务端（否则会 1→2→0 地跳）
    if (typeof item.liked !== 'boolean') {
      api.likeComment(id).then((res) => {
        const curIdx = this.data.comments.findIndex((c) => c._id === id);
        if (curIdx >= 0 && res && typeof res.likeCount === 'number') {
          this.setData({
            ['comments[' + curIdx + '].liked']: !!res.liked,
            ['comments[' + curIdx + '].likeCount']: res.likeCount,
            ['comments[' + curIdx + '].likeText']: util.shortNum(res.likeCount)
          });
        }
        finish();
      }).catch((err) => {
        console.error('[post-detail] 评论点赞失败', err);
        finish();
      });
      return;
    }

    const liked = !item.liked;
    const count = Math.max(0, (item.likeCount || 0) + (liked ? 1 : -1));

    // 先改界面，手感跟手；失败再回滚
    this.setData({
      ['comments[' + idx + '].liked']: liked,
      ['comments[' + idx + '].likeCount']: count,
      ['comments[' + idx + '].likeText']: util.shortNum(count)
    });

    api
      .likeComment(id)
      .then((res) => {
        const curIdx = this.data.comments.findIndex((c) => c._id === id);
        if (curIdx >= 0 && res && typeof res.likeCount === 'number') {
          this.setData({
            ['comments[' + curIdx + '].liked']: !!res.liked,
            ['comments[' + curIdx + '].likeCount']: res.likeCount,
            ['comments[' + curIdx + '].likeText']: util.shortNum(res.likeCount)
          });
        }
        finish();
      })
      .catch((err) => {
        console.error('[post-detail] 评论点赞失败', err);
        const curIdx = this.data.comments.findIndex((c) => c._id === id);
        if (curIdx >= 0) {
          this.setData({
            ['comments[' + curIdx + '].liked']: !!item.liked,
            ['comments[' + curIdx + '].likeCount']: item.likeCount || 0,
            ['comments[' + curIdx + '].likeText']: util.shortNum(item.likeCount || 0)
          });
        }
        finish();
      });
  },

  /* ---------------- 分享 ---------------- */

  /**
   * 未认证的小程序会被微信拦掉转发（open-type="share" 直接禁用）。
   * 所以这里不依赖平台能力，改成把帖子内容复制到剪贴板，粘贴到哪都能发。
   * 如果以后主体完成认证，把 wxml 里这个 view 换回
   * <button open-type="share"> 就能恢复原生卡片。
   */
  onShare() {
    const post = this.data.post;
    if (!post || post.isPrivate) return;

    const brief = String(post.content || '').replace(/\s+/g, ' ').slice(0, 60);
    const text =
      '【校食坛记】' +
      post.title +
      '\n' +
      brief +
      (post.content && post.content.length > 60 ? '…' : '') +
      '\n—— 来自「校食坛记」校园食堂交流小程序';

    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '内容已复制，可粘贴发送', icon: 'none' });
      },
      fail: () => {
        wx.showToast({ title: '复制失败，请重试', icon: 'none' });
      }
    });
  },

  /* ---------------- 评论 ---------------- */

  onInput(e) {
    this.setData({ commentText: e.detail.value });
  },

  cancelReply() {
    this.setData({ replyTo: '', replyToOpenid: '' });
  },

  /** 评论右下角的「···」：自己的四项，别人的三项 */
  onCommentMore(e) {
    const index = Number(e.currentTarget.dataset.index);
    const item = this.data.comments[index];
    if (!item) return;

    const actions = [];
    const a = item.author || {};
    // item.mine 由 decorateComment 给出；这里再按 openid 兜一次，防止数据没走装饰
    const isMine = item.mine || (!!a.openid && a.openid === store.getUser().openid);
    if (isMine) actions.push('删除评论');
    actions.push('回复');
    if (!this.data.post.isPrivate && !isMine) actions.push('举报', '拉黑');

    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        const label = actions[res.tapIndex];
        if (label === '删除评论') {
          this.confirmDeleteComment(item);
        } else if (label === '回复') {
          const a = item.author || {};
          this.setData({
            replyTo: item.displayName,
            replyToOpenid: a.openid || '',
            inputFocus: true
          });
        } else if (label === '举报') {
          this.reportComment(item);
        } else if (label === '拉黑') {
          this.blacklistComment(item);
        }
      }
    });
  },

  /** 删除自己的评论 */
  confirmDeleteComment(item) {
    if (!item || !item._id) return;

    wx.showModal({
      title: '删除评论',
      content: '删除后不可恢复，确定删除吗？',
      confirmText: '删除',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;

        api
          .deleteComment(item._id)
          .then((r) => {
            if (r && r.ok === false) {
              wx.showToast({ title: '删除失败，请重试', icon: 'none' });
              return;
            }
            const list = this.data.comments.filter((c) => c._id !== item._id);
            const count = Math.max(0, (this.data.post.commentCount || 0) - 1);
            this.setData({
              comments: list,
              'post.commentCount': count,
              'post.commentText': util.shortNum(count)
            });
            getApp().globalData.postsDirty = true;
            wx.showToast({ title: '已删除', icon: 'success' });
          })
          .catch((err) => {
            console.error('[post-detail] 删除评论失败', err);
            wx.showToast({ title: '删除失败', icon: 'none' });
          });
      }
    });
  },

  /** 举报一条评论：targetType 传 comment，标题用评论摘要 */
  reportComment(item) {
    if (!item || !this.data.post || this.data.post.isPrivate) return;
    const brief = String(item.content || '').slice(0, 20);
    wx.navigateTo({
      url:
        '/pages/report/report?targetType=comment&targetId=' +
        item._id +
        '&title=' +
        encodeURIComponent(brief)
    });
  },

  /** 拉黑评论作者 */
  blacklistComment(item) {
    const a = (item && item.author) || {};
    if (!a.openid) return;

    wx.showModal({
      title: '加入黑名单',
      content: '拉黑「' + item.displayName + '」后，谈论列表里不再显示 TA 的帖子。',
      confirmText: '确定拉黑',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        api
          .addBlacklist({ openid: a.openid, nickName: item.displayName })
          .then(() => {
            const list = this.data.comments.filter((c) => !(c.author && c.author.openid === a.openid));
            this.setData({ comments: list });
            getApp().globalData.postsDirty = true;
            wx.showToast({ title: '已拉黑', icon: 'success' });
          });
      }
    });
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
        replyTo: this.data.replyTo,
        replyToOpenid: this.data.replyToOpenid || ''
      })
      .then((c) => {
        const list = [this.decorateComment(c)].concat(this.data.comments);
        this.setData({
          comments: list,
          commentText: '',
          replyTo: '',
          replyToOpenid: '',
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
        const msg =
          err && (err.code === 400 || err.code === 403 || err.code === 429) && err.message
            ? err.message
            : '评论失败，请重试';
        wx.showToast({ title: msg, icon: 'none', duration: 2200 });
      });
  },

  /* ---------------- 更多操作 ---------------- */

  onMore() {
    if (!this.data.post || (this.data.post.isPrivate && !this.data.isOwner)) return;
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
    const post = this.data.post;
    if (!post || post.isPrivate) return;
    wx.navigateTo({
      url:
        '/pages/report/report?targetType=post&targetId=' +
        this.postId +
        '&title=' +
        encodeURIComponent(post.title)
    });
  },

  addBlacklist() {
    const post = this.data.post;
    const author = (post && post.author) || {};
    if (!author.openid && !(post && post._id)) return;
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
            getApp().globalData.postsDirty = true;
            setTimeout(() => wx.navigateBack(), 600);
          })
          .catch((err) => {
            console.error('[post-detail] 拉黑失败', err);
            wx.showToast({ title: (err && err.message) || '拉黑失败，请重试', icon: 'none' });
          });
      }
    });
  },

  copyPost() {
    if (!this.data.post || this.data.post.isPrivate) return;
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
        wx.showLoading({ title: '删除中…', mask: true });
        // 走统一数据层：云端删云端，本地删本地
        api
          .deletePost(this.postId)
          .then(() => {
            wx.hideLoading();
            getApp().globalData.postsDirty = true;
            wx.showToast({ title: '已删除', icon: 'success' });
            setTimeout(() => wx.navigateBack(), 600);
          })
          .catch((err) => {
            console.error('[post-detail] 删除失败', err);
            wx.hideLoading();
            wx.showToast({ title: '删除失败，请重试', icon: 'none' });
          });
      }
    });
  },

  /* ---------------- 分享 ---------------- */

  onShareAppMessage() {
    const post = this.data.post;
    if (!post || post.isPrivate) return { title: '校食坛记', path: '/pages/forum/forum' };
    return {
      title: post.title || '校食坛记',
      path: '/pages/post-detail/post-detail?id=' + this.postId,
      imageUrl: (post.images && post.images[0] && post.images[0].url) || ''
    };
  },

  onShareTimeline() {
    const post = this.data.post;
    if (!post || post.isPrivate) return { title: '校食坛记', query: '' };
    return {
      title: post.title || '校食坛记',
      query: 'id=' + this.postId
    };
  }
});
