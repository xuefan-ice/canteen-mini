const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const res = await db.collection('posts')
      .orderBy('createTime', 'desc')
      .limit(20)
      .get();
    return {
      code: 0,
      data: res.data
    };
  } catch (err) {
    return {
      code: -1,
      message: err.message,
      data: []
    };
  }
};
