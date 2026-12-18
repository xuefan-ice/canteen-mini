// 云函数：seedWindows
//
// 作用：把食堂窗口数据写进 windows 集合。
// 特点：可以反复运行 —— 按「食堂 + 窗口名」判断，
//       已存在就更新字段，不存在才新增，不会产生重复记录。
//
// 以后加窗口：往下面的 WINDOWS 数组里追加一项，重新部署并运行一次即可。
// 拿到真实数据后：把名称、评分、人均、位置改掉，再跑一次就会覆盖旧的。
//
// 注意：commentCount 表示「评价数」。真实新窗口请填 0，
//       否则会出现「显示 143 条评价、下面却一条都没有」的情况。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// ==================== 窗口数据 ====================
// 字段说明：
//   canteen      食堂名（一食堂 / 二食堂）
//   category     分类（快餐简餐 / 面食 / 米饭套餐 / 小吃 / 早餐 / 饮品）
//   name         窗口名（同一食堂内唯一，作为更新依据）
//   emoji/g1/g2  封面：表情 + 渐变色，没有图片时用它兜底
//   desc         一句话简介
//   phone        联系电话，可留空字符串
//   rating       评分（1–5）
//   avgPrice     人均价格
//   flavor/tags  口味标签、特点标签（数组，可空）
//   menu         菜单（数组，可空）：{ name, price, hot?, unit? }
//   commentCount 评价数（真实新窗口填 0）
const WINDOWS = [
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "江西小炒",
    "foodName": "啤酒鸭",
    "emoji": "🍲",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/y01-food.jpg",
    "photo": "/images/windows/y01-shop.jpg",
    "desc": "一楼东侧，第1个窗口",
    "rating": 4.7,
    "avgPrice": 13,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "黄豆焖鸡爪",
        "price": 15.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "萍乡小炒肉（猪肉）",
        "price": 14.9,
        "unit": "",
        "id": 1
      },
      {
        "name": "瓦罐红烧肉",
        "price": 14.9,
        "unit": "",
        "id": 2
      },
      {
        "name": "农家一碗香（猪肉）",
        "price": 13.9,
        "unit": "",
        "id": 3
      },
      {
        "name": "赣南碎碎鸡",
        "price": 13.9,
        "unit": "",
        "id": 4
      },
      {
        "name": "干锅千叶豆腐",
        "price": 9.9,
        "unit": "",
        "id": 5
      },
      {
        "name": "爆辣啤酒鸭",
        "price": 13.9,
        "unit": "",
        "id": 6
      },
      {
        "name": "南昌辣翅尖",
        "price": 12.9,
        "unit": "",
        "id": 7
      },
      {
        "name": "江西酱烧鸭",
        "price": 13.9,
        "unit": "",
        "id": 8
      },
      {
        "name": "赣乡酸辣鸡杂",
        "price": 12.9,
        "unit": "",
        "id": 9
      },
      {
        "name": "双椒爆炒鸡丁",
        "price": 13.9,
        "unit": "",
        "id": 10
      },
      {
        "name": "干锅花菜",
        "price": 10.9,
        "unit": "",
        "id": 11
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "米饭套餐",
    "name": "首玺烧肉饭",
    "foodName": "公瑾爆蛋饭",
    "emoji": "🍱",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/y02-food.jpg",
    "photo": "/images/windows/y02-shop.jpg",
    "desc": "一楼东侧，第2个窗口",
    "rating": 4.3,
    "avgPrice": 13.7,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "咖喱双蛋饭",
        "price": 10,
        "unit": "",
        "id": 0
      },
      {
        "name": "咖喱鸡排饭",
        "price": 13.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "咖喱猪排饭",
        "price": 14.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "首玺鸡排饭",
        "price": 13.8,
        "unit": "",
        "id": 3
      },
      {
        "name": "首玺猪排饭",
        "price": 14.8,
        "unit": "",
        "id": 4
      },
      {
        "name": "和风肉山拌饭",
        "price": 15,
        "unit": "",
        "id": 5
      },
      {
        "name": "蔬菜拌饭",
        "price": 10,
        "unit": "",
        "id": 6
      },
      {
        "name": "鸡肉海苔拌饭",
        "price": 13,
        "unit": "",
        "id": 7
      },
      {
        "name": "金枪鱼拌饭",
        "price": 15,
        "unit": "",
        "id": 8
      },
      {
        "name": "金枪鱼海苔拌饭",
        "price": 15,
        "unit": "",
        "id": 9
      },
      {
        "name": "梅肉拌饭",
        "price": 15,
        "unit": "",
        "id": 10
      },
      {
        "name": "五花肉拌饭",
        "price": 15,
        "unit": "",
        "id": 11
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "手工水饺",
    "foodName": "玉米鲜肉水饺",
    "emoji": "🥟",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/y03-food.jpg",
    "photo": "/images/windows/y03-shop.jpg",
    "desc": "一楼东侧，第3个窗口",
    "rating": 4.5,
    "avgPrice": 12.4,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "玉米鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "玉米鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 1
      },
      {
        "name": "虾仁鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 2
      },
      {
        "name": "虾仁鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 3
      },
      {
        "name": "香菇鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 4
      },
      {
        "name": "香菇鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 5
      },
      {
        "name": "大葱鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 6
      },
      {
        "name": "大葱鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 7
      },
      {
        "name": "韭菜鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 8
      },
      {
        "name": "韭菜鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 9
      },
      {
        "name": "酸菜鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 10
      },
      {
        "name": "酸菜鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 11
      },
      {
        "name": "芹菜鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 12
      },
      {
        "name": "芹菜鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 13
      },
      {
        "name": "鱼丸鲜肉水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 14
      },
      {
        "name": "鱼丸鲜肉水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 15
      },
      {
        "name": "韭菜鸡蛋水饺（小份）",
        "price": 10.9,
        "unit": "",
        "id": 16
      },
      {
        "name": "韭菜鸡蛋水饺（大份）",
        "price": 13.9,
        "unit": "",
        "id": 17
      },
      {
        "name": "整颗虾仁水饺（小份）",
        "price": 18,
        "unit": "",
        "id": 18
      },
      {
        "name": "整颗虾仁水饺（大份）",
        "price": 24,
        "unit": "",
        "id": 19
      },
      {
        "name": "牛肉大葱水饺（小份）",
        "price": 15,
        "unit": "",
        "id": 20
      },
      {
        "name": "牛肉大葱水饺（大份）",
        "price": 20,
        "unit": "",
        "id": 21
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "悦轻荷自选轻餐",
    "foodName": "自选轻餐",
    "emoji": "🥗",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/y04-food.jpg",
    "photo": "/images/windows/y04-shop.jpg",
    "desc": "一楼东侧，第4个窗口",
    "rating": 4.8,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "称重自选",
        "price": 8.3,
        "unit": "/250g",
        "id": 0
      },
      {
        "name": "谷物米饭",
        "price": 1,
        "unit": "",
        "id": 1
      },
      {
        "name": "加酱汁",
        "price": 1,
        "unit": "",
        "id": 2
      },
      {
        "name": "香煎鸡排沙拉",
        "price": 12,
        "unit": "/份",
        "id": 3
      },
      {
        "name": "奥尔良鸡腿沙拉",
        "price": 13,
        "unit": "/份",
        "id": 4
      },
      {
        "name": "黑椒鸡胸沙拉",
        "price": 13,
        "unit": "/份",
        "id": 5
      },
      {
        "name": "孜然鸡胸沙拉",
        "price": 13,
        "unit": "/份",
        "id": 6
      },
      {
        "name": "香煎鸡排谷物饭",
        "price": 12,
        "unit": "/份",
        "id": 7
      },
      {
        "name": "照烧鸡腿谷物饭",
        "price": 13,
        "unit": "/份",
        "id": 8
      },
      {
        "name": "奥尔良鸡腿谷物饭",
        "price": 13,
        "unit": "/份",
        "id": 9
      },
      {
        "name": "照烧鸡胸谷物饭",
        "price": 13,
        "unit": "/份",
        "id": 10
      },
      {
        "name": "黑椒鸡胸谷物饭",
        "price": 13,
        "unit": "/份",
        "id": 11
      },
      {
        "name": "黑椒鸡腿谷物饭",
        "price": 13,
        "unit": "/份",
        "id": 12
      },
      {
        "name": "金枪鱼泥谷物饭",
        "price": 15,
        "unit": "/份",
        "id": 13
      },
      {
        "name": "香煎鸡排意面",
        "price": 12,
        "unit": "/份",
        "id": 14
      },
      {
        "name": "照烧鸡腿意面",
        "price": 13,
        "unit": "/份",
        "id": 15
      },
      {
        "name": "烧烤鸡腿意面",
        "price": 13,
        "unit": "/份",
        "id": 16
      },
      {
        "name": "奥尔良鸡腿意面",
        "price": 13,
        "unit": "/份",
        "id": 17
      },
      {
        "name": "孜然鸡胸意面",
        "price": 13,
        "unit": "/份",
        "id": 18
      },
      {
        "name": "黑椒鸡胸意面",
        "price": 13,
        "unit": "/份",
        "id": 19
      },
      {
        "name": "黑椒鸡腿意面",
        "price": 13,
        "unit": "/份",
        "id": 20
      },
      {
        "name": "金枪鱼泥意面",
        "price": 15,
        "unit": "/份",
        "id": 21
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "面食",
    "name": "朱家小馆羊杂面",
    "foodName": "辣肉拌面",
    "emoji": "🍜",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/y05-food.jpg",
    "photo": "/images/windows/y05-shop.jpg",
    "desc": "一楼东侧，第5个窗口",
    "rating": 4.5,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "老坛酸菜面",
        "price": 11,
        "unit": "",
        "id": 0
      },
      {
        "name": "辣肉拌面",
        "price": 11,
        "unit": "",
        "id": 1
      },
      {
        "name": "小馆汤面",
        "price": 11,
        "unit": "",
        "id": 2
      },
      {
        "name": "肉沫拌面",
        "price": 12,
        "unit": "",
        "id": 3
      },
      {
        "name": "小馆辣肉面",
        "price": 11,
        "unit": "",
        "id": 4
      },
      {
        "name": "肉沫汤面",
        "price": 11,
        "unit": "",
        "id": 5
      },
      {
        "name": "鸡丝拌面",
        "price": 12,
        "unit": "",
        "id": 6
      },
      {
        "name": "鸡蛋炸酱面",
        "price": 11,
        "unit": "",
        "id": 7
      },
      {
        "name": "小馆羊杂面",
        "price": 13,
        "unit": "",
        "id": 8
      },
      {
        "name": "麻辣拌面",
        "price": 10,
        "unit": "",
        "id": 9
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "米饭套餐",
    "name": "盛源斋鸡排饭",
    "foodName": "鸡排饭",
    "emoji": "🍗",
    "g1": "#EAF1FF",
    "g2": "#C6D8F5",
    "cover": "/images/windows/y06-food.jpg",
    "photo": "/images/windows/y06-shop.jpg",
    "desc": "一楼东侧，第6个窗口",
    "rating": 4.4,
    "avgPrice": 13,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "鸡排",
        "price": 6,
        "unit": "",
        "id": 0
      },
      {
        "name": "糖醋鸡腿",
        "price": 6,
        "unit": "",
        "id": 1
      },
      {
        "name": "柿子鸡蛋",
        "price": 3.5,
        "unit": "",
        "id": 2
      },
      {
        "name": "回锅肉",
        "price": 6,
        "unit": "",
        "id": 3
      },
      {
        "name": "鱼香肉丝",
        "price": 5,
        "unit": "",
        "id": 4
      },
      {
        "name": "红烧肉",
        "price": 6,
        "unit": "",
        "id": 5
      },
      {
        "name": "咖喱鸡块土豆",
        "price": 6,
        "unit": "",
        "id": 6
      },
      {
        "name": "辣椒炒肉",
        "price": 6,
        "unit": "",
        "id": 7
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "面食",
    "name": "清禾粉铺",
    "foodName": "原味米粉",
    "emoji": "🍜",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/y07-food.jpg",
    "photo": "/images/windows/y07-shop.jpg",
    "desc": "一楼东侧，第7个窗口",
    "rating": 4.3,
    "avgPrice": 11,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "原味米粉",
        "price": 8,
        "unit": "",
        "id": 0
      },
      {
        "name": "酸辣米粉",
        "price": 9,
        "unit": "",
        "id": 1
      },
      {
        "name": "蔬菜米粉",
        "price": 10,
        "unit": "",
        "id": 2
      },
      {
        "name": "腊肠米粉",
        "price": 12,
        "unit": "",
        "id": 3
      },
      {
        "name": "牛杂米粉",
        "price": 13,
        "unit": "",
        "id": 4
      },
      {
        "name": "墨鱼风味丸米粉",
        "price": 10,
        "unit": "",
        "id": 5
      },
      {
        "name": "模拟蟹足棒米粉",
        "price": 10,
        "unit": "",
        "id": 6
      },
      {
        "name": "撒尿牛味丸米粉",
        "price": 11,
        "unit": "",
        "id": 7
      },
      {
        "name": "鸡肉沫米粉",
        "price": 11,
        "unit": "",
        "id": 8
      },
      {
        "name": "鸭肉卷米粉",
        "price": 12,
        "unit": "",
        "id": 9
      },
      {
        "name": "煎蛋",
        "price": 1.5,
        "unit": "",
        "id": 10
      },
      {
        "name": "虎皮炸蛋",
        "price": 3,
        "unit": "",
        "id": 11
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "早餐",
    "name": "沈老头包子",
    "foodName": "酱香饼",
    "emoji": "🥟",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/y08-food.jpg",
    "photo": "/images/windows/y08-shop.jpg",
    "desc": "一楼东侧，第8个窗口",
    "rating": 4.8,
    "avgPrice": 6,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "牛肉风味包",
        "price": 3,
        "unit": "/个",
        "id": 0
      },
      {
        "name": "鸡汁风味包",
        "price": 3,
        "unit": "/个",
        "id": 1
      },
      {
        "name": "奥尔良风味鸡肉包",
        "price": 3,
        "unit": "/个",
        "id": 2
      },
      {
        "name": "猪肉酸菜包子",
        "price": 2.5,
        "unit": "/个",
        "id": 3
      },
      {
        "name": "猪肉芹菜包子",
        "price": 2.5,
        "unit": "/个",
        "id": 4
      },
      {
        "name": "牛肉萝卜包子",
        "price": 2.5,
        "unit": "/个",
        "id": 5
      },
      {
        "name": "西葫芦鸡蛋包子",
        "price": 2,
        "unit": "/个",
        "id": 6
      },
      {
        "name": "茄子包",
        "price": 2.5,
        "unit": "/个",
        "id": 7
      },
      {
        "name": "牛肉风味圆葱馅饼",
        "price": 4,
        "unit": "/个",
        "id": 8
      },
      {
        "name": "猪肉酸菜馅饼",
        "price": 4,
        "unit": "/个",
        "id": 9
      },
      {
        "name": "豆沙饼",
        "price": 2,
        "unit": "/个",
        "id": 10
      },
      {
        "name": "酱香饼",
        "price": 2.5,
        "unit": "/张",
        "id": 11
      },
      {
        "name": "土豆丝鸡蛋饼",
        "price": 3,
        "unit": "/张",
        "id": 12
      },
      {
        "name": "土豆丝卷饼",
        "price": 3,
        "unit": "/张",
        "id": 13
      },
      {
        "name": "鸡蛋水饼",
        "price": 3,
        "unit": "/张",
        "id": 14
      },
      {
        "name": "手抓饼",
        "price": 5,
        "unit": "/份",
        "id": 15
      },
      {
        "name": "韭菜盒子",
        "price": 2.5,
        "unit": "/个",
        "id": 16
      },
      {
        "name": "肉排堡",
        "price": 5,
        "unit": "/个",
        "id": 17
      },
      {
        "name": "三明治",
        "price": 3,
        "unit": "/个",
        "id": 18
      },
      {
        "name": "玉米猪肉馄饨",
        "price": 14,
        "unit": "",
        "id": 19
      },
      {
        "name": "香菇猪肉馄饨",
        "price": 14,
        "unit": "",
        "id": 20
      },
      {
        "name": "小白菜猪肉馄饨",
        "price": 14,
        "unit": "",
        "id": 21
      },
      {
        "name": "猪肉风味馄饨",
        "price": 15,
        "unit": "",
        "id": 22
      },
      {
        "name": "牛肉风味馄饨",
        "price": 15,
        "unit": "",
        "id": 23
      },
      {
        "name": "虾腰猪肉馄饨",
        "price": 18,
        "unit": "",
        "id": 24
      },
      {
        "name": "煮鸡蛋",
        "price": 0.6,
        "unit": "/个",
        "id": 25
      },
      {
        "name": "茶叶蛋",
        "price": 1.2,
        "unit": "/个",
        "id": 26
      },
      {
        "name": "原味豆浆",
        "price": 3,
        "unit": "/杯",
        "id": 27
      },
      {
        "name": "红枣豆浆",
        "price": 4,
        "unit": "/杯",
        "id": 28
      },
      {
        "name": "热牛奶",
        "price": 4,
        "unit": "/杯",
        "id": 29
      },
      {
        "name": "原味烤肠",
        "price": 2,
        "unit": "/根",
        "id": 30
      },
      {
        "name": "火山石烤肠",
        "price": 3,
        "unit": "/根",
        "id": 31
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "川锦汇麻辣拌",
    "foodName": "麻辣拌",
    "emoji": "🌶️",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/y09-food.jpg",
    "photo": "/images/windows/y09-shop.jpg",
    "desc": "一楼西侧，第8个窗口",
    "rating": 3.8,
    "avgPrice": 16,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "川锦汇麻辣拌",
        "price": 16.8,
        "unit": "/斤",
        "id": 0
      },
      {
        "name": "川味麻辣烫",
        "price": 16.8,
        "unit": "/斤",
        "id": 1
      },
      {
        "name": "麻辣香锅",
        "price": 19.8,
        "unit": "/斤",
        "id": 2
      },
      {
        "name": "米饭",
        "price": 1,
        "unit": "",
        "id": 3
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "面食",
    "name": "五谷渔粉",
    "foodName": "鱼丸粉",
    "emoji": "🐟",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/y10-food.jpg",
    "photo": "/images/windows/y10-shop.jpg",
    "desc": "一楼西侧，第7个窗口",
    "rating": 4.7,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "草鱼粉",
        "price": 13,
        "unit": "",
        "id": 0
      },
      {
        "name": "龙利鱼粉",
        "price": 13,
        "unit": "",
        "id": 1
      },
      {
        "name": "鱼头粉",
        "price": 13,
        "unit": "",
        "id": 2
      },
      {
        "name": "鱼丸粉",
        "price": 12,
        "unit": "",
        "id": 3
      },
      {
        "name": "玉米粉",
        "price": 8,
        "unit": "",
        "id": 4
      },
      {
        "name": "鸡肉丸粉",
        "price": 12,
        "unit": "",
        "id": 5
      },
      {
        "name": "小酥肉粉",
        "price": 12,
        "unit": "",
        "id": 6
      },
      {
        "name": "肉沫粉",
        "price": 12,
        "unit": "",
        "id": 7
      },
      {
        "name": "肥牛粉",
        "price": 13,
        "unit": "",
        "id": 8
      },
      {
        "name": "羊杂粉",
        "price": 13,
        "unit": "",
        "id": 9
      },
      {
        "name": "虾滑粉",
        "price": 15,
        "unit": "",
        "id": 10
      },
      {
        "name": "牛肉粉",
        "price": 16,
        "unit": "",
        "id": 11
      },
      {
        "name": "素炒米粉 (番茄)",
        "price": 8,
        "unit": "",
        "id": 12
      },
      {
        "name": "素炒米粉",
        "price": 10,
        "unit": "",
        "id": 13
      },
      {
        "name": "火腿炒米粉",
        "price": 11,
        "unit": "",
        "id": 14
      },
      {
        "name": "小酥肉炒米粉",
        "price": 12,
        "unit": "",
        "id": 15
      },
      {
        "name": "(仿) 蟹棒炒米粉",
        "price": 12,
        "unit": "",
        "id": 16
      },
      {
        "name": "鱼豆腐炒米粉",
        "price": 12,
        "unit": "",
        "id": 17
      },
      {
        "name": "鸡肉炒米粉",
        "price": 13,
        "unit": "",
        "id": 18
      },
      {
        "name": "鸡肉炒米粉 + 馕",
        "price": 16,
        "unit": "",
        "id": 19
      },
      {
        "name": "牛肉炒米粉 + 馕",
        "price": 18,
        "unit": "",
        "id": 20
      },
      {
        "name": "煎蛋",
        "price": 1.5,
        "unit": "/个",
        "id": 21
      },
      {
        "name": "鱼丸",
        "price": 3,
        "unit": "/份",
        "id": 22
      },
      {
        "name": "小酥肉",
        "price": 3,
        "unit": "/份",
        "id": 23
      },
      {
        "name": "肥牛",
        "price": 5,
        "unit": "/份",
        "id": 24
      },
      {
        "name": "龙利鱼",
        "price": 5,
        "unit": "/份",
        "id": 25
      },
      {
        "name": "炸蛋",
        "price": 2,
        "unit": "/个",
        "id": 26
      },
      {
        "name": "鸡肉丸",
        "price": 3,
        "unit": "/份",
        "id": 27
      },
      {
        "name": "羊杂",
        "price": 4,
        "unit": "/份",
        "id": 28
      },
      {
        "name": "虾滑",
        "price": 5,
        "unit": "/份",
        "id": 29
      },
      {
        "name": "牛肉",
        "price": 5,
        "unit": "/份",
        "id": 30
      },
      {
        "name": "玉米",
        "price": 2,
        "unit": "/份",
        "id": 31
      },
      {
        "name": "猪肉沫",
        "price": 3,
        "unit": "/份",
        "id": 32
      },
      {
        "name": "鱼肉",
        "price": 5,
        "unit": "/份",
        "id": 33
      },
      {
        "name": "鱼头",
        "price": 5,
        "unit": "/份",
        "id": 34
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "面食",
    "name": "不挂科面馆",
    "foodName": "鸡丝拌面",
    "emoji": "🍜",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/y11-food.jpg",
    "photo": "/images/windows/y11-shop.jpg",
    "desc": "一楼西侧，第6个窗口",
    "rating": 4.7,
    "avgPrice": 10,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "蔬菜面",
        "price": 8,
        "unit": "",
        "id": 0
      },
      {
        "name": "鸡丝面",
        "price": 11.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "小酥肉面 (鸡肉)",
        "price": 11.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "卤肉面 (猪肉)",
        "price": 13.8,
        "unit": "",
        "id": 3
      },
      {
        "name": "大块鸡肉面",
        "price": 13.8,
        "unit": "",
        "id": 4
      },
      {
        "name": "猪肘面",
        "price": 14.8,
        "unit": "",
        "id": 5
      },
      {
        "name": "特色鸡架拌面",
        "price": 13.8,
        "unit": "",
        "id": 6
      },
      {
        "name": "特色鸡腿拌面",
        "price": 15.8,
        "unit": "",
        "id": 7
      },
      {
        "name": "特色拌大鸡架",
        "price": 7,
        "unit": "",
        "id": 8
      },
      {
        "name": "特色拌大鸡腿",
        "price": 10,
        "unit": "",
        "id": 9
      },
      {
        "name": "咸蛋黄拌面",
        "price": 10,
        "unit": "",
        "id": 10
      },
      {
        "name": "鸡丝拌面",
        "price": 10,
        "unit": "",
        "id": 11
      },
      {
        "name": "卤蛋",
        "price": 1.2,
        "unit": "",
        "id": 12
      },
      {
        "name": "煎蛋",
        "price": 1.5,
        "unit": "",
        "id": 13
      },
      {
        "name": "卤肠",
        "price": 2,
        "unit": "",
        "id": 14
      },
      {
        "name": "鱼丸",
        "price": 2,
        "unit": "",
        "id": 15
      },
      {
        "name": "鸡丸",
        "price": 2,
        "unit": "",
        "id": 16
      },
      {
        "name": "狮子头 (肉)",
        "price": 2,
        "unit": "",
        "id": 17
      },
      {
        "name": "豆板",
        "price": 2,
        "unit": "",
        "id": 18
      },
      {
        "name": "卤肉 (卤肉)",
        "price": 6,
        "unit": "",
        "id": 19
      },
      {
        "name": "火腿煎蛋馍",
        "price": 5,
        "unit": "",
        "id": 20
      },
      {
        "name": "里脊肉夹馍 (肉)",
        "price": 5,
        "unit": "",
        "id": 21
      },
      {
        "name": "鸡排肉夹馍",
        "price": 5,
        "unit": "",
        "id": 22
      },
      {
        "name": "鸡柳肉夹馍",
        "price": 5,
        "unit": "",
        "id": 23
      },
      {
        "name": "小酥肉肉夹馍 (鸡肉)",
        "price": 5,
        "unit": "",
        "id": 24
      },
      {
        "name": "卤肉肉夹馍 (猪肉)",
        "price": 8,
        "unit": "",
        "id": 25
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "重庆鸡公煲",
    "foodName": "鸡公煲",
    "emoji": "🍲",
    "g1": "#EAF1FF",
    "g2": "#C6D8F5",
    "cover": "/images/windows/y12-food.jpg",
    "photo": "/images/windows/y12-shop.jpg",
    "desc": "一楼西侧，第5个窗口",
    "rating": 4.6,
    "avgPrice": 16.5,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "鸡公煲小煲",
        "price": 15,
        "unit": "",
        "id": 0
      },
      {
        "name": "排骨煲小煲",
        "price": 18,
        "unit": "",
        "id": 1
      },
      {
        "name": "鸡公煲中煲",
        "price": 25,
        "unit": "",
        "id": 2
      },
      {
        "name": "排骨煲中煲",
        "price": 28,
        "unit": "",
        "id": 3
      },
      {
        "name": "鸡公煲大煲",
        "price": 35,
        "unit": "",
        "id": 4
      },
      {
        "name": "排骨煲大煲",
        "price": 38,
        "unit": "",
        "id": 5
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "早餐",
    "name": "杭州小笼包",
    "foodName": "小笼包",
    "emoji": "🥟",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/y13-food.jpg",
    "photo": "/images/windows/y13-shop.jpg",
    "desc": "一楼西侧，第4个窗口",
    "rating": 4.5,
    "avgPrice": 5,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "西葫芦鸡蛋包",
        "price": 4,
        "unit": "",
        "id": 0
      },
      {
        "name": "招牌猪肉小笼包",
        "price": 5.5,
        "unit": "",
        "id": 1
      },
      {
        "name": "香菇猪肉包",
        "price": 5,
        "unit": "",
        "id": 2
      },
      {
        "name": "猪肉玉米小笼包",
        "price": 5,
        "unit": "",
        "id": 3
      },
      {
        "name": "牛肉小笼包",
        "price": 6,
        "unit": "",
        "id": 4
      },
      {
        "name": "烧卖（猪肉）",
        "price": 5.5,
        "unit": "",
        "id": 5
      },
      {
        "name": "糯米烧卖（2 个）",
        "price": 5,
        "unit": "",
        "id": 6
      },
      {
        "name": "猪肉玉米蒸饺",
        "price": 5.5,
        "unit": "",
        "id": 7
      },
      {
        "name": "南方小馄饨小碗",
        "price": 5,
        "unit": "",
        "id": 8
      },
      {
        "name": "南方小馄饨大碗",
        "price": 6,
        "unit": "",
        "id": 9
      },
      {
        "name": "鸡肉玉米小馄饨",
        "price": 6,
        "unit": "",
        "id": 10
      },
      {
        "name": "馄饨荷包蛋（猪肉）",
        "price": 8,
        "unit": "",
        "id": 11
      },
      {
        "name": "枣栗子发糕",
        "price": 3,
        "unit": "",
        "id": 12
      },
      {
        "name": "红豆黑米粥",
        "price": 2,
        "unit": "",
        "id": 13
      },
      {
        "name": "小米粥",
        "price": 2,
        "unit": "",
        "id": 14
      },
      {
        "name": "五香蛋",
        "price": 1.2,
        "unit": "",
        "id": 15
      },
      {
        "name": "豆浆",
        "price": 2,
        "unit": "",
        "id": 16
      },
      {
        "name": "杂粮豆浆",
        "price": 3,
        "unit": "",
        "id": 17
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "江西瓦罐汤",
    "foodName": "瓦罐汤",
    "emoji": "🍲",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/y14-food.jpg",
    "photo": "/images/windows/y14-shop.jpg",
    "desc": "一楼西侧，第3个窗口",
    "rating": 4.5,
    "avgPrice": 16,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "绿豆汤",
        "price": 3,
        "unit": "",
        "id": 0
      },
      {
        "name": "鸡蛋羹",
        "price": 3.5,
        "unit": "",
        "id": 1
      },
      {
        "name": "冬瓜排骨汤",
        "price": 5,
        "unit": "",
        "id": 2
      },
      {
        "name": "海带排骨汤",
        "price": 5,
        "unit": "",
        "id": 3
      },
      {
        "name": "玉米排骨汤",
        "price": 5,
        "unit": "",
        "id": 4
      },
      {
        "name": "萝卜排骨汤",
        "price": 5,
        "unit": "",
        "id": 5
      },
      {
        "name": "鸡蛋肉饼汤",
        "price": 5,
        "unit": "",
        "id": 6
      },
      {
        "name": "酸甜冰凉粉",
        "price": 5,
        "unit": "",
        "id": 7
      },
      {
        "name": "香菇排骨汤",
        "price": 5.5,
        "unit": "",
        "id": 8
      },
      {
        "name": "墨鱼排骨汤",
        "price": 5.5,
        "unit": "",
        "id": 9
      },
      {
        "name": "香菇老鸭汤",
        "price": 5.5,
        "unit": "",
        "id": 10
      },
      {
        "name": "茶树菇土鸡汤",
        "price": 5.5,
        "unit": "",
        "id": 11
      },
      {
        "name": "茶树菇排骨汤",
        "price": 5.5,
        "unit": "",
        "id": 12
      },
      {
        "name": "酸豆角炒饭",
        "price": 8,
        "unit": "",
        "id": 13
      },
      {
        "name": "榨菜丝炒饭",
        "price": 8,
        "unit": "",
        "id": 14
      },
      {
        "name": "老干妈炒饭",
        "price": 10,
        "unit": "",
        "id": 15
      },
      {
        "name": "火腿肠炒饭",
        "price": 10,
        "unit": "",
        "id": 16
      },
      {
        "name": "腊肠炒饭",
        "price": 10,
        "unit": "",
        "id": 17
      },
      {
        "name": "青椒炒饭",
        "price": 10,
        "unit": "",
        "id": 18
      },
      {
        "name": "西红柿炒饭",
        "price": 10,
        "unit": "",
        "id": 19
      },
      {
        "name": "香菇炒饭",
        "price": 10,
        "unit": "",
        "id": 20
      },
      {
        "name": "培根炒饭",
        "price": 10,
        "unit": "",
        "id": 21
      },
      {
        "name": "炒年糕",
        "price": 12,
        "unit": "",
        "id": 22
      },
      {
        "name": "扬州炒饭",
        "price": 12,
        "unit": "",
        "id": 23
      },
      {
        "name": "腊肉炒饭",
        "price": 12,
        "unit": "",
        "id": 24
      },
      {
        "name": "橄榄菜炒饭",
        "price": 12,
        "unit": "",
        "id": 25
      },
      {
        "name": "鱿鱼丝炒饭",
        "price": 13,
        "unit": "",
        "id": 26
      },
      {
        "name": "牛肉炒饭",
        "price": 16,
        "unit": "",
        "id": 27
      },
      {
        "name": "肉沫拌粉",
        "price": 7,
        "unit": "",
        "id": 28
      },
      {
        "name": "肉沫拌面",
        "price": 7,
        "unit": "",
        "id": 29
      },
      {
        "name": "拌河粉",
        "price": 8,
        "unit": "",
        "id": 30
      },
      {
        "name": "炒方便面",
        "price": 9,
        "unit": "",
        "id": 31
      },
      {
        "name": "炒粉",
        "price": 10,
        "unit": "",
        "id": 32
      },
      {
        "name": "炒面",
        "price": 10,
        "unit": "",
        "id": 33
      },
      {
        "name": "炒河粉",
        "price": 12,
        "unit": "",
        "id": 34
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "米饭套餐",
    "name": "荔枝鸡牛肉双拼饭",
    "foodName": "荔枝鸡",
    "emoji": "🍱",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/y15-food.jpg",
    "photo": "/images/windows/y15-shop.jpg",
    "desc": "一楼西侧，第2个窗口",
    "rating": 4.7,
    "avgPrice": 14,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "荔枝鸡牛肉双拼饭",
        "price": 14.8,
        "unit": "",
        "id": 0
      },
      {
        "name": "酱骨牛肉双拼饭",
        "price": 14.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "酱骨烧肉双拼饭",
        "price": 13.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "超级酱骨饭",
        "price": 12.8,
        "unit": "",
        "id": 3
      },
      {
        "name": "风味茄子饭",
        "price": 8.8,
        "unit": "",
        "id": 4
      },
      {
        "name": "狮子头肉卷双拼饭",
        "price": 10.8,
        "unit": "",
        "id": 5
      },
      {
        "name": "川渝辣子鸡双拼饭",
        "price": 12.8,
        "unit": "",
        "id": 6
      },
      {
        "name": "招牌荔枝鸡饭",
        "price": 12.8,
        "unit": "",
        "id": 7
      },
      {
        "name": "状元饭",
        "price": 13.8,
        "unit": "",
        "id": 8
      },
      {
        "name": "烧肉饭",
        "price": 13.8,
        "unit": "",
        "id": 9
      },
      {
        "name": "牛肉饭",
        "price": 15.8,
        "unit": "",
        "id": 10
      },
      {
        "name": "辣子鸡牛肉双拼饭",
        "price": 14.8,
        "unit": "",
        "id": 11
      },
      {
        "name": "荔枝鸡烧肉双拼饭",
        "price": 14.8,
        "unit": "",
        "id": 12
      },
      {
        "name": "酱骨辣子鸡双拼饭",
        "price": 12.8,
        "unit": "",
        "id": 13
      },
      {
        "name": "酱骨荔枝鸡双拼饭",
        "price": 13.8,
        "unit": "",
        "id": 14
      },
      {
        "name": "辣子鸡烧肉双拼饭",
        "price": 13.8,
        "unit": "",
        "id": 15
      },
      {
        "name": "酱骨三拼饭",
        "price": 13.8,
        "unit": "",
        "id": 16
      },
      {
        "name": "烧肉茄子双拼饭",
        "price": 12.8,
        "unit": "",
        "id": 17
      },
      {
        "name": "酱骨茄子双拼饭",
        "price": 12.8,
        "unit": "",
        "id": 18
      },
      {
        "name": "狮子头",
        "price": 2,
        "unit": "",
        "id": 19
      },
      {
        "name": "卤肠",
        "price": 2,
        "unit": "",
        "id": 20
      },
      {
        "name": "卤蛋",
        "price": 2,
        "unit": "",
        "id": 21
      },
      {
        "name": "潮汕肉卷",
        "price": 6,
        "unit": "",
        "id": 22
      },
      {
        "name": "超级酱骨",
        "price": 8,
        "unit": "",
        "id": 23
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "面食",
    "name": "面舍·菠菜面",
    "foodName": "杂酱面",
    "emoji": "🍜",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/y16-food.jpg",
    "photo": "/images/windows/y16-shop.jpg",
    "desc": "一楼西侧，第1个窗口",
    "rating": 3.8,
    "avgPrice": 13,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "凉拌菠菜面",
        "price": 8.8,
        "unit": "",
        "id": 0
      },
      {
        "name": "烟笋腊肉浇头面",
        "price": 13.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "宫保鸡丁浇头面",
        "price": 12.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "辣椒炒肉浇头面",
        "price": 13.8,
        "unit": "",
        "id": 3
      },
      {
        "name": "肉末蒜苔浇头面",
        "price": 13.8,
        "unit": "",
        "id": 4
      },
      {
        "name": "小炒黄牛肉浇头面",
        "price": 14.8,
        "unit": "",
        "id": 5
      },
      {
        "name": "西红柿鸡蛋油泼面",
        "price": 10.8,
        "unit": "",
        "id": 6
      },
      {
        "name": "招牌肉骨油泼面",
        "price": 12.8,
        "unit": "",
        "id": 7
      },
      {
        "name": "油泼三合一",
        "price": 12.8,
        "unit": "",
        "id": 8
      },
      {
        "name": "油泼四合一",
        "price": 13.8,
        "unit": "",
        "id": 9
      },
      {
        "name": "番茄鸡蛋面",
        "price": 4.8,
        "unit": "",
        "id": 10
      },
      {
        "name": "麻辣肉末菠菜面",
        "price": 14.8,
        "unit": "",
        "id": 11
      },
      {
        "name": "花椒鸡鲜汤面",
        "price": 14.8,
        "unit": "",
        "id": 12
      },
      {
        "name": "卤蛋",
        "price": 1.2,
        "unit": "",
        "id": 13
      },
      {
        "name": "卤肠",
        "price": 2,
        "unit": "",
        "id": 14
      },
      {
        "name": "卤狮子头",
        "price": 2.5,
        "unit": "",
        "id": 15
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "米饭套餐",
    "name": "称重自选餐",
    "foodName": "糖醋排骨",
    "emoji": "🍚",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/y17-food.jpg",
    "photo": "/images/windows/y17-shop.jpg",
    "desc": "二楼东侧",
    "rating": 4.3,
    "avgPrice": 18,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "称重自选",
        "price": 14.8,
        "unit": "/250g",
        "id": 0
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "饮品",
    "name": "水果捞 炒酸奶 冰淇淋 鲜榨果汁",
    "foodName": "水果捞",
    "emoji": "🍧",
    "g1": "#EAF1FF",
    "g2": "#C6D8F5",
    "cover": "/images/windows/y18-food.jpg",
    "photo": "/images/windows/y18-shop.jpg",
    "desc": "二楼中间",
    "rating": 4.6,
    "avgPrice": 8,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "香草蛋筒",
        "price": 3,
        "unit": "",
        "id": 0
      },
      {
        "name": "抹茶蛋筒",
        "price": 3,
        "unit": "",
        "id": 1
      },
      {
        "name": "芒果冰粥",
        "price": 8,
        "unit": "",
        "id": 2
      },
      {
        "name": "草莓冰粥",
        "price": 8,
        "unit": "",
        "id": 3
      },
      {
        "name": "蓝莓冰粥",
        "price": 8,
        "unit": "",
        "id": 4
      },
      {
        "name": "菠萝冰粥",
        "price": 8,
        "unit": "",
        "id": 5
      },
      {
        "name": "菠萝圣代",
        "price": 6,
        "unit": "",
        "id": 6
      },
      {
        "name": "草莓圣代",
        "price": 6,
        "unit": "",
        "id": 7
      },
      {
        "name": "巧克力圣代",
        "price": 6,
        "unit": "",
        "id": 8
      },
      {
        "name": "芒果圣代",
        "price": 6,
        "unit": "",
        "id": 9
      },
      {
        "name": "蓝莓圣代",
        "price": 6,
        "unit": "",
        "id": 10
      },
      {
        "name": "香草口味（碗装）",
        "price": 5,
        "unit": "",
        "id": 11
      },
      {
        "name": "抹茶口味（碗装）",
        "price": 5,
        "unit": "",
        "id": 12
      },
      {
        "name": "芒果双皮奶",
        "price": 6,
        "unit": "",
        "id": 13
      },
      {
        "name": "草莓双皮奶",
        "price": 6,
        "unit": "",
        "id": 14
      },
      {
        "name": "红豆双皮奶",
        "price": 6,
        "unit": "",
        "id": 15
      },
      {
        "name": "奥利奥双皮奶",
        "price": 7,
        "unit": "",
        "id": 16
      },
      {
        "name": "奥旋风（奥利奥）",
        "price": 8,
        "unit": "",
        "id": 17
      },
      {
        "name": "奥旋风（草莓）",
        "price": 10,
        "unit": "",
        "id": 18
      },
      {
        "name": "自选水果捞",
        "price": 14.9,
        "unit": "/500g",
        "id": 19
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "东亚风味餐厅",
    "foodName": "泰式打抛饭",
    "emoji": "🍛",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/y19-food.jpg",
    "photo": "/images/windows/y19-shop.jpg",
    "desc": "二楼侧面延伸空间",
    "rating": 4.7,
    "avgPrice": 18.5,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "炙烤石板蛋拌饭",
        "price": 11.8,
        "unit": "",
        "id": 0
      },
      {
        "name": "泰式猪肉打抛饭",
        "price": 12.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "泰式鸡打抛饭",
        "price": 12.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "喜番满满猪肘照烧鸡腿饭",
        "price": 13.8,
        "unit": "",
        "id": 3
      },
      {
        "name": "喜番满满照烧肥牛饭",
        "price": 13.8,
        "unit": "",
        "id": 4
      },
      {
        "name": "喜番蒲烧滑蛋鳗鱼饭",
        "price": 22,
        "unit": "",
        "id": 5
      },
      {
        "name": "喜番日式照烧肥牛饭",
        "price": 18,
        "unit": "",
        "id": 6
      },
      {
        "name": "喜番日式照烧肥牛拉面",
        "price": 18,
        "unit": "",
        "id": 7
      },
      {
        "name": "喜番日式骨汤豚骨拉面",
        "price": 15,
        "unit": "",
        "id": 8
      },
      {
        "name": "喜番日式冬阴功拉面",
        "price": 15,
        "unit": "",
        "id": 9
      },
      {
        "name": "汤粉",
        "price": 20,
        "unit": "",
        "id": 10
      },
      {
        "name": "喜番炸猪排",
        "price": 8,
        "unit": "",
        "id": 11
      },
      {
        "name": "喜番鲷鱼烧",
        "price": 4,
        "unit": "",
        "id": 12
      },
      {
        "name": "喜番天妇罗芙蓉虾",
        "price": 8,
        "unit": "/3",
        "id": 13
      },
      {
        "name": "喜番唐扬鸡块",
        "price": 8,
        "unit": "/3",
        "id": 14
      },
      {
        "name": "喜番芝士年糕",
        "price": 4,
        "unit": "",
        "id": 15
      },
      {
        "name": "喜番爆汁鸡腿卷",
        "price": 5,
        "unit": "",
        "id": 16
      },
      {
        "name": "喜番照烧脆骨丸",
        "price": 5,
        "unit": "",
        "id": 17
      },
      {
        "name": "喜番牛肉味可乐饼",
        "price": 3,
        "unit": "",
        "id": 18
      },
      {
        "name": "喜番深海鳕鱼排",
        "price": 5,
        "unit": "",
        "id": 19
      },
      {
        "name": "泰式虾饼",
        "price": 6,
        "unit": "",
        "id": 20
      },
      {
        "name": "泰式咖喱角",
        "price": 8,
        "unit": "/4",
        "id": 21
      },
      {
        "name": "喜番鸡横膈膜串",
        "price": 5,
        "unit": "",
        "id": 22
      },
      {
        "name": "喜番鸡皮串",
        "price": 5,
        "unit": "",
        "id": 23
      },
      {
        "name": "喜番京葱鸡肉串",
        "price": 5,
        "unit": "",
        "id": 24
      },
      {
        "name": "喜番鸡肉软骨串",
        "price": 6,
        "unit": "",
        "id": 25
      },
      {
        "name": "套餐一：鳗鱼饭 + 京葱鸡肉串 + 可乐饼",
        "price": 29,
        "unit": "",
        "id": 26
      },
      {
        "name": "套餐二：照烧肥牛饭 + 爆汁鸡腿卷 + 脆骨丸",
        "price": 25,
        "unit": "",
        "id": 27
      },
      {
        "name": "套餐三：豚骨拉面 + 软骨串 + 俩芙蓉虾",
        "price": 22,
        "unit": "",
        "id": 28
      },
      {
        "name": "套餐四：美滋滋照烧鸡腿排饭 + 可乐饼 + 唐扬鸡块 (三块)",
        "price": 25,
        "unit": "",
        "id": 29
      },
      {
        "name": "套餐五：猪肉打抛饭 + 咖喱角 + 可乐饼",
        "price": 22,
        "unit": "",
        "id": 30
      },
      {
        "name": "套餐六：菠萝炒饭 + 虾饼 (两个)+ 唐扬鸡块 (三个)",
        "price": 25,
        "unit": "",
        "id": 31
      },
      {
        "name": "烧鸟套餐：京葱鸡肉串 + 鸡横膈膜串 + 鸡皮串 + 鸡肉软骨串",
        "price": 18,
        "unit": "",
        "id": 32
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "小吃/甜品",
    "name": "地洲村",
    "foodName": "黄油年糕",
    "emoji": "🥮",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/y20-food.jpg",
    "photo": "/images/windows/y20-shop.jpg",
    "desc": "一楼侧面延伸空间",
    "rating": 4.8,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "女王卷",
        "price": 10.8,
        "unit": "",
        "id": 0
      },
      {
        "name": "巧克力半熟芝士",
        "price": 18.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "原味半熟芝士",
        "price": 18.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "玲珑瓜软乎乎奶角",
        "price": 16.8,
        "unit": "",
        "id": 3
      },
      {
        "name": "拔丝蛋糕",
        "price": 9.8,
        "unit": "",
        "id": 4
      },
      {
        "name": "雪花酥",
        "price": 15.8,
        "unit": "",
        "id": 5
      },
      {
        "name": "老婆饼",
        "price": 9.8,
        "unit": "",
        "id": 6
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "饮品",
    "name": "茶小浪",
    "foodName": "奶茶",
    "emoji": "🧋",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/y21-food.jpg",
    "photo": "/images/windows/y21-shop.jpg",
    "desc": "二楼中间",
    "rating": 4.6,
    "avgPrice": 8,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "标准美式",
        "price": 6.8,
        "unit": "",
        "id": 0
      },
      {
        "name": "标准拿铁",
        "price": 8.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "小黄杏美式",
        "price": 7.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "椰青美式",
        "price": 7.8,
        "unit": "",
        "id": 3
      },
      {
        "name": "百香果冰美式",
        "price": 8.8,
        "unit": "",
        "id": 4
      },
      {
        "name": "海盐香草拿铁",
        "price": 9.8,
        "unit": "",
        "id": 5
      },
      {
        "name": "红苹果冰美式",
        "price": 9.8,
        "unit": "",
        "id": 6
      },
      {
        "name": "小黄拿铁",
        "price": 12.8,
        "unit": "",
        "id": 7
      },
      {
        "name": "海盐焦糖拿铁",
        "price": 15.8,
        "unit": "",
        "id": 8
      },
      {
        "name": "生椰拿铁",
        "price": 12.8,
        "unit": "",
        "id": 9
      },
      {
        "name": "开心果拿铁",
        "price": 18.8,
        "unit": "",
        "id": 10
      },
      {
        "name": "香草籽燕麦拿铁",
        "price": 18.8,
        "unit": "",
        "id": 11
      },
      {
        "name": "百香果乳酸菌",
        "price": 6.8,
        "unit": "",
        "id": 12
      },
      {
        "name": "红苹果乳酸菌",
        "price": 8.8,
        "unit": "",
        "id": 13
      },
      {
        "name": "奇异果乳酸菌",
        "price": 8.8,
        "unit": "",
        "id": 14
      },
      {
        "name": "桃子乳酸菌",
        "price": 10.8,
        "unit": "",
        "id": 15
      },
      {
        "name": "草莓乳酸菌",
        "price": 10.8,
        "unit": "",
        "id": 16
      },
      {
        "name": "柠檬水",
        "price": 3.8,
        "unit": "",
        "id": 17
      },
      {
        "name": "茉莉龙井冰奶",
        "price": 4.8,
        "unit": "",
        "id": 18
      },
      {
        "name": "海盐香草冰奶",
        "price": 6.8,
        "unit": "",
        "id": 19
      },
      {
        "name": "红苹果茉莉冰奶",
        "price": 8.8,
        "unit": "",
        "id": 20
      },
      {
        "name": "椰香茉莉冰奶",
        "price": 10.8,
        "unit": "",
        "id": 21
      },
      {
        "name": "青提茉莉冰奶",
        "price": 10.8,
        "unit": "",
        "id": 22
      },
      {
        "name": "桃子茉莉冰奶",
        "price": 10.8,
        "unit": "",
        "id": 23
      },
      {
        "name": "桂圆红枣养生茶",
        "price": 4.8,
        "unit": "",
        "id": 24
      },
      {
        "name": "柚子蜜茶",
        "price": 6.8,
        "unit": "",
        "id": 25
      },
      {
        "name": "玫瑰山茶花",
        "price": 6.8,
        "unit": "",
        "id": 26
      },
      {
        "name": "山野杏皮茶",
        "price": 7.8,
        "unit": "",
        "id": 27
      },
      {
        "name": "热可可",
        "price": 12.8,
        "unit": "",
        "id": 28
      },
      {
        "name": "橙香西柚",
        "price": 6.8,
        "unit": "",
        "id": 29
      },
      {
        "name": "柠檬冰柚",
        "price": 8.8,
        "unit": "",
        "id": 30
      },
      {
        "name": "满杯百香果",
        "price": 8.8,
        "unit": "",
        "id": 31
      },
      {
        "name": "青提奇异果",
        "price": 10.8,
        "unit": "",
        "id": 32
      },
      {
        "name": "草莓芭乐",
        "price": 10.8,
        "unit": "",
        "id": 33
      },
      {
        "name": "红苹果杏",
        "price": 10.8,
        "unit": "",
        "id": 34
      },
      {
        "name": "伯牙绝弦",
        "price": 4.8,
        "unit": "",
        "id": 35
      },
      {
        "name": "蜜香红豆鲜奶茶",
        "price": 7.8,
        "unit": "",
        "id": 36
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "饮品",
    "name": "茶百道",
    "foodName": "奶茶",
    "emoji": "🧋",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/y22-food.jpg",
    "photo": "/images/windows/y22-shop.jpg",
    "desc": "一楼南侧",
    "rating": 4.8,
    "avgPrice": 14,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "超厚芋泥金牡丹",
        "price": 11.84,
        "unit": "",
        "id": 0
      },
      {
        "name": "一抹生椰麻薯",
        "price": 11.84,
        "unit": "",
        "id": 1
      },
      {
        "name": "一抹粉芭乐",
        "price": 11.1,
        "unit": "",
        "id": 2
      },
      {
        "name": "黑糖珍珠奶茶 Pro",
        "price": 8.14,
        "unit": "",
        "id": 3
      },
      {
        "name": "茉莉奶绿",
        "price": 8.14,
        "unit": "",
        "id": 4
      },
      {
        "name": "豆乳玉麒麟",
        "price": 10.36,
        "unit": "",
        "id": 5
      },
      {
        "name": "奥利奥奶茶",
        "price": 10.36,
        "unit": "",
        "id": 6
      },
      {
        "name": "黄金椰椰乌龙",
        "price": 8.88,
        "unit": "",
        "id": 7
      },
      {
        "name": "小黄油锡兰",
        "price": 15,
        "unit": "",
        "id": 8
      },
      {
        "name": "“富” 得流油",
        "price": 16,
        "unit": "",
        "id": 9
      },
      {
        "name": "美式",
        "price": 4.9,
        "unit": "",
        "id": 10
      },
      {
        "name": "生椰拿铁",
        "price": 8.8,
        "unit": "",
        "id": 11
      },
      {
        "name": "埃塞瑰夏美式",
        "price": 6.9,
        "unit": "",
        "id": 12
      },
      {
        "name": "虎斑橘拿铁",
        "price": 8.8,
        "unit": "",
        "id": 13
      },
      {
        "name": "鲜奶拿铁",
        "price": 8.8,
        "unit": "",
        "id": 14
      },
      {
        "name": "都灵可可拿铁",
        "price": 10.5,
        "unit": "",
        "id": 15
      },
      {
        "name": "鲜果橙 C 美式",
        "price": 8.9,
        "unit": "",
        "id": 16
      },
      {
        "name": "焦糖饼干拿铁",
        "price": 10.4,
        "unit": "",
        "id": 17
      },
      {
        "name": "香草冰淇淋拿铁",
        "price": 10.9,
        "unit": "",
        "id": 18
      },
      {
        "name": "柠檬巴巴露亚拿铁",
        "price": 9.9,
        "unit": "",
        "id": 19
      },
      {
        "name": "埃塞瑰夏拿铁",
        "price": 10.9,
        "unit": "",
        "id": 20
      },
      {
        "name": "鲜牛奶",
        "price": 6.9,
        "unit": "",
        "id": 21
      },
      {
        "name": "鲜果橙 C 拿铁",
        "price": 10.9,
        "unit": "",
        "id": 22
      },
      {
        "name": "奥利奥半熟芝士球",
        "price": 11.1,
        "unit": "",
        "id": 23
      },
      {
        "name": "抹茶半熟芝士球",
        "price": 11.1,
        "unit": "",
        "id": 24
      },
      {
        "name": "可可半熟芝士球",
        "price": 11.1,
        "unit": "",
        "id": 25
      },
      {
        "name": "超厚芋泥奶绿 (芋泥加量版)",
        "price": 11.84,
        "unit": "",
        "id": 26
      },
      {
        "name": "焦糖饼干奶茶",
        "price": 11.84,
        "unit": "",
        "id": 27
      },
      {
        "name": "都灵可可红茶",
        "price": 11.1,
        "unit": "",
        "id": 28
      },
      {
        "name": "茉莉葡萄冰奶",
        "price": 10.36,
        "unit": "",
        "id": 29
      },
      {
        "name": "豆乳米麻薯",
        "price": 12.58,
        "unit": "",
        "id": 30
      },
      {
        "name": "招牌芋圆奶茶",
        "price": 9.62,
        "unit": "",
        "id": 31
      },
      {
        "name": "超厚芋泥奶绿",
        "price": 11.1,
        "unit": "",
        "id": 32
      },
      {
        "name": "维纳斯苹果奶绿",
        "price": 10,
        "unit": "",
        "id": 33
      },
      {
        "name": "小黄油维纳斯",
        "price": 12,
        "unit": "",
        "id": 34
      },
      {
        "name": "小雀斑苹果美式",
        "price": 7.9,
        "unit": "",
        "id": 35
      },
      {
        "name": "小雀斑苹果拿铁",
        "price": 8.8,
        "unit": "",
        "id": 36
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "一食堂",
    "category": "风味档口",
    "name": "民族风味餐厅",
    "foodName": "牛肉面",
    "emoji": "🍜",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/y23-food.jpg",
    "photo": "/images/windows/y23-shop.jpg",
    "desc": "二楼侧面延伸空间",
    "rating": 4.6,
    "avgPrice": 18,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "牛肉面",
        "price": 9,
        "unit": "",
        "id": 0
      },
      {
        "name": "刀削面",
        "price": 10,
        "unit": "",
        "id": 1
      },
      {
        "name": "鸡蛋牛肉面",
        "price": 11,
        "unit": "",
        "id": 2
      },
      {
        "name": "酸菜牛肉面",
        "price": 12,
        "unit": "",
        "id": 3
      },
      {
        "name": "红烧牛肉面",
        "price": 14,
        "unit": "",
        "id": 4
      },
      {
        "name": "青菜拉面",
        "price": 8,
        "unit": "",
        "id": 5
      },
      {
        "name": "鸡蛋柿子汤面",
        "price": 13,
        "unit": "",
        "id": 6
      },
      {
        "name": "汤面片",
        "price": 14,
        "unit": "",
        "id": 7
      },
      {
        "name": "牛肉泡馍",
        "price": 16,
        "unit": "",
        "id": 8
      },
      {
        "name": "牛肉炒拉面",
        "price": 15,
        "unit": "",
        "id": 9
      },
      {
        "name": "牛肉炒刀削面",
        "price": 16,
        "unit": "",
        "id": 10
      },
      {
        "name": "鸡蛋炒拉面",
        "price": 15,
        "unit": "",
        "id": 11
      },
      {
        "name": "牛肉凉拌面",
        "price": 13,
        "unit": "",
        "id": 12
      },
      {
        "name": "葱油拌面",
        "price": 13,
        "unit": "",
        "id": 13
      },
      {
        "name": "家常拌面/饭",
        "price": 13,
        "unit": "",
        "id": 14
      },
      {
        "name": "辣子鸡拌面/饭",
        "price": 15,
        "unit": "",
        "id": 15
      },
      {
        "name": "大盘鸡拌面/饭",
        "price": 16,
        "unit": "",
        "id": 16
      },
      {
        "name": "碎肉拌面/饭",
        "price": 15,
        "unit": "",
        "id": 17
      },
      {
        "name": "土豆牛肉拌面/饭",
        "price": 16,
        "unit": "",
        "id": 18
      },
      {
        "name": "孜然牛肉拌面/饭",
        "price": 16,
        "unit": "",
        "id": 19
      },
      {
        "name": "韭菜鸡蛋拌面/饭",
        "price": 15,
        "unit": "",
        "id": 20
      },
      {
        "name": "烤肉串",
        "price": 4,
        "unit": "/串",
        "id": 21
      },
      {
        "name": "新疆手抓饭",
        "price": 15,
        "unit": "",
        "id": 22
      },
      {
        "name": "哨子肉拌面/饭",
        "price": 18,
        "unit": "",
        "id": 23
      },
      {
        "name": "土豆丝拌面/饭",
        "price": 14,
        "unit": "",
        "id": 24
      },
      {
        "name": "番茄鸡蛋拌面/饭",
        "price": 14,
        "unit": "",
        "id": 25
      },
      {
        "name": "炒面片",
        "price": 18,
        "unit": "",
        "id": 26
      },
      {
        "name": "过油肉拌面",
        "price": 18,
        "unit": "",
        "id": 27
      },
      {
        "name": "干煸炒面",
        "price": 15,
        "unit": "",
        "id": 28
      },
      {
        "name": "蛋炒饭",
        "price": 9,
        "unit": "",
        "id": 29
      },
      {
        "name": "孜然炒饭",
        "price": 13,
        "unit": "",
        "id": 30
      },
      {
        "name": "酸菜牛肉炒饭",
        "price": 13,
        "unit": "",
        "id": 31
      },
      {
        "name": "孜然牛肉炒饭",
        "price": 13,
        "unit": "",
        "id": 32
      },
      {
        "name": "干饺",
        "price": 13,
        "unit": "",
        "id": 33
      },
      {
        "name": "汤饺",
        "price": 15,
        "unit": "",
        "id": 34
      },
      {
        "name": "鸡肉炒米粉",
        "price": 15,
        "unit": "",
        "id": 35
      },
      {
        "name": "火腿炒米粉",
        "price": 15,
        "unit": "",
        "id": 36
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "塔斯汀",
    "foodName": "有孜有味鸭中国汉堡",
    "emoji": "🍔",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/z01-food.jpg",
    "photo": "/images/windows/z01-shop.jpg",
    "desc": "一楼东侧 第一个窗口",
    "rating": 4.5,
    "avgPrice": 23,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "人气自选3件套",
        "price": 19.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "人气多拼4件套",
        "price": 22.9,
        "unit": "",
        "id": 1
      },
      {
        "name": "汉堡花样4件套",
        "price": 27.9,
        "unit": "",
        "id": 2
      },
      {
        "name": "双人花样2+2+2",
        "price": 34.9,
        "unit": "",
        "id": 3
      },
      {
        "name": "三堡自选3+3",
        "price": 38.9,
        "unit": "",
        "id": 4
      },
      {
        "name": "有孜有味鸭中国汉堡",
        "price": 16,
        "unit": "",
        "id": 5
      },
      {
        "name": "避风塘蟹味柳中国汉堡",
        "price": 17,
        "unit": "",
        "id": 6
      },
      {
        "name": "塔塔鸡块",
        "price": 8,
        "unit": "",
        "id": 7
      },
      {
        "name": "粗薯",
        "price": 10,
        "unit": "",
        "id": 8
      },
      {
        "name": "冰柠可乐",
        "price": 6,
        "unit": "",
        "id": 9
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "饮品",
    "name": "蜜雪冰城",
    "foodName": "棒打鲜橙",
    "emoji": "🧋",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/z02-food.jpg",
    "photo": "/images/windows/z02-shop.jpg",
    "desc": "一楼东侧 第二个窗口",
    "rating": 4.6,
    "avgPrice": 7,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "棒打鲜橙",
        "price": 6,
        "unit": "",
        "id": 0
      },
      {
        "name": "芋泥奶麻薯",
        "price": 9,
        "unit": "",
        "id": 1
      },
      {
        "name": "冰鲜柠檬水",
        "price": 4,
        "unit": "",
        "id": 2
      },
      {
        "name": "多肉大樱桃",
        "price": 8,
        "unit": "",
        "id": 3
      },
      {
        "name": "满杯百香果",
        "price": 7,
        "unit": "",
        "id": 4
      },
      {
        "name": "经典美式",
        "price": 5,
        "unit": "",
        "id": 5
      },
      {
        "name": "茉莉奶绿",
        "price": 6,
        "unit": "",
        "id": 6
      },
      {
        "name": "芝士葡萄",
        "price": 11,
        "unit": "",
        "id": 7
      },
      {
        "name": "新鲜冰淇淋",
        "price": 2,
        "unit": "",
        "id": 8
      },
      {
        "name": "雪王小雪杯",
        "price": 3,
        "unit": "",
        "id": 9
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "饮品",
    "name": "三只羊果园",
    "foodName": "水果捞",
    "emoji": "🍉",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/z03-food.jpg",
    "photo": "/images/windows/z03-shop.jpg",
    "desc": "一楼北侧 第一个窗口",
    "rating": 4.1,
    "avgPrice": 13,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "红柚子",
        "price": 9.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "可选食材：西瓜、芒果、青芒、葡萄、青提、红提、无花果、苹果、人参果、小柿子、芭乐、青桔、西梅、手指猕猴桃、酸奶、小料",
        "price": 0,
        "unit": "",
        "id": 1
      },
      {
        "name": "称重水果捞",
        "price": 24.9,
        "unit": "/500g",
        "id": 2
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "饮品",
    "name": "库迪咖啡",
    "foodName": "铂金精品美式",
    "emoji": "☕",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/z04-food.jpg",
    "photo": "/images/windows/z04-shop.jpg",
    "desc": "一楼北侧 第二个窗口",
    "rating": 4.2,
    "avgPrice": 10,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "铂金精品美式",
        "price": 9.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "生椰拿铁",
        "price": 10.9,
        "unit": "",
        "id": 1
      },
      {
        "name": "杨枝甘露",
        "price": 9.9,
        "unit": "",
        "id": 2
      },
      {
        "name": "橙C美式",
        "price": 9.9,
        "unit": "",
        "id": 3
      },
      {
        "name": "潘帕斯蓝生酪茉莉拿铁",
        "price": 10.9,
        "unit": "",
        "id": 4
      },
      {
        "name": "流云茉莉轻乳茶",
        "price": 9.9,
        "unit": "",
        "id": 5
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "小吃/甜品",
    "name": "新宏城烘焙坊",
    "foodName": "网红小方",
    "emoji": "🧁",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/z05-food.jpg",
    "photo": "/images/windows/z05-shop.jpg",
    "desc": "一楼北侧 第三个窗口",
    "rating": 3.9,
    "avgPrice": 8,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "网红小方",
        "price": 8,
        "unit": "/3个",
        "id": 0
      },
      {
        "name": "大麻薯",
        "price": 5,
        "unit": "/2个（买四赠一）",
        "id": 1
      },
      {
        "name": "枣糕",
        "price": 5,
        "unit": "/份（5-7元）",
        "id": 2
      },
      {
        "name": "牛奶泡芙",
        "price": 6,
        "unit": "/盒",
        "id": 3
      },
      {
        "name": "动物奶油泡芙",
        "price": 9,
        "unit": "/4个",
        "id": 4
      },
      {
        "name": "小蛋挞",
        "price": 5,
        "unit": "/4个",
        "id": 5
      },
      {
        "name": "葡式蛋挞",
        "price": 5,
        "unit": "/2个",
        "id": 6
      },
      {
        "name": "花边千层挞",
        "price": 5,
        "unit": "/个（9元2个）",
        "id": 7
      },
      {
        "name": "老婆饼",
        "price": 10,
        "unit": "/盒",
        "id": 8
      },
      {
        "name": "蛋黄酥",
        "price": 6,
        "unit": "/个",
        "id": 9
      },
      {
        "name": "鲜花饼",
        "price": 4,
        "unit": "/个（10元3个）",
        "id": 10
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "小吃/甜品",
    "name": "佳坊烤肠",
    "foodName": "脆骨烤肠",
    "emoji": "🌭",
    "g1": "#EAF1FF",
    "g2": "#C6D8F5",
    "cover": "/images/windows/z06-food.jpg",
    "photo": "/images/windows/z06-shop.jpg",
    "desc": "一楼西侧 第一个窗口",
    "rating": 4.5,
    "avgPrice": 8,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "黄金脆皮烤肠  3元1根",
        "price": 0,
        "unit": "",
        "id": 0
      },
      {
        "name": "原味烤肠",
        "price": 2,
        "unit": "",
        "id": 1
      },
      {
        "name": "脆骨烤肠",
        "price": 2,
        "unit": "",
        "id": 2
      },
      {
        "name": "原味肉肠",
        "price": 4,
        "unit": "",
        "id": 3
      },
      {
        "name": "黑胡椒烤肠",
        "price": 4,
        "unit": "",
        "id": 4
      },
      {
        "name": "特级甜玉米",
        "price": 4,
        "unit": "",
        "id": 5
      },
      {
        "name": "关东煮鸡蛋",
        "price": 2,
        "unit": "",
        "id": 6
      },
      {
        "name": "关东煮北极翅",
        "price": 3,
        "unit": "",
        "id": 7
      },
      {
        "name": "关东煮鱼仔",
        "price": 3,
        "unit": "",
        "id": 8
      },
      {
        "name": "关东煮夹心饼",
        "price": 3,
        "unit": "",
        "id": 9
      },
      {
        "name": "关东煮墨鱼丸",
        "price": 3,
        "unit": "",
        "id": 10
      },
      {
        "name": "关东煮鱼豆腐",
        "price": 3,
        "unit": "",
        "id": 11
      },
      {
        "name": "关东煮鱼排",
        "price": 3,
        "unit": "",
        "id": 12
      },
      {
        "name": "关东煮爆汁小鱼丸",
        "price": 3,
        "unit": "",
        "id": 13
      },
      {
        "name": "关东煮鸡肉丸",
        "price": 3,
        "unit": "",
        "id": 14
      },
      {
        "name": "关东煮北海翅",
        "price": 3,
        "unit": "",
        "id": 15
      },
      {
        "name": "关东煮包心鱼丸",
        "price": 3,
        "unit": "",
        "id": 16
      },
      {
        "name": "关东煮包心鱼卷",
        "price": 3,
        "unit": "",
        "id": 17
      },
      {
        "name": "关东煮脆骨肉丸",
        "price": 3,
        "unit": "",
        "id": 18
      },
      {
        "name": "关东煮海带结",
        "price": 3,
        "unit": "",
        "id": 19
      },
      {
        "name": "关东煮魔芋粉",
        "price": 3,
        "unit": "",
        "id": 20
      },
      {
        "name": "关东煮千夜豆腐",
        "price": 3,
        "unit": "",
        "id": 21
      },
      {
        "name": "关东煮甜不辣",
        "price": 3,
        "unit": "",
        "id": 22
      },
      {
        "name": "关东煮福袋",
        "price": 3,
        "unit": "",
        "id": 23
      },
      {
        "name": "关东煮乌冬面",
        "price": 6,
        "unit": "",
        "id": 24
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "小吃/甜品",
    "name": "千里香鸭货",
    "foodName": "鸭锁骨",
    "emoji": "🦆",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/z07-food.jpg",
    "photo": "/images/windows/z07-shop.jpg",
    "desc": "一楼西侧 第二个窗口",
    "rating": 4.6,
    "avgPrice": 15,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "鸭头",
        "price": 7,
        "unit": "/个",
        "id": 0
      },
      {
        "name": "鸭脖",
        "price": 7,
        "unit": "/个",
        "id": 1
      },
      {
        "name": "鸭翅",
        "price": 3,
        "unit": "/个",
        "id": 2
      },
      {
        "name": "鸭爪",
        "price": 3,
        "unit": "/个",
        "id": 3
      },
      {
        "name": "鸭胗",
        "price": 4,
        "unit": "/个",
        "id": 4
      },
      {
        "name": "鸭腿",
        "price": 8,
        "unit": "/个",
        "id": 5
      },
      {
        "name": "鸡骨架",
        "price": 8,
        "unit": "/个",
        "id": 6
      },
      {
        "name": "奥尔良腿",
        "price": 10,
        "unit": "/个",
        "id": 7
      },
      {
        "name": "鸡心",
        "price": 5,
        "unit": "/两",
        "id": 8
      },
      {
        "name": "翅尖",
        "price": 5,
        "unit": "/两",
        "id": 9
      },
      {
        "name": "鸭肠",
        "price": 7,
        "unit": "/两",
        "id": 10
      },
      {
        "name": "鸡肝",
        "price": 2.3,
        "unit": "/两",
        "id": 11
      },
      {
        "name": "贡菜",
        "price": 2.3,
        "unit": "/两",
        "id": 12
      },
      {
        "name": "藕片",
        "price": 2.3,
        "unit": "/两",
        "id": 13
      },
      {
        "name": "腐竹",
        "price": 2.3,
        "unit": "/两",
        "id": 14
      },
      {
        "name": "木耳",
        "price": 2.3,
        "unit": "/两",
        "id": 15
      },
      {
        "name": "面筋",
        "price": 2.3,
        "unit": "/两",
        "id": 16
      },
      {
        "name": "海带",
        "price": 2.3,
        "unit": "/两",
        "id": 17
      },
      {
        "name": "西兰花",
        "price": 2.3,
        "unit": "/两",
        "id": 18
      },
      {
        "name": "墨鱼丸",
        "price": 2.3,
        "unit": "/两",
        "id": 19
      },
      {
        "name": "鱼豆腐",
        "price": 2.3,
        "unit": "/两",
        "id": 20
      },
      {
        "name": "金针菇",
        "price": 2.3,
        "unit": "/两",
        "id": 21
      },
      {
        "name": "一碗筋",
        "price": 2.3,
        "unit": "/两",
        "id": 22
      },
      {
        "name": "魔芋丝",
        "price": 2.3,
        "unit": "/两",
        "id": 23
      },
      {
        "name": "土豆片",
        "price": 2.3,
        "unit": "/两",
        "id": 24
      },
      {
        "name": "芋头粉",
        "price": 2.3,
        "unit": "/两",
        "id": 25
      },
      {
        "name": "干豆腐",
        "price": 2.3,
        "unit": "/两",
        "id": 26
      },
      {
        "name": "豆皮扣",
        "price": 2.3,
        "unit": "/两",
        "id": 27
      },
      {
        "name": "鹌鹑蛋",
        "price": 2.3,
        "unit": "/两",
        "id": 28
      },
      {
        "name": "千页豆腐",
        "price": 2.3,
        "unit": "/两",
        "id": 29
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "饮品",
    "name": "瑞幸咖啡",
    "foodName": "苹果C美式",
    "emoji": "☕",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/z08-food.jpg",
    "photo": "/images/windows/z08-shop.jpg",
    "desc": "一楼南侧",
    "rating": 4.4,
    "avgPrice": 10.9,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "生椰拿铁",
        "price": 9.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "苹果肉桂美式",
        "price": 11.9,
        "unit": "",
        "id": 1
      },
      {
        "name": "99%可可黑巧拿铁",
        "price": 13.9,
        "unit": "",
        "id": 2
      },
      {
        "name": "苹果C美式",
        "price": 9.9,
        "unit": "",
        "id": 3
      },
      {
        "name": "橙C美式",
        "price": 9.9,
        "unit": "",
        "id": 4
      },
      {
        "name": "小黄油美式",
        "price": 9.9,
        "unit": "",
        "id": 5
      },
      {
        "name": "小白梨拿铁",
        "price": 9.9,
        "unit": "",
        "id": 6
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "米饭套餐",
    "name": "基本伙食",
    "foodName": "宫保鸡丁",
    "emoji": "🍱",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/z09-food.jpg",
    "photo": "/images/windows/z09-shop.jpg",
    "desc": "二楼北侧 第一个窗口",
    "rating": 4.3,
    "avgPrice": 10,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "米饭",
        "price": 1,
        "unit": "",
        "id": 0
      },
      {
        "name": "木须素菜",
        "price": 2,
        "unit": "",
        "id": 1
      },
      {
        "name": "鱼香茄子",
        "price": 2,
        "unit": "",
        "id": 2
      },
      {
        "name": "青椒炒火腿",
        "price": 2,
        "unit": "",
        "id": 3
      },
      {
        "name": "肉沫芹菜",
        "price": 2,
        "unit": "",
        "id": 4
      },
      {
        "name": "肉沫黄豆芽",
        "price": 2,
        "unit": "",
        "id": 5
      },
      {
        "name": "肉炒青菜",
        "price": 2,
        "unit": "",
        "id": 6
      },
      {
        "name": "蒜蓉黄瓜片",
        "price": 2,
        "unit": "",
        "id": 7
      },
      {
        "name": "菠菜粉丝",
        "price": 2,
        "unit": "",
        "id": 8
      },
      {
        "name": "宫保鸡丁",
        "price": 2,
        "unit": "",
        "id": 9
      },
      {
        "name": "蕨菜杂炒",
        "price": 2,
        "unit": "",
        "id": 10
      },
      {
        "name": "咸菜炒鸡蛋",
        "price": 2,
        "unit": "",
        "id": 11
      },
      {
        "name": "香菇油菜",
        "price": 2,
        "unit": "",
        "id": 12
      },
      {
        "name": "鸡蛋尖椒",
        "price": 2,
        "unit": "",
        "id": 13
      },
      {
        "name": "水煮肉片",
        "price": 2,
        "unit": "",
        "id": 14
      },
      {
        "name": "溜肉片",
        "price": 2,
        "unit": "",
        "id": 15
      },
      {
        "name": "牛肉萝卜",
        "price": 2,
        "unit": "",
        "id": 16
      },
      {
        "name": "红烧日本豆腐",
        "price": 2,
        "unit": "",
        "id": 17
      },
      {
        "name": "黄瓜炒红肠",
        "price": 2,
        "unit": "",
        "id": 18
      },
      {
        "name": "花菜炒肉片",
        "price": 2,
        "unit": "",
        "id": 19
      },
      {
        "name": "青椒香干炒肉丝",
        "price": 2,
        "unit": "",
        "id": 20
      },
      {
        "name": "麻辣鸡干",
        "price": 2.5,
        "unit": "",
        "id": 21
      },
      {
        "name": "培根甘蓝",
        "price": 2.5,
        "unit": "",
        "id": 22
      },
      {
        "name": "炸鲜蘑",
        "price": 2.5,
        "unit": "",
        "id": 23
      },
      {
        "name": "大葱炒肉",
        "price": 2.5,
        "unit": "",
        "id": 24
      },
      {
        "name": "长豆炒肉",
        "price": 2.5,
        "unit": "",
        "id": 25
      },
      {
        "name": "肉沫蒸鸡蛋",
        "price": 2.5,
        "unit": "",
        "id": 26
      },
      {
        "name": "香干炒肉丝",
        "price": 2.5,
        "unit": "",
        "id": 27
      },
      {
        "name": "玉米鸡丁",
        "price": 2.5,
        "unit": "",
        "id": 28
      },
      {
        "name": "孜然鸡小肚",
        "price": 2.5,
        "unit": "",
        "id": 29
      },
      {
        "name": "西芹炒肉丝",
        "price": 2.5,
        "unit": "",
        "id": 30
      },
      {
        "name": "韭菜炒肉丝",
        "price": 2.5,
        "unit": "",
        "id": 31
      },
      {
        "name": "鸡块蘑菇粉",
        "price": 2.5,
        "unit": "",
        "id": 32
      },
      {
        "name": "蒜黄炒肉丝",
        "price": 2.5,
        "unit": "",
        "id": 33
      },
      {
        "name": "鸭块烧土豆",
        "price": 2.5,
        "unit": "",
        "id": 34
      },
      {
        "name": "洋葱肉丝",
        "price": 2.5,
        "unit": "",
        "id": 35
      },
      {
        "name": "红烧五花肉",
        "price": 2.5,
        "unit": "",
        "id": 36
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "米饭套餐",
    "name": "基本伙食减脂餐",
    "foodName": "肉蛋堡",
    "emoji": "🥗",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/z10-food.jpg",
    "photo": "/images/windows/z10-shop.jpg",
    "desc": "二楼北侧 第二个窗口",
    "rating": 4.3,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "酱香饼",
        "price": 1,
        "unit": "",
        "id": 0
      },
      {
        "name": "糖酥开花大馒头",
        "price": 1.5,
        "unit": "",
        "id": 1
      },
      {
        "name": "肉葱太阳饼",
        "price": 1.5,
        "unit": "",
        "id": 2
      },
      {
        "name": "桂花糕",
        "price": 2,
        "unit": "",
        "id": 3
      },
      {
        "name": "手抓饼",
        "price": 2,
        "unit": "",
        "id": 4
      },
      {
        "name": "奶黄包",
        "price": 2,
        "unit": "",
        "id": 5
      },
      {
        "name": "椰蓉包",
        "price": 2,
        "unit": "",
        "id": 6
      },
      {
        "name": "德式鸡肉卷面包",
        "price": 4,
        "unit": "",
        "id": 7
      },
      {
        "name": "肉夹膜",
        "price": 4,
        "unit": "",
        "id": 8
      },
      {
        "name": "鸡肉大馍",
        "price": 5,
        "unit": "",
        "id": 9
      },
      {
        "name": "娃娃菜",
        "price": 3,
        "unit": "/份",
        "id": 10
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 11
      },
      {
        "name": "西兰花",
        "price": 3,
        "unit": "/份",
        "id": 12
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 13
      },
      {
        "name": "菠菜",
        "price": 3,
        "unit": "/份",
        "id": 14
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 15
      },
      {
        "name": "油菜",
        "price": 3,
        "unit": "/份",
        "id": 16
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 17
      },
      {
        "name": "海带",
        "price": 3,
        "unit": "/份",
        "id": 18
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 19
      },
      {
        "name": "油麦菜",
        "price": 3,
        "unit": "/份",
        "id": 20
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 21
      },
      {
        "name": "金针菇",
        "price": 3,
        "unit": "/份",
        "id": 22
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 23
      },
      {
        "name": "胡萝卜",
        "price": 3,
        "unit": "/份",
        "id": 24
      },
      {
        "name": "100g",
        "price": 0,
        "unit": "",
        "id": 25
      },
      {
        "name": "魔芋丝",
        "price": 3,
        "unit": "/份",
        "id": 26
      },
      {
        "name": "100g",
        "price": 0,
        "unit": "",
        "id": 27
      },
      {
        "name": "玉米",
        "price": 3,
        "unit": "/根",
        "id": 28
      },
      {
        "name": "150g",
        "price": 0,
        "unit": "",
        "id": 29
      },
      {
        "name": "清蒸南瓜",
        "price": 2,
        "unit": "/100g",
        "id": 30
      },
      {
        "name": "清蒸地瓜",
        "price": 2,
        "unit": "/100g",
        "id": 31
      },
      {
        "name": "清蒸紫薯",
        "price": 2.5,
        "unit": "/100g",
        "id": 32
      },
      {
        "name": "香煎鸡排",
        "price": 5,
        "unit": "/份",
        "id": 33
      },
      {
        "name": "黑椒鸡柳",
        "price": 5,
        "unit": "/份",
        "id": 34
      },
      {
        "name": "杂粮米饭",
        "price": 2,
        "unit": "/份",
        "id": 35
      },
      {
        "name": "香酥蛋堡",
        "price": 4,
        "unit": "/个",
        "id": 36
      },
      {
        "name": "三角饭团",
        "price": 4.5,
        "unit": "/份",
        "id": 37
      },
      {
        "name": "清蒸龙利鱼",
        "price": 5,
        "unit": "/份",
        "id": 38
      },
      {
        "name": "纯猪肉肠",
        "price": 4,
        "unit": "",
        "id": 39
      },
      {
        "name": "玉米肠",
        "price": 2.5,
        "unit": "",
        "id": 40
      },
      {
        "name": "黑胡椒肠",
        "price": 2.5,
        "unit": "",
        "id": 41
      },
      {
        "name": "脆骨肠",
        "price": 2.5,
        "unit": "",
        "id": 42
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "小吃/甜品",
    "name": "基本伙食掉渣饼",
    "foodName": "掉渣饼",
    "emoji": "🥞",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/z11-food.jpg",
    "photo": "/images/windows/z11-shop.jpg",
    "desc": "二楼北侧 第三个窗口",
    "rating": 4,
    "avgPrice": 9,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "口味可选",
        "price": 0,
        "unit": "原味 / 烧烤 / 辣椒油 / 番茄酱 / 甜辣酱，生菜免费",
        "id": 0
      },
      {
        "name": "饼 + 一素",
        "price": 4.5,
        "unit": "",
        "id": 1
      },
      {
        "name": "饼 + 一素",
        "price": 5.5,
        "unit": "",
        "id": 2
      },
      {
        "name": "饼 + 二素",
        "price": 5.5,
        "unit": "",
        "id": 3
      },
      {
        "name": "饼 + 一荤一素",
        "price": 6.5,
        "unit": "",
        "id": 4
      },
      {
        "name": "饼 + 三素",
        "price": 6.5,
        "unit": "",
        "id": 5
      },
      {
        "name": "饼 + 二荤",
        "price": 7.5,
        "unit": "",
        "id": 6
      },
      {
        "name": "饼 + 二荤一素",
        "price": 7.5,
        "unit": "",
        "id": 7
      },
      {
        "name": "饼 + 四素",
        "price": 7.5,
        "unit": "",
        "id": 8
      },
      {
        "name": "饼 + 二素一荤",
        "price": 8.5,
        "unit": "",
        "id": 9
      },
      {
        "name": "饼 + 三荤",
        "price": 8.5,
        "unit": "",
        "id": 10
      },
      {
        "name": "饼 + 三荤一素",
        "price": 8.5,
        "unit": "",
        "id": 11
      },
      {
        "name": "饼 + 二荤二素",
        "price": 9.5,
        "unit": "",
        "id": 12
      },
      {
        "name": "饼 + 四荤",
        "price": 9.5,
        "unit": "",
        "id": 13
      },
      {
        "name": "饼 + 四荤一素",
        "price": 9.5,
        "unit": "",
        "id": 14
      },
      {
        "name": "饼 + 三荤二素",
        "price": 10.5,
        "unit": "",
        "id": 15
      },
      {
        "name": "饼 + 二荤四素",
        "price": 11.5,
        "unit": "",
        "id": 16
      },
      {
        "name": "可加素菜",
        "price": 0,
        "unit": "鸡蛋、榨菜、菜花、包菜、粉条、土豆、香菜、黄瓜丝、海带丝、金针菇",
        "id": 17
      },
      {
        "name": "可加荤菜",
        "price": 0,
        "unit": "烤肠、鸡柳、淀粉肠、无骨鸡柳、鱼排、大鸡腿、黑椒鸡扒、烤肉、大肉肠、爆汁鸡脆骨、川香鸡柳、奥尔良鸡柳",
        "id": 18
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "早餐",
    "name": "喜蒸笼酱肉包",
    "foodName": "酱肉包",
    "emoji": "🥟",
    "g1": "#EAF1FF",
    "g2": "#C6D8F5",
    "cover": "/images/windows/z12-food.jpg",
    "photo": "/images/windows/z12-shop.jpg",
    "desc": "二楼西侧",
    "rating": 4.4,
    "avgPrice": 6,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "小馄饨",
        "price": 6,
        "unit": "/份",
        "id": 0
      },
      {
        "name": "原味豆浆",
        "price": 2,
        "unit": "/杯",
        "id": 1
      },
      {
        "name": "红枣豆浆",
        "price": 2.5,
        "unit": "/杯",
        "id": 2
      },
      {
        "name": "甜奶",
        "price": 3,
        "unit": "/杯",
        "id": 3
      },
      {
        "name": "玉米汁",
        "price": 3,
        "unit": "/杯",
        "id": 4
      },
      {
        "name": "鲜汁牛肉包",
        "price": 3,
        "unit": "",
        "id": 5
      },
      {
        "name": "小白菜香菇包",
        "price": 2,
        "unit": "",
        "id": 6
      },
      {
        "name": "奥尔良鸡腿包",
        "price": 3.5,
        "unit": "",
        "id": 7
      },
      {
        "name": "红烧肉包",
        "price": 4.5,
        "unit": "",
        "id": 8
      },
      {
        "name": "招牌酱肉包",
        "price": 3.5,
        "unit": "",
        "id": 9
      },
      {
        "name": "酸菜猪肉包",
        "price": 2.5,
        "unit": "",
        "id": 10
      },
      {
        "name": "青椒茄子包",
        "price": 2,
        "unit": "",
        "id": 11
      },
      {
        "name": "韭菜粉条包",
        "price": 2,
        "unit": "",
        "id": 12
      },
      {
        "name": "鲜汁猪肉包",
        "price": 2.5,
        "unit": "",
        "id": 13
      },
      {
        "name": "花卷",
        "price": 1,
        "unit": "/个",
        "id": 14
      },
      {
        "name": "豆沙包",
        "price": 1,
        "unit": "/个",
        "id": 15
      },
      {
        "name": "粥",
        "price": 2,
        "unit": "/碗",
        "id": 16
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "面食",
    "name": "新疆炒米粉",
    "foodName": "手抓饭",
    "emoji": "🍜",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/z13-food.jpg",
    "photo": "/images/windows/z13-shop.jpg",
    "desc": "二楼北走廊西侧",
    "rating": 4.7,
    "avgPrice": 14,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "干煸炒面",
        "price": 14,
        "unit": "",
        "id": 0
      },
      {
        "name": "鸡蛋柿子拌面",
        "price": 13,
        "unit": "",
        "id": 1
      },
      {
        "name": "鸡蛋炒面鸡",
        "price": 13,
        "unit": "",
        "id": 2
      },
      {
        "name": "韭菜鸡蛋拌面",
        "price": 13,
        "unit": "",
        "id": 3
      },
      {
        "name": "鸡肉炒宽粉",
        "price": 16,
        "unit": "",
        "id": 4
      },
      {
        "name": "鸡肉宽粉炒馕",
        "price": 16,
        "unit": "",
        "id": 5
      },
      {
        "name": "鸡肉炒年糕",
        "price": 16,
        "unit": "",
        "id": 6
      },
      {
        "name": "烤肠炒米粉",
        "price": 16,
        "unit": "",
        "id": 7
      },
      {
        "name": "鸡肉米粉炒馕",
        "price": 16,
        "unit": "",
        "id": 8
      },
      {
        "name": "鸡肉炒米粉",
        "price": 16,
        "unit": "",
        "id": 9
      },
      {
        "name": "鸡肉米粉炒年糕",
        "price": 16,
        "unit": "",
        "id": 10
      },
      {
        "name": "蟹排炒米粉",
        "price": 16,
        "unit": "",
        "id": 11
      },
      {
        "name": "鱼排炒米粉",
        "price": 16,
        "unit": "",
        "id": 12
      },
      {
        "name": "千页豆腐炒米粉",
        "price": 16,
        "unit": "",
        "id": 13
      },
      {
        "name": "鱼丸炒米粉",
        "price": 16,
        "unit": "",
        "id": 14
      },
      {
        "name": "鸡肉炒馕",
        "price": 15,
        "unit": "",
        "id": 15
      },
      {
        "name": "香肠鸡蛋炒方便面",
        "price": 13,
        "unit": "",
        "id": 16
      },
      {
        "name": "蔬菜炒方便面",
        "price": 10,
        "unit": "",
        "id": 17
      },
      {
        "name": "牛肉面",
        "price": 9,
        "unit": "",
        "id": 18
      },
      {
        "name": "新疆大盘鸡拌面",
        "price": 15,
        "unit": "",
        "id": 19
      },
      {
        "name": "可选食材：牛肉大葱",
        "price": 0,
        "unit": "",
        "id": 20
      },
      {
        "name": "饺子",
        "price": 13,
        "unit": "",
        "id": 21
      },
      {
        "name": "酸汤水饺",
        "price": 15,
        "unit": "",
        "id": 22
      },
      {
        "name": "肉夹馍",
        "price": 6,
        "unit": "",
        "id": 23
      },
      {
        "name": "新疆素抓饭",
        "price": 11,
        "unit": "",
        "id": 24
      },
      {
        "name": "新疆鸡蛋抓饭",
        "price": 12,
        "unit": "",
        "id": 25
      },
      {
        "name": "新疆鸡腿抓饭",
        "price": 15,
        "unit": "",
        "id": 26
      },
      {
        "name": "新疆鸡排抓饭",
        "price": 15,
        "unit": "",
        "id": 27
      },
      {
        "name": "新疆牛肉抓饭",
        "price": 16,
        "unit": "",
        "id": 28
      },
      {
        "name": "两素加米饭",
        "price": 8,
        "unit": "",
        "id": 29
      },
      {
        "name": "一荤一素加米饭",
        "price": 11,
        "unit": "",
        "id": 30
      },
      {
        "name": "一荤两素加米饭",
        "price": 12,
        "unit": "",
        "id": 31
      },
      {
        "name": "两荤一素加米饭",
        "price": 13,
        "unit": "",
        "id": 32
      },
      {
        "name": "两荤两素加米饭",
        "price": 15,
        "unit": "",
        "id": 33
      },
      {
        "name": "三荤加米饭",
        "price": 15,
        "unit": "",
        "id": 34
      },
      {
        "name": "一荤三素加米饭",
        "price": 14,
        "unit": "",
        "id": 35
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "香辣炖锅鸡",
    "foodName": "香辣炖锅鸡",
    "emoji": "🍲",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/z14-shop.jpg",
    "photo": "/images/windows/z14-shop.jpg",
    "desc": "三楼东侧 第一个档口",
    "rating": 4,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "香辣炖锅鸡",
        "price": 14.8,
        "unit": "",
        "id": 0
      },
      {
        "name": "炖锅鸭血粉丝",
        "price": 11.8,
        "unit": "",
        "id": 1
      },
      {
        "name": "炖锅脊骨",
        "price": 15.8,
        "unit": "",
        "id": 2
      },
      {
        "name": "炖锅小酥肉",
        "price": 12.5,
        "unit": "",
        "id": 3
      },
      {
        "name": "炖锅肉片",
        "price": 13.5,
        "unit": "",
        "id": 4
      },
      {
        "name": "炖锅小丸子",
        "price": 11.8,
        "unit": "",
        "id": 5
      },
      {
        "name": "炖锅炸蛋豆腐",
        "price": 10.8,
        "unit": "",
        "id": 6
      },
      {
        "name": "金汤鱼丸面片",
        "price": 11.8,
        "unit": "",
        "id": 7
      },
      {
        "name": "原味豚骨面片",
        "price": 13.8,
        "unit": "",
        "id": 8
      },
      {
        "name": "原味肉沫面片",
        "price": 12.8,
        "unit": "",
        "id": 9
      },
      {
        "name": "麻辣鸭血面片",
        "price": 11.8,
        "unit": "",
        "id": 10
      },
      {
        "name": "辣椒炒肉浇头面",
        "price": 14.8,
        "unit": "",
        "id": 11
      },
      {
        "name": "鱼香肉丝浇头面",
        "price": 13.8,
        "unit": "",
        "id": 12
      },
      {
        "name": "葱香油浇头面",
        "price": 8,
        "unit": "",
        "id": 13
      },
      {
        "name": "爆炒肝尖浇头面",
        "price": 13.8,
        "unit": "",
        "id": 14
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "米饭套餐",
    "name": "港味龙滑蛋饭",
    "foodName": "腊肠滑蛋饭",
    "emoji": "🍳",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/z15-food.jpg",
    "photo": "/images/windows/z15-shop.jpg",
    "desc": "三楼东侧 第二个档口",
    "rating": 4.6,
    "avgPrice": 10,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "经典滑蛋饭",
        "price": 8,
        "unit": "",
        "id": 0
      },
      {
        "name": "豆腐滑蛋饭",
        "price": 9,
        "unit": "",
        "id": 1
      },
      {
        "name": "腊肠滑蛋饭",
        "price": 10,
        "unit": "",
        "id": 2
      },
      {
        "name": "火腿滑蛋饭",
        "price": 11,
        "unit": "",
        "id": 3
      },
      {
        "name": "鸡丁滑蛋饭",
        "price": 12,
        "unit": "",
        "id": 4
      },
      {
        "name": "鸡排滑蛋饭",
        "price": 14,
        "unit": "",
        "id": 5
      },
      {
        "name": "虾仁滑蛋饭",
        "price": 15,
        "unit": "",
        "id": 6
      },
      {
        "name": "番茄虾仁滑蛋饭",
        "price": 15,
        "unit": "",
        "id": 7
      },
      {
        "name": "番茄牛肉滑蛋饭",
        "price": 15,
        "unit": "",
        "id": 8
      },
      {
        "name": "菠萝虾仁滑蛋饭",
        "price": 15,
        "unit": "",
        "id": 9
      },
      {
        "name": "可选食材：口味可选：清汤 / 麻辣 / 黄金酸汤 / 三鲜菌汤 / 阳光番茄",
        "price": 0,
        "unit": "",
        "id": 10
      },
      {
        "name": "酥肉小锅",
        "price": 0,
        "unit": "",
        "id": 11
      },
      {
        "name": "年糕小锅",
        "price": 9,
        "unit": "",
        "id": 12
      },
      {
        "name": "培根小锅",
        "price": 11,
        "unit": "",
        "id": 13
      },
      {
        "name": "牛肉小锅",
        "price": 11,
        "unit": "",
        "id": 14
      },
      {
        "name": "虾丸小锅",
        "price": 11,
        "unit": "",
        "id": 15
      },
      {
        "name": "鱼卷小锅",
        "price": 11,
        "unit": "",
        "id": 16
      },
      {
        "name": "鹌鹑小锅",
        "price": 13,
        "unit": "",
        "id": 17
      },
      {
        "name": "鸡肉小锅",
        "price": 13,
        "unit": "",
        "id": 18
      },
      {
        "name": "肉卷小锅",
        "price": 14,
        "unit": "",
        "id": 19
      },
      {
        "name": "大酥小锅",
        "price": 14,
        "unit": "",
        "id": 20
      },
      {
        "name": "金针菇五花肉",
        "price": 16,
        "unit": "",
        "id": 21
      },
      {
        "name": "酸菜五花肉",
        "price": 16,
        "unit": "",
        "id": 22
      },
      {
        "name": "时蔬铁板饭",
        "price": 12,
        "unit": "",
        "id": 23
      },
      {
        "name": "蜜汁五花肉",
        "price": 16,
        "unit": "",
        "id": 24
      },
      {
        "name": "菠萝鸡肉",
        "price": 16,
        "unit": "",
        "id": 25
      },
      {
        "name": "黑椒牛肉",
        "price": 16,
        "unit": "",
        "id": 26
      },
      {
        "name": "黑椒烤肉",
        "price": 15,
        "unit": "",
        "id": 27
      },
      {
        "name": "黑椒鸡丁",
        "price": 14,
        "unit": "",
        "id": 28
      },
      {
        "name": "麻辣鸡丁",
        "price": 14,
        "unit": "",
        "id": 29
      },
      {
        "name": "黑椒鱼丸",
        "price": 13,
        "unit": "",
        "id": 30
      },
      {
        "name": "番茄铁板意面",
        "price": 12,
        "unit": "",
        "id": 31
      },
      {
        "name": "黑椒铁板意面",
        "price": 12,
        "unit": "",
        "id": 32
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "纯手工水饺",
    "foodName": "牛肉大葱饺子",
    "emoji": "🥟",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/z16-shop.jpg",
    "photo": "/images/windows/z16-shop.jpg",
    "desc": "三楼东侧 第三个档口",
    "rating": 4.4,
    "avgPrice": 10,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "猪肉酸菜：小份",
        "price": 8.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "猪肉酸菜：小份",
        "price": 11.9,
        "unit": "",
        "id": 1
      },
      {
        "name": "猪肉香菇：小份",
        "price": 8.9,
        "unit": "",
        "id": 2
      },
      {
        "name": "猪肉香菇：小份",
        "price": 11.9,
        "unit": "",
        "id": 3
      },
      {
        "name": "猪肉青椒：小份",
        "price": 8.9,
        "unit": "",
        "id": 4
      },
      {
        "name": "猪肉青椒：小份",
        "price": 11.9,
        "unit": "",
        "id": 5
      },
      {
        "name": "肉三鲜：小份",
        "price": 8.9,
        "unit": "",
        "id": 6
      },
      {
        "name": "肉三鲜：小份",
        "price": 11.9,
        "unit": "",
        "id": 7
      },
      {
        "name": "素三鲜：小份",
        "price": 8.9,
        "unit": "",
        "id": 8
      },
      {
        "name": "素三鲜：小份",
        "price": 11.9,
        "unit": "",
        "id": 9
      },
      {
        "name": "韭菜鸡蛋：小份",
        "price": 8.9,
        "unit": "",
        "id": 10
      },
      {
        "name": "韭菜鸡蛋：小份",
        "price": 10.9,
        "unit": "",
        "id": 11
      },
      {
        "name": "角瓜鸡蛋：小份",
        "price": 8.9,
        "unit": "",
        "id": 12
      },
      {
        "name": "角瓜鸡蛋：小份",
        "price": 10.9,
        "unit": "",
        "id": 13
      },
      {
        "name": "韭菜虾仁：小份",
        "price": 10.9,
        "unit": "",
        "id": 14
      },
      {
        "name": "韭菜虾仁：小份",
        "price": 13.9,
        "unit": "",
        "id": 15
      },
      {
        "name": "牛肉大葱：小份",
        "price": 10.9,
        "unit": "",
        "id": 16
      },
      {
        "name": "牛肉大葱：小份",
        "price": 13.9,
        "unit": "",
        "id": 17
      },
      {
        "name": "牛肉萝卜：小份",
        "price": 10.9,
        "unit": "",
        "id": 18
      },
      {
        "name": "牛肉萝卜：小份",
        "price": 13.9,
        "unit": "",
        "id": 19
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "面食",
    "name": "不二格米粉",
    "foodName": "鸡肉沫米饭",
    "emoji": "🍜",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/z17-shop.jpg",
    "photo": "/images/windows/z17-shop.jpg",
    "desc": "三楼北侧 第一个档口",
    "rating": 4.4,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "撒尿牛丸米粉",
        "price": 11,
        "unit": "",
        "id": 0
      },
      {
        "name": "卤蛋米粉",
        "price": 9.5,
        "unit": "",
        "id": 1
      },
      {
        "name": "鸡肉沫米粉",
        "price": 11,
        "unit": "",
        "id": 2
      },
      {
        "name": "鸭肉卷米粉",
        "price": 12,
        "unit": "",
        "id": 3
      },
      {
        "name": "腊肠米粉",
        "price": 12,
        "unit": "",
        "id": 4
      },
      {
        "name": "牛杂米粉",
        "price": 13,
        "unit": "",
        "id": 5
      },
      {
        "name": "原味米粉",
        "price": 8,
        "unit": "",
        "id": 6
      },
      {
        "name": "酸辣米粉",
        "price": 9,
        "unit": "",
        "id": 7
      },
      {
        "name": "鱼丸米粉",
        "price": 10,
        "unit": "",
        "id": 8
      },
      {
        "name": "蟹排米粉",
        "price": 10,
        "unit": "",
        "id": 9
      },
      {
        "name": "蟹肉米粉",
        "price": 10,
        "unit": "",
        "id": 10
      },
      {
        "name": "肥肠米粉",
        "price": 15,
        "unit": "",
        "id": 11
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "库库炫牛肉蘸水菜",
    "foodName": "蘸水菜",
    "emoji": "🥘",
    "g1": "#EAF1FF",
    "g2": "#C6D8F5",
    "cover": "/images/windows/z18-food.jpg",
    "photo": "/images/windows/z18-shop.jpg",
    "desc": "三楼北侧 第二个窗口",
    "rating": 4.3,
    "avgPrice": 14,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "减脂鸡胸肉",
        "price": 12.9,
        "unit": "",
        "id": 0
      },
      {
        "name": "手撕鸡腿肉",
        "price": 13.9,
        "unit": "",
        "id": 1
      },
      {
        "name": "减脂梅花肉",
        "price": 13.9,
        "unit": "",
        "id": 2
      },
      {
        "name": "嫩里脊",
        "price": 14.9,
        "unit": "",
        "id": 3
      },
      {
        "name": "蘸水牛肉菜",
        "price": 16.9,
        "unit": "",
        "id": 4
      },
      {
        "name": "鲜拌大虾",
        "price": 16.9,
        "unit": "",
        "id": 5
      },
      {
        "name": "全蔬减脂",
        "price": 9.9,
        "unit": "",
        "id": 6
      },
      {
        "name": "Q 弹墨鱼丸",
        "price": 11.9,
        "unit": "",
        "id": 7
      },
      {
        "name": "米饭 1 元管饱",
        "price": 0,
        "unit": "",
        "id": 8
      },
      {
        "name": "梅花肉拼鸡胸肉",
        "price": 13.9,
        "unit": "",
        "id": 9
      },
      {
        "name": "梅花肉拼鸡腿肉",
        "price": 13.9,
        "unit": "",
        "id": 10
      },
      {
        "name": "鸡胸肉拼鸡腿肉",
        "price": 13.9,
        "unit": "",
        "id": 11
      },
      {
        "name": "鸡胸肉拼大虾",
        "price": 16.9,
        "unit": "",
        "id": 12
      },
      {
        "name": "鸡胸肉拼牛肉",
        "price": 16.9,
        "unit": "",
        "id": 13
      },
      {
        "name": "牛肉拼大虾",
        "price": 16.9,
        "unit": "",
        "id": 14
      },
      {
        "name": "煎蛋",
        "price": 1.5,
        "unit": "",
        "id": 15
      },
      {
        "name": "鸡胸",
        "price": 3.9,
        "unit": "",
        "id": 16
      },
      {
        "name": "墨鱼丸",
        "price": 3.9,
        "unit": "",
        "id": 17
      },
      {
        "name": "手撕鸡腿",
        "price": 4.9,
        "unit": "",
        "id": 18
      },
      {
        "name": "牛肉丸",
        "price": 4.9,
        "unit": "",
        "id": 19
      },
      {
        "name": "梅花肉",
        "price": 5.9,
        "unit": "",
        "id": 20
      },
      {
        "name": "里脊",
        "price": 5.9,
        "unit": "",
        "id": 21
      },
      {
        "name": "牛肉",
        "price": 7.9,
        "unit": "",
        "id": 22
      },
      {
        "name": "大虾",
        "price": 7.9,
        "unit": "",
        "id": 23
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "饮品",
    "name": "淇语淇茶",
    "foodName": "酸梅汤",
    "emoji": "🧋",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/z19-food.jpg",
    "photo": "/images/windows/z19-shop.jpg",
    "desc": "三楼北侧 第三个档口",
    "rating": 4.5,
    "avgPrice": 10,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "原味奶茶：8 元/",
        "price": 6,
        "unit": "",
        "id": 0
      },
      {
        "name": "鸡蛋布丁奶茶：10 元/",
        "price": 8,
        "unit": "",
        "id": 1
      },
      {
        "name": "可可厚乳：10 元/",
        "price": 8,
        "unit": "",
        "id": 2
      },
      {
        "name": "抹茶奶茶：10 元/",
        "price": 8,
        "unit": "",
        "id": 3
      },
      {
        "name": "奥利奥芋泥奶茶：12 元/",
        "price": 10,
        "unit": "",
        "id": 4
      },
      {
        "name": "红豆麻薯奶茶：10 元/",
        "price": 8,
        "unit": "",
        "id": 5
      },
      {
        "name": "茉莉奶绿：9 元/",
        "price": 6,
        "unit": "",
        "id": 6
      },
      {
        "name": "奥利奥奶绿：11 元/",
        "price": 9,
        "unit": "",
        "id": 7
      },
      {
        "name": "抹茶奶绿：11 元/",
        "price": 9,
        "unit": "",
        "id": 8
      },
      {
        "name": "芒果奶绿：12 元/",
        "price": 9.9,
        "unit": "",
        "id": 9
      },
      {
        "name": "苹果奶绿：12 元/",
        "price": 9,
        "unit": "",
        "id": 10
      },
      {
        "name": "海盐开心果冰奶：14 元/",
        "price": 12,
        "unit": "",
        "id": 11
      },
      {
        "name": "芭乐冰奶：14 元/",
        "price": 12,
        "unit": "",
        "id": 12
      },
      {
        "name": "葡萄冰奶：14 元/",
        "price": 12,
        "unit": "",
        "id": 13
      },
      {
        "name": "草莓冰奶：14 元/",
        "price": 12,
        "unit": "",
        "id": 14
      },
      {
        "name": "红菇乌冰奶：14 元/",
        "price": 12,
        "unit": "",
        "id": 15
      },
      {
        "name": "多肉葡萄",
        "price": 12,
        "unit": "",
        "id": 16
      },
      {
        "name": "金钻红石榴",
        "price": 12,
        "unit": "",
        "id": 17
      },
      {
        "name": "杨梅荔枝",
        "price": 12,
        "unit": "",
        "id": 18
      },
      {
        "name": "凤梨百香果",
        "price": 12,
        "unit": "",
        "id": 19
      },
      {
        "name": "芒果百香",
        "price": 12,
        "unit": "",
        "id": 20
      },
      {
        "name": "石榴香橙",
        "price": 12,
        "unit": "",
        "id": 21
      },
      {
        "name": "蜜桃山桃椥",
        "price": 12,
        "unit": "",
        "id": 22
      },
      {
        "name": "红菇梅冰玫瑰",
        "price": 12,
        "unit": "",
        "id": 23
      },
      {
        "name": "青提油柑",
        "price": 10,
        "unit": "",
        "id": 24
      },
      {
        "name": "苹果茉莉",
        "price": 10,
        "unit": "",
        "id": 25
      },
      {
        "name": "森林玫果",
        "price": 10,
        "unit": "",
        "id": 26
      },
      {
        "name": "蜜桃四季春",
        "price": 10,
        "unit": "",
        "id": 27
      },
      {
        "name": "山槐栀茉莉",
        "price": 10,
        "unit": "",
        "id": 28
      },
      {
        "name": "雪梨栀子茶",
        "price": 10,
        "unit": "",
        "id": 29
      },
      {
        "name": "气泡芒果",
        "price": 10,
        "unit": "",
        "id": 30
      },
      {
        "name": "整颗香水柠檬茶",
        "price": 12,
        "unit": "",
        "id": 31
      },
      {
        "name": "整颗橙子水果茶",
        "price": 12,
        "unit": "",
        "id": 32
      },
      {
        "name": "整颗百香果水果茶",
        "price": 12,
        "unit": "",
        "id": 33
      },
      {
        "name": "柠檬红茶",
        "price": 5,
        "unit": "",
        "id": 34
      },
      {
        "name": "柠檬绿茶",
        "price": 5,
        "unit": "",
        "id": 35
      },
      {
        "name": "山茶花柠檬茶",
        "price": 12,
        "unit": "",
        "id": 36
      },
      {
        "name": "芭乐柠檬茶",
        "price": 12,
        "unit": "",
        "id": 37
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "米饭套餐",
    "name": "好福记烤盘饭",
    "foodName": "烤盘饭",
    "emoji": "🍛",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/z20-shop.jpg",
    "photo": "/images/windows/z20-shop.jpg",
    "desc": "三楼西侧 第一个档口",
    "rating": 4.5,
    "avgPrice": 17,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "可选食材：荤菜 / 素菜均可自选，口味：烧烤味、麻辣味，可加辣",
        "price": 0,
        "unit": "",
        "id": 0
      },
      {
        "name": "自选称重",
        "price": 2.6,
        "unit": "/50g",
        "id": 1
      },
      {
        "name": "培根",
        "price": 0,
        "unit": "",
        "id": 2
      },
      {
        "name": "午餐肉",
        "price": 0,
        "unit": "",
        "id": 3
      },
      {
        "name": "红肠",
        "price": 0,
        "unit": "",
        "id": 4
      },
      {
        "name": "烤肠",
        "price": 0,
        "unit": "",
        "id": 5
      },
      {
        "name": "鱼豆腐",
        "price": 0,
        "unit": "",
        "id": 6
      },
      {
        "name": "鱼丸",
        "price": 0,
        "unit": "",
        "id": 7
      },
      {
        "name": "虾丸",
        "price": 0,
        "unit": "",
        "id": 8
      },
      {
        "name": "墨鱼丸",
        "price": 0,
        "unit": "",
        "id": 9
      },
      {
        "name": "撒尿牛丸",
        "price": 0,
        "unit": "",
        "id": 10
      },
      {
        "name": "蟹棒",
        "price": 0,
        "unit": "",
        "id": 11
      },
      {
        "name": "虾仁",
        "price": 0,
        "unit": "",
        "id": 12
      },
      {
        "name": "土豆片",
        "price": 0,
        "unit": "",
        "id": 13
      },
      {
        "name": "藕片",
        "price": 0,
        "unit": "",
        "id": 14
      },
      {
        "name": "花菜",
        "price": 0,
        "unit": "",
        "id": 15
      },
      {
        "name": "西兰花",
        "price": 0,
        "unit": "",
        "id": 16
      },
      {
        "name": "娃娃菜",
        "price": 0,
        "unit": "",
        "id": 17
      },
      {
        "name": "圆白菜",
        "price": 0,
        "unit": "",
        "id": 18
      },
      {
        "name": "油麦菜",
        "price": 0,
        "unit": "",
        "id": 19
      },
      {
        "name": "生菜",
        "price": 0,
        "unit": "",
        "id": 20
      },
      {
        "name": "金针菇",
        "price": 0,
        "unit": "",
        "id": 21
      },
      {
        "name": "土豆酸菜肥鸭：10 元",
        "price": 0,
        "unit": "",
        "id": 22
      },
      {
        "name": "米饭免费",
        "price": 0,
        "unit": "",
        "id": 23
      },
      {
        "name": "红肠鸡蛋：12 元",
        "price": 0,
        "unit": "",
        "id": 24
      },
      {
        "name": "米饭免费",
        "price": 0,
        "unit": "",
        "id": 25
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "吉吉拌",
    "foodName": "麻辣烫",
    "emoji": "🌶️",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/z21-food.jpg",
    "photo": "/images/windows/z21-shop.jpg",
    "desc": "三楼西侧 第二个窗口",
    "rating": 4.3,
    "avgPrice": 15,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "麻辣拌 / 麻酱拌 / 麻辣烫",
        "price": 1.68,
        "unit": "/50g 荤素同价",
        "id": 0
      },
      {
        "name": "麻辣香锅",
        "price": 1.98,
        "unit": "/50g 荤素同价",
        "id": 1
      },
      {
        "name": "米饭",
        "price": 1,
        "unit": "/位 管饱不限量",
        "id": 2
      },
      {
        "name": "口味可选",
        "price": 0,
        "unit": "麻酱拌 / 麻辣拌 / 麻辣烫 / 麻辣香锅",
        "id": 3
      },
      {
        "name": "辣度可选",
        "price": 0,
        "unit": "不辣 / 微辣 / 中辣 / 特辣",
        "id": 4
      },
      {
        "name": "可选食材",
        "price": 0,
        "unit": "方便面、玉米面条、粉丝、红薯粉、宽粉、细米线、冷面、牛筋面、白菜、油麦菜、生菜、菠菜、香菜、茼蒿、土豆片、藕片、海带、木耳、金针菇、杏鲍菇、香菇、豆芽、干豆腐、豆腐泡、油豆腐、笋片、娃娃菜、鱼豆腐、撒尿牛丸、虾丸、鱼丸、蟹棒、甜不辣、红肠、午餐肉、培根、鸡柳、骨肉相连、紫米球、紫薯丸、年糕、鹌鹑蛋",
        "id": 5
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "米饭套餐",
    "name": "瓦罐热卤饭",
    "foodName": "黑金卤肉饭",
    "emoji": "🍚",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/z22-shop.jpg",
    "photo": "/images/windows/z22-shop.jpg",
    "desc": "三楼南侧 第一个窗口",
    "rating": 4.2,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "梅菜烧肉饭",
        "price": 13,
        "unit": "/份",
        "id": 0
      },
      {
        "name": "番茄牛肉饭",
        "price": 14,
        "unit": "/份",
        "id": 1
      },
      {
        "name": "广式腊肠饭",
        "price": 11,
        "unit": "/份",
        "id": 2
      },
      {
        "name": "广式鸭腿饭",
        "price": 13,
        "unit": "/份",
        "id": 3
      },
      {
        "name": "番茄酥肉饭",
        "price": 11,
        "unit": "/份",
        "id": 4
      },
      {
        "name": "酥肉腊肠双拼饭",
        "price": 12,
        "unit": "/份",
        "id": 5
      },
      {
        "name": "黑金卤肉饭",
        "price": 12,
        "unit": "/份",
        "id": 6
      },
      {
        "name": "狮子头拌饭",
        "price": 11,
        "unit": "/份",
        "id": 7
      },
      {
        "name": "甜辣鸭块饭",
        "price": 11,
        "unit": "/份",
        "id": 8
      },
      {
        "name": "广式半只鸡饭",
        "price": 14,
        "unit": "/份",
        "id": 9
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "台北私房菜",
    "foodName": "",
    "emoji": "🍱",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/z23-food.jpg",
    "photo": "/images/windows/z23-shop.jpg",
    "desc": "三楼南侧  第二个档口",
    "rating": 4.3,
    "avgPrice": 19,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "农家一锅出",
        "price": 38,
        "unit": "",
        "id": 0
      },
      {
        "name": "压锅排骨土豆",
        "price": 34,
        "unit": "",
        "id": 1
      },
      {
        "name": "番茄牛肉小土豆",
        "price": 36,
        "unit": "",
        "id": 2
      },
      {
        "name": "干煸长豆角",
        "price": 20,
        "unit": "",
        "id": 3
      },
      {
        "name": "干煸土豆片",
        "price": 15,
        "unit": "",
        "id": 4
      },
      {
        "name": "干煸杂菌炒肉",
        "price": 22,
        "unit": "",
        "id": 5
      },
      {
        "name": "酸汤豆腐",
        "price": 18,
        "unit": "",
        "id": 6
      },
      {
        "name": "海南鸡饭",
        "price": 15,
        "unit": "",
        "id": 7
      },
      {
        "name": "回锅肉盖饭",
        "price": 16,
        "unit": "",
        "id": 8
      },
      {
        "name": "杏鲍菇拆骨肉拌饭",
        "price": 15,
        "unit": "",
        "id": 9
      },
      {
        "name": "椒麻鸡土豆盖饭",
        "price": 15,
        "unit": "",
        "id": 10
      },
      {
        "name": "扬州炒饭",
        "price": 12,
        "unit": "",
        "id": 11
      },
      {
        "name": "肉末茄子盖饭",
        "price": 12,
        "unit": "",
        "id": 12
      },
      {
        "name": "肉丝尖椒茄条盖浇饭",
        "price": 14,
        "unit": "",
        "id": 13
      },
      {
        "name": "椒麻鸡珍盖浇饭",
        "price": 15,
        "unit": "",
        "id": 14
      },
      {
        "name": "孜然肉片盖浇面",
        "price": 14,
        "unit": "",
        "id": 15
      },
      {
        "name": "地三鲜盖浇面",
        "price": 14,
        "unit": "",
        "id": 16
      },
      {
        "name": "鱼香鸡蛋炒面",
        "price": 14,
        "unit": "",
        "id": 17
      },
      {
        "name": "虾仁火腿炒面",
        "price": 15,
        "unit": "",
        "id": 18
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "面食",
    "name": "雷哥刀削面·小锅焖面",
    "foodName": "刀削面",
    "emoji": "🍜",
    "g1": "#EAF1FF",
    "g2": "#C6D8F5",
    "cover": "/images/windows/z24-shop.jpg",
    "photo": "/images/windows/z24-shop.jpg",
    "desc": "三楼南侧  第三个档口",
    "rating": 4.2,
    "avgPrice": 12,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "招牌牛肉刀削面",
        "price": 15,
        "unit": "",
        "id": 0
      },
      {
        "name": "金针肥牛刀削面",
        "price": 12,
        "unit": "",
        "id": 1
      },
      {
        "name": "牛杂刀削面",
        "price": 11,
        "unit": "",
        "id": 2
      },
      {
        "name": "酸菜肉丝刀削面",
        "price": 10,
        "unit": "",
        "id": 3
      },
      {
        "name": "麻辣砂锅刀削面",
        "price": 10,
        "unit": "",
        "id": 4
      },
      {
        "name": "原味刀削面",
        "price": 7,
        "unit": "",
        "id": 5
      },
      {
        "name": "番茄煎蛋焖面",
        "price": 12,
        "unit": "",
        "id": 6
      },
      {
        "name": "奥尔良鸡块焖面",
        "price": 14,
        "unit": "",
        "id": 7
      },
      {
        "name": "双椒鸡块焖面",
        "price": 14,
        "unit": "",
        "id": 8
      },
      {
        "name": "台式香肠焖面",
        "price": 12,
        "unit": "",
        "id": 9
      },
      {
        "name": "烤鸭焖面",
        "price": 14,
        "unit": "",
        "id": 10
      },
      {
        "name": "地三鲜焖面",
        "price": 10,
        "unit": "",
        "id": 11
      },
      {
        "name": "小酥肉焖面",
        "price": 14,
        "unit": "",
        "id": 12
      },
      {
        "name": "可选食材：可免费加面",
        "price": 0,
        "unit": "",
        "id": 13
      },
      {
        "name": "四合一打卤面",
        "price": 11,
        "unit": "",
        "id": 14
      },
      {
        "name": "可选食材：无加面服务",
        "price": 0,
        "unit": "",
        "id": 15
      },
      {
        "name": "三合一打卤面",
        "price": 9,
        "unit": "",
        "id": 16
      },
      {
        "name": "泰式牛肉拌面",
        "price": 15,
        "unit": "",
        "id": 17
      },
      {
        "name": "麻酱鸡丝凉面",
        "price": 10,
        "unit": "",
        "id": 18
      },
      {
        "name": "煎蛋油泼面",
        "price": 11,
        "unit": "",
        "id": 19
      },
      {
        "name": "卤肉油泼面",
        "price": 12,
        "unit": "",
        "id": 20
      },
      {
        "name": "手工馄饨：大碗",
        "price": 12,
        "unit": "",
        "id": 21
      },
      {
        "name": "手工馄饨：大碗",
        "price": 10,
        "unit": "",
        "id": 22
      },
      {
        "name": "卤肉",
        "price": 3,
        "unit": "",
        "id": 23
      },
      {
        "name": "煎蛋",
        "price": 1.5,
        "unit": "",
        "id": 24
      },
      {
        "name": "香肠",
        "price": 2,
        "unit": "",
        "id": 25
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "湘味小厨",
    "foodName": "红烧肉",
    "emoji": "🌶️",
    "g1": "#FFF1E6",
    "g2": "#FFC08A",
    "cover": "/images/windows/z25-food.jpg",
    "photo": "/images/windows/z25-shop.jpg",
    "desc": "三楼南侧  第四个档口",
    "rating": 4.5,
    "avgPrice": 15,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "米饭",
        "price": 1,
        "unit": "",
        "id": 0
      },
      {
        "name": "素菜",
        "price": 3,
        "unit": "",
        "id": 1
      },
      {
        "name": "荤菜",
        "price": 6,
        "unit": "",
        "id": 2
      },
      {
        "name": "可选菜品",
        "price": 0,
        "unit": "红烧肉、辣椒炒肉、川椒鸡蛋、麻辣肉沫、双椒鸡丁、小炒肉、酸辣炒鸡蛋、培根土豆丝、火爆菜花、炒青菜",
        "id": 3
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "面食",
    "name": "田家小厨羊杂面·米线",
    "foodName": "金汤酸辣面",
    "emoji": "🍜",
    "g1": "#FFF7E2",
    "g2": "#F2D9A0",
    "cover": "/images/windows/z26-shop.jpg",
    "photo": "/images/windows/z26-shop.jpg",
    "desc": "三楼南侧  第五个档口",
    "rating": 4.5,
    "avgPrice": 11,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "原味面",
        "price": 8,
        "unit": "",
        "id": 0
      },
      {
        "name": "热汤冷面",
        "price": 8,
        "unit": "",
        "id": 1
      },
      {
        "name": "重庆小面",
        "price": 9,
        "unit": "",
        "id": 2
      },
      {
        "name": "鱼丸面",
        "price": 9,
        "unit": "",
        "id": 3
      },
      {
        "name": "卤蛋面",
        "price": 9.5,
        "unit": "",
        "id": 4
      },
      {
        "name": "藤椒面",
        "price": 10,
        "unit": "",
        "id": 5
      },
      {
        "name": "金汤酸辣面",
        "price": 10,
        "unit": "",
        "id": 6
      },
      {
        "name": "肉臊酸豆角面",
        "price": 10,
        "unit": "",
        "id": 7
      },
      {
        "name": "鸡丝面",
        "price": 11,
        "unit": "",
        "id": 8
      },
      {
        "name": "老坛肉沫酸菜面",
        "price": 12,
        "unit": "",
        "id": 9
      },
      {
        "name": "羊杂面",
        "price": 12,
        "unit": "",
        "id": 10
      },
      {
        "name": "香辣牛杂面",
        "price": 14,
        "unit": "",
        "id": 11
      },
      {
        "name": "红烧牛肉面",
        "price": 14,
        "unit": "",
        "id": 12
      },
      {
        "name": "麻辣菠菜面",
        "price": 11,
        "unit": "",
        "id": 13
      },
      {
        "name": "肉沫菠菜面",
        "price": 12.8,
        "unit": "",
        "id": 14
      },
      {
        "name": "鸡腿菠菜面",
        "price": 13.8,
        "unit": "",
        "id": 15
      },
      {
        "name": "安徽板面",
        "price": 10,
        "unit": "",
        "id": 16
      },
      {
        "name": "朝鲜冷面",
        "price": 8,
        "unit": "",
        "id": 17
      },
      {
        "name": "麻酱拌面",
        "price": 9,
        "unit": "",
        "id": 18
      },
      {
        "name": "肉沫酸豆角拌面",
        "price": 10,
        "unit": "",
        "id": 19
      },
      {
        "name": "口水鸡拌面",
        "price": 12,
        "unit": "",
        "id": 20
      },
      {
        "name": "汁拌柠檬鸡面",
        "price": 12.8,
        "unit": "",
        "id": 21
      },
      {
        "name": "招牌鸡丝拌面",
        "price": 12.5,
        "unit": "",
        "id": 22
      },
      {
        "name": "鸡丝麻酱黄瓜拌面",
        "price": 12.5,
        "unit": "",
        "id": 23
      },
      {
        "name": "清汤米线",
        "price": 8,
        "unit": "",
        "id": 24
      },
      {
        "name": "微辣米线",
        "price": 9.5,
        "unit": "",
        "id": 25
      },
      {
        "name": "麻辣米线",
        "price": 9.5,
        "unit": "",
        "id": 26
      },
      {
        "name": "鱼丸米线",
        "price": 12,
        "unit": "",
        "id": 27
      },
      {
        "name": "亲亲肠米线",
        "price": 12,
        "unit": "",
        "id": 28
      },
      {
        "name": "猪肉卷米线",
        "price": 12,
        "unit": "",
        "id": 29
      },
      {
        "name": "肉沫米线",
        "price": 13,
        "unit": "",
        "id": 30
      },
      {
        "name": "菌菇米线",
        "price": 13,
        "unit": "",
        "id": 31
      },
      {
        "name": "番茄猪肉卷米线",
        "price": 13,
        "unit": "",
        "id": 32
      },
      {
        "name": "酸辣金汤米线",
        "price": 13,
        "unit": "",
        "id": 33
      },
      {
        "name": "羊杂米线",
        "price": 14,
        "unit": "",
        "id": 34
      },
      {
        "name": "老坛酸菜米线",
        "price": 14,
        "unit": "",
        "id": 35
      },
      {
        "name": "藤椒鸡腿米线",
        "price": 13,
        "unit": "",
        "id": 36
      },
      {
        "name": "牛肉米线",
        "price": 15,
        "unit": "",
        "id": 37
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "米饭套餐",
    "name": "金明池特色鱼",
    "foodName": "烤肉拌饭",
    "emoji": "🐟",
    "g1": "#EAF6F2",
    "g2": "#BFE0D8",
    "cover": "/images/windows/z27-food.jpg",
    "photo": "/images/windows/z27-shop.jpg",
    "desc": "三楼南侧  第六个档口",
    "rating": 4.7,
    "avgPrice": 14,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "原味烤肉拌饭",
        "price": 12,
        "unit": "",
        "id": 0
      },
      {
        "name": "孜然烤肉拌饭",
        "price": 12,
        "unit": "",
        "id": 1
      },
      {
        "name": "黑椒烤肉拌饭",
        "price": 12,
        "unit": "",
        "id": 2
      },
      {
        "name": "沙拉烤肉拌饭",
        "price": 12,
        "unit": "",
        "id": 3
      },
      {
        "name": "加蛋烤肉拌饭",
        "price": 12,
        "unit": "",
        "id": 4
      },
      {
        "name": "加肠烤肉拌饭",
        "price": 12,
        "unit": "",
        "id": 5
      },
      {
        "name": "加肉烤肉拌饭",
        "price": 14,
        "unit": "",
        "id": 6
      },
      {
        "name": "韩式烤肉饭",
        "price": 13,
        "unit": "",
        "id": 7
      },
      {
        "name": "原汁肉卷饭",
        "price": 12,
        "unit": "",
        "id": 8
      },
      {
        "name": "香辣鸡腿饭",
        "price": 12,
        "unit": "",
        "id": 9
      },
      {
        "name": "老坛鸡腿饭",
        "price": 12,
        "unit": "",
        "id": 10
      },
      {
        "name": "黑椒鸡腿饭",
        "price": 12,
        "unit": "",
        "id": 11
      },
      {
        "name": "素什锦烧饭",
        "price": 12,
        "unit": "",
        "id": 12
      },
      {
        "name": "香烧里脊饭",
        "price": 13,
        "unit": "",
        "id": 13
      },
      {
        "name": "肉末茄子饭",
        "price": 12,
        "unit": "",
        "id": 14
      },
      {
        "name": "鱼香茄堡饭",
        "price": 12,
        "unit": "",
        "id": 15
      },
      {
        "name": "香辣肉丝饭",
        "price": 12,
        "unit": "",
        "id": 16
      },
      {
        "name": "泡菜肉卷饭",
        "price": 12,
        "unit": "",
        "id": 17
      },
      {
        "name": "咖喱鸡腿饭",
        "price": 12,
        "unit": "",
        "id": 18
      },
      {
        "name": "鱼香鸡柳饭",
        "price": 12,
        "unit": "",
        "id": 19
      },
      {
        "name": "金针肥牛饭",
        "price": 12,
        "unit": "",
        "id": 20
      },
      {
        "name": "红烧豆腐饭",
        "price": 11,
        "unit": "",
        "id": 21
      },
      {
        "name": "麻辣豆腐饭",
        "price": 11,
        "unit": "",
        "id": 22
      },
      {
        "name": "红烧土豆饭",
        "price": 10,
        "unit": "",
        "id": 23
      },
      {
        "name": "咖喱土豆饭",
        "price": 10,
        "unit": "",
        "id": 24
      },
      {
        "name": "酱油肉沫饭",
        "price": 11,
        "unit": "",
        "id": 25
      },
      {
        "name": "茄汁肉卷饭",
        "price": 12,
        "unit": "",
        "id": 26
      },
      {
        "name": "川椒鸡丝饭",
        "price": 15,
        "unit": "",
        "id": 27
      },
      {
        "name": "油焖尖椒饭",
        "price": 15,
        "unit": "",
        "id": 28
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "米饭套餐",
    "name": "福哼哼猪脚饭",
    "foodName": "猪脚饭",
    "emoji": "🍖",
    "g1": "#F3EFFA",
    "g2": "#D5C8EC",
    "cover": "/images/windows/z28-shop.jpg",
    "photo": "/images/windows/z28-shop.jpg",
    "desc": "三楼南侧  第七个档口",
    "rating": 4.8,
    "avgPrice": 14,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "猪脚饭",
        "price": 14,
        "unit": "",
        "id": 0
      },
      {
        "name": "鸡腿饭",
        "price": 13,
        "unit": "",
        "id": 1
      },
      {
        "name": "把子肉饭",
        "price": 14,
        "unit": "",
        "id": 2
      },
      {
        "name": "东坡肉饭",
        "price": 14,
        "unit": "",
        "id": 3
      },
      {
        "name": "卤肉土豆饭",
        "price": 14,
        "unit": "",
        "id": 4
      },
      {
        "name": "排骨米饭",
        "price": 15,
        "unit": "",
        "id": 5
      },
      {
        "name": "肉沫茄子饭",
        "price": 10,
        "unit": "",
        "id": 6
      }
    ],
    "commentCount": 0
  },
  {
    "canteen": "二食堂",
    "category": "风味档口",
    "name": "水煮肉片",
    "foodName": "水煮鸡肉片",
    "emoji": "🥘",
    "g1": "#FFECEC",
    "g2": "#F5C2C2",
    "cover": "/images/windows/z29-food.jpg",
    "photo": "/images/windows/z29-shop.jpg",
    "desc": "三楼南侧  第八个档口",
    "rating": 5,
    "avgPrice": 20,
    "flavor": [],
    "tags": [],
    "menu": [
      {
        "name": "原味土豆粉",
        "price": 10,
        "unit": "",
        "id": 0
      },
      {
        "name": "番茄土豆粉",
        "price": 11,
        "unit": "",
        "id": 1
      },
      {
        "name": "麻辣土豆粉",
        "price": 11,
        "unit": "",
        "id": 2
      },
      {
        "name": "粉面两掺土豆粉",
        "price": 12,
        "unit": "",
        "id": 3
      },
      {
        "name": "微辣土豆粉",
        "price": 11,
        "unit": "",
        "id": 4
      },
      {
        "name": "鱼丸土豆粉",
        "price": 12,
        "unit": "",
        "id": 5
      },
      {
        "name": "肉卷土豆粉",
        "price": 12,
        "unit": "",
        "id": 6
      },
      {
        "name": "基础水煮肉片套餐",
        "price": 14,
        "unit": "",
        "id": 7
      },
      {
        "name": "酸菜水煮肉片套餐",
        "price": 14,
        "unit": "",
        "id": 8
      },
      {
        "name": "香辣水煮肉片套餐",
        "price": 14,
        "unit": "",
        "id": 9
      },
      {
        "name": "金汤水煮肉片套餐",
        "price": 14,
        "unit": "",
        "id": 10
      },
      {
        "name": "干烧水煮肉片套餐",
        "price": 15,
        "unit": "",
        "id": 11
      },
      {
        "name": "自选配菜（50g）",
        "price": 1.58,
        "unit": "",
        "id": 12
      },
      {
        "name": "自选配菜",
        "price": 10,
        "unit": "",
        "id": 13
      },
      {
        "name": "大白菜",
        "price": 0,
        "unit": "",
        "id": 14
      },
      {
        "name": "油麦菜",
        "price": 0,
        "unit": "",
        "id": 15
      },
      {
        "name": "菠菜",
        "price": 0,
        "unit": "",
        "id": 16
      },
      {
        "name": "小白菜",
        "price": 0,
        "unit": "",
        "id": 17
      },
      {
        "name": "生菜",
        "price": 0,
        "unit": "",
        "id": 18
      },
      {
        "name": "茼蒿",
        "price": 0,
        "unit": "",
        "id": 19
      },
      {
        "name": "香菜",
        "price": 0,
        "unit": "",
        "id": 20
      },
      {
        "name": "油菜",
        "price": 0,
        "unit": "",
        "id": 21
      },
      {
        "name": "娃娃菜",
        "price": 0,
        "unit": "",
        "id": 22
      },
      {
        "name": "金针菇",
        "price": 0,
        "unit": "",
        "id": 23
      },
      {
        "name": "平菇",
        "price": 0,
        "unit": "",
        "id": 24
      },
      {
        "name": "香菇",
        "price": 0,
        "unit": "",
        "id": 25
      },
      {
        "name": "木耳",
        "price": 0,
        "unit": "",
        "id": 26
      },
      {
        "name": "海带丝",
        "price": 0,
        "unit": "",
        "id": 27
      },
      {
        "name": "海带结",
        "price": 0,
        "unit": "",
        "id": 28
      },
      {
        "name": "土豆片",
        "price": 0,
        "unit": "",
        "id": 29
      },
      {
        "name": "藕片",
        "price": 0,
        "unit": "",
        "id": 30
      },
      {
        "name": "红薯片",
        "price": 0,
        "unit": "",
        "id": 31
      },
      {
        "name": "笋片",
        "price": 0,
        "unit": "",
        "id": 32
      },
      {
        "name": "豆腐",
        "price": 0,
        "unit": "",
        "id": 33
      },
      {
        "name": "油豆腐",
        "price": 0,
        "unit": "",
        "id": 34
      },
      {
        "name": "豆泡",
        "price": 0,
        "unit": "",
        "id": 35
      },
      {
        "name": "干豆腐",
        "price": 0,
        "unit": "",
        "id": 36
      },
      {
        "name": "豆腐皮",
        "price": 0,
        "unit": "",
        "id": 37
      },
      {
        "name": "腐竹",
        "price": 0,
        "unit": "",
        "id": 38
      },
      {
        "name": "粉丝",
        "price": 0,
        "unit": "",
        "id": 39
      },
      {
        "name": "米线",
        "price": 0,
        "unit": "",
        "id": 40
      },
      {
        "name": "方便面",
        "price": 0,
        "unit": "",
        "id": 41
      },
      {
        "name": "手擀面",
        "price": 0,
        "unit": "",
        "id": 42
      },
      {
        "name": "豆芽",
        "price": 0,
        "unit": "",
        "id": 43
      },
      {
        "name": "肥牛卷",
        "price": 0,
        "unit": "",
        "id": 44
      },
      {
        "name": "肥羊卷",
        "price": 0,
        "unit": "",
        "id": 45
      },
      {
        "name": "五花肉片",
        "price": 0,
        "unit": "",
        "id": 46
      },
      {
        "name": "鸡胸肉片",
        "price": 0,
        "unit": "",
        "id": 47
      },
      {
        "name": "鱼豆腐",
        "price": 0,
        "unit": "",
        "id": 48
      },
      {
        "name": "鱼丸",
        "price": 0,
        "unit": "",
        "id": 49
      },
      {
        "name": "虾丸",
        "price": 0,
        "unit": "",
        "id": 50
      },
      {
        "name": "牛肉丸",
        "price": 0,
        "unit": "",
        "id": 51
      },
      {
        "name": "蟹棒",
        "price": 0,
        "unit": "",
        "id": 52
      },
      {
        "name": "开花肠",
        "price": 0,
        "unit": "",
        "id": 53
      },
      {
        "name": "甜不辣",
        "price": 0,
        "unit": "",
        "id": 54
      },
      {
        "name": "鸡柳",
        "price": 0,
        "unit": "",
        "id": 55
      },
      {
        "name": "午餐肉",
        "price": 0,
        "unit": "",
        "id": 56
      }
    ],
    "commentCount": 0
  },
];

