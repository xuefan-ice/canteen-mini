const api = require('../../utils/api');
const util = require('../../utils/util');
const store = require('../../utils/store');

Page({
  data: {
    user: { nickName: '我', avatarUrl: '', verified: false },
    initial: '我',
    level: 1,
    progress: 0,
    remain: 20,
    isMax: false,
    postCount: 0,
    likeCount: 0,

    dataModeText: '',
    version: 'v0.2.0'
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const user = store.getUser();
    const stats = api.getMyStats();
    const mode = api.getMode();

    this.setData({
      user: user,
      initial: util.avatarText(user.nickName),
      level: stats.level,
      progress: stats.progress,
      remain: stats.remain,
      isMax: stats.isMax,
      postCount: stats.postCount,
      likeCount: stats.likeCount,
      dataModeText: mode === 'cloud' ? '云开发已连接' : '本地演示数据'
    });
  },

  /* ---------------- 头像 / 昵称 ---------------- */

  changeAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        const fs = wx.getFileSystemManager();
        const dest = wx.env.USER_DATA_PATH + '/avatar_' + Date.now() + '.jpg';

        const save = () => {
          store.saveUser({ avatarUrl: path });
          this.refresh();
          wx.showToast({ title: '头像已更新', icon: 'success' });
        };

        try {
          fs.saveFile({
            tempFilePath: path,
            filePath: dest,
            success: (r) => {
              store.saveUser({ avatarUrl: r.savedFilePath });
              this.refresh();
              wx.showToast({ title: '头像已更新', icon: 'success' });
            },
            fail: save
          });
        } catch (e) {
          save();
        }
      }
    });
  },

  editNickname() {
    const that = this;
    wx.showModal({
      title: '修改昵称',
      editable: true,
      placeholderText: '2-12 个字',
      content: this.data.user.nickName,
      success: (res) => {
        if (!res.confirm) return;
        const name = (res.content || '').trim();
        if (name.length < 2) {
          wx.showToast({ title: '昵称至少 2 个字', icon: 'none' });
          return;
        }
        store.saveUser({ nickName: name.slice(0, 12) });
        that.refresh();
        wx.showToast({ title: '已保存', icon: 'success' });
      }
    });
  },

  /* ---------------- 页面跳转 ---------------- */

  goAuth() {
    wx.navigateTo({ url: '/pages/auth/auth' });
  },

  goBlacklist() {
    wx.navigateTo({ url: '/pages/blacklist/blacklist' });
  },

  goInfo(e) {
    const type = e.currentTarget.dataset.type;
    wx.navigateTo({ url: '/pages/info/info?type=' + type });
  },

  goMyPosts() {
    wx.switchTab({ url: '/pages/forum/forum' });
  },

  /* ---------------- 演示工具 ---------------- */

  resetDemo() {
    wx.showModal({
      title: '重置演示数据',
      content: '会清空本地发帖、评论、点赞记录，恢复成初始演示数据。方便答辩前重新走一遍流程。',
      confirmText: '重置',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        store.resetDemoData();
        getApp().globalData.postsDirty = true;
        this.refresh();
        wx.showToast({ title: '已重置', icon: 'success' });
      }
    });
  }
});
