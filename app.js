const api = require('./utils/api');
const store = require('./utils/store');

App({
  globalData: {
    // 云开发环境 ID（在微信开发者工具「云开发」控制台里能看到）
    envId: 'cloud1-d9g8u0jgn930f8c1d',
    // 想强制用本地演示数据时，把这里改成 true
    forceLocal: false,
    // unknown / cloud / local，由 utils/api.js 探测后写入
    dataMode: 'unknown',
    unread: 0
  },

  onLaunch() {
    // 1. 先把演示数据铺好（首次启动写进 Storage）
    store.ensureSeed();

    // 2. 初始化云开发
    if (!wx.cloud) {
      console.error('当前基础库版本过低，请升级到 2.2.3 以上');
    } else {
      wx.cloud.init({
        env: this.globalData.envId,
        traceUser: true
      });
    }

    // 3. 探测数据链路，决定走云还是走本地
    api.boot().then((mode) => {
      this.globalData.dataMode = mode;
      this.refreshUnread();
      console.log('[app] 数据模式：', mode);
    });

    // 4. 监听网络恢复：飞行模式切回联网后自动重连云端并补发离线待同步帖子
    if (typeof wx.onNetworkStatusChange === 'function') {
      wx.onNetworkStatusChange((res) => {
        if (res && res.isConnected && api.getMode() !== 'cloud') {
          api.retryCloud().then((mode) => {
            this.globalData.dataMode = mode;
            if (mode === 'cloud') {
              this.globalData.postsDirty = true;
              this.refreshUnread();
            }
          });
        }
      });
    }
  },

  /** 刷新未读消息数，给论坛页的小铃铛用 */
  refreshUnread() {
    const n = api.getUnreadCount();
    this.globalData.unread = n;
    return n;
  }
});
