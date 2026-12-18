/**
 * 校食坛记 · 第 2 层（单元测试）与第 3 层（集成测试）自动化回归测试套件
 * 运行方式：在当前目录执行 `node acceptance_test.js`
 *
 * 测试架构：
 *   - Suite A（第 2 层 · 单元测试，12 项）：Mock 微信本地 Storage，测试 utils/util.js、
 *     utils/store.js 及 utils/api.js 本地分支的边界值、等价类与数据一致性；
 *   - Suite B（第 3 层 · 集成测试，11 项）：Hook wx-server-sdk 构建内存云数据库与
 *     多角色会话（管理员 A / 学生 B / 路人 C），测试 cloudfunctions/api/index.js 的
 *     权限隔离、私密帖保护、匿名脱敏、事务幂等与双端通知闭环。
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..');

if (!fs.existsSync(path.join(ROOT, 'app.json'))) {
  console.error('未找到小程序项目根目录（缺少 app.json）：', ROOT);
  process.exit(1);
}

const results = [];
async function test(id, name, fn) {
  try {
    await fn();
    results.push({ id, name, status: 'PASS' });
    console.log(`  [PASS] ${id} ${name}`);
  } catch (err) {
    results.push({ id, name, status: 'FAIL', error: err.message });
    console.log(`  [FAIL] ${id} ${name} -> ${err.message}`);
  }
}

/* =========================================================================
 * SUITE A: 第 2 层 · 单元测试（本地模式 utils/api.js + store.js + util.js）
 * ======================================================================= */
