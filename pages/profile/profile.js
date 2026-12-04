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
    score: 0,
    maxLevel: 10,
    postCount: 0,
    likeCount: 0,
    blCount: 0,

    dataModeText: '',
    version: 'v0.5.2'
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const user = store.getUser();
    const mode = api.getMode();

    const pending = api.getPendingCount();
    let modeText = '本地演示数据';
    if (mode === 'cloud') {
      modeText = '云开发已连接';
    } else if (pending > 0) {
      modeText = '离线模式（' + pending + ' 条待同步）';
    } else if (api.hasCloudCache()) {
      modeText = '离线缓存模式';
    }

    this.setData({
      user: user,
      initial: util.avatarText(user.nickName),
      dataModeText: modeText
    });

    // 黑名单人数：云端模式先同步一次，入口上直接显示「N 人」
    api
      .syncBlacklist()
      .then((list) => this.setData({ blCount: (list || []).length }))
      .catch(() => {});

    // 统计是异步的：云模式下要按 openid 从云端数，不能只数本地
    api
      .getMyStats()
      .then((stats) => {
        // 云端资料通常在启动后几百毫秒才同步回来，这里顺带取一次最新昵称
        const latest = store.getUser();
        this.setData({
          level: stats.level,
          progress: stats.progress,
          remain: stats.remain,
          isMax: stats.isMax,
          score: stats.score || 0,
          maxLevel: stats.maxLevel || 10,
          postCount: stats.postCount,
          likeCount: stats.likeCount,
          user: latest,
          initial: util.avatarText(latest.nickName)
        });
      })
      .catch((err) => console.error('[profile] 统计失败', err));
  },

  /* ---------------- 头像 / 昵称 ---------------- */

  changeAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;

        // 先本地生效，界面立刻响应
        store.saveUser({ avatarUrl: path });
        getApp().globalData.postsDirty = true;
        this.refresh();
        wx.showToast({ title: '头像已更新', icon: 'success' });

        // 再上传云存储：拿到 fileID 后写回，换设备 / 历史帖子才认得到
        api.uploadAvatar(path).then((fileID) => {
          if (!fileID) return;
          store.saveUser({ avatarUrl: fileID });
          getApp().globalData.postsDirty = true;
          this.refresh();
        });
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
        // 本地先存，云端异步同步，换设备也能带上
        api.updateProfile({ nickName: name.slice(0, 12) }).then(() => {
          getApp().globalData.postsDirty = true;
          that.refresh();
          wx.showToast({ title: '已保存', icon: 'success' });
        });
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

  goMyReports() {
    wx.navigateTo({ url: '/pages/my-reports/my-reports' });
  },

  goAdminReports() {
    wx.navigateTo({ url: '/pages/admin-reports/admin-reports' });
  },

  goInfo(e) {
    const type = e.currentTarget.dataset.type;
    wx.navigateTo({ url: '/pages/info/info?type=' + type });
  },

  goMyPosts() {
    wx.navigateTo({ url: '/pages/my-posts/my-posts' });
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
