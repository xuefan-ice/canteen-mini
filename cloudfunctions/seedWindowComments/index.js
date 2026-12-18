// 云函数：seedWindowComments
//
// 作用：给每个食堂窗口补几条种子评价，并把窗口的 commentCount 校准成真实条数。
//
// 为什么要它：窗口卡片原来显示「143 条评价」，点进去却一条都没有 ——
// 因为 commentCount 是手写的数字，而 comments 集合里没有挂 windowId 的记录。
// 这个函数做完，数字和列表就对得上了。
//
// 可以反复运行：每条种子评价带 seedKey，已存在就跳过，不会重复插入。
// 真实评价是从小程序里发出来的，没有 seedKey，不受影响。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 按「窗口名」组织，运行时再去 windows 集合换成真实的 _id
const WINDOW_COMMENTS = {
  "麻辣香锅": [
    {
      content: "藕片和宽粉是必加的，微辣就够味了，两个人点一荤两素刚好 35 左右。",
      author: { openid: "seed_u04", nickName: "干饭王", level: 5 },
      daysAgo: 1,
      likeCount: 6
    },
    {
      content: "称重有点玄学，手一抖就 20 起步。味道是真不错，就是排队要等十分钟。",
      author: { openid: "seed_u02", nickName: "食堂侦探", level: 3 },
      daysAgo: 3,
      likeCount: 2
    },
  ],
  "兰州拉面": [
    {
      content: "汤头清，牛肉给得比想象中多，加面不要钱，男生一碗够饱。",
      author: { openid: "seed_u01", nickName: "小馋猫", level: 4 },
      daysAgo: 2,
      likeCount: 9
    },
    {
      content: "面有点偏软，喜欢硬一点的可以让师傅少煮一会儿。辣子很香。",
      author: { openid: "seed_u05", nickName: "面食爱好者", level: 2 },
      daysAgo: 5,
      likeCount: 3
    },
  ],
  "黄焖鸡米饭": [
    {
      content: "汁多，拌饭一绝。微辣其实不辣，能吃辣的可以直接中辣。",
      author: { openid: "seed_u03", nickName: "不吃香菜", level: 4 },
      daysAgo: 1,
      likeCount: 5
    },
    {
      content: "鸡肉块不少，但土豆偏多。米饭可以免费加一次，性价比还行。",
      author: { openid: "seed_u06", nickName: "小透明", level: 3 },
      daysAgo: 4,
      likeCount: 1
    },
  ],
  "老碗面": [
    {
      content: "碗是真的大，量给得足，臊子香。女生可能吃不完。",
      author: { openid: "seed_u02", nickName: "食堂侦探", level: 3 },
      daysAgo: 2,
      likeCount: 7
    },
    {
      content: "中午 12 点去要排很久，建议 11 点半之前到。",
      author: { openid: "seed_u07", nickName: "错峰吃饭", level: 2 },
      daysAgo: 6,
      likeCount: 4
    },
  ],
  "石锅拌饭": [
    {
      content: "锅巴是灵魂，拌之前先等一分钟，底下的脆壳特别香。",
      author: { openid: "seed_u04", nickName: "干饭王", level: 5 },
      daysAgo: 1,
      likeCount: 8
    },
    {
      content: "酱偏甜，不爱吃甜的可以让阿姨少放点。石锅很烫，小心手。",
      author: { openid: "seed_u01", nickName: "小馋猫", level: 4 },
      daysAgo: 3,
      likeCount: 2
    },
  ],
  "沙县小吃": [
    {
      content: "价格是真的便宜，拌面加蒸饺 12 块吃饱，月底救星。",
      author: { openid: "seed_u06", nickName: "小透明", level: 3 },
      daysAgo: 2,
      likeCount: 6
    },
    {
      content: "味道中规中矩，胜在快。赶时间的时候最合适。",
      author: { openid: "seed_u08", nickName: "赶课人", level: 2 },
      daysAgo: 7,
      likeCount: 1
    },
  ],
  "手抓饼": [
    {
      content: "加蛋加肠加生菜，8 块，趁热吃很香。凉了会有点油。",
      author: { openid: "seed_u03", nickName: "不吃香菜", level: 4 },
      daysAgo: 1,
      likeCount: 11
    },
    {
      content: "早八前买一个边走边吃，阿姨手速很快，基本不用等。",
      author: { openid: "seed_u08", nickName: "赶课人", level: 2 },
      daysAgo: 4,
      likeCount: 3
    },
  ],
  "鲜果茶": [
    {
      content: "果肉给得挺实在，就是偏甜，建议点少糖。夏天排队有点长。",
      author: { openid: "seed_u05", nickName: "面食爱好者", level: 2 },
      daysAgo: 2,
      likeCount: 7
    },
    {
      content: "比外面奶茶店便宜一半，味道不打折，下午来一杯很解腻。",
      author: { openid: "seed_u01", nickName: "小馋猫", level: 4 },
      daysAgo: 6,
      likeCount: 4
    },
  ],
  "川味小炒": [
    {
      content: "辣度是真的川味，不能吃辣的一定要说微辣。很下饭。",
      author: { openid: "seed_u04", nickName: "干饭王", level: 5 },
      daysAgo: 1,
      likeCount: 9
    },
    {
      content: "油偏大，吃完有点腻。人多的时候可以拼菜，人均能压到 12。",
      author: { openid: "seed_u02", nickName: "食堂侦探", level: 3 },
      daysAgo: 5,
      likeCount: 2
    },
  ],
  "早餐铺": [
    {
      content: "六点半就开门，肉包一块五一个，豆浆是现磨的。去晚了真只剩馒头。",
      author: { openid: "seed_u08", nickName: "赶课人", level: 2 },
      daysAgo: 1,
      likeCount: 14
    },
    {
      content: "小米粥熬得很稠，配咸菜刚好。适合胃不好的时候来。",
      author: { openid: "seed_u06", nickName: "小透明", level: 3 },
      daysAgo: 3,
      likeCount: 5
    },
  ],
  "隆江猪脚饭": [
    {
      content: "肥而不腻，卤汁拌饭能吃两碗。15 块有小份，女生够吃。",
      author: { openid: "seed_u04", nickName: "干饭王", level: 5 },
      daysAgo: 2,
      likeCount: 10
    },
    {
      content: "猪脚炖得很烂，入口即化。就是配菜只有酸菜，有点单一。",
      author: { openid: "seed_u05", nickName: "面食爱好者", level: 2 },
      daysAgo: 5,
      likeCount: 3
    },
  ],
  "麻辣烫": [
    {
      content: "自选称重，汤底可以选微辣或番茄。晚上人多，建议错峰。",
      author: { openid: "seed_u03", nickName: "不吃香菜", level: 4 },
      daysAgo: 1,
      likeCount: 6
    },
    {
      content: "菜品种类挺多，但丸子类偏多，蔬菜少。汤底味道一般。",
      author: { openid: "seed_u07", nickName: "错峰吃饭", level: 2 },
      daysAgo: 4,
      likeCount: 2
    },
  ],
  "桂林米粉": [
    {
      content: "酸笋味道很正，卤水够味。不加酸笋的话会清淡很多。",
      author: { openid: "seed_u02", nickName: "食堂侦探", level: 3 },
      daysAgo: 2,
      likeCount: 5
    },
    {
      content: "二两就够吃，价格实惠，适合当午饭。就是出餐有点慢。",
      author: { openid: "seed_u06", nickName: "小透明", level: 3 },
      daysAgo: 6,
      likeCount: 1
    },
  ],
  "现磨豆浆": [
    {
      content: "真的是现磨的，能看到豆浆机在转。无糖版喝着很清爽。",
      author: { openid: "seed_u01", nickName: "小馋猫", level: 4 },
      daysAgo: 1,
      likeCount: 8
    },
    {
      content: "两块钱一大杯，配手抓饼是绝配。九点以后基本就卖完了。",
      author: { openid: "seed_u08", nickName: "赶课人", level: 2 },
      daysAgo: 3,
      likeCount: 4
    },
  ],
};

