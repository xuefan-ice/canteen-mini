const api = require('../../utils/api');
const util = require('../../utils/util');

Page({
  data: {
    win: null,
    comments: [],
    loading: true,

    content: '',
    sending: false,
    menuExpanded: false,
    stars: [1, 2, 3, 4, 5],
    selectedRating: 0,
    ratingSaving: false,
    ratingAverage: '',
    photoPreviewOpen: false,
    photoFailed: false
  },

  onLoad(options) {
    this.windowId = options.id;
    this.load();
  },

  load() {
    Promise.all([
      api.getWindow(this.windowId),
      api.listComments({ windowId: this.windowId })
    ])
      .then((res) => {
        const win = res[0];
        if (!win) {
          this.setData({ loading: false });
          wx.showToast({ title: '窗口不存在', icon: 'none' });
          return;
        }
        // 菜单太长（有的窗口 30 多种），默认只露前 12 项
        win.menuPreview = (win.menu || []).slice(0, 12);
        win.menuMore = (win.menu || []).length > 12;

        this.setData({
          win: win,
          comments: (res[1] || []).map((c) => this.decorate(c)),
          selectedRating: win.myRating || 0,
          ratingAverage: win.ratingCount ? (win.ratingSum / win.ratingCount).toFixed(1) : '',
          loading: false
        });
        wx.setNavigationBarTitle({ title: win.name });
      })
      .catch((err) => {
        console.error('[window-detail] 加载失败', err);
        this.setData({ loading: false });
      });
  },

  decorate(c) {
    const a = c.author || {};
    const name = a.nickName || '同学';
    return Object.assign({}, c, {
      displayName: name,
      initial: util.avatarText(name),
      color: util.avatarColor(a.openid || name),
      timeText: c.timeText || util.formatTime(c.createdAt),
      likeText: util.shortNum(c.likeCount || 0),
      liked: !!c.liked
    });
  },

  /** 评价点赞：再点一次取消 */
  onLikeComment(e) {
    const id = e.currentTarget.dataset.id;
    const pending = this._pendingLikes || (this._pendingLikes = new Set());
    if (!id || pending.has(id)) return;
    pending.add(id);
    return api.likeComment(id, !this.data.win.localOnly)
      .then((result) => {
        if (!result || typeof result.likeCount !== 'number') throw new Error('点赞未成功');
        const index = this.data.comments.findIndex((comment) => comment._id === id);
        if (index < 0) return;
        this.setData({
          ['comments[' + index + '].liked']: !!result.liked,
          ['comments[' + index + '].likeCount']: result.likeCount,
          ['comments[' + index + '].likeText']: util.shortNum(result.likeCount)
        });
      })
      .catch(() => {
        wx.showToast({ title: '点赞失败，请重试', icon: 'none' });
      })
      .then(() => {
        pending.delete(id);
      });
  },

  onRatingTap(e) {
    if (this.data.ratingSaving) return;
    this.setData({ selectedRating: Number(e.currentTarget.dataset.score) });
  },

  saveRating() {
    const { win, selectedRating, ratingSaving } = this.data;
    if (!win || !selectedRating || ratingSaving || selectedRating === win.myRating) return;

    this.setData({ ratingSaving: true });
    return api.rateWindow(this.windowId, selectedRating, !win.localOnly)
      .then(({ ratingCount, ratingSum, myRating, localOnly }) => {
        this.setData({
          'win.ratingCount': ratingCount,
          'win.ratingSum': ratingSum,
          'win.myRating': myRating,
          ratingAverage: (ratingSum / ratingCount).toFixed(1),
          ratingSaving: false
        });
        this._windowChanges = Object.assign({}, this._windowChanges, { ratingCount, ratingSum });
        wx.showToast({ title: localOnly ? '评分已存本机' : '评分已保存', icon: 'success' });
      })
      .catch(() => {
        this.setData({ ratingSaving: false });
        wx.showToast({ title: '评分保存失败，请重试', icon: 'none' });
      });
  },

  /** 展开 / 收起完整菜单 */
  toggleMenu() {
    const win = this.data.win;
    if (!win) return;
    const expanded = !this.data.menuExpanded;
    this.setData({
      menuExpanded: expanded,
      'win.menuPreview': expanded ? win.menu : (win.menu || []).slice(0, 12)
    });
  },

  previewPhoto() {
    const photo = this.data.win && this.data.win.photo;
    if (photo && !this.data.photoFailed) this.setData({ photoPreviewOpen: true });
  },

  closePhoto() {
    this.setData({ photoPreviewOpen: false });
  },

  onPhotoError() {
    this.setData({ photoFailed: true, photoPreviewOpen: false });
  },

  onUnload() {
    if (!this._windowChanges) return;
    getApp().globalData.windowPatch = {
      id: this.windowId,
      changes: this._windowChanges
    };
  },

  /* ---------------- 打电话 ---------------- */

  callPhone() {
    const phone = this.data.win && this.data.win.phone;
    if (!phone) return;
    wx.makePhoneCall({
      phoneNumber: phone.replace(/-/g, ''),
      fail: () => {}
    });
  },

  /* ---------------- 发表评价 ---------------- */

  onInput(e) {
    this.setData({ content: e.detail.value });
  },

  send() {
    if (this.data.sending) return;

    const content = this.data.content.trim();
    if (content.length < 2) {
      wx.showToast({ title: '说两句再发吧', icon: 'none' });
      return;
    }

    if (!this._reviewSubmission || this._reviewSubmission.content !== content) {
      this._reviewSubmission = { content, id: util.uid('review') };
    }
    this.setData({ sending: true });

    return api
      .addComment({
        windowId: this.windowId,
        content: content,
        submissionId: this._reviewSubmission.id
      }, !this.data.win.localOnly)
      .then((c) => {
        this._reviewSubmission = null;
        const commentCount = typeof c.windowCommentCount === 'number'
          ? c.windowCommentCount
          : (this.data.win.commentCount || 0) + 1;
        this.setData({
          comments: [this.decorate(c)].concat(this.data.comments),
          content: this.data.content.trim() === content ? '' : this.data.content,
          sending: false,
          'win.commentCount': commentCount
        });
        this._windowChanges = Object.assign({}, this._windowChanges, { commentCount });
        wx.showToast({ title: c.localOnly ? '评价已存本机' : '评价成功', icon: 'success' });
      })
      .catch((err) => {
        console.error('[window-detail] 评价失败', err);
        this.setData({ sending: false });
        wx.showToast({ title: '发送失败，请重试', icon: 'none' });
      });
  },

  goReport() {
    wx.navigateTo({
      url:
        '/pages/report/report?targetType=window&targetId=' +
        this.windowId +
        '&title=' +
        encodeURIComponent(this.data.win.name)
    });
  },

  onShareAppMessage() {
    const win = this.data.win || {};
    return {
      title: (win.name || '食堂窗口') + ' · 人均 ¥' + (win.avgPrice || '?'),
      path: '/pages/window-detail/window-detail?id=' + this.windowId
    };
  }
});
