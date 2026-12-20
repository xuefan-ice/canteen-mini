const api = require('../../utils/api');
const util = require('../../utils/util');

const MENU_NOTES = {
  '一食堂/川锦汇麻辣拌': ['米饭管饱。'],
  '一食堂/称重自选餐': ['荤素同价。'],
  '一食堂/重庆鸡公煲': [
    '2 元加菜：土豆片、茼蒿、油麦菜、大白菜、生菜、冬瓜、菠菜、豆芽、白萝卜、煎蛋',
    '3 元加菜：年糕、水晶粉、油豆腐皮、木耳、香菇、海带菜、干豆腐、宽粉、鲜蘑、娃娃菜、腐竹、冻豆腐、金针菇、鸭血、红薯、豆泡、切面、藕片',
    '4 元加菜：千叶豆腐、墨鱼味丸、鱼豆腐、培根、霞迷饺、鱼排、鸡肉火腿肠、撒尿风味牛肉丸、鹌鹑蛋、午餐肉、腊肠、波波肠、玉米肠、鱼饼、鱼籽烧、小酥肉',
    '6 元加菜：肥牛、肥羊、猪肉片'
  ]
};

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
    ratingAverage: '',
    photoPreviewOpen: false,
    photoFailed: false
  },

  onLoad(options) {
    this.windowId = options.id;
    return this.load();
  },

  load() {
    return Promise.all([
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
        win.menuNotes = MENU_NOTES[win.canteen + '/' + win.name] || [];

        this.setData({
          win: win,
          comments: (res[1] || []).map((c) => this.decorate(c)),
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
    if (this.data.sending) return;
    const score = Number(e.currentTarget.dataset.score);
    this.setData({ selectedRating: score === this.data.selectedRating ? 0 : score });
  },

  clearRating() {
    if (!this.data.sending) this.setData({ selectedRating: 0 });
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
    const { win, sending, selectedRating: score } = this.data;
    if (!win || sending) return;
    const content = this.data.content.trim();
    if (!content && !score) {
      wx.showToast({ title: '请选择星级或填写评价', icon: 'none' });
      return;
    }
    if (content && content.length < 2) {
      wx.showToast({ title: '评语至少 2 个字', icon: 'none' });
      return;
    }
    if (content && score && !win.localOnly && !win.supportsRatedReviews) {
      wx.showToast({ title: '云端更新后支持一并提交', icon: 'none' });
      return;
    }

    let request;
    this.setData({ sending: true });
    if (content) {
      const previous = this._reviewSubmission;
      if (!previous || previous.content !== content || previous.score !== score) {
        this._reviewSubmission = { content, score, id: util.uid('review') };
      }
      request = api.addComment({
        windowId: this.windowId,
        content,
        submissionId: this._reviewSubmission.id,
        ...(score ? { windowRating: score } : {})
      }, !win.localOnly);
    } else {
      request = api.rateWindow(this.windowId, score, !win.localOnly);
    }

    return request
      .then((result) => {
        const changes = {};
        const patch = { selectedRating: 0 };
        if (content) {
          this._reviewSubmission = null;
          const existing = this.data.comments.filter((comment) => comment._id !== result._id);
          changes.commentCount = typeof result.windowCommentCount === 'number'
            ? result.windowCommentCount
            : (this.data.win.commentCount || 0) + (existing.length === this.data.comments.length ? 1 : 0);
          patch.comments = [this.decorate(result)].concat(existing);
          patch.content = '';
          patch['win.commentCount'] = changes.commentCount;
        }
        if (score) {
          const { ratingCount, ratingSum, myRating } = result;
          Object.assign(changes, { ratingCount, ratingSum });
          patch['win.ratingCount'] = ratingCount;
          patch['win.ratingSum'] = ratingSum;
          patch['win.myRating'] = myRating;
          patch.ratingAverage = ratingCount ? (ratingSum / ratingCount).toFixed(1) : '';
        }
        this.setData(patch);
        this._windowChanges = Object.assign({}, this._windowChanges, changes);
        wx.showToast({ title: result.localOnly ? '评价已存本机' : '评价已提交', icon: 'success' });
      })
      .catch((err) => {
        console.error('[window-detail] 评价失败', err);
        const msg =
          err && (err.code === 400 || err.code === 403 || err.code === 429) && err.message
            ? err.message
            : '评价提交失败，请重试';
        wx.showToast({ title: msg, icon: 'none', duration: 2200 });
      })
      .finally(() => this.setData({ sending: false }));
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
