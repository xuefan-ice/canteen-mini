App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上基础库');
    } else {
      wx.cloud.init({
        env: 'cloud1-d9g8u0jgn930f8c1d',
        traceUser: true
      });
    }
  }
});
