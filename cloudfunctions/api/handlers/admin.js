/**
 * 举报治理、管理员认证、一次性邀请码与运维接口
 */

const crypto = require('crypto');

module.exports = function createAdminHandlers(ctx) {
  const {
    cloud,
    db,
    _,
    config,
    ok,
    fail,
    postUnavailable,
    levelOf,
    checkAdmin,
    adminListReady,
    findDocument,
    withTime,
    addToAdminList,
    ensureUser,
    pushMessage
  } = ctx;

  const { ADMIN_INVITE_CODE, BOOTSTRAP_OPENID } = config;

  return {
    async createReport(event) {
      const { OPENID } = cloud.getWXContext();
      const targetType = event.targetType || 'post';
      let postId = '';
      if (targetType === 'post') {
        postId = event.targetId;
      } else if (targetType === 'comment') {
        const comment = await findDocument('comments', event.targetId);
        postId = comment && comment.postId;
      }
      if (postId) {
        const post = await findDocument('posts', postId);
        if (post && post.isPrivate) return postUnavailable();
      }

      const report = {
        reporter: OPENID,
        targetType,
        targetId: event.targetId || '',
        targetTitle: event.targetTitle || '',
        reason: event.reason || '',
        desc: event.desc || '',
        images: event.images || [],
        status: 'pending',
        createdAt: Date.now()
      };
      const add = await db.collection('reports').add({ data: report });
      return ok(Object.assign({ _id: add._id }, report));
    },

    /** 管理员认证：只认邀请码，码不对一律拒绝 */
    async verifyAdmin(event) {
      const { OPENID } = cloud.getWXContext();
      const code = String(event.code || '').trim();
      if (!code) return fail('请输入邀请码');

      const me = await ensureUser(OPENID);
      const ready = await adminListReady();

      // A. 一次性邀请码：管理员生成，用一次就作废
      let invite = null;
      try {
        const res = await db
          .collection('invite_codes')
          .where({ code: code, used: false })
          .limit(1)
          .get();
        invite = (res.data || [])[0] || null;
      } catch (e) {
        invite = null;
      }

      if (invite) {
        if (invite.expiresAt && Date.now() > invite.expiresAt) {
          return fail('这个邀请码已过期，请向管理员再要一个');
        }

        await db
          .collection('invite_codes')
          .doc(invite._id)
          .update({
            data: { used: true, usedBy: OPENID, usedByName: me.nickName, usedAt: Date.now() }
          });

        await addToAdminList(OPENID, me.nickName, '一次性邀请码邀请');
        await db
          .collection('users')
          .doc(me._id)
          .update({ data: { role: 'admin', verified: true, verifiedAt: Date.now() } });

        return ok({ role: 'admin', verified: true, nickName: me.nickName, via: 'invite' });
      }

      // B. 名单为空：只接受指定账号的初始化请求
      if (!ready) {
        if (!ADMIN_INVITE_CODE || !BOOTSTRAP_OPENID || BOOTSTRAP_OPENID !== OPENID) {
          return fail('请联系项目管理员初始化管理员名单');
        }
        if (code !== ADMIN_INVITE_CODE) return fail('邀请码不正确');

        try { await db.createCollection('admins'); } catch (e) {}
        try {
          await addToAdminList(OPENID, me.nickName, '首位管理员（自动）');
        } catch (e) {
          return fail('管理员名单初始化失败：' + (e && e.message));
        }

        await db
          .collection('users')
          .doc(me._id)
          .update({ data: { role: 'admin', verified: true, verifiedAt: Date.now() } });

        return ok({ role: 'admin', verified: true, nickName: me.nickName, via: 'init' });
      }

      // C. 名单已建立：固定码仅对名单内的人恢复权限
      if (ADMIN_INVITE_CODE && code === ADMIN_INVITE_CODE) {
        const inList = await checkAdmin(OPENID);
        if (!inList) {
          return fail('你不在管理员名单里，请向管理员索取一次性邀请码');
        }

        await db
          .collection('users')
          .doc(me._id)
          .update({ data: { role: 'admin', verified: true, verifiedAt: Date.now() } });

        return ok({ role: 'admin', verified: true, nickName: me.nickName, via: 'restore' });
      }

      return fail('邀请码无效或已被使用，请向管理员索取新的邀请码');
    },

    /** 管理员生成一次性邀请码（默认 24 小时有效） */
    async createInviteCode() {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      let code = '';
      for (let i = 0; i < 5; i++) {
        const candidate = String(crypto.randomInt(100000, 1000000));
        try {
          const dup = await db
            .collection('invite_codes')
            .where({ code: candidate, used: false })
            .limit(1)
            .get();
          if (!dup.data.length) { code = candidate; break; }
        } catch (e) {
          code = candidate;
          break;
        }
      }
      if (!code) return fail('生成失败，请重试');

      const expiresAt = Date.now() + 24 * 3600 * 1000;
      try {
        await db.createCollection('invite_codes');
      } catch (e) {}

      await db.collection('invite_codes').add({
        data: {
          code: code,
          createdBy: OPENID,
          createdAt: Date.now(),
          expiresAt: expiresAt,
          used: false,
          usedBy: '',
          usedByName: '',
          usedAt: 0
        }
      });

      return ok({ code: code, expiresAt: expiresAt });
    },

    /** 管理员看最近发出去的邀请码 */
    async listInviteCodes() {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      try {
        const res = await db.collection('invite_codes').limit(20).get();
        const list = (res.data || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        return ok(list);
      } catch (e) {
        return ok([]);
      }
    },

    /** 管理员直接按 openid 加人 */
    async addAdmin(event) {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      const target = String((event && event.openid) || '').trim();
      if (!target) return fail('缺少 openid');

      const u = await db.collection('users').where({ openid: target }).limit(1).get();
      if (!u.data.length) return fail('这个 openid 还没用过小程序，让他先打开一次');

      await addToAdminList(target, u.data[0].nickName, '管理员手动添加');
      await db
        .collection('users')
        .doc(u.data[0]._id)
        .update({ data: { role: 'admin', verified: true } });

      return ok({ openid: target, nickName: u.data[0].nickName });
    },

    /** 移除管理员：自己不能移除自己，初始管理员也不能被移除 */
    async removeAdmin(event) {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      const target = String((event && event.openid) || '').trim();
      if (!target) return fail('缺少 openid');
      if (target === OPENID) return fail('不能移除自己');
      if (BOOTSTRAP_OPENID && target === BOOTSTRAP_OPENID) return fail('初始管理员不能被移除');

      await db.collection('admins').where({ openid: target }).remove();

      try {
        const u = await db.collection('users').where({ openid: target }).limit(1).get();
        if (u.data.length) {
          await db.collection('users').doc(u.data[0]._id).update({ data: { role: 'student' } });
        }
      } catch (e) {}

      return ok({ openid: target });
    },

    /** 管理员名单 */
    async listAdmins() {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      try {
        const res = await db.collection('admins').limit(50).get();
        const list = (res.data || [])
          .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
          .map((a) =>
            Object.assign({}, a, {
              isRoot:
                (!!BOOTSTRAP_OPENID && a.openid === BOOTSTRAP_OPENID) ||
                String(a.note || '').indexOf('首位') >= 0
            })
          );
        return ok(list);
      } catch (e) {
        return ok([]);
      }
    },

    /** 重算所有用户的发帖数、获赞数与等级 */
    async recalcLevels() {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      const users = await db.collection('users').limit(100).get();
      let updated = 0;

      for (const u of users.data || []) {
        const posts = await db
          .collection('posts')
          .where({ 'author.openid': u.openid })
          .limit(100)
          .get();

        const postCount = (posts.data || []).length;
        const likeCount = (posts.data || []).reduce((sum, p) => sum + (p.likeCount || 0), 0);
        const level = levelOf(postCount, likeCount);

        await db
          .collection('users')
          .doc(u._id)
          .update({ data: { postCount: postCount, likeCount: likeCount, level: level } });
        updated += 1;
      }

      return ok({ updated: updated });
    },

    /** 我提交过的举报（按时间倒序，最多 50 条） */
    async listMyReports() {
      const { OPENID } = cloud.getWXContext();
      const res = await db
        .collection('reports')
        .where({ reporter: OPENID })
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      return ok(withTime(res.data));
    },

    /** 管理员：全部举报，可按状态筛（同步签发云存储证据图临时链接） */
    async listAllReports(event) {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      const status = event && event.status;
      let query = db.collection('reports');
      if (status && status !== 'all') query = query.where({ status: status });

      const res = await query.limit(50).get();
      let list = (res.data || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      const cloudIds = [];
      list.forEach((r) => {
        (r.images || []).forEach((u) => {
          if (typeof u === 'string' && u.startsWith('cloud://') && cloudIds.indexOf(u) < 0) {
            cloudIds.push(u);
          }
        });
      });
      if (cloudIds.length) {
        try {
          const signed = await cloud.getTempFileURL({ fileList: cloudIds.slice(0, 50) });
          const urlMap = {};
          (signed.fileList || []).forEach((f) => {
            if (f && f.tempFileURL) urlMap[f.fileID] = f.tempFileURL;
          });
          list = list.map((r) =>
            Object.assign({}, r, {
              images: (r.images || []).map((u) => urlMap[u] || u)
            })
          );
        } catch (e) {}
      }

      return ok(withTime(list));
    },

    /** 改举报状态并形成双端通知闭环 */
    async updateReportStatus(event) {
      const { OPENID } = cloud.getWXContext();
      if (!(await checkAdmin(OPENID))) return fail('没有管理员权限');

      const id = event && event.id;
      const status = event && event.status;
      if (!id) return fail('缺少举报 id');
      if (['pending', 'handled', 'rejected'].indexOf(status) < 0) {
        return fail('状态只能是 pending / handled / rejected');
      }

      let report = null;
      try {
        const doc = await db.collection('reports').doc(id).get();
        report = doc.data;
      } catch (e) {
        return fail('举报不存在');
      }

      let authorOpenid = '';
      let targetDoc = null;
      if (report && report.targetId) {
        try {
          if (report.targetType === 'post') {
            const d = await db.collection('posts').doc(report.targetId).get();
            targetDoc = d.data;
            authorOpenid = (d.data.author && d.data.author.openid) || '';
          } else if (report.targetType === 'comment') {
            const d = await db.collection('comments').doc(report.targetId).get();
            targetDoc = d.data;
            authorOpenid = (d.data.author && d.data.author.openid) || '';
          }
        } catch (e) {
          authorOpenid = '';
          targetDoc = null;
        }
      }

      await db
        .collection('reports')
        .doc(id)
        .update({
          data: {
            status: status,
            handledAt: Date.now(),
            handledBy: OPENID,
            removed: !!event.removeContent
          }
        });

      let removed = false;
      if (event.removeContent && report && report.targetId) {
        try {
          if (report.targetType === 'post') {
            await db.collection('posts').doc(report.targetId).remove();
            await db.collection('comments').where({ postId: report.targetId }).remove();
            await db.collection('likes').where({ postId: report.targetId }).remove();
            try {
              await db.collection('messages').where({ postId: report.targetId }).remove();
            } catch (e) {}
            if (authorOpenid && targetDoc) {
              try {
                const uRes = await db.collection('users').where({ openid: authorOpenid }).limit(1).get();
                if (uRes.data.length) {
                  const u = uRes.data[0];
                  const nextPosts = Math.max(0, (u.postCount || 0) - 1);
                  const nextLikes = Math.max(0, (u.likeCount || 0) - (targetDoc.likeCount || 0));
                  await db.collection('users').doc(u._id).update({
                    data: { postCount: nextPosts, likeCount: nextLikes, level: levelOf(nextPosts, nextLikes) }
                  });
                }
              } catch (e) {}
            }
            removed = true;
          } else if (report.targetType === 'comment') {
            await db.collection('comments').doc(report.targetId).remove();
            if (targetDoc && targetDoc.postId) {
              try {
                await db.collection('posts').doc(targetDoc.postId).update({ data: { commentCount: _.inc(-1) } });
              } catch (e) {}
            }
            if (targetDoc && targetDoc.windowId) {
              try {
                await db.collection('windows').doc(targetDoc.windowId).update({ data: { commentCount: _.inc(-1) } });
              } catch (e) {}
            }
            try {
              await db.collection('messages').where({ type: 'comment', targetId: report.targetId }).remove();
            } catch (e) {}
            removed = true;
          }
        } catch (e) {
          removed = false;
        }
      }

      if (authorOpenid && authorOpenid !== report.reporter && status === 'handled') {
        try {
          const title = report.targetTitle || '你发布的内容';
          await pushMessage({
            type: 'system',
            system: true,
            target: 'moderation',
            targetId: id,
            fromOpenid: OPENID,
            toOpenid: authorOpenid,
            postId: report.targetType === 'post' ? report.targetId || '' : '',
            postTitle: title,
            content:
              '你发布的《' + title + '》因违反谈论规范' +
              (removed ? '已被删除。' : '已被标记处理。') +
              '如有疑问可在「谈论规范」里查看社区规则。',
            dedup: false
          });
        } catch (e) {}
      }

      if (report && report.reporter && report.reporter !== OPENID) {
        try {
          const title = report.targetTitle || '你举报的内容';
          await pushMessage({
            type: 'system',
            system: true,
            target: 'report',
            targetId: id,
            fromOpenid: OPENID,
            toOpenid: report.reporter,
            postId: report.targetType === 'post' ? report.targetId || '' : '',
            postTitle: title,
            content:
              status === 'handled'
                ? '你举报的《' + title + '》已核实处理' + (removed ? '，相关内容已删除。' : '。')
                : '你举报的《' + title + '》经核实不构成违规，已驳回。',
            dedup: false
          });
        } catch (e) {}
      }

      return ok({ id: id, status: status, removed: removed });
    }
  };
};
