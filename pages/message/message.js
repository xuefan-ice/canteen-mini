const api = require('../../utils/api');
const util = require('../../utils/util');

Page({
  data: {
    tab: 'like',        // like | comment | system
    likeList: [],
    commentList: [],
    systemList: [],
    list: [],
    loading: true,
    // 标签上的红字 = 未读数（不是总条数），看完就该消失
    likeUnread: 0,
    commentUnread: 0,
    systemUnread: 0,
    unread: 0
  },

  onLoad() {
    this.load();
  },

  onUnload() {
    getApp().refreshUnread();
  },

  load() {
    api
      .listMessages()
      .then((list) => {
        const decorated = (list || []).map((m) => {
          const name = (m.from && m.from.nickName) || '同学';
          return Object.assign({}, m, {
            initial: util.avatarText(name),
            color: util.avatarColor(name),
            timeText: m.timeText || util.formatTime(m.createdAt),
            actionText:
              m.type === 'system'
                ? '系统通知'
                : m.type === 'like'
                  ? m.windowId
                    ? '赞了你的窗口评价'
                    : m.target === 'comment' ? '赞了你的评论' : '赞了你的帖子'
                  : m.isReply
                    ? '回复了你的评论'
                    : '评论了你的帖子'
          });
        });

        const likeList = decorated.filter((m) => m.type === 'like');
        const commentList = decorated.filter((m) => m.type === 'comment');
        const systemList = decorated.filter((m) => m.type === 'system');

        this.setData({
          likeList: likeList,
          commentList: commentList,
          systemList: systemList,
          likeUnread: likeList.filter((m) => !m.read).length,
          commentUnread: commentList.filter((m) => !m.read).length,
          systemUnread: systemList.filter((m) => !m.read).length,
          unread: decorated.filter((m) => !m.read).length,
          loading: false
        });
        this.switchTab(this.data.tab);
      })
      .catch((err) => {
        console.error('[message] 加载失败', err);
        this.setData({ loading: false });
      });
  },

  switchTab(tab, likeList, commentList, systemList) {
    const likes = likeList || this.data.likeList;
    const comments = commentList || this.data.commentList;
    const systems = systemList || this.data.systemList;
    const map = { like: likes, comment: comments, system: systems };
    this.setData({
      tab: tab,
      list: map[tab] || []
    });
  },

  onTabTap(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.tab) return;
    this.switchTab(tab);
  },

  /* ---------------- 逐条已读 ---------------- */

  /**
   * 点开一条消息才把它标为已读，红点随之 3 -> 2 -> 1。
   * 先把本页数据改掉（视觉立即生效），再落库/上云。
   */
  markRead(id) {
    if (!id) return;
    const hit = (m) => (m._id === id ? Object.assign({}, m, { read: true }) : m);
    const likeList = this.data.likeList.map(hit);
    const commentList = this.data.commentList.map(hit);
    const systemList = this.data.systemList.map(hit);
    const likeUnread = likeList.filter((m) => !m.read).length;
    const commentUnread = commentList.filter((m) => !m.read).length;
    const systemUnread = systemList.filter((m) => !m.read).length;

    this.setData({
      likeList: likeList,
      commentList: commentList,
      systemList: systemList,
      likeUnread: likeUnread,
      commentUnread: commentUnread,
      systemUnread: systemUnread,
      unread: likeUnread + commentUnread + systemUnread
    });
    this.switchTab(this.data.tab, likeList, commentList, systemList);

    api
      .markMessageRead(id)
      .then(() => getApp().refreshUnread())
      .catch((err) => console.error('[message] 标记已读失败', err));
  },

  /** 一键已读：三个 tab 一起清，红点全部归零 */
  onReadAll() {
    if (!this.data.unread) {
      wx.showToast({ title: '没有未读消息', icon: 'none' });
      return;
    }

    const all = (m) => Object.assign({}, m, { read: true });
    const likeList = this.data.likeList.map(all);
    const commentList = this.data.commentList.map(all);
    const systemList = this.data.systemList.map(all);

    this.setData({
      likeList: likeList,
      commentList: commentList,
      systemList: systemList,
      likeUnread: 0,
      commentUnread: 0,
      systemUnread: 0,
      unread: 0
    });
    this.switchTab(this.data.tab, likeList, commentList, systemList);
    wx.showToast({ title: '已全部标记为已读', icon: 'success' });

    api
      .markMessagesRead()
      .then(() => getApp().refreshUnread())
      .catch((err) => console.error('[message] 一键已读失败', err));
  },

  openMessage(e) {
    const { id: msgId, postId, windowId } = e.currentTarget.dataset;

    // 点开即已读：不等跳转结果
    this.markRead(msgId);

    if (windowId) {
      wx.navigateTo({ url: '/pages/window-detail/window-detail?id=' + encodeURIComponent(windowId) });
    } else if (postId) {
      wx.navigateTo({ url: '/pages/post-detail/post-detail?id=' + encodeURIComponent(postId) });
    }
  }
});
