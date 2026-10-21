/**
 * 演示用种子数据
 *
 * 说明：所有数据的 createdAt 都是「第一次打开小程序的时间往前推」，
 * 这样不论你哪天打开，时间都显示得比较自然（10分钟前 / 3小时前）。
 *
 * 图片说明：images 数组里每一项有两种形态
 *   { url: '...' }                        -> 用户真实上传的图片
 *   { emoji: '🍲', g1: '#FFF1E6', g2: '#FFD7B5' } -> 渐变色块 + emoji，永远不会加载失败
 * 种子数据统一用第二种，保证答辩现场不出现「图片裂了」的尴尬。
 */

const NOW = Date.now();
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** 食堂窗口分类（左侧导航栏用） */
const CATEGORIES = ['全部', '快餐简餐', '面食', '米饭套餐', '小吃', '早餐', '饮品'];

/** 发帖时可选的标签 */
const TAGS = [
  '一食堂', '二食堂', '麻辣香锅', '面食', '米饭套餐', '小吃', '早餐', '饮品',
  '测评', '避雷', '推荐', '求助', '性价比', '建议'
];

/** 举报原因 */
const REPORT_REASONS = ['恶意辱骂 / 人身攻击', '广告 / 垃圾信息', '内容不实 / 造谣', '涉及隐私', '色情低俗', '其他违规内容'];

