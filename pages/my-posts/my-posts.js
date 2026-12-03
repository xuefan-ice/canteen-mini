const api = require('../../utils/api');
const util = require('../../utils/util');

Page({
  data: {
    list: [],
    loading: true
  },

  onShow() {
    this.load();
  },

  load() {
    this.setData({ loading: true });
    api
      .listMyPosts()
      .then((list) => {
        const items = (list || []).map((p) => util.decoratePost(p));
        this.setData({ list: items, loading: false });
      })
      .catch((err) => {
        console.error('[my-posts] 加载失败', err);
        this.setData({ loading: false });
      });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/post-detail/post-detail?id=' + id });
  },

  goCreate() {
    wx.navigateTo({ url: '/pages/post-create/post-create' });
  },

  /* ---------------- 操作（三点菜单） ---------------- */

  onMore(e) {
    const id = e.currentTarget.dataset.id;
    const post = this.data.list.filter((p) => p._id === id)[0];
    if (!post) return;

    wx.showActionSheet({
      itemList: ['删除这条帖子'],
      itemColor: '#E2615F',
      success: (res) => {
        if (res.tapIndex === 0) this.confirmDelete(post);
      }
    });
  },

  confirmDelete(post) {
    wx.showModal({
      title: '删除帖子',
      content: '「' + post.title + '」删除后不可恢复，确定吗？',
      confirmText: '删除',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '删除中…', mask: true });
        api
          .deletePost(post._id)
          .then(() => {
            wx.hideLoading();
            wx.showToast({ title: '已删除', icon: 'success' });
            getApp().globalData.postsDirty = true;
            this.load();
          })
          .catch((err) => {
            console.error('[my-posts] 删除失败', err);
            wx.hideLoading();
            wx.showToast({ title: '删除失败，请重试', icon: 'none' });
          });
      }
    });
  }
});