async function runLocalSuite() {
  console.log('\n========== Suite A: 第 2 层单元测试（本地模块与数据层，13 项） ==========');
  const storage = new Map();
  global.wx = {
    getStorageSync: (k) => (storage.has(k) ? JSON.parse(JSON.stringify(storage.get(k))) : ''),
    setStorageSync: (k, v) => storage.set(k, JSON.parse(JSON.stringify(v))),
    removeStorageSync: (k) => storage.delete(k),
    cloud: null
  };
  global.getApp = () => ({ globalData: { forceLocal: true, dataMode: 'local', unread: 0 } });

  const store = require(path.join(ROOT, 'utils/store.js'));
  const api = require(path.join(ROOT, 'utils/api.js'));
  const util = require(path.join(ROOT, 'utils/util.js'));

  store.ensureSeed();

  await test('L-A01', '启动降级为本地模式并加载首批帖子（8/12）', async () => {
    const mode = await api.boot();
    assert.strictEqual(mode, 'local');
    const res = await api.listPosts({ page: 1, pageSize: 8 });
    assert.strictEqual(res.list.length, 8);
    assert.strictEqual(res.hasMore, true);
    assert.strictEqual(res.total, 12);
  });

  await test('L-A02', '分页上拉加载第二批 4 条且 hasMore=false', async () => {
    const res = await api.listPosts({ page: 2, pageSize: 8 });
    assert.strictEqual(res.list.length, 4);
    assert.strictEqual(res.hasMore, false);
  });

  await test('L-A03', '关键词搜索与标签筛选组合验证', async () => {
    const kw = await api.listPosts({ keyword: '麻辣', page: 1, pageSize: 20 });
    assert(kw.list.length > 0);
    assert(kw.list.every((p) => (p.title + p.content + (p.tags || []).join('')).includes('麻辣')));
    const tagRes = await api.listPosts({ tag: '二食堂', page: 1, pageSize: 20 });
    assert(tagRes.list.length > 0);
    assert(tagRes.list.every((p) => (p.tags || []).includes('二食堂')));
  });

  let createdPostId = '';
  let closedPostId = '';
  await test('L-A05', '发布普通帖与匿名关评帖，列表置顶且匿名不带认证标', async () => {
    const p1 = await api.createPost({
      title: '测试帖子标题一',
      content: '测试正文内容一二食堂都很好吃',
      tags: ['一食堂', '推荐'],
      images: []
    });
    createdPostId = p1._id;
    const p2 = await api.createPost({
      title: '匿名吐槽窗口排队',
      content: '中午十二点排队太长了希望多开窗口',
      tags: ['二食堂'],
      anonymous: true,
      commentsClosed: true
    });
    closedPostId = p2._id;
    assert.strictEqual(p2.author.nickName, '匿名同学');
    assert.strictEqual(p2.author.verified, false);
    const top = await api.listPosts({ page: 1, pageSize: 5 });
    assert.strictEqual(top.list[0]._id, p2._id);
  });

  await test('L-B01', '帖子点赞与取消点赞状态转换及计数防负', async () => {
    const r1 = await api.toggleLike(createdPostId);
    assert.strictEqual(r1.liked, true);
    assert.strictEqual(r1.likeCount, 1);
    const r2 = await api.toggleLike(createdPostId);
    assert.strictEqual(r2.liked, false);
    assert.strictEqual(r2.likeCount, 0);
  });

  let myCommentId = '';
  await test('L-B02', '评论发表、评论点赞/取消、删评并同步帖子评论数', async () => {
    const c = await api.addComment({ postId: createdPostId, content: '我也觉得好吃', replyTo: '' });
    myCommentId = c._id;
    let p = await api.getPost(createdPostId);
    assert.strictEqual(p.commentCount, 1);

    const lr = await api.likeComment(myCommentId);
    assert.strictEqual(lr.liked, true);
    assert.strictEqual(lr.likeCount, 1);

    const lr2 = await api.likeComment(myCommentId);
    assert.strictEqual(lr2.liked, false);
    assert.strictEqual(lr2.likeCount, 0);

    await api.deleteComment(myCommentId);
    p = await api.getPost(createdPostId);
    assert.strictEqual(p.commentCount, 0);
  });

  await test('L-C01', '52 个食堂窗口按一食堂(23)/二食堂(29)与分类筛选', async () => {
    const c1 = await api.listWindows({ canteen: '一食堂', category: '全部' });
    const c2 = await api.listWindows({ canteen: '二食堂', category: '全部' });
    assert.strictEqual(c1.length, 23);
    assert.strictEqual(c2.length, 29);
    const noodles = await api.listWindows({ canteen: '一食堂', category: '面食' });
    assert(noodles.length > 0 && noodles.every((w) => w.category === '面食'));
  });

  await test('L-C02', '窗口 1–5 星边界校验（拦截 6 星）与窗口评价写入', async () => {
    const r = await api.rateWindow('w01', 5);
    assert.strictEqual(r.myRating, 5);
    let rejected = false;
    try { await api.rateWindow('w01', 6); } catch (e) { rejected = true; }
    assert.strictEqual(rejected, true);

    await api.addComment({ windowId: 'w01', content: '啤酒鸭挺下饭的' });
    const comments = await api.listComments({ windowId: 'w01' });
    assert(comments.some((c) => c.content === '啤酒鸭挺下饭的'));
  });

  await test('L-F01', '黑名单过滤列表与详情拦截，移出后立即恢复', async () => {
    const list = await api.listPosts({ page: 1, pageSize: 20 });
    const other = list.list.find((p) => p.author.openid !== 'u_me');
    assert(other, '应存在其他用户的种子帖子');
    await api.addBlacklist({ openid: other.author.openid, nickName: other.author.nickName });

    const after = await api.listPosts({ page: 1, pageSize: 20 });
    assert(!after.list.some((p) => p.author.openid === other.author.openid));

    let blockedErr = false;
    try { await api.getPost(other._id); } catch (e) { blockedErr = /不可见/.test(e.message); }
    assert.strictEqual(blockedErr, true);

    await api.removeBlacklist(other.author.openid);
    const restored = await api.getPost(other._id);
    assert.strictEqual(restored._id, other._id);
  });

  await test('L-E01', '举报提交、本地管理员认证、一次性码核销与删帖闭环', async () => {
    const rep = await api.submitReport({
      targetType: 'post',
      targetId: createdPostId,
      targetTitle: '测试帖子标题一',
      reason: '广告 / 垃圾信息',
      desc: '测试举报'
    });
    const myReps = await api.listMyReports();
    assert(myReps.some((r) => r._id === rep._id && r.status === 'pending'));

    await api.verifyAdmin('LOCAL2026');
    assert.strictEqual(api.isAdmin(), true);

    const inv = await api.createInviteCode();
    assert(/^\d{6}$/.test(inv.code));
    await api.verifyAdmin(inv.code);
    let reusedRejected = false;
    try { await api.verifyAdmin(inv.code); } catch (e) { reusedRejected = true; }
    assert.strictEqual(reusedRejected, true, '一次性邀请码不应允许二次使用');

    await api.updateReportStatus(rep._id, 'handled', true);
    const deletedPost = await api.getPost(createdPostId);
    assert.strictEqual(deletedPost, null, '管理员删帖后应查不到原帖');
  });

  await test('L-G01', '成长等级公式 (发帖×3 + 获赞×1) 边界值验证', async () => {
    const lv1 = util.levelInfo(0, 0);
    assert.strictEqual(lv1.level, 1);
    assert.strictEqual(lv1.remain, 20);
    const lv2 = util.levelInfo(5, 5); // 20 分刚好升 Lv2
    assert.strictEqual(lv2.level, 2);
    const lvMax = util.levelInfo(300, 100);
    assert.strictEqual(lvMax.isMax, true);
    assert.strictEqual(lvMax.level, 10);
  });

  await test('L-BUG1', '本地模式拦截对关闭评论帖子写入评论（防绕过验证）', async () => {
    let threw = false;
    try {
      await api.addComment({ postId: closedPostId, content: '绕过关闭评论写入' });
    } catch (e) {
      threw = true;
    }
    assert.strictEqual(threw, true, 'localAddComment 应拦截 commentsClosed=true 的帖子');
  });

  await test('L-BUG16', '离线缓存真实云端帖子，离线发帖入队并在联网恢复后自动补发上云', async () => {
    let online = true;
    const uploadedPosts = [];
    const cloudPosts = [
      {
        _id: 'cloud_p_1',
        title: '线上真实帖子一食堂香锅',
        content: '刚在一食堂吃的麻辣香锅味道很赞',
        tags: ['一食堂'],
        images: [],
        author: { openid: 'u_other', nickName: '线上同学', level: 2, verified: true },
        likeCount: 5,
        commentCount: 1,
        createdAt: Date.now() - 10000
      }
    ];

    global.getApp = () => ({ globalData: { forceLocal: false, dataMode: 'unknown', unread: 0, postsDirty: false } });
    global.wx.showToast = () => {};
    global.wx.cloud = {
      callFunction: async ({ data }) => {
        if (!online) throw new Error('network error: airplane mode');
        if (data.action === 'ping') return { result: { code: 0, data: { pong: true } } };
        if (data.action === 'listPosts') return { result: { code: 0, data: uploadedPosts.concat(cloudPosts) } };
        if (data.action === 'listMessages') return { result: { code: 0, data: [] } };
        if (data.action === 'listBlacklist') return { result: { code: 0, data: [] } };
        if (data.action === 'login') {
          return { result: { code: 0, data: { openid: 'u_me', user: { nickName: '测试员', level: 2, verified: true, role: 'student' } } } };
        }
        if (data.action === 'createPost') {
          const saved = Object.assign({ _id: 'cloud_synced_' + (uploadedPosts.length + 1), createdAt: Date.now(), author: { openid: 'u_me', nickName: '测试员', level: 2, verified: true } }, data);
          uploadedPosts.unshift(saved);
          return { result: { code: 0, data: saved } };
        }
        return { result: { code: 0, data: null } };
      }
    };

    // 1. 联网拉取真帖并写入本地快照
    const m1 = await api.retryCloud();
    assert.strictEqual(m1, 'cloud');
    const onlineFeed = await api.listPosts({ page: 1, pageSize: 20 });
    assert.strictEqual(onlineFeed.list[0]._id, 'cloud_p_1');
    assert.strictEqual(api.hasCloudCache(), true);

    // 2. 切飞行模式断网：应看到缓存的真实帖子，而非演示种子数据
    online = false;
    await api.listPosts({ page: 1, pageSize: 20 }); // 触发降级
    assert.strictEqual(api.getMode(), 'local');
    const offlineFeed = await api.listPosts({ page: 1, pageSize: 20 });
    assert(offlineFeed.list.some((p) => p._id === 'cloud_p_1'), '断网后应展示缓存的线上真帖');

    // 3. 离线发帖进入待同步队列
    const draft = await api.createPost({
      title: '飞行模式离线发的测评帖',
      content: '等有网的时候自动帮我同步到云端',
      tags: ['二食堂'],
      images: []
    });
    assert.strictEqual(draft.pendingSync, true);
    assert.strictEqual(api.getPendingCount(), 1);
    const offlineAfterPost = await api.listPosts({ page: 1, pageSize: 20 });
    assert.strictEqual(offlineAfterPost.list[0].title, '飞行模式离线发的测评帖');

    // 4. 关闭飞行模式恢复联网：自动补发待同步帖子并清空队列
    online = true;
    const m2 = await api.retryCloud();
    assert.strictEqual(m2, 'cloud');
    assert.strictEqual(api.getPendingCount(), 0, '恢复联网后待同步队列应自动清空');
    assert.strictEqual(uploadedPosts.length, 1, '离线帖子应自动补发到云端');
    assert.strictEqual(uploadedPosts[0].title, '飞行模式离线发的测评帖');
  });
}

