/**
 * 站内消息通知接口
 */

module.exports = function createMessageHandlers(ctx) {
  const { cloud, db, _, ok, canReadPost, withTime } = ctx;

  async function listMessages() {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) return ok([]);
    const res = await db
      .collection('messages')
      .where({ toOpenid: OPENID })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    let messages = res.data;
    const postIds = Array.from(new Set(messages.map((m) => m.postId).filter(Boolean)));
    if (postIds.length) {
      const privatePosts = await db.collection('posts')
        .where({ _id: _.in(postIds), isPrivate: _.neq(false) })
        .field({ _id: true, isPrivate: true, author: true })
        .limit(postIds.length)
        .get();
      const hidden = new Set(privatePosts.data.filter((p) => !canReadPost(p, OPENID)).map((p) => p._id));
      messages = messages.filter((m) => !hidden.has(m.postId));
    }

    // 旧的窗口评价点赞通知只保存了评价 ID，读取时补齐窗口 ID。
    const legacy = messages.filter((m) =>
      m.type === 'like' && m.target === 'comment' && !m.postId && !m.windowId && m.targetId
    );
    if (legacy.length) {
      try {
        const ids = Array.from(new Set(legacy.map((m) => m.targetId)));
        const comments = await db.collection('comments')
          .where({ _id: _.in(ids), 'author.openid': OPENID })
          .field({ _id: true, windowId: true })
          .limit(ids.length)
          .get();
        const windowIds = new Map(comments.data.map((c) => [c._id, c.windowId]));
        legacy.forEach((m) => {
          const windowId = windowIds.get(m.targetId);
          if (windowId) m.windowId = windowId;
        });
      } catch (err) {
        console.warn('[api] 读取旧通知的窗口失败：', err && err.message);
      }
    }
    return ok(withTime(messages));
  }

  return {
    listMessages,

    async markMessagesRead() {
      const { OPENID } = cloud.getWXContext();
      await db
        .collection('messages')
        .where({ toOpenid: OPENID, read: false })
        .update({ data: { read: true } });
      return listMessages();
    },

    /** 逐条已读：只动一条，并把剩余未读数回给前端 */
    async markMessageRead(event) {
      const { OPENID } = cloud.getWXContext();
      const id = event && event.id;
      if (!id) throw new Error('缺少消息 id');

      await db
        .collection('messages')
        .where({ _id: id, toOpenid: OPENID })
        .update({ data: { read: true } });

      const cnt = await db
        .collection('messages')
        .where({ toOpenid: OPENID, read: false })
        .count();

      return ok({ id: id, unread: cnt.total });
    }
  };
};
