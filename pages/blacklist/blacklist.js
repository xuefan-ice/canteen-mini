const api = require('../../utils/api');
const util = require('../../utils/util');

Page({
  data: {
    list: []
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    // 云端模式下先把黑名单拉下来再渲染；本地模式直接读镜像
    api
      .syncBlacklist()
      .then((raw) => {
        const list = (raw || []).map((item) => ({
          openid: item.openid,
          nickName: item.nickName,
          initial: util.avatarText(item.nickName),
          color: util.avatarColor(item.openid || item.nickName),
          timeText: item.createdAt ? util.formatTime(item.createdAt) : ''
        }));
        this.setData({ list: list });
      })
      .catch(() => this.setData({ list: [] }));
  },

  remove(e) {
    const openid = e.currentTarget.dataset.openid;
    const nickName = e.currentTarget.dataset.name;

    wx.showModal({
      title: '移出黑名单',
      content: '移出后「' + nickName + '」的帖子会重新出现在你的列表里。',
      success: (res) => {
        if (!res.confirm) return;
        api.removeBlacklist(openid).then(() => {
          this.refresh();
          getApp().globalData.postsDirty = true;
          wx.showToast({ title: '已移出', icon: 'success' });
        });
      }
    });
  }
});
