const api = require('../../utils/api');

const CANTEENS = ['一食堂', '二食堂'];

Page({
  data: {
    canteens: CANTEENS,
    canteen: '一食堂',
    categories: api.CATEGORIES,
    category: '全部',

    all: [],        // 当前食堂全部窗口
    list: [],       // 按分类过滤后的窗口
    loading: true,
    summary: ''
  },

  onLoad() {
    this.loadAll();
  },

  onShow() {
    // 从窗口详情页回来，评价数可能变了
    if (this.needRefresh) {
      this.needRefresh = false;
      this.loadAll();
    }
  },

  /* ---------------- 数据 ---------------- */

  loadAll() {
    this.setData({ loading: true });
    api
      .listWindows({ canteen: this.data.canteen })
      .then((list) => {
        const windows = list || [];
        this.setData({
          all: windows,
          loading: false
        });
        this.applyFilter();
      })
      .catch((err) => {
        console.error('[window] 加载失败', err);
        this.setData({ loading: false });
      });
  },

  /** 按左侧分类过滤（数据量很小，直接在前端过滤，不做额外请求） */
  applyFilter() {
    const category = this.data.category;
    const all = this.data.all;
    const list = category === '全部'
      ? all
      : all.filter((w) => w.category === category);

    const avg = all.length
      ? (all.reduce((s, w) => s + (w.rating || 0), 0) / all.length).toFixed(1)
      : '0.0';

    this.setData({
      list: list,
      summary: all.length + ' 个窗口 · 平均分 ' + avg
    });
  },

  /* ---------------- 交互 ---------------- */

  onCanteenTap(e) {
    const canteen = e.currentTarget.dataset.canteen;
    if (canteen === this.data.canteen) return;
    this.setData({ canteen: canteen, category: '全部' });
    this.loadAll();
  },

  onCategoryTap(e) {
    const category = e.currentTarget.dataset.category;
    if (category === this.data.category) return;
    this.setData({ category: category });
    this.applyFilter();
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    this.needRefresh = true;
    wx.navigateTo({ url: '/pages/window-detail/window-detail?id=' + id });
  },

  onShareAppMessage() {
    return {
      title: '校食谈记 · ' + this.data.canteen + '窗口全览',
      path: '/pages/window/window'
    };
  }
});
