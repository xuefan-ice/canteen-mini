const api = require('../../utils/api');

const STATUS_TEXT = { pending: '待处理', handled: '已处理', rejected: '已驳回' };
const TYPE_TEXT = { post: '帖子', comment: '评论', window: '窗口' };

Page({
  data: {
    list: [],
    loading: true
  },

  onShow() {
    this.load();
  },

  load() {
    api
      .listMyReports()
      .then((list) => {
        const rows = (list || []).map((r) =>
          Object.assign({}, r, {
            statusText: STATUS_TEXT[r.status] || '待处理',
            statusClass: r.status || 'pending',
            typeText: TYPE_TEXT[r.targetType] || '内容',
            timeText: r.timeText || ''
          })
        );
        this.setData({ list: rows, loading: false });
      })
      .catch((err) => {
        console.error('[my-reports] 加载失败', err);
        this.setData({ list: [], loading: false });
      });
  },

  /** 举报的是帖子时，能点回去看 */
  openTarget(e) {
    const item = this.data.list[Number(e.currentTarget.dataset.index)];
    if (!item || item.targetType !== 'post' || !item.targetId) return;
    wx.navigateTo({ url: '/pages/post-detail/post-detail?id=' + item.targetId });
  }
});
