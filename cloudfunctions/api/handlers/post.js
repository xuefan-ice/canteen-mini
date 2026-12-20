/**
 * 帖子列表、详情、发布、删除、点赞与图片签名接口
 */

const { checkTextSafety, checkRateLimit } = require('../lib/security');

module.exports = function createPostHandlers(ctx) {
  const {
    cloud,
    db,
    _,
    config,
    ok,
    fail,
    postUnavailable,
    levelOf,
    canReadPost,
    sanitizePostForViewer,
    findDocument,
    fillLatestAuthors,
    bumpAuthorLike,
    ensureUser,
    pushMessage
  } = ctx;

  return {
    /** 帖子列表：支持关键词、标签、分页 */
    async listPosts(event) {
      const page = Math.max(1, event.page || 1);
      const pageSize = Math.min(20, event.pageSize || 8);
      const { OPENID } = cloud.getWXContext();

      const me = await ensureUser(OPENID);
      const blocked = (me.blacklist || []).map((x) => x.openid);

      const visible = _.or([{ isPrivate: _.neq(true) }, { 'author.openid': OPENID }]);
      const conditions = [visible];
      if (event.tag) conditions.push({ tags: _.all([event.tag]) });
      if (blocked.length) conditions.push({ 'author.openid': _.nin(blocked) });

      const keyword = String(event.keyword || '').trim().slice(0, 140);
      if (keyword) {
        const literal = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const reg = db.RegExp({ regexp: literal, options: 'i' });
        conditions.push(_.or([{ title: reg }, { content: reg }, { tags: reg }]));
      }

      const res = await db.collection('posts')
        .where(conditions.length === 1 ? visible : _.and(conditions))
        .orderBy('createdAt', 'desc')
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .get();

      const list = res.data.filter((p) => canReadPost(p, OPENID));

      const ids = list.map((p) => p._id);
      let likedIds = [];
      if (ids.length) {
        const likes = await db
          .collection('likes')
          .where({ openid: OPENID, postId: _.in(ids) })
          .get();
        likedIds = likes.data.map((l) => l.postId);
      }

      const fresh = await fillLatestAuthors(list, 'author');

      return ok(
        fresh.map((p) => {
          const mine = !!(p.author && p.author.openid === OPENID);
          return Object.assign({}, sanitizePostForViewer(p, OPENID), {
            liked: likedIds.indexOf(p._id) >= 0,
            mine: mine
          });
        })
      );
    },

    /** 我发布的帖子（按时间倒序） */
    async listMyPosts() {
      const { OPENID } = cloud.getWXContext();
      if (!OPENID) return ok([]);
      const res = await db
        .collection('posts')
        .where({ 'author.openid': OPENID })
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();
      const fresh = await fillLatestAuthors(res.data, 'author');
      const ids = fresh.map((p) => p._id);
      let likedIds = [];
      if (ids.length) {
        const likes = await db
          .collection('likes')
          .where({ openid: OPENID, postId: _.in(ids) })
          .get();
        likedIds = likes.data.map((l) => l.postId);
      }
      return ok(
        fresh.map((p) =>
          Object.assign({}, p, { liked: likedIds.indexOf(p._id) >= 0, mine: true })
        )
      );
    },

    /** 删除自己的帖子，连带清掉它的评论与点赞 */
    async deletePost(event) {
      const { OPENID } = cloud.getWXContext();
      const id = event && event.id;
      if (!id) return fail('缺少帖子 id');

      let post = null;
      try {
        const doc = await db.collection('posts').doc(id).get();
        post = doc.data;
      } catch (e) {
        return fail('帖子不存在');
      }
      if (!post.author || post.author.openid !== OPENID) {
        return fail('只能删除自己发布的帖子');
      }

      await db.collection('posts').doc(id).remove();
      await db.collection('comments').where({ postId: id }).remove();
      await db.collection('likes').where({ postId: id }).remove();
      try {
        await db.collection('messages').where({ postId: id }).remove();
      } catch (e) {}
      try {
        const uRes = await db.collection('users').where({ openid: OPENID }).limit(1).get();
        if (uRes.data.length) {
          const u = uRes.data[0];
          const nextPosts = Math.max(0, (u.postCount || 0) - 1);
          const nextLikes = Math.max(0, (u.likeCount || 0) - (post.likeCount || 0));
          await db.collection('users').doc(u._id).update({
            data: { postCount: nextPosts, likeCount: nextLikes, level: levelOf(nextPosts, nextLikes) }
          });
        }
      } catch (e) {}

      return ok({ id: id, deleted: true });
    },

    async getPost(event) {
      const { OPENID } = cloud.getWXContext();
      const post = await findDocument('posts', event.id);
      if (!canReadPost(post, OPENID)) return postUnavailable();

      const me = await ensureUser(OPENID);
      const blocked = (me.blacklist || []).map((x) => x.openid);
      if (post.author && blocked.indexOf(post.author.openid) >= 0) {
        return postUnavailable();
      }

      const liked = await db
        .collection('likes')
        .where({ openid: OPENID, postId: event.id })
        .count();

      const fresh = await fillLatestAuthors([post], 'author');
      const mine = !!(OPENID && post.author && post.author.openid === OPENID);
      return ok(Object.assign({}, sanitizePostForViewer(fresh[0] || post, OPENID), {
        liked: liked.total > 0,
        mine: mine
      }));
    },

    async createPost(event) {
      const { OPENID } = cloud.getWXContext();
      const title = String(event.title || '').trim();
      const content = String(event.content || '').trim();
      if (!title || !content) return fail('标题和正文不能为空');

      // 1. 内容安全检测（敏感词 + 微信 msgSecCheck）
      const safety = await checkTextSafety(cloud, OPENID, `${title}\n${content}`, 3);
      if (!safety.ok) return fail(safety.message, 400);

      // 2. 发布频控与防重复刷屏（默认 60 秒内最多 3 篇）
      const rate = await checkRateLimit(db, 'posts', OPENID, {
        maxCount: config.postRateLimit,
        label: '发帖',
        duplicateKey: `${title}\n${content}`
      });
      if (!rate.ok) return fail(rate.message, rate.code || 429);

      const user = await ensureUser(OPENID);

      const post = {
        title: title.slice(0, 40),
        content: content.slice(0, 800),
        tags: event.tags || [],
        images: event.images || [],
        author: {
          openid: OPENID,
          nickName: event.anonymous ? '匿名同学' : user.nickName,
          avatarUrl: event.anonymous ? '' : user.avatarUrl,
          level: user.level,
          verified: !event.anonymous && !!user.verified
        },
        anonymous: !!event.anonymous,
        isPrivate: !!event.isPrivate,
        commentsClosed: !!event.commentsClosed,
        likeCount: 0,
        commentCount: 0,
        createdAt: Date.now()
      };

      const add = await db.collection('posts').add({ data: post });

      await db
        .collection('users')
        .doc(user._id)
        .update({
          data: {
            postCount: _.inc(1),
            level: levelOf((user.postCount || 0) + 1, user.likeCount || 0)
          }
        });

      return ok(Object.assign({ _id: add._id }, post));
    },

    /** 点赞 / 取消点赞，用 likes 集合保证一人一赞 */
    async toggleLike(event) {
      const { OPENID } = cloud.getWXContext();
      const postId = event.id;
      const post = await findDocument('posts', postId);
      if (!canReadPost(post, OPENID)) return postUnavailable();

      const exist = await db
        .collection('likes')
        .where({ openid: OPENID, postId: postId })
        .limit(1)
        .get();

      if (exist.data.length) {
        await db.collection('likes').doc(exist.data[0]._id).remove();
        await db.collection('posts').doc(postId).update({ data: { likeCount: _.inc(-1) } });
        await bumpAuthorLike(post.author && post.author.openid, -1);
        if (post && post.author && post.author.openid !== OPENID) {
          await db
            .collection('messages')
            .where({
              type: 'like',
              toOpenid: post.author.openid,
              postId: postId,
              'from.openid': OPENID
            })
            .remove();
        }
        const after = await db.collection('posts').doc(postId).get();
        return ok({ liked: false, likeCount: Math.max(0, after.data.likeCount || 0) });
      }

      await db.collection('likes').add({ data: { openid: OPENID, postId: postId, createdAt: Date.now() } });
      await db.collection('posts').doc(postId).update({ data: { likeCount: _.inc(1) } });
      await bumpAuthorLike(post.author && post.author.openid, 1);

      if (post && post.author) {
        await pushMessage({
          type: 'like',
          target: 'post',
          targetId: postId,
          fromOpenid: OPENID,
          toOpenid: post.author.openid,
          postId: postId,
          postTitle: post.title || ''
        });
      }

      const after = await db.collection('posts').doc(postId).get();
      return ok({ liked: true, likeCount: after.data.likeCount || 0 });
    },

    /** 只为当前用户可见的帖子图片生成临时链接。 */
    async signImages(event) {
      const { OPENID } = cloud.getWXContext();
      const ids = Array.isArray(event.ids)
        ? event.ids.slice(0, 50).filter((id) => typeof id === 'string' && id.startsWith('cloud://'))
        : [];
      if (!ids.length) return ok([]);

      const posts = await db.collection('posts')
        .where({ 'images.url': _.in(ids) })
        .field({ images: true, isPrivate: true, author: true })
        .limit(100)
        .get();
      const allowed = new Set();
      posts.data.filter((post) => canReadPost(post, OPENID)).forEach((post) => {
        (post.images || []).forEach((image) => {
          if (image && image.url) allowed.add(image.url);
        });
      });
      const fileList = ids.filter((id) => allowed.has(id));
      if (!fileList.length) return ok([]);
      const res = await cloud.getTempFileURL({ fileList });
      return ok(
        (res.fileList || []).map((f) => ({
          fileID: f.fileID,
          tempFileURL: f.tempFileURL || '',
          status: f.status
        }))
      );
    }
  };
};
