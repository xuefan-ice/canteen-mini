Page({
  data: { post: null },
  onLoad(options) {
    // 演示阶段：从列表传 id 过来，这里先写死一条详情
    this.setData({
      post: {
        title: '一食堂麻辣香锅真的绝了',
        content: '今天尝了一食堂二楼的麻辣香锅，菜很新鲜，老板娘人超好！推荐加藕片和宽粉～人均15，性价比拉满。',
        author: '小馋猫',
        createTimeText: '10分钟前'
      }
    });
  }
});