/* =========================================================================
 * SUITE B: 第 3 层 · 集成测试（Mock 云数据库 + 多角色业务与安全越权，11 项）
 * ======================================================================= */
function createMockCloud() {
  const cols = {
    users: [],
    posts: [],
    comments: [],
    likes: [],
    windows: [{ _id: 'w01', canteen: '一食堂', category: '风味档口', name: '江西小炒', rating: 4.7, avgPrice: 13, commentCount: 0 }],
    messages: [],
    reports: [],
    admins: [],
    invite_codes: []
  };
  let seq = 1;
  let currentOpenid = 'openid_admin_A';

  const cmd = {
    in: (vals) => ({ $op: 'in', vals }),
    nin: (vals) => ({ $op: 'nin', vals }),
    neq: (val) => ({ $op: 'neq', val }),
    all: (vals) => ({ $op: 'all', vals }),
    or: (arr) => ({ $op: 'or', arr }),
    and: (arr) => ({ $op: 'and', arr }),
    inc: (n) => ({ $op: 'inc', n }),
    push: (v) => ({ $op: 'push', v }),
    pull: (v) => ({ $op: 'pull', v }),
    set: (v) => ({ $op: 'set', v })
  };

  function getPath(obj, key) {
    return key.split('.').reduce((acc, part) => {
      if (acc == null) return undefined;
      if (Array.isArray(acc)) return acc.map((item) => (item ? item[part] : undefined));
      return acc[part];
    }, obj);
  }

  function matchCondition(doc, cond) {
    if (!cond || Object.keys(cond).length === 0) return true;
    if (cond.$op === 'or') return cond.arr.some((c) => matchCondition(doc, c));
    if (cond.$op === 'and') return cond.arr.every((c) => matchCondition(doc, c));
    return Object.entries(cond).every(([k, expected]) => {
      const actual = getPath(doc, k);
      if (expected && typeof expected === 'object' && expected.$regex !== undefined) {
        const re = new RegExp(expected.$regex, expected.$options || '');
        if (Array.isArray(actual)) return actual.some((v) => re.test(String(v || '')));
        return re.test(String(actual || ''));
      }
      if (expected && typeof expected === 'object' && expected.$op) {
        const { $op, vals, val } = expected;
        if ($op === 'in') {
          if (Array.isArray(actual)) return actual.some((v) => vals.includes(v));
          return vals.includes(actual);
        }
        if ($op === 'nin') return !vals.includes(actual);
        if ($op === 'neq') return actual !== val;
        if ($op === 'all') return Array.isArray(actual) && vals.every((v) => actual.includes(v));
      }
      if (Array.isArray(actual)) return actual.includes(expected);
      return actual === expected;
    });
  }

  function applyUpdate(doc, data) {
    for (const [k, v] of Object.entries(data || {})) {
      if (v && typeof v === 'object' && v.$op) {
        if (v.$op === 'inc') doc[k] = (doc[k] || 0) + v.n;
        else if (v.$op === 'push') doc[k] = (doc[k] || []).concat(Array.isArray(v.v) ? v.v : [v.v]);
        else if (v.$op === 'pull') doc[k] = (doc[k] || []).filter((x) => x !== v.v);
        else if (v.$op === 'set') doc[k] = JSON.parse(JSON.stringify(v.v));
      } else {
        doc[k] = JSON.parse(JSON.stringify(v));
      }
    }
  }

  function makeCollection(name) {
    if (!cols[name]) cols[name] = [];
    const buildQuery = (cond = {}, opts = {}) => ({
      where(c) { return buildQuery(c, opts); },
      orderBy(field, dir) { return buildQuery(cond, { ...opts, order: [field, dir] }); },
      skip(n) { return buildQuery(cond, { ...opts, skip: n }); },
      limit(n) { return buildQuery(cond, { ...opts, limit: n }); },
      field(f) { return buildQuery(cond, { ...opts, field: f }); },
      async get() {
        let rows = cols[name].filter((d) => matchCondition(d, cond));
        if (opts.order) {
          const [f, dir] = opts.order;
          rows = rows.slice().sort((a, b) => (dir === 'desc' ? (b[f] || 0) - (a[f] || 0) : (a[f] || 0) - (b[f] || 0)));
        }
        if (opts.skip) rows = rows.slice(opts.skip);
        if (opts.limit) rows = rows.slice(0, opts.limit);
        return { data: rows.map((r) => JSON.parse(JSON.stringify(r))) };
      },
      async count() {
        const rows = cols[name].filter((d) => matchCondition(d, cond));
        return { total: rows.length };
      },
      async update({ data }) {
        let updated = 0;
        for (const d of cols[name]) {
          if (matchCondition(d, cond)) { applyUpdate(d, data); updated++; }
        }
        return { stats: { updated } };
      },
      async remove() {
        const before = cols[name].length;
        cols[name] = cols[name].filter((d) => !matchCondition(d, cond));
        return { stats: { removed: before - cols[name].length } };
      }
    });

    return {
      ...buildQuery(),
      async add({ data }) {
        const _id = data._id || `${name}_${seq++}`;
        if (cols[name].some((d) => d._id === _id)) {
          throw new Error('duplicate key error: ' + _id);
        }
        const doc = Object.assign({ _id }, JSON.parse(JSON.stringify(data)));
        cols[name].push(doc);
        return { _id };
      },
      doc(id) {
        return {
          async get() {
            const hit = cols[name].find((d) => d._id === id);
            if (!hit) throw new Error('document not found: ' + name + '/' + id);
            return { data: JSON.parse(JSON.stringify(hit)) };
          },
          async update({ data }) {
            const hit = cols[name].find((d) => d._id === id);
            if (!hit) throw new Error('document not found: ' + name + '/' + id);
            applyUpdate(hit, data);
            return { stats: { updated: 1 } };
          },
          async remove() {
            const idx = cols[name].findIndex((d) => d._id === id);
            if (idx >= 0) cols[name].splice(idx, 1);
            return { stats: { removed: idx >= 0 ? 1 : 0 } };
          }
        };
      }
    };
  }

  const db = {
    command: cmd,
    RegExp: ({ regexp, options }) => ({ $regex: regexp, $options: options }),
    collection: makeCollection,
    createCollection: async (name) => { if (!cols[name]) cols[name] = []; },
    runTransaction: async (fn) => fn({ collection: makeCollection })
  };

  return {
    cols,
    setOpenid(id) { currentOpenid = id; },
    sdk: {
      DYNAMIC_CURRENT_ENV: 'mock-env',
      init() {},
      database: () => db,
      getWXContext: () => ({ OPENID: currentOpenid }),
      getTempFileURL: async ({ fileList }) => ({
        fileList: fileList.map((f) => ({ fileID: f, tempFileURL: 'https://temp/' + encodeURIComponent(f), status: 0 }))
      })
    }
  };
}