/** 窗口列表 */
const WINDOWS = [
  {
    _id: 'w01', canteen: '一食堂', category: '快餐简餐', name: '麻辣香锅',
    emoji: '🍲', g1: '#FFE9D6', g2: '#FFC08A',
    desc: '二楼最里面，自选食材称重，微辣到爆辣都有', phone: '010-8888-1021',
    rating: 4.8, avgPrice: 18, flavor: ['微辣', '中辣', '爆辣'], tags: ['人气王', '可自选'],
    menu: [
      { name: '香锅套餐（一荤两素）', price: 15, hot: true },
      { name: '香锅套餐（两荤两素）', price: 20, hot: true },
      { name: '自选称重', price: 2.2, unit: '元/50g' },
      { name: '加宽粉', price: 3 }
    ],
    commentCount: 126
  },
  {
    _id: 'w02', canteen: '一食堂', category: '面食', name: '兰州拉面',
    emoji: '🍜', g1: '#FFF6DC', g2: '#F7D98B',
    desc: '进门左手第二家，汤头浓，面可以选粗细', phone: '010-8888-1022',
    rating: 4.6, avgPrice: 12, flavor: ['清汤', '加辣'], tags: ['老窗口', '汤头浓'],
    menu: [
      { name: '牛肉拉面（小）', price: 10, hot: true },
      { name: '牛肉拉面（大）', price: 13, hot: true },
      { name: '加牛肉', price: 5 },
      { name: '凉拌面', price: 11 }
    ],
    commentCount: 88
  },
  {
    _id: 'w03', canteen: '一食堂', category: '米饭套餐', name: '黄焖鸡米饭',
    emoji: '🍗', g1: '#FFE7DA', g2: '#F3B48F',
    desc: '一楼靠窗，米饭免费加，汤汁拌饭一绝', phone: '010-8888-1023',
    rating: 4.5, avgPrice: 16, flavor: ['微辣', '中辣'], tags: ['免费加饭'],
    menu: [
      { name: '黄焖鸡小份', price: 14, hot: true },
      { name: '黄焖鸡大份', price: 18, hot: true },
      { name: '加豆皮', price: 3 },
      { name: '加土豆', price: 2 }
    ],
    commentCount: 74
  },
  {
    _id: 'w04', canteen: '一食堂', category: '面食', name: '老碗面',
    emoji: '🍝', g1: '#F2EFE2', g2: '#D9CFA9',
    desc: '大碗宽面，分量足，适合饭量大的同学', phone: '010-8888-1024',
    rating: 4.3, avgPrice: 11, flavor: ['干拌', '汤面'], tags: ['分量足'],
    menu: [
      { name: '油泼面', price: 11, hot: true },
      { name: '西红柿鸡蛋面', price: 10 },
      { name: '臊子面', price: 12 }
    ],
    commentCount: 41
  },
  {
    _id: 'w05', canteen: '一食堂', category: '米饭套餐', name: '石锅拌饭',
    emoji: '🍚', g1: '#FFEFE0', g2: '#F0BFA0',
    desc: '锅巴很香，现做要等 5 分钟左右', phone: '010-8888-1025',
    rating: 4.7, avgPrice: 17, flavor: ['不辣', '微辣'], tags: ['现做', '有锅巴'],
    menu: [
      { name: '牛肉石锅拌饭', price: 18, hot: true },
      { name: '培根石锅拌饭', price: 16 },
      { name: '加煎蛋', price: 2 }
    ],
    commentCount: 63
  },
  {
    _id: 'w06', canteen: '一食堂', category: '小吃', name: '沙县小吃',
    emoji: '🥟', g1: '#EAF3E6', g2: '#BFD9B4',
    desc: '蒸饺、拌面、炖罐都有，出餐很快', phone: '010-8888-1026',
    rating: 4.2, avgPrice: 10, flavor: ['原味'], tags: ['出餐快'],
    menu: [
      { name: '蒸饺（8 个）', price: 8, hot: true },
      { name: '拌面', price: 7 },
      { name: '排骨炖罐', price: 12 }
    ],
    commentCount: 35
  },
  {
    _id: 'w07', canteen: '一食堂', category: '小吃', name: '手抓饼',
    emoji: '🥙', g1: '#FFF3D9', g2: '#EBCB8B',
    desc: '门口小推车，加蛋加肠自己选，早八救命', phone: '010-8888-1027',
    rating: 4.4, avgPrice: 7, flavor: ['原味', '加辣'], tags: ['早八必备'],
    menu: [
      { name: '原味手抓饼', price: 5, hot: true },
      { name: '加蛋', price: 2 },
      { name: '加肠', price: 3 },
      { name: '双蛋双肠', price: 11 }
    ],
    commentCount: 52
  },
  {
    _id: 'w08', canteen: '一食堂', category: '饮品', name: '鲜果茶',
    emoji: '🧋', g1: '#E8F4F1', g2: '#A8D5CB',
    desc: '一楼东侧，水果现切，第二杯半价', phone: '010-8888-1028',
    rating: 4.9, avgPrice: 9, flavor: ['少糖', '正常糖'], tags: ['第二杯半价'],
    menu: [
      { name: '柠檬茶', price: 8, hot: true },
      { name: '杨枝甘露', price: 12, hot: true },
      { name: '西瓜汁', price: 9 }
    ],
    commentCount: 97
  },
  {
    _id: 'w09', canteen: '二食堂', category: '快餐简餐', name: '川味小炒',
    emoji: '🌶️', g1: '#FFE3E0', g2: '#F0A49B',
    desc: '现炒，可以点半份，两个人拼着点更划算', phone: '010-8888-2021',
    rating: 4.5, avgPrice: 15, flavor: ['中辣', '特辣'], tags: ['现炒', '可点半份'],
    menu: [
      { name: '回锅肉', price: 16, hot: true },
      { name: '宫保鸡丁', price: 14, hot: true },
      { name: '麻婆豆腐', price: 10 },
      { name: '干煸豆角', price: 12 }
    ],
    commentCount: 81
  },
  {
    _id: 'w10', canteen: '二食堂', category: '早餐', name: '早餐铺',
    emoji: '🥟', g1: '#FFF7E2', g2: '#F2D9A0',
    desc: '六点半开门，包子豆浆粥，去晚了只剩馒头', phone: '010-8888-2022',
    rating: 4.8, avgPrice: 6, flavor: ['原味'], tags: ['六点半开门', '去晚没'],
    menu: [
      { name: '鲜肉包', price: 2, hot: true },
      { name: '豆浆', price: 2, hot: true },
      { name: '小米粥', price: 2 },
      { name: '鸡蛋', price: 1.5 }
    ],
    commentCount: 143
  },
  {
    _id: 'w11', canteen: '二食堂', category: '米饭套餐', name: '隆江猪脚饭',
    emoji: '🍖', g1: '#FFEBDF', g2: '#E9B292',
    desc: '卤得很入味，肥瘦可以要求，配酸菜很下饭', phone: '010-8888-2023',
    rating: 4.6, avgPrice: 18, flavor: ['肥', '瘦', '肥瘦'], tags: ['卤味', '可挑肥瘦'],
    menu: [
      { name: '猪脚饭', price: 18, hot: true },
      { name: '猪脚饭（加肉）', price: 24 },
      { name: '卤蛋', price: 2 }
    ],
    commentCount: 68
  },
  {
    _id: 'w12', canteen: '二食堂', category: '小吃', name: '麻辣烫',
    emoji: '🍢', g1: '#FFE6E6', g2: '#F2AFAF',
    desc: '自己夹菜称重，记得先问单价再夹', phone: '010-8888-2024',
    rating: 4.3, avgPrice: 14, flavor: ['清汤', '微辣', '麻辣'], tags: ['自选', '注意称重'],
    menu: [
      { name: '自选称重', price: 2.5, unit: '元/50g', hot: true },
      { name: '加宽粉', price: 3 },
      { name: '加鹌鹑蛋', price: 4 }
    ],
    commentCount: 112
  },
  {
    _id: 'w13', canteen: '二食堂', category: '面食', name: '桂林米粉',
    emoji: '🍜', g1: '#F1F2E6', g2: '#CBD0AE',
    desc: '卤水味重，可以免费加酸笋和花生', phone: '010-8888-2025',
    rating: 4.1, avgPrice: 12, flavor: ['卤味', '加辣'], tags: ['免费加料'],
    menu: [
      { name: '卤菜粉', price: 11, hot: true },
      { name: '牛腩粉', price: 15 },
      { name: '加卤蛋', price: 2 }
    ],
    commentCount: 29
  },
  {
    _id: 'w14', canteen: '二食堂', category: '饮品', name: '现磨豆浆',
    emoji: '🥛', g1: '#F7F4EA', g2: '#DCD3BB',
    desc: '早上现磨，无糖版也有人爱，一杯两块', phone: '010-8888-2026',
    rating: 4.7, avgPrice: 5, flavor: ['无糖', '微糖'], tags: ['现磨'],
    menu: [
      { name: '原味豆浆', price: 2, hot: true },
      { name: '黑豆浆', price: 3 },
      { name: '豆浆 + 油条', price: 6 }
    ],
    commentCount: 45
  }
];

