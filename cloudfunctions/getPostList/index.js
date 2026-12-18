const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const { OPENID } = cloud.getWXContext();
    const _ = db.command;
    const visible = [{ isPrivate: _.neq(true) }];
    if (OPENID) visible.push({ 'author.openid': OPENID });
    const res = await db.collection('posts')
      .where(visible.length === 1 ? visible[0] : _.or(visible))
      .orderBy('createTime', 'desc')
      .limit(20)
      .get();
    return {
      code: 0,
      data: res.data
        .filter((post) => !post.isPrivate ||
          !!(OPENID && post.author && post.author.openid === OPENID))
        .map((post) => {
          const mine = !!(OPENID && post.author && post.author.openid === OPENID);
          if (!post.anonymous || mine) return post;

          return {
            ...post,
            author: {
              ...post.author,
              openid: '',
              nickName: '匿名同学',
              avatarUrl: '',
              verified: false
            }
          };
        })
    };
  } catch (err) {
    return {
      code: -1,
      message: err.message,
      data: []
    };
  }
};
