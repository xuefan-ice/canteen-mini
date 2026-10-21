const api = require('../../utils/api');
const util = require('../../utils/util');

Page({
  data: {
    win: null,
    comments: [],
    loading: true,

    content: '',
    sending: false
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
        this.setData({
          win: win,
          comments: (res[1] || []).map((c) => this.decorate(c)),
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
      timeText: c.timeText || util.formatTime(c.createdAt)
    });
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

    this.setData({ sending: true });

    api
      .addComment({ windowId: this.windowId, content: content })
      .then((c) => {
        this.setData({
          comments: [this.decorate(c)].concat(this.data.comments),
          content: '',
          sending: false,
          'win.commentCount': (this.data.win.commentCount || 0) + 1
        });
        wx.showToast({ title: '评价成功', icon: 'success' });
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
