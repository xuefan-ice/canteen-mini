Page({
  data: {
    userInfo: { nickName: '未登录', avatarUrl: '' },
    postCount: 0
  },
  onShow() {
    // 第二阶段：调用 login 云函数拿 openid 后展示
  }
});
