const store = require('../../utils/store');
const util = require('../../utils/util');

Page({
  data: {
    list: []
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const list = store.getBlacklist().map((item) => ({
      openid: item.openid,
      nickName: item.nickName,
      initial: util.avatarText(item.nickName),
      color: util.avatarColor(item.openid || item.nickName)
    }));
    this.setData({ list: list });
  },

  remove(e) {
    const openid = e.currentTarget.dataset.openid;
    const nickName = e.currentTarget.dataset.name;

    wx.showModal({
      title: '移出黑名单',
      content: '移出后「' + nickName + '」的帖子会重新出现在你的列表里。',
      success: (res) => {
        if (!res.confirm) return;
        store.removeBlacklist(openid);
        this.refresh();
        getApp().globalData.postsDirty = true;
        wx.showToast({ title: '已移出', icon: 'success' });
      }
    });
  }
});