/** 论坛帖子 */
const POSTS = [
  {
    _id: 'p01',
    title: '一食堂麻辣香锅真的绝了',
    content: '今天尝了一食堂二楼的麻辣香锅，菜很新鲜，老板娘人超好！推荐加藕片和宽粉，微辣就很够味了。人均 15 左右，性价比拉满。',
    tags: ['一食堂', '麻辣香锅', '推荐'],
    images: [{ emoji: '🍲', g1: '#FFF1E6', g2: '#FFC08A' }],
    author: { openid: 'seed_u01', nickName: '小馋猫', level: 4, verified: true },
    anonymous: false,
    likeCount: 46, commentCount: 5,
    createdAt: NOW - 12 * MIN
  },
  {
    _id: 'p02',
    title: '避雷二食堂进门左手第二个窗口',
    content: '今天的菜是凉的，价格还比上周贵了两块，阿姨打菜手还抖。不推荐大家去踩雷，具体哪个窗口就不点名了，去了就知道。',
    tags: ['二食堂', '避雷'],
    images: [],
    author: { openid: 'seed_u02', nickName: '踩雷受害者', level: 2, verified: false },
    anonymous: false,
    likeCount: 31, commentCount: 3,
    createdAt: NOW - 1 * HOUR
  },
  {
    _id: 'p03',
    title: '新生求助：一食堂早餐哪个窗口好吃？',
    content: '要赶早八课，想吃个热乎的包子豆浆，求学长学姐推荐！最好六点半就能买到的，谢谢～',
    tags: ['一食堂', '早餐', '求助'],
    images: [],
    author: { openid: 'seed_u03', nickName: '大一新生', level: 1, verified: false },
    anonymous: false,
    likeCount: 12, commentCount: 4,
    createdAt: NOW - 3 * HOUR
  },
  {
    _id: 'p04',
    title: '二食堂新开的石锅拌饭测评',
    content: '排了 8 分钟队。锅巴很香，牛肉给得不算少，配的辣酱偏甜。缺点是现做太慢，赶时间别点。',
    tags: ['二食堂', '米饭套餐', '测评'],
    images: [
      { emoji: '🍚', g1: '#FFEFE0', g2: '#F0BFA0' },
      { emoji: '🥢', g1: '#F3F5F4', g2: '#CFD8D6' }
    ],
    author: { openid: 'seed_u04', nickName: '干饭王', level: 5, verified: true },
    anonymous: false,
    likeCount: 88, commentCount: 2,
    createdAt: NOW - 6 * HOUR
  },
  {
    _id: 'p05',
    title: '食堂能不能多一点素菜啊',
    content: '每次都只有白菜和土豆，想吃个清炒时蔬这么难吗。希望食堂能看到，多个青菜窗口就行。',
    tags: ['建议'],
    images: [],
    author: { openid: 'seed_u05', nickName: '匿名同学', level: 1, verified: false },
    anonymous: true,
    likeCount: 64, commentCount: 2,
    createdAt: NOW - 9 * HOUR
  },
  {
    _id: 'p06',
    title: '一食堂二楼阿姨人超好，会多给一勺',
    content: '今天打菜的时候阿姨看我一直在看那个红烧肉，直接多给了一勺，还说小伙子多吃点。这种窗口必须支持！',
    tags: ['一食堂', '推荐'],
    images: [{ emoji: '🍖', g1: '#FFEBDF', g2: '#E9B292' }],
    author: { openid: 'seed_u06', nickName: '小透明', level: 3, verified: false },
    anonymous: false,
    likeCount: 102, commentCount: 1,
    createdAt: NOW - 1 * DAY,
    likes: ['seed_u01', 'seed_u04']
  },
  {
    _id: 'p07',
    title: '求推荐 10 块钱以内能吃饱的窗口',
    content: '这个月生活费见底了，想问问有没有 10 块以内能吃饱的，不用好吃，能填饱就行，谢谢各位。',
    tags: ['求助', '性价比'],
    images: [],
    author: { openid: 'seed_u07', nickName: '穷学生', level: 2, verified: false },
    anonymous: false,
    likeCount: 27, commentCount: 1,
    createdAt: NOW - 2 * DAY
  },
  {
    _id: 'p08',
    title: '麻辣烫自己夹菜被算错价，建议先问单价',
    content: '夹了一小把，结账 26，吓一跳。后来问了才知道是按 50g 算的，而且丸子和蔬菜单价不一样。大家夹之前先问一句，能省不少。',
    tags: ['二食堂', '小吃', '避雷'],
    images: [],
    author: { openid: 'seed_u08', nickName: '精打细算', level: 3, verified: false },
    anonymous: false,
    likeCount: 39, commentCount: 0,
    createdAt: NOW - 3 * DAY
  }
];

