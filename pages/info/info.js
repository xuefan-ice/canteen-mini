/**
 * 通用说明页，通过 type 区分升级规则、谈论规范、隐私协议和关于我们。
 */

const api = require('../../utils/api');
const util = require('../../utils/util');

const CONTENT = {
  level: {
    title: '升级规则',
    intro: '每发布一篇帖子得 ' + util.POST_POINTS + ' 分，自己的帖子每获得一个赞得 ' + util.LIKE_POINTS + ' 分。',
    sections: [
      {
        h: '各等级所需累计积分',
        items: util.LEVEL_STEPS.map((points, index) => 'Lv' + (index + 1) + '　' + points + ' 分')
      }
    ]
  },

  rule: {
    title: '谈论规范',
    intro: '为了让「校食坛记」真的帮到同学，而不是变成情绪垃圾场，我们约定几条规矩。',
    sections: [
      {
        h: '一、我们鼓励',
        items: [
          '写清楚在哪吃、吃了什么、多少钱，越具体越有用；',
          '踩雷就说事，不人身攻击阿姨和店员；',
          '看到好窗口多夸两句，这比吐槽更能推动食堂改进。'
        ]
      },
      {
        h: '二、我们禁止',
        items: [
          '辱骂、地域歧视、人身攻击；',
          '广告、拉群、代购、兼职等信息；',
          '编造不存在的菜品或价格，故意抹黑某个窗口；',
          '未经允许公开他人姓名、电话、照片等隐私信息。'
        ]
      },
      {
        h: '三、违规怎么处理',
        items: [
          '同学可以在帖子或评论上点「举报」，选择原因并补充说明；',
          '同一内容被多人举报后，会自动进入待审核状态并暂时隐藏；',
          '严重违规会被移入黑名单，你也不会再看到 TA 的内容。'
        ]
      }
    ]
  },

  privacy: {
    title: '隐私协议',
    intro: '我们只收集让这个小程序跑起来所必需的信息，多余的不要。',
    sections: [
      {
        h: '一、我们收集什么',
        items: [
          '微信身份标识（openid）：用于区分不同用户，不含你的手机号和真实姓名；',
          '你主动填写的内容：昵称、头像、帖子、评论、图片；',
          '学生认证信息：姓名、学号、校园邮箱，仅用于核验身份。'
        ]
      },
      {
        h: '二、怎么使用',
        items: [
          '学号、姓名不会公开展示，其他同学只能看到「已认证」标识；',
          '匿名发帖时，前台只显示「匿名同学」，但后台仍保留 openid 以便处理违规；',
          '不会把你的信息卖给或提供给任何第三方。'
        ]
      },
      {
        h: '三、你能做什么',
        items: [
          '随时修改昵称和头像；',
          '随时删除自己发布的帖子和评论；',
          '在「我的 → 重置演示数据」里清空本机所有记录。'
        ]
      }
    ]
  },

  about: {
    title: '关于我们',
    intro: '「校食坛记」是一个面向本校学生的食堂交流与评价小程序，产品形态参考校园集市：公开论坛 + 分类信息 + 真实身份。',
    sections: [
      {
        h: '一、我们想解决什么',
        items: [
          '新生刚入学不知道哪个窗口好吃，踩雷成本高；',
          '窗口换了菜品、换了老板，信息不透明；',
          '对食堂有意见只能口头吐槽，没有集中公开的地方。'
        ]
      },
      {
        h: '二、技术方案',
        items: [
          '前端：微信小程序原生框架（WXML / WXSS / JS）；',
          '后端：微信云开发 CloudBase，云函数 + 云数据库 + 云存储；',
          '数据：帖子、评论、窗口、消息、举报等集合，图片只存 fileID。'
        ]
      },
      {
        h: '三、项目信息',
        items: [
          '课程：软件工程',
          '开发方式：增量式开发（敏捷），每个阶段都能拿出可演示的版本；',
          '当前版本：v0.5.2（校园食堂交流与评价完整闭环，支持双端云同步与离线缓存）。'
        ]
      }
    ]
  }
};

Page({
  data: {
    type: 'rule',
    title: '',
    intro: '',
    sections: [],
    levelStats: null,
    levelStatsError: false
  },

  onLoad(options) {
    const type = options.type || 'rule';
    const conf = CONTENT[type] || CONTENT.rule;
    this.setData({
      type: type,
      title: conf.title,
      intro: conf.intro,
      sections: conf.sections
    });
    wx.setNavigationBarTitle({ title: conf.title });

    if (type === 'level') {
      api.getMyStats()
        .then((stats) => this.setData({ levelStats: stats }))
        .catch(() => this.setData({ levelStatsError: true }));
    }
  },

  copyVersion() {
    wx.setClipboardData({
      data: '校食坛记 v0.5.2',
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  }
});
