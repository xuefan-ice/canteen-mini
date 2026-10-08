Page({
  data: {
    postList: [],
    loading: true
  },

  onShow() {
    this.loadPosts();
  },

  loadPosts() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'getPostList'
    }).then(res => {
      console.log('云函数返回：', res.result);
      if (res.result && res.result.code === 0 && res.result.data.length > 0) {
        this.setData({ postList: res.result.data, loading: false });
      } else {
        // 云函数通了但没数据，或返回结构不对 → 用本地假数据兜底
        this.setData({ postList: this.mockData(), loading: false });
      }
    }).catch(err => {
      console.error('云函数调用失败，用本地假数据兜底：', err);
      this.setData({ postList: this.mockData(), loading: false });
    });
  },

  mockData() {
    return [
      {
        _id: '1',
        title: '一食堂麻辣香锅真的绝了',
        content: '今天尝了一食堂二楼的麻辣香锅，菜很新鲜，老板娘人超好！推荐加藕片和宽粉～',
        author: '小馋猫',
        createTimeText: '10分钟前'
      },
      {
        _id: '2',
        title: '避雷二食堂进门左手第二窗口',
        content: '今天的菜是凉的，价格还贵，阿姨打菜手还抖，不推荐。',
        author: '踩雷受害者',
        createTimeText: '1小时前'
      },
      {
        _id: '3',
        title: '新生求助：一食堂早餐哪个窗口好吃？',
        content: '要赶早八课，想吃个热乎的包子豆浆，求学长学姐推荐！',
        author: '大一新生',
        createTimeText: '3小时前'
      }
    ];
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: '/pages/post-detail/post-detail?id=' + id
    });
  }
});
