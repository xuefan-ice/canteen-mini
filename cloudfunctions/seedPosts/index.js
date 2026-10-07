const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  const posts = [
    {
      title: '一食堂麻辣香锅真的绝了',
      content: '今天尝了一食堂三楼的麻辣香锅，菜很新鲜，老板娘人超好！推荐加藕片和宽粉～人均15性价比拉满。',
      author: '小馋猫',
      createTime: new Date(),
      createTimeText: '10分钟前'
    },
    {
      title: '避雷二食堂进门左手第二窗口',
      content: '今天的菜是凉的，价格还贵，阿姨打菜手还抖，不推荐大家去踩雷。',
      author: '踩雷受害者',
      createTime: new Date(),
      createTimeText: '1小时前'
    },
    {
      title: '新生求助：一食堂早餐哪个窗口好吃？',
      content: '要赶早八课，想吃个热乎的包子豆浆，求学长学姐推荐！',
      author: '大一新生',
      createTime: new Date(),
      createTimeText: '3小时前'
    }
  ];

  const results = [];
  for (const post of posts) {
    const res = await db.collection('posts').add({ data: post });
    results.push(res._id);
  }

  return {
    code: 0,
    message: '成功插入 ' + results.length + ' 条帖子',
    ids: results
  };
};