/** 评论：postId 对应上面的帖子 */
const COMMENTS = [
  { _id: 'c01', postId: 'p01', content: '藕片确实必加，我一般还要加个宽粉和午餐肉', author: { openid: 'seed_u04', nickName: '干饭王', level: 5, verified: true }, likeCount: 8, createdAt: NOW - 10 * MIN },
  { _id: 'c02', postId: 'p01', content: '二楼那个是吧，阿姨记得我口味，每次都不用说', author: { openid: 'seed_u06', nickName: '小透明', level: 3, verified: false }, likeCount: 3, createdAt: NOW - 8 * MIN },
  { _id: 'c03', postId: 'p01', content: '中辣就已经很辣了，第一次去别点爆辣', author: { openid: 'seed_u07', nickName: '穷学生', level: 2, verified: false }, likeCount: 5, createdAt: NOW - 6 * MIN },
  { _id: 'c04', postId: 'p01', content: '人均 15 是真的吗，我上次吃了 24', author: { openid: 'seed_u03', nickName: '大一新生', level: 1, verified: false }, replyTo: '小馋猫', likeCount: 1, createdAt: NOW - 4 * MIN },
  { _id: 'c05', postId: 'p01', content: '看你怎么加，只点套餐确实 15 出头', author: { openid: 'seed_u01', nickName: '小馋猫', level: 4, verified: true }, likeCount: 2, createdAt: NOW - 2 * MIN },

  { _id: 'c06', postId: 'p02', content: '是不是靠楼梯口那家，我上周也觉得不对', author: { openid: 'seed_u08', nickName: '精打细算', level: 3, verified: false }, likeCount: 4, createdAt: NOW - 50 * MIN },
  { _id: 'c07', postId: 'p02', content: '有意见可以去窗口意见簿，也可以在这里发，食堂会看的', author: { openid: 'seed_u04', nickName: '干饭王', level: 5, verified: true }, likeCount: 6, createdAt: NOW - 40 * MIN },
  { _id: 'c08', postId: 'p02', content: '同感，希望改进', author: { openid: 'seed_u06', nickName: '小透明', level: 3, verified: false }, likeCount: 0, createdAt: NOW - 20 * MIN },

  { _id: 'c09', postId: 'p03', content: '二食堂早餐铺，六点半就开了，肉包两块一个', author: { openid: 'seed_u06', nickName: '小透明', level: 3, verified: false }, likeCount: 9, createdAt: NOW - 2.5 * HOUR },
  { _id: 'c10', postId: 'p03', content: '一食堂门口的手抓饼，加蛋五分钟搞定', author: { openid: 'seed_u07', nickName: '穷学生', level: 2, verified: false }, likeCount: 4, createdAt: NOW - 2 * HOUR },
  { _id: 'c11', postId: 'p03', content: '豆浆配油条六块钱，亲测饱到中午', author: { openid: 'seed_u01', nickName: '小馋猫', level: 4, verified: true }, likeCount: 3, createdAt: NOW - 1.5 * HOUR },
  { _id: 'c12', postId: 'p03', content: '收藏了，同为早八人', author: { openid: 'seed_u05', nickName: '匿名同学', level: 1, verified: false }, likeCount: 1, createdAt: NOW - 1 * HOUR },

  { _id: 'c13', postId: 'p04', content: '锅巴确实是亮点，就是等太久', author: { openid: 'seed_u02', nickName: '踩雷受害者', level: 2, verified: false }, likeCount: 2, createdAt: NOW - 5 * HOUR },
  { _id: 'c14', postId: 'p04', content: '辣酱偏甜这点同意，喜欢咸口的可能不适应', author: { openid: 'seed_u08', nickName: '精打细算', level: 3, verified: false }, likeCount: 3, createdAt: NOW - 4 * HOUR },

  { _id: 'c15', postId: 'p05', content: '顶，想要清炒油麦菜', author: { openid: 'seed_u03', nickName: '大一新生', level: 1, verified: false }, likeCount: 7, createdAt: NOW - 8 * HOUR },
  { _id: 'c16', postId: 'p05', content: '一食堂三楼有个素菜窗口，人少但菜是现炒的', author: { openid: 'seed_u04', nickName: '干饭王', level: 5, verified: true }, likeCount: 12, createdAt: NOW - 7 * HOUR },

  { _id: 'c17', postId: 'p06', content: '这种阿姨必须点名表扬', author: { openid: 'seed_u01', nickName: '小馋猫', level: 4, verified: true }, likeCount: 5, createdAt: NOW - 20 * HOUR },
  { _id: 'c18', postId: 'p07', content: '一食堂沙县，拌面 7 块，加个炖罐 12 也能吃饱', author: { openid: 'seed_u02', nickName: '踩雷受害者', level: 2, verified: false }, likeCount: 11, createdAt: NOW - 1.5 * DAY }
];