async function runCloudSuite() {
  console.log('\n========== Suite B: 第 3 层集成测试（云函数多用户与安全越权，14 项） ==========');
  const mockCloud = createMockCloud();

  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'wx-server-sdk') return mockCloud.sdk;
    return origLoad.apply(this, arguments);
  };
  const adminCode = 'test-only-admin-invitation';
  const bootstrapOpenid = 'openid_admin_A';
  const apiPath = path.join(ROOT, 'cloudfunctions/api/index.js');
  const previousCode = process.env.ADMIN_INVITE_CODE;
  const previousBootstrapOpenid = process.env.BOOTSTRAP_OPENID;
  const previousSeedOperator = process.env.SEED_OPERATOR_OPENID;
  let main, unconfiguredMain, legacyList;
  const seedFunctions = [];
  try {
    delete process.env.ADMIN_INVITE_CODE;
    delete process.env.BOOTSTRAP_OPENID;
    delete process.env.SEED_OPERATOR_OPENID;
    unconfiguredMain = require(apiPath).main;
    delete require.cache[require.resolve(apiPath)];
    process.env.ADMIN_INVITE_CODE = adminCode;
    process.env.BOOTSTRAP_OPENID = bootstrapOpenid;
    main = require(apiPath).main;
    legacyList = require(path.join(ROOT, 'cloudfunctions/getPostList/index.js')).main;
    for (const name of ['seedPosts', 'seedWindows', 'seedWindowComments']) {
      seedFunctions.push(require(path.join(ROOT, 'cloudfunctions', name, 'index.js')).main);
    }

    await test('C-SEED', '初始化函数默认拒绝执行，指定后也拒绝其他账号', async () => {
      mockCloud.setOpenid('openid_student_B');
      for (const seed of seedFunctions) assert.notStrictEqual((await seed({})).code, 0);
      process.env.SEED_OPERATOR_OPENID = bootstrapOpenid;
      for (const seed of seedFunctions) assert.notStrictEqual((await seed({})).code, 0);
    });
  } finally {
    Module._load = origLoad;
    for (const [key, value] of [
      ['ADMIN_INVITE_CODE', previousCode],
      ['BOOTSTRAP_OPENID', previousBootstrapOpenid],
      ['SEED_OPERATOR_OPENID', previousSeedOperator]
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  const callAs = (openid, action, data = {}) => {
    mockCloud.setOpenid(openid);
    return main(Object.assign({ action }, data));
  };

  const A = 'openid_admin_A';
  const B = 'openid_student_B';
  const C = 'openid_user_C';

  await test('C-AUTH1', '首位管理员必须配置；指定账号可以初始化，其他用户被拒', async () => {
    mockCloud.setOpenid(A);
    const unconfigured = await unconfiguredMain({ action: 'verifyAdmin', code: adminCode });
    assert.notStrictEqual(unconfigured.code, 0);
    const wrongAccount = await callAs(B, 'verifyAdmin', { code: adminCode });
    assert.notStrictEqual(wrongAccount.code, 0);
    const rA = await callAs(A, 'verifyAdmin', { code: adminCode });
    assert.strictEqual(rA.code, 0);
    assert.strictEqual(rA.data.role, 'admin');

    const rB = await callAs(B, 'verifyAdmin', { code: adminCode });
    assert.notStrictEqual(rB.code, 0);
  });

  await test('C-AUTH2', '普通学生越权调用 listAllReports/createInviteCode/listAdmins 均被拒', async () => {
    for (const act of ['listAllReports', 'createInviteCode', 'listAdmins']) {
      const r = await callAs(B, act);
      assert.notStrictEqual(r.code, 0, `${act} 应拒绝非管理员`);
    }
  });

  await test('C-SEC-RECALC', '普通学生越权调用 recalcLevels 被管理员鉴权拦截', async () => {
    const r = await callAs(B, 'recalcLevels');
    assert.notStrictEqual(r.code, 0);
  });

  let privPostId = '';
  let pubPostId = '';
  let anonPostId = '';
  let closedPostId = '';
  await test('C-PRIV1', '私密帖全链路隔离：B 看不到、不能赞/评/举报/签名私密图', async () => {
    const r = await callAs(A, 'createPost', {
      title: '我的私密饮食记录',
      content: '仅自己可见的内容',
      isPrivate: true,
      images: [{ url: 'cloud://bucket/private-1.jpg' }]
    });
    assert.strictEqual(r.code, 0);
    privPostId = r.data._id;

    const listB = await callAs(B, 'listPosts', { page: 1, pageSize: 20 });
    assert(!listB.data.some((p) => p._id === privPostId));
    assert.strictEqual((await callAs(B, 'getPost', { id: privPostId })).code, 403);
    assert.strictEqual((await callAs(B, 'toggleLike', { id: privPostId })).code, 403);
    assert.strictEqual((await callAs(B, 'addComment', { postId: privPostId, content: '尝试评论' })).code, 403);
    assert.strictEqual((await callAs(B, 'createReport', { targetType: 'post', targetId: privPostId, reason: '广告' })).code, 403);
    assert.strictEqual((await callAs(B, 'signImages', { ids: ['cloud://bucket/private-1.jpg'] })).data.length, 0);
    assert.strictEqual((await callAs(A, 'signImages', { ids: ['cloud://bucket/private-1.jpg'] })).data.length, 1);
  });

  await test('C-MSG1', '跨用户点赞/取消赞撤回通知/评论通知与一键已读闭环', async () => {
    const p = await callAs(A, 'createPost', { title: '一食堂江西小炒真香', content: '啤酒鸭强烈推荐！', tags: ['一食堂'] });
    pubPostId = p.data._id;

    await callAs(B, 'toggleLike', { id: pubPostId });
    let msgsA = await callAs(A, 'listMessages');
    assert(msgsA.data.some((m) => m.type === 'like' && m.postId === pubPostId));

    await callAs(B, 'toggleLike', { id: pubPostId });
    msgsA = await callAs(A, 'listMessages');
    assert(!msgsA.data.some((m) => m.type === 'like' && m.postId === pubPostId));

    const c = await callAs(B, 'addComment', { postId: pubPostId, content: '明天就去吃' });
    assert.strictEqual(c.code, 0);
    msgsA = await callAs(A, 'listMessages');
    assert(msgsA.data.some((m) => m.type === 'comment' && m.read === false));

    await callAs(A, 'markMessagesRead');
    msgsA = await callAs(A, 'listMessages');
    assert(msgsA.data.every((m) => m.read === true));
  });

  await test('C-WIN1', '窗口评价数据库事务幂等防重复 + 多人评分均值更新', async () => {
    const subId = 'review_idem_001';
    const r1 = await callAs(B, 'addComment', { windowId: 'w01', content: '很下饭', submissionId: subId });
    assert.strictEqual(r1.code, 0);
    assert.strictEqual(r1.data.windowCommentCount, 1);

    const r2 = await callAs(B, 'addComment', { windowId: 'w01', content: '很下饭', submissionId: subId });
    assert.strictEqual(r2.code, 0);
    assert.strictEqual(r2.data._id, r1.data._id);
    assert.strictEqual(r2.data.windowCommentCount, 1);

    await callAs(B, 'rateWindow', { id: 'w01', score: 4 });
    const rateC = await callAs(C, 'rateWindow', { id: 'w01', score: 5 });
    assert.strictEqual(rateC.data.ratingCount, 2);
    assert.strictEqual(rateC.data.ratingSum, 9);

    const rateB2 = await callAs(B, 'rateWindow', { id: 'w01', score: 5 });
    assert.strictEqual(rateB2.data.ratingCount, 2);
    assert.strictEqual(rateB2.data.ratingSum, 10);
  });

  await test('C-REP1', '举报 → 管理员删违规帖 → 双端自动推送系统通知（举报人 + 作者）', async () => {
    const pC = await callAs(C, 'createPost', { title: '涉嫌广告帖子', content: '加微信领优惠券' });
    const rep = await callAs(B, 'createReport', {
      targetType: 'post',
      targetId: pC.data._id,
      targetTitle: pC.data.title,
      reason: '广告 / 垃圾信息'
    });
    const handled = await callAs(A, 'updateReportStatus', { id: rep.data._id, status: 'handled', removeContent: true });
    assert.strictEqual(handled.code, 0);
    assert.strictEqual(handled.data.removed, true);

    const msgsB = await callAs(B, 'listMessages');
    const msgsC = await callAs(C, 'listMessages');
    assert(msgsB.data.some((m) => m.type === 'system' && m.target === 'report'));
    assert(msgsC.data.some((m) => m.type === 'system' && m.target === 'moderation'));
  });

  await test('C-BUG-CLOSED', '云端 addComment 严格拦截 commentsClosed=true 的帖子', async () => {
    const p = await callAs(A, 'createPost', {
      title: '关闭评论的公告帖',
      content: '仅通知不开放评论',
      commentsClosed: true
    });
    closedPostId = p.data._id;
    const res = await callAs(B, 'addComment', { postId: closedPostId, content: '强行评论' });
    assert.notStrictEqual(res.code, 0);
  });

  await test('C-BUG-ANON', '匿名帖脱敏不泄露真实 openid，且支持按 postId 服务端拉黑', async () => {
    const p = await callAs(C, 'createPost', {
      title: '匿名反映食堂卫生问题',
      content: '今天打菜发现一根头发希望注意',
      anonymous: true
    });
    anonPostId = p.data._id;
    const detailB = await callAs(B, 'getPost', { id: anonPostId });
    assert.strictEqual(detailB.data.author.openid, '');
    assert.strictEqual(detailB.data.author.verified, false);

    const bl = await callAs(B, 'addBlacklist', { openid: '', postId: anonPostId, nickName: '匿名同学' });
    assert.strictEqual(bl.code, 0);
    const blockedDetail = await callAs(B, 'getPost', { id: anonPostId });
    assert.strictEqual(blockedDetail.code, 403);
    await callAs(B, 'removeBlacklist', { openid: C });
  });

  await test('C-LEGACY', '旧列表为非作者隐藏匿名帖身份，也不返回他人的私密帖', async () => {
    assert.ok(anonPostId);
    assert.ok(privPostId);
    mockCloud.setOpenid(B);
    const result = await legacyList();
    assert.strictEqual(result.code, 0);
    assert.ok(!result.data.some((post) => post._id === privPostId));
    const anonymous = result.data.find((post) => post._id === anonPostId);
    assert.ok(anonymous);
    assert.strictEqual(anonymous.author.openid, '');
    assert.strictEqual(anonymous.author.nickName, '匿名同学');
    assert.strictEqual(anonymous.author.avatarUrl, '');
    assert.strictEqual(anonymous.author.verified, false);
  });

  await test('C-BUG-REPCMT', '管理员删除被举报评论后同步扣减帖子 commentCount', async () => {
    const p = await callAs(C, 'createPost', { title: '测试评论计数帖子', content: '测试评论删除计数同步' });
    const c = await callAs(B, 'addComment', { postId: p.data._id, content: '违规评论内容' });
    const rep = await callAs(B, 'createReport', {
      targetType: 'comment',
      targetId: c.data._id,
      targetTitle: '违规评论内容',
      reason: '恶意辱骂 / 人身攻击'
    });
    await callAs(A, 'updateReportStatus', { id: rep.data._id, status: 'handled', removeContent: true });
    const afterPost = await callAs(C, 'getPost', { id: p.data._id });
    assert.strictEqual(afterPost.data.commentCount, 0);
  });

  await test('C-BUG-CANCELADMIN', '管理员取消认证后同步移出 admins 名单，login 返回 student', async () => {
    const inv = await callAs(A, 'createInviteCode');
    const vB = await callAs(B, 'verifyAdmin', { code: inv.data.code });
    assert.strictEqual(vB.code, 0);

    await callAs(B, 'updateProfile', { verified: false });
    const loginB = await callAs(B, 'login');
    assert.notStrictEqual(loginB.data.user.role, 'admin');
  });

  await test('C-BUG15', '同 openid 并发重复用户文档自动合并去重，不覆盖最新昵称与已认证标识', async () => {
    const D = 'openid_dup_D';
    // 模拟线上并发产生的 2 条重复文档：第 1 条已改名认证，第 2 条是旧默认脏文档
    mockCloud.cols.users.push(
      { _id: 'u_dup_1', openid: D, nickName: '莫里斯', avatarUrl: '', level: 2, verified: true, role: 'student', postCount: 3, likeCount: 2, blacklist: [], createdAt: 1000 },
      { _id: 'u_dup_2', openid: D, nickName: '用户249285', avatarUrl: '', level: 1, verified: false, role: 'student', postCount: 0, likeCount: 0, blacklist: [], createdAt: 1005 }
    );
    mockCloud.cols.posts.push({
      _id: 'p_dup_test',
      title: '测试并发重复用户昵称同步',
      content: '确认改名后不会被旧脏文档覆盖',
      tags: ['一食堂'],
      images: [],
      author: { openid: D, nickName: '用户249285', level: 1, verified: false },
      anonymous: false,
      isPrivate: false,
      commentsClosed: false,
      likeCount: 0,
      commentCount: 0,
      createdAt: Date.now()
    });
    mockCloud.cols.comments.push({
      _id: 'c_dup_test',
      postId: '',
      windowId: 'w01',
      content: '测试窗口评价昵称同步',
      author: { openid: D, nickName: '用户249285', level: 1, verified: false },
      likeCount: 0,
      createdAt: Date.now()
    });

    // 1. 即使还没调用 D 的 login，其他人拉列表和窗口评价也必须显示「莫里斯 / 已认证」
    const feed = await callAs(B, 'listPosts', { page: 1, pageSize: 20 });
    const hitPost = feed.data.find((p) => p._id === 'p_dup_test');
    assert(hitPost, '应查到测试帖子');
    assert.strictEqual(hitPost.author.nickName, '莫里斯');
    assert.strictEqual(hitPost.author.verified, true);

    const winCmts = await callAs(B, 'listComments', { windowId: 'w01' });
    const hitCmt = winCmts.data.find((c) => c._id === 'c_dup_test');
    assert(hitCmt, '应查到测试窗口评价');
    assert.strictEqual(hitCmt.author.nickName, '莫里斯');
    assert.strictEqual(hitCmt.author.verified, true);

    // 2. D 本人登录或改资料时，ensureUser 自动合并清理重复文档，仅保留 1 条
    const loginD = await callAs(D, 'login');
    assert.strictEqual(loginD.data.user.nickName, '莫里斯');
    assert.strictEqual(loginD.data.user.verified, true);
    const remaining = mockCloud.cols.users.filter((u) => u.openid === D);
    assert.strictEqual(remaining.length, 1, '同 openid 重复用户文档应被自动清理为 1 条');
  });
}

(async () => {
  console.log('被测小程序目录:', ROOT);
  await runLocalSuite();
  await runCloudSuite();

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log('\n==================== 测试汇总 ====================');
  console.log(`总用例: ${results.length} | 通过: ${passed} | 失败: ${failed} | 通过率: ${((passed / results.length) * 100).toFixed(1)}%`);
  if (failed) {
    console.log('\n失败详情:');
    results.filter((r) => r.status === 'FAIL').forEach((r) => console.log(` - ${r.id} ${r.name}: ${r.error}`));
    process.exit(1);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

