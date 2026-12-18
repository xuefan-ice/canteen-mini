const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 时间基准：每次执行时取当前时间，种子的「X 天前」才不会变成绝对日期
const NOW = Date.now();
const MIN = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

/**
 * 云端种子数据
 *
 * 字段必须和 utils/mock.js 完全一致，否则前端 decoratePost 取不到：
 *   author    -> 对象 { openid, nickName, level, verified }
 *   images    -> 数组，每项 { emoji, g1, g2 }（前端渲染成渐变色块封面）
 *   tags      -> 字符串数组
 *   createdAt -> 数字时间戳（不是 Date，否则 orderBy 排序会乱）
 *
 * 用法：云开发控制台 -> 云函数 -> seedPosts -> 云端测试 -> 执行
 * 已存在同名帖子的会自动跳过，重复执行不会产生重复数据。
 *
 * 现在一共 12 条，比每页 8 条多，上拉加载才测得出第二批。
 */
const POSTS = [
  {
    title: "一食堂麻辣香锅真的绝了",
    content: "今天尝了一食堂二楼的麻辣香锅，菜很新鲜，老板娘人超好！推荐加藕片和宽粉，微辣就很够味了。人均 15 左右，性价比拉满。",
    tags: ["一食堂","麻辣香锅","推荐"],
    images: [{"emoji":"🍲","g1":"#FFF1E6","g2":"#FFC08A"}],
    author: {"openid":"seed_u01","nickName":"小馋猫","level":4,"verified":true},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 46, commentCount: 5,
    createdAt: NOW - 0 * DAY
  },
  {
    title: "避雷二食堂进门左手第二个窗口",
    content: "今天的菜是凉的，价格还比上周贵了两块，阿姨打菜手还抖。不推荐大家去踩雷，具体哪个窗口就不点名了，去了就知道。",
    tags: ["二食堂","避雷"],
    images: [],
    author: {"openid":"seed_u02","nickName":"踩雷受害者","level":2,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 31, commentCount: 3,
    createdAt: NOW - 0 * DAY
  },
  {
    title: "新生求助：一食堂早餐哪个窗口好吃？",
    content: "要赶早八课，想吃个热乎的包子豆浆，求学长学姐推荐！最好六点半就能买到的，谢谢～",
    tags: ["一食堂","早餐","求助"],
    images: [],
    author: {"openid":"seed_u03","nickName":"大一新生","level":1,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 12, commentCount: 4,
    createdAt: NOW - 0 * DAY
  },
  {
    title: "二食堂新开的石锅拌饭测评",
    content: "排了 8 分钟队。锅巴很香，牛肉给得不算少，配的辣酱偏甜。缺点是现做太慢，赶时间别点。",
    tags: ["二食堂","米饭套餐","测评"],
    images: [{"emoji":"🍚","g1":"#FFEFE0","g2":"#F0BFA0"},{"emoji":"🥢","g1":"#F3F5F4","g2":"#CFD8D6"}],
    author: {"openid":"seed_u04","nickName":"干饭王","level":5,"verified":true},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 88, commentCount: 2,
    createdAt: NOW - 0 * DAY
  },
  {
    title: "食堂能不能多一点素菜啊",
    content: "每次都只有白菜和土豆，想吃个清炒时蔬这么难吗。希望食堂能看到，多个青菜窗口就行。",
    tags: ["建议"],
    images: [],
    author: {"openid":"seed_u05","nickName":"匿名同学","level":1,"verified":false},
    anonymous: true,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 64, commentCount: 2,
    createdAt: NOW - 0 * DAY
  },
  {
    title: "一食堂二楼阿姨人超好，会多给一勺",
    content: "今天打菜的时候阿姨看我一直在看那个红烧肉，直接多给了一勺，还说小伙子多吃点。这种窗口必须支持！",
    tags: ["一食堂","推荐"],
    images: [{"emoji":"🍖","g1":"#FFEBDF","g2":"#E9B292"}],
    author: {"openid":"seed_u06","nickName":"小透明","level":3,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 102, commentCount: 1,
    createdAt: NOW - 1 * DAY
  },
  {
    title: "求推荐 10 块钱以内能吃饱的窗口",
    content: "这个月生活费见底了，想问问有没有 10 块以内能吃饱的，不用好吃，能填饱就行，谢谢各位。",
    tags: ["求助","性价比"],
    images: [],
    author: {"openid":"seed_u07","nickName":"穷学生","level":2,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 27, commentCount: 1,
    createdAt: NOW - 2 * DAY
  },
  {
    title: "麻辣烫自己夹菜被算错价，建议先问单价",
    content: "夹了一小把，结账 26，吓一跳。后来问了才知道是按 50g 算的，而且丸子和蔬菜单价不一样。大家夹之前先问一句，能省不少。",
    tags: ["二食堂","小吃","避雷"],
    images: [],
    author: {"openid":"seed_u08","nickName":"精打细算","level":3,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 39, commentCount: 0,
    createdAt: NOW - 3 * DAY
  },
  {
    title: "二食堂猪脚饭，15 块能吃到扶墙",
    content: "小份就够吃了，卤汁拌饭一绝。猪脚炖得很烂，就是配菜只有酸菜有点单调。中午 12 点前去不用排太久。",
    tags: ["二食堂","猪脚饭","性价比"],
    images: [{"emoji":"🍖","g1":"#FFF1E6","g2":"#E8A87C"}],
    author: {"openid":"seed_u04","nickName":"干饭王","level":5,"verified":true},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 38, commentCount: 4,
    createdAt: NOW - 4 * DAY
  },
  {
    title: "求推荐：晚上九点以后还开着的窗口",
    content: "晚课下课都九点多了，不知道还有哪家能吃到热的。目前只知道二食堂的麻辣烫还开着，有别的推荐吗？",
    tags: ["求助","夜宵"],
    images: [],
    author: {"openid":"seed_u07","nickName":"穷学生","level":2,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 12, commentCount: 6,
    createdAt: NOW - 5 * DAY
  },
  {
    title: "石锅拌饭的锅巴是真香，但小心烫",
    content: "拌之前先等一分钟，底下的锅巴会结成一层脆壳，特别香。不过石锅是真的烫，端的时候一定要托着底盘。",
    tags: ["一食堂","石锅拌饭"],
    images: [{"emoji":"🍚","g1":"#FFF7E2","g2":"#F2D9A0"}],
    author: {"openid":"seed_u05","nickName":"面食爱好者","level":2,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 21, commentCount: 3,
    createdAt: NOW - 6 * DAY
  },
  {
    title: "避雷｜这家麻辣烫汤底有点淡",
    content: "菜是新鲜的，但汤底比上学期淡了不少，加了两次辣还是没什么味道。可能换师傅了，介意重口的慎重。",
    tags: ["二食堂","麻辣烫","避雷"],
    images: [],
    author: {"openid":"seed_u03","nickName":"不吃香菜","level":4,"verified":false},
    anonymous: false,
    isPrivate: false,
    commentsClosed: false,
    likeCount: 33, commentCount: 7,
    createdAt: NOW - 7 * DAY
  },
];

exports.main = async () => {
  // 仅允许服务端指定的维护账号执行数据初始化。
  const operator = (process.env.SEED_OPERATOR_OPENID || '').trim();
  if (!operator || cloud.getWXContext().OPENID !== operator) {
    return { code: -1, message: '当前账号无权执行数据初始化' };
  }

  const inserted = [];
  const skipped = [];

  for (const post of POSTS) {
    const exist = await db
      .collection('posts')
      .where({ title: post.title })
      .limit(1)
      .get();

    if (exist.data.length) {
      skipped.push(post.title);
      continue;
    }

    const res = await db.collection('posts').add({ data: post });
    inserted.push({ id: res._id, title: post.title });
  }

  return {
    code: 0,
    message: '新增 ' + inserted.length + ' 条，跳过已存在 ' + skipped.length + ' 条',
    inserted,
    skipped
  };
};