/** 消息通知 */
const MESSAGES = [
  { _id: 'm01', type: 'like', from: { nickName: '干饭王', level: 5 }, postId: 'p01', postTitle: '一食堂麻辣香锅真的绝了', read: false, createdAt: NOW - 6 * MIN },
  { _id: 'm02', type: 'comment', from: { nickName: '小透明', level: 3 }, postId: 'p01', postTitle: '一食堂麻辣香锅真的绝了', content: '二楼那个是吧，阿姨记得我口味，每次都不用说', read: false, createdAt: NOW - 8 * MIN },
  { _id: 'm03', type: 'like', from: { nickName: '大一新生', level: 1 }, postId: 'p01', postTitle: '一食堂麻辣香锅真的绝了', read: false, createdAt: NOW - 25 * MIN },
  { _id: 'm04', type: 'comment', from: { nickName: '穷学生', level: 2 }, postId: 'p01', postTitle: '一食堂麻辣香锅真的绝了', content: '中辣就已经很辣了，第一次去别点爆辣', read: true, createdAt: NOW - 3 * HOUR },
  { _id: 'm05', type: 'like', from: { nickName: '精打细算', level: 3 }, postId: 'p06', postTitle: '一食堂二楼阿姨人超好，会多给一勺', read: true, createdAt: NOW - 1 * DAY }
];

/** 默认本地用户（没登录微信时用） */
const DEFAULT_USER = {
  openid: 'local_me',
  nickName: '我',
  avatarUrl: '',
  level: 1,
  verified: false,
  studentId: '',
  postCount: 0,
  likeCount: 0
};

module.exports = {
  CATEGORIES: CATEGORIES,
  TAGS: TAGS,
  REPORT_REASONS: REPORT_REASONS,
  WINDOWS: WINDOWS,
  POSTS: POSTS,
  COMMENTS: COMMENTS,
  MESSAGES: MESSAGES,
  DEFAULT_USER: DEFAULT_USER
};
