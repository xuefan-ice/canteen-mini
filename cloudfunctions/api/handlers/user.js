/**
 * 用户资料、登录、学生认证与黑名单接口
 */

module.exports = function createUserHandlers(ctx) {
  const {
    cloud,
    db,
    ok,
    fail,
    checkAdmin,
    canReadPost,
    findDocument,
    ensureUser
  } = ctx;

  return {
    /** 连通性探测：前端启动时先打这个 */
    async ping() {
      return ok({ pong: true, ts: Date.now() });
    },

    async login() {
      const { OPENID } = cloud.getWXContext();
      const user = await ensureUser(OPENID);
      const isAdminNow = await checkAdmin(OPENID);
      return ok({
        openid: OPENID,
        user: {
          nickName: user.nickName,
          avatarUrl: user.avatarUrl,
          level: user.level,
          verified: user.verified,
          role: isAdminNow ? 'admin' : 'student',
          realName: user.realName || '',
          studentId: user.studentId || '',
          email: user.email || ''
        }
      });
    },

    /** 修改昵称 / 头像（云端为准，换设备也能带过去） */
    async updateProfile(event) {
      const { OPENID } = cloud.getWXContext();
      const user = await ensureUser(OPENID);

      const patch = {};
      if (event.nickName) patch.nickName = String(event.nickName).trim().slice(0, 12);
      if (event.avatarUrl) patch.avatarUrl = String(event.avatarUrl).slice(0, 500);
      // 只允许「取消认证」，不允许自己把 verified 改成 true（那得走 verifyStudent / verifyAdmin）
      if (event.verified === false) {
        patch.verified = false;
        patch.role = 'student';
        patch.realName = '';
        patch.studentId = '';
        patch.email = '';
        try {
          await db.collection('admins').where({ openid: OPENID }).remove();
        } catch (e) {}
      }
      if (!Object.keys(patch).length) return ok({ updated: 0 });

      await db.collection('users').doc(user._id).update({ data: patch });
      return ok(Object.assign({}, user, patch));
    },

    /** 我的黑名单（存在 users.blacklist，跨设备同步） */
    async listBlacklist() {
      const { OPENID } = cloud.getWXContext();
      const me = await ensureUser(OPENID);
      return ok(me.blacklist || []);
    },

    async addBlacklist(event) {
      const { OPENID } = cloud.getWXContext();
      let target = (event && event.openid) || '';
      if (!target && event && event.postId) {
        const post = await findDocument('posts', event.postId);
        if (post && canReadPost(post, OPENID) && post.author && post.author.openid) {
          target = post.author.openid;
        }
      }
      if (!target) return fail('缺少拉黑对象');
      if (target === OPENID) return fail('不能拉黑自己');

      const me = await ensureUser(OPENID);
      const list = me.blacklist || [];
      if (list.some((x) => x.openid === target)) return ok(list);

      const next = list.concat([
        { openid: target, nickName: event.nickName || '', createdAt: Date.now() }
      ]);
      await db.collection('users').doc(me._id).update({ data: { blacklist: next } });
      return ok(next);
    },

    async removeBlacklist(event) {
      const { OPENID } = cloud.getWXContext();
      const target = event && event.openid;

      const me = await ensureUser(OPENID);
      const next = (me.blacklist || []).filter((x) => x.openid !== target);
      await db.collection('users').doc(me._id).update({ data: { blacklist: next } });
      return ok(next);
    },

    /** 学生认证：姓名 + 学号 + 邮箱，落库后带认证标 */
    async verifyStudent(event) {
      const { OPENID } = cloud.getWXContext();
      const me = await ensureUser(OPENID);

      const patch = {
        verified: true,
        role: me.role || 'student',
        realName: String(event.realName || '').slice(0, 20),
        studentId: String(event.studentId || '').slice(0, 20),
        email: String(event.email || '').slice(0, 60),
        verifiedAt: Date.now()
      };
      await db.collection('users').doc(me._id).update({ data: patch });
      return ok(Object.assign({}, me, patch));
    }
  };
};