exports.main = async () => {
  // 仅允许服务端指定的维护账号执行数据初始化。
  const operator = (process.env.SEED_OPERATOR_OPENID || '').trim();
  if (!operator || cloud.getWXContext().OPENID !== operator) {
    return { code: -1, message: '当前账号无权执行数据初始化' };
  }

  // 1. 窗口：一次取完，建「名称 -> _id」映射
  const winRes = await db.collection('windows').limit(100).get();
  const idByName = {};
  winRes.data.forEach((w) => { idByName[w.name] = w._id; });

  // 2. 评论：一次取完，同时用于「去重」和「计数」
  //    原来的写法是每条都查一次，28 条 = 28 次往返，直接超时
  let existing = [];
  try {
    const res = await db.collection('comments').limit(100).get();
    existing = res.data || [];
  } catch (e) {
    existing = [];
  }

  const seeded = {};
  existing.forEach((c) => { if (c.seedKey) seeded[c.seedKey] = 1; });

  let added = 0;
  let skipped = 0;
  let failed = 0;
  const missing = [];
  const detail = [];

  // 3. 逐条插（云数据库没有批量写，只能一条条来；已存在的靠 seedKey 跳过）
  for (const name of Object.keys(WINDOW_COMMENTS)) {
    const windowId = idByName[name];
    if (!windowId) {
      missing.push(name);
      continue;
    }

    const list = WINDOW_COMMENTS[name];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const seedKey = 'wc_' + windowId + '_' + i;

      if (seeded[seedKey]) {
        skipped += 1;
        continue;
      }

      try {
        await db.collection('comments').add({
          data: {
            postId: '',
            windowId: windowId,
            content: item.content,
            author: {
              openid: item.author.openid,
              nickName: item.author.nickName,
              level: item.author.level,
              verified: false
            },
            replyTo: '',
            likeCount: item.likeCount || 0,
            likedBy: [],
            seedKey: seedKey,
            createdAt: Date.now() - (item.daysAgo || 1) * 86400000
          }
        });
        seeded[seedKey] = 1;
        existing.push({ windowId: windowId, seedKey: seedKey });
        added += 1;
      } catch (err) {
        failed += 1;
        detail.push(name + ' 第 ' + (i + 1) + ' 条失败：' + (err && err.message));
      }
    }
  }

  // 4. 计数校准：在内存里按 windowId 分组，只在数字不一致时才 update
  const countByWindow = {};
  existing.forEach((c) => {
    if (c.windowId) countByWindow[c.windowId] = (countByWindow[c.windowId] || 0) + 1;
  });

  let fixed = 0;
  for (const w of winRes.data) {
    const real = countByWindow[w._id] || 0;
    if (real !== w.commentCount) {
      try {
        await db.collection('windows').doc(w._id).update({ data: { commentCount: real } });
        fixed += 1;
      } catch (err) {
        failed += 1;
        detail.push(w.name + ' 计数校准失败：' + (err && err.message));
      }
    }
  }

  return {
    code: 0,
    message:
      '新增评价 ' + added + ' 条，跳过已存在 ' + skipped +
      ' 条，校准窗口计数 ' + fixed + ' 个，失败 ' + failed + ' 个',
    added: added,
    skipped: skipped,
    fixed: fixed,
    failed: failed,
    missing: missing,
    detail: detail
  };
};
