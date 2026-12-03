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
    summary: '',
    loadFailed: false
  },

  onLoad(options) {
    if (options && options.canteen === '2') {
      this.setData({ canteen: CANTEENS[1] });
    }
    this.loadAll();
  },

  onShow() {
    const app = getApp();
    const patch = app.globalData.windowPatch;
    if (!patch) return;

    app.globalData.windowPatch = null;

    const hit = (w) =>
      w._id === patch.id ? Object.assign({}, w, patch.changes) : w;

    this.setData({ all: this.data.all.map(hit) });
    this.applyFilter();
  },

  /* ---------------- 数据 ---------------- */

  loadAll() {
    // 快速切换食堂时，先发的请求可能后回来，把新数据覆盖掉。
    // 用序号标记，只认最后一次请求的结果。
    const seq = (this._loadSeq || 0) + 1;
    this._loadSeq = seq;
    const canteen = this.data.canteen;

    this.setData({ loading: true, loadFailed: false, summary: '' });
    api
      .listWindows({ canteen: canteen })
      .then((list) => {
        if (seq !== this._loadSeq) return;
        this.setData({
          all: list || [],
          loading: false
        });
        this.applyFilter();
      })
      .catch((err) => {
        if (seq !== this._loadSeq) return;
        console.error('[window] 加载失败', err);
        this.setData({ all: [], list: [], summary: '', loading: false, loadFailed: true });
      });
  },

  /** 按左侧分类过滤（数据量很小，直接在前端过滤，不做额外请求） */
  applyFilter() {
    const category = this.data.category;
    const all = this.data.all;
    const matches = category === '全部'
      ? all
      : all.filter((w) => w.category === category);
    const list = matches.map((w) => Object.assign({}, w, {
      ratingText: w.ratingCount ? (w.ratingSum / w.ratingCount).toFixed(1) : w.rating
    }));

    this.setData({
      list: list,
      summary: matches.length + ' 个窗口'
    });
  },

  /* ---------------- 交互 ---------------- */

  onCanteenTap(e) {
    const canteen = e.currentTarget.dataset.canteen;
    if (canteen === this.data.canteen) return;
    this.setData({ canteen: canteen, category: '全部' });
    this.loadAll();
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onCategoryTap(e) {
    const category = e.currentTarget.dataset.category;
    if (category === this.data.category) return;
    this.setData({ category: category });
    this.applyFilter();
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/window-detail/window-detail?id=' + id });
  },

  onShareAppMessage() {
    return {
      title: '校食坛记 · ' + this.data.canteen + '窗口全览',
      path: '/pages/window/window?canteen=' + (CANTEENS.indexOf(this.data.canteen) + 1)
    };
  }
});
