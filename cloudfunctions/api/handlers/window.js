/**
 * 食堂窗口查询与星级评分接口
 */

module.exports = function createWindowHandlers(ctx) {
  const {
    cloud,
    db,
    ok,
    fail,
    readTransactionDocument,
    prepareWindowRating,
    ensureUser
  } = ctx;

  return {
    async listWindows(event) {
      const where = {};
      if (event.canteen && event.canteen !== '全部') where.canteen = event.canteen;
      if (event.category && event.category !== '全部') where.category = event.category;

      const res = await db.collection('windows').where(where).limit(100).get();
      return ok(res.data);
    },

    async getWindow(event) {
      const { OPENID } = cloud.getWXContext();
      if (typeof event.id !== 'string' || !event.id) return ok(null);
      const [windowResult, userResult] = await Promise.all([
        db.collection('windows').where({ _id: event.id }).limit(1).get(),
        OPENID
          ? db.collection('users').where({ openid: OPENID }).field({ windowRatings: true }).limit(20).get()
          : { data: [] }
      ]);
      const ratings = {};
      (userResult.data || []).forEach((u) => {
        Object.assign(ratings, (u && u.windowRatings) || {});
      });
      const win = windowResult.data[0];
      return ok(win && Object.assign({}, win, {
        myRating: ratings['w_' + win._id] || 0,
        supportsRatedReviews: true
      }));
    },

    async rateWindow(event) {
      const { OPENID } = cloud.getWXContext();
      const id = event.id;
      const score = event.score;
      if (!OPENID) return fail('请登录后再评分');
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return fail('窗口不存在');
      if (!Number.isInteger(score) || score < 1 || score > 5) return fail('请选择 1 到 5 星');

      const user = await ensureUser(OPENID);
      const result = await db.runTransaction(async (transaction) => {
        const windowRef = transaction.collection('windows').doc(id);
        const win = await readTransactionDocument(windowRef);
        if (!win) throw new Error('窗口不存在');
        const rating = await prepareWindowRating(transaction, win, user._id, score);
        if (rating.userPatch) {
          await rating.userRef.update({ data: rating.userPatch });
          await windowRef.update({ data: rating.totals });
        }
        return Object.assign({ myRating: score }, rating.totals);
      });
      return ok(result);
    }
  };
};
