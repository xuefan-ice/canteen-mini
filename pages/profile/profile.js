Page({
  data: {
    userInfo: { nickName: '未登录', avatarUrl: '' },
    postCount: 0,
    openid: '',
    hasUserInfo: false
  },

  onShow() {
    this.doLogin();
  },

  doLogin() {
    wx.cloud.callFunction({
      name: 'login'
    }).then(res => {
      console.log('登录成功：', res.result);
      if (res.result && res.result.code === 0) {
        this.setData({ openid: res.result.openid });
      }
    }).catch(err => {
      console.error('登录失败：', err);
    });
  },

  // 点按钮弹出微信授权窗
  getUserProfile() {
    wx.getUserProfile({
      desc: '用于展示个人主页',
      success: (res) => {
        console.log('用户授权信息：', res.userInfo);
        this.setData({
          userInfo: {
            nickName: res.userInfo.nickName,
            avatarUrl: res.userInfo.avatarUrl
          },
          hasUserInfo: true
        });
      },
      fail: (err) => {
        console.log('用户拒绝授权：', err);
      }
    });
  }
});