// ==================== 主逻辑 ====================
exports.main = async (event) => {
  // 仅允许服务端指定的维护账号执行数据初始化。
  const operator = (process.env.SEED_OPERATOR_OPENID || '').trim();
  if (!operator || cloud.getWXContext().OPENID !== operator) {
    return { code: -1, message: '当前账号无权执行数据初始化' };
  }

  // 可选：只同步某个食堂，传 { "canteen": "一食堂" }
  const only = event && event.canteen;
  const names = event && event.names;
  let list = only ? WINDOWS.filter((w) => w.canteen === only) : WINDOWS;
  const targeted = names !== undefined && names !== null;
  // 补录资料时按食堂和窗口名更新现有记录。
  if (targeted) {
    if (!only || !Array.isArray(names) || !names.length || event.prune) {
      return { code: -1, message: '按窗口更新需要食堂和窗口名单，不能同时清理旧窗口' };
    }
    const requested = new Set(names);
    list = list.filter((w) => requested.has(w.name));
    if (list.length !== requested.size) {
      return { code: -1, message: '窗口名单包含不属于该食堂的窗口' };
    }
  }

  const stat = { added: 0, updated: 0, removed: 0, failed: 0 };
  const detail = [];

  for (const item of list) {
    const data = Object.assign({}, item);

    try {
      const exist = await db
        .collection('windows')
        .where({ canteen: data.canteen, name: data.name })
        .limit(targeted ? 2 : 1)
        .get();

      if (targeted && exist.data.length !== 1) {
        throw new Error(exist.data.length ? '同名窗口有多条记录' : '现有窗口记录不存在');
      }

      if (exist.data.length) {
        // 已有窗口的评价数由评价功能维护，补录资料时保留。
        delete data.commentCount;
        await db
          .collection('windows')
          .doc(exist.data[0]._id)
          .update({ data: Object.assign({}, data, { updatedAt: Date.now() }) });
        stat.updated += 1;
        detail.push(data.name + '：更新');
      } else {
        await db.collection('windows').add({
          data: Object.assign({}, data, { createdAt: Date.now(), updatedAt: Date.now() })
        });
        stat.added += 1;
        detail.push(data.name + '：新增');
      }
    } catch (err) {
      stat.failed += 1;
      detail.push(data.name + '：失败（' + (err && err.message) + '）');
    }
  }

  // 可选：清理「不在本次名单里」的旧窗口
  // 用法：{ "canteen": "一食堂", "prune": true }
  // 典型场景：假数据换成真实数据时，名字对不上，upsert 只会新增，删不掉旧的
  if (event && event.prune) {
    const keep = {};
    list.forEach((w) => { keep[w.name] = 1; });

    try {
      let query = db.collection('windows');
      if (only) query = query.where({ canteen: only });
      const all = await query.limit(100).get();

      for (const doc of all.data) {
        if (!keep[doc.name]) {
          await db.collection('windows').doc(doc._id).remove();
          stat.removed += 1;
          detail.push(doc.name + '：删除（不在新名单里）');
        }
      }
    } catch (err) {
      detail.push('清理失败：' + (err && err.message));
    }
  }

  return {
    code: 0,
    message:
      '新增 ' + stat.added + ' 个窗口，更新 ' + stat.updated +
      ' 个，删除 ' + stat.removed + ' 个，失败 ' + stat.failed + ' 个',
    total: list.length,
    added: stat.added,
    updated: stat.updated,
    removed: stat.removed,
    failed: stat.failed,
    detail: detail
  };
};
