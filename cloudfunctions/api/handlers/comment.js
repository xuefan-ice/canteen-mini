/**
 * 帖子评论与窗口评价接口
 */

const { checkTextSafety, checkRateLimit } = require('../lib/security');

module.exports = function createCommentHandlers(ctx) {
  const {
    cloud,
    db,
    _,
    config,
    ok,
    fail,
    postUnavailable,
    canReadPost,
    findDocument,
    saveWindowComment,
    withTime,
    fillLatestAuthors,
    ensureUser,
    pushMessage
  } = ctx;

  return {
    async listComments(event) {
      const { OPENID } = cloud.getWXContext();
      if (event.postId) {
        const post = await findDocument('posts', event.postId);
        if (!canReadPost(post, OPENID)) return postUnavailable();
      } else if (typeof event.windowId !== 'string' || !event.windowId) {
        return ok([]);
      }
      const where = event.postId ? { postId: event.postId } : { windowId: event.windowId };
      const res = await db.collection('comments').where(where).limit(100).get();

      const list = res.data.filter((c) => event.postId || !c.postId).sort((a, b) => {
        const d = (b.likeCount || 0) - (a.likeCount || 0);
        return d !== 0 ? d : (b.createdAt || 0) - (a.createdAt || 0);
      });

      const fresh = await fillLatestAuthors(list, 'author');

      return ok(
        withTime(
          fresh.map((c) => {
            const likedBy = c.likedBy || [];
            const out = Object.assign({}, c, { liked: likedBy.indexOf(OPENID) >= 0 });
            delete out.likedBy;
            return out;
          })
        )
      );
    },

    async addComment(event) {
      const { OPENID } = cloud.getWXContext();
      const content = String(event.content || '').trim();
      if (!content) return fail('评论内容不能为空');
      if (!!event.postId === !!event.windowId) return fail('请选择一条帖子或一个窗口');
      const score = event.windowRating;
      if (score !== undefined) {
        if (!OPENID) return fail('请登录后再评分');
        if (typeof event.windowId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(event.windowId)) {
          return fail('评分仅适用于食堂窗口');
        }
        if (!Number.isInteger(score) || score < 1 || score > 5) return fail('请选择 1 到 5 星');
      }

      const post = event.postId ? await findDocument('posts', event.postId) : null;
      if (event.postId && !canReadPost(post, OPENID)) return postUnavailable();
      if (post && post.commentsClosed) return fail('作者已关闭评论', 403);

      // 1. 内容安全检测（敏感词 + 微信 msgSecCheck）
      const safety = await checkTextSafety(cloud, OPENID, content, 2);
      if (!safety.ok) return fail(safety.message, 400);

      // 2. 评论频控与防重复刷屏（默认 60 秒内最多 5 条；带 submissionId 的幂等重试不做重文拦截）
      const rate = await checkRateLimit(db, 'comments', OPENID, {
        maxCount: config.commentRateLimit,
        label: '评论',
        duplicateKey: event.submissionId ? '' : content
      });
      if (!rate.ok) return fail(rate.message, rate.code || 429);

      const user = await ensureUser(OPENID);

      const comment = {
        postId: event.postId || '',
        windowId: event.windowId || '',
        content: content.slice(0, 300),
        author: {
          openid: OPENID,
          nickName: user.nickName,
          avatarUrl: user.avatarUrl,
          level: user.level,
          verified: !!user.verified
        },
        replyTo: event.replyTo || '',
        replyToOpenid: event.replyToOpenid || '',
        likeCount: 0,
        likedBy: [],
        createdAt: Date.now()
      };

      if (comment.windowId) {
        if (score !== undefined) comment.windowRating = score;
        return ok(await saveWindowComment(comment, event.submissionId, user._id));
      }

      const add = await db.collection('comments').add({ data: comment });

      await db.collection('posts').doc(comment.postId).update({ data: { commentCount: _.inc(1) } });
      if (!post.isPrivate) {
        const authorOpenid = post.author ? post.author.openid : '';
        const replyOpenid = event.replyToOpenid || '';
        const toOpenid = replyOpenid && replyOpenid !== OPENID ? replyOpenid : authorOpenid;

        await pushMessage({
          type: 'comment',
          target: 'comment',
          targetId: add._id,
          fromOpenid: OPENID,
          toOpenid: toOpenid,
          postId: event.postId,
          postTitle: post.title || '',
          content: content.slice(0, 40),
          isReply: !!replyOpenid,
          dedup: false
        });
      }
      return ok(Object.assign({ _id: add._id }, comment));
    },

    /** 删除自己的评论：只能删自己的，删完把计数减回去，顺带撤掉那条通知 */
    async deleteComment(event) {
      const { OPENID } = cloud.getWXContext();
      const id = event && event.id;
      if (!id) return fail('缺少评论 id');

      let comment = null;
      try {
        const doc = await db.collection('comments').doc(id).get();
        comment = doc.data;
      } catch (e) {
        return fail('评论不存在');
      }
      if (!comment.author || comment.author.openid !== OPENID) {
        return fail('只能删除自己的评论');
      }
      if (comment.postId) {
        const post = await findDocument('posts', comment.postId);
        if (post && !canReadPost(post, OPENID)) return postUnavailable();
      }

      await db.collection('comments').doc(id).remove();

      if (comment.postId) {
        try {
          await db
            .collection('posts')
            .doc(comment.postId)
            .update({ data: { commentCount: _.inc(-1) } });
        } catch (e) {}
      }
      if (comment.windowId) {
        try {
          await db
            .collection('windows')
            .doc(comment.windowId)
            .update({ data: { commentCount: _.inc(-1) } });
        } catch (e) {}
      }

      try {
        await db
          .collection('messages')
          .where({ type: 'comment', targetId: id })
          .remove();
      } catch (e) {}

      return ok({ id: id, deleted: true });
    },

    /** 评论/评价点赞：再点一次取消（和帖子点赞行为一致） */
    async likeComment(event) {
      const { OPENID } = cloud.getWXContext();
      const id = event && event.id;
      if (!id) return fail('缺少评论 id');

      let doc = null;
      try {
        const res = await db.collection('comments').doc(id).get();
        doc = res.data;
      } catch (e) {
        return fail('评论不存在');
      }
      if (!doc) return fail('评论不存在');
      const post = doc.postId ? await findDocument('posts', doc.postId) : null;
      if (doc.postId && !canReadPost(post, OPENID)) return postUnavailable();

      const likedBy = doc.likedBy || [];
      const has = likedBy.indexOf(OPENID) >= 0;

      if (has) {
        await db
          .collection('comments')
          .doc(id)
          .update({ data: { likeCount: _.inc(-1), likedBy: _.pull(OPENID) } });

        try {
          await db
            .collection('messages')
            .where({ type: 'like', target: 'comment', targetId: id, 'from.openid': OPENID })
            .remove();
        } catch (e) {}

        const after = await db.collection('comments').doc(id).get();
        return ok({ id: id, liked: false, likeCount: Math.max(0, after.data.likeCount || 0) });
      }

      await db
        .collection('comments')
        .doc(id)
        .update({ data: { likeCount: _.inc(1), likedBy: _.push(OPENID) } });

      const toOpenid = doc.author && doc.author.openid;
      if (toOpenid && toOpenid !== OPENID && !(post && post.isPrivate)) {
        await pushMessage({
          type: 'like',
          target: 'comment',
          targetId: id,
          fromOpenid: OPENID,
          toOpenid: toOpenid,
          postId: doc.postId || '',
          windowId: doc.windowId || '',
          postTitle: post ? post.title || '一条帖子' : '窗口评价',
          content: String(doc.content || '').slice(0, 40),
          dedup: false
        });
      }

      const after = await db.collection('comments').doc(id).get();
      return ok({ id: id, liked: true, likeCount: after.data.likeCount || 0 });
    }
  };
};
