const api = require('../../utils/api');
const store = require('../../utils/store');

const STATUS_TEXT = { pending: '待处理', handled: '已处理', rejected: '已驳回' };
const TYPE_TEXT = { post: '帖子', comment: '评论', window: '窗口' };

Page({
  data: {
    list: [],
    filter: 'pending',
    loading: true,

    admins: [],
    adminCount: 0,
    showAdmins: false,
    codes: [],
    myOpenid: ''
  },

  onShow() {
    // 不是管理员就退回去，别让人停在空白页
    if (!api.isAdmin()) {
      wx.showToast({ title: '需要管理员权限', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 800);
      return;
    }
    this.setData({ myOpenid: (store.getUser() || {}).openid || '' });
    this.load();
    this.loadAdmins();
  },

  loadAdmins() {
    api
      .listAdmins()
      .then((list) => {
        this.setData({ admins: list || [], adminCount: (list || []).length });
      })
      .catch(() => {});

    api
      .listInviteCodes()
      .then((list) => {
        this.setData({ codes: (list || []).slice(0, 5) });
      })
      .catch(() => {});
  },

  /** 生成一次性邀请码，生成后弹出来方便复制 */
  createCode() {
    api
      .createInviteCode()
      .then((res) => {
        if (!res || !res.code) {
          wx.showToast({ title: '生成失败', icon: 'none' });
          return;
        }
        this.loadAdmins();
        wx.showModal({
          title: '一次性邀请码',
          content: res.code + '\n24 小时内有效，用一次就作废。',
          confirmText: '复制',
          success: (r) => {
            if (!r.confirm) return;
            wx.setClipboardData({
              data: res.code,
              success: () => wx.showToast({ title: '已复制', icon: 'success' })
            });
          }
        });
      })
      .catch((err) => {
        wx.showToast({ title: (err && err.message) || '生成失败', icon: 'none' });
      });
  },

  /** 手动按 openid 加管理员 */
  addAdminByOpenid() {
    wx.showModal({
      title: '添加管理员',
      editable: true,
      placeholderText: '粘贴对方的 openid',
      success: (res) => {
        if (!res.confirm) return;
        const openid = String(res.content || '').trim();
        if (!openid) return;

        wx.showLoading({ title: '添加中…', mask: true });
        api
          .addAdmin(openid)
          .then((r) => {
            wx.hideLoading();
            this.loadAdmins();
            wx.showToast({ title: '已添加 ' + ((r && r.nickName) || ''), icon: 'success' });
          })
          .catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: (err && err.message) || '添加失败', icon: 'none' });
          });
      }
    });
  },

  /** 移除管理员 */
  removeAdmin(e) {
    const openid = e.currentTarget.dataset.openid;
    const name = e.currentTarget.dataset.name || '这个人';

    wx.showModal({
      title: '移除管理员',
      content: '移除后「' + name + '」立刻失去管理权限，帖子等内容不受影响。',
      confirmText: '移除',
      confirmColor: '#E2615F',
      success: (res) => {
        if (!res.confirm) return;
        api
          .removeAdmin(openid)
          .then(() => {
            this.loadAdmins();
            wx.showToast({ title: '已移除', icon: 'success' });
          })
          .catch((err) => {
            wx.showToast({ title: (err && err.message) || '移除失败', icon: 'none' });
          });
      }
    });
  },

  toggleAdmins() {
    this.setData({ showAdmins: !this.data.showAdmins });
  },

  previewReportImage(e) {
    const id = e.currentTarget.dataset.id;
    const index = Number(e.currentTarget.dataset.index) || 0;
    const item = this.data.list.find((r) => r._id === id);
    const urls = (item && item.images) || [];
    if (!urls.length) return;
    wx.previewImage({ current: urls[index] || urls[0], urls: urls });
  },

  switchFilter(e) {
    const filter = e.currentTarget.dataset.filter;
    if (filter === this.data.filter) return;
    this.setData({ filter: filter, loading: true }, () => this.load());
  },

  load() {
    api
      .listAllReports(this.data.filter)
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
        console.error('[admin-reports] 加载失败', err);
        this.setData({ list: [], loading: false });
        wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
      });
  },

  /** 确认违规：可以只标记，也可以顺手删掉内容 */
  handlePass(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.list.find((r) => r._id === id);
    if (!item) return;

    wx.showActionSheet({
      itemList: ['标记为已处理', '删除该内容并处理'],
      success: (res) => {
        const removeContent = res.tapIndex === 1;
        this.apply(id, 'handled', removeContent);
      }
    });
  },

  handleReject(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '驳回举报',
      content: '表示经核实不构成违规，举报人会看到「已驳回」。',
      confirmText: '驳回',
      success: (res) => {
        if (!res.confirm) return;
        this.apply(id, 'rejected', false);
      }
    });
  },

  apply(id, status, removeContent) {
    wx.showLoading({ title: '处理中…', mask: true });

    api
      .updateReportStatus(id, status, removeContent)
      .then((res) => {
        wx.hideLoading();
        const tip = res && res.removed ? '已处理并删除' : status === 'handled' ? '已标记处理' : '已驳回';
        wx.showToast({ title: tip, icon: 'success' });

        // 本地先动，避免整页重新拉取时闪一下
        const list = this.data.list
          .map((r) =>
            r._id === id
              ? Object.assign({}, r, {
                  status: status,
                  statusText: STATUS_TEXT[status],
                  statusClass: status
                })
              : r
          )
          .filter((r) => this.data.filter === 'all' || r.status === 'pending');

        this.setData({ list: list });
        getApp().globalData.postsDirty = true;
      })
      .catch((err) => {
        wx.hideLoading();
        console.error('[admin-reports] 处理失败', err);
        wx.showToast({ title: (err && err.message) || '处理失败', icon: 'none' });
      });
  }
});
