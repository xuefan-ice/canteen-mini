const api = require('../../utils/api');
const util = require('../../utils/util');

Page({
  data: {
    tab: 'like',        // like | comment
    likeList: [],
    commentList: [],
    list: [],
    loading: true,
    likeCount: 0,
    commentCount: 0,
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
            actionText: m.type === 'like' ? '赞了你的帖子' : '评论了你的帖子'
          });
        });

        const likeList = decorated.filter((m) => m.type === 'like');
        const commentList = decorated.filter((m) => m.type === 'comment');

        this.setData({
          likeList: likeList,
          commentList: commentList,
          likeCount: likeList.length,
          commentCount: commentList.length,
          unread: decorated.filter((m) => !m.read).length,
          loading: false
        });
        this.switchTab(this.data.tab);

        // 停留 1 秒后再标记已读，先让用户看到未读高亮
        setTimeout(() => {
          api.markMessagesRead();
          this.setData({ unread: 0 });
        }, 1000);
      })
      .catch((err) => {
        console.error('[message] 加载失败', err);
        this.setData({ loading: false });
      });
  },

  switchTab(tab) {
    this.setData({
      tab: tab,
      list: tab === 'like' ? this.data.likeList : this.data.commentList
    });
  },

  onTabTap(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.tab) return;
    this.switchTab(tab);
  },

  goPost(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/post-detail/post-detail?id=' + id });
  }
});
