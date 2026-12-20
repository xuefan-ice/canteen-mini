/**
 * 校食坛记 · 内容安全与发布频控专项测试
 * 验证：
 *   1. 本地敏感词过滤（含空白/标点混淆拦截）
 *   2. 微信 openapi.security.msgSecCheck 风险拦截与异常降级
 *   3. 发帖 / 评论滑动窗口频控（触发 429 拦截）
 */

const assert = require('assert');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..');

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

function createSecurityMockCloud(msgSecImpl) {
  const cols = { users: [], posts: [], comments: [], likes: [], messages: [], windows: [] };
  let seq = 1;
  let currentOpenid = 'openid_sec_user';

  const getPath = (obj, key) => key.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
  const match = (doc, cond) =>
    Object.entries(cond || {}).every(([k, expected]) => getPath(doc, k) === expected);

  const makeCollection = (name) => {
    if (!cols[name]) cols[name] = [];
    const build = (cond = {}, opts = {}) => ({
      where(c) { return build(c, opts); },
      orderBy(field, dir) { return build(cond, { ...opts, order: [field, dir] }); },
      limit(n) { return build(cond, { ...opts, limit: n }); },
      async get() {
        let rows = cols[name].filter((d) => match(d, cond));
        if (opts.order) {
          const [f, dir] = opts.order;
          rows = rows.slice().sort((a, b) => (dir === 'desc' ? (b[f] || 0) - (a[f] || 0) : (a[f] || 0) - (b[f] || 0)));
        }
        if (opts.limit) rows = rows.slice(0, opts.limit);
        return { data: rows.map((r) => JSON.parse(JSON.stringify(r))) };
      },
      async add({ data }) {
        const id = data._id || `${name}_${seq++}`;
        cols[name].push(JSON.parse(JSON.stringify(Object.assign({ _id: id }, data))));
        return { _id: id };
      },
      doc(id) {
        return {
          async get() {
            const hit = cols[name].find((d) => d._id === id);
            if (!hit) throw new Error('not found');
            return { data: JSON.parse(JSON.stringify(hit)) };
          },
          async update({ data }) {
            const hit = cols[name].find((d) => d._id === id);
            if (hit) {
              for (const [k, v] of Object.entries(data || {})) {
                if (v && v.$inc !== undefined) hit[k] = (hit[k] || 0) + v.$inc;
                else hit[k] = v;
              }
            }
            return { stats: { updated: hit ? 1 : 0 } };
          }
        };
      }
    });
    return build();
  };

  const db = {
    command: {
      inc: (n) => ({ $inc: n }),
      in: (vals) => ({ $in: vals })
    },
    collection: (name) => makeCollection(name)
  };

  return {
    cols,
    setOpenid(id) { currentOpenid = id; },
    sdk: {
      DYNAMIC_CURRENT_ENV: 'mock-env',
      init() {},
      database: () => db,
      getWXContext: () => ({ OPENID: currentOpenid }),
      openapi: {
        security: {
          msgSecCheck: msgSecImpl
        }
      }
    }
  };
}

function loadApiWithEnv(mockSdk, envOverrides) {
  const apiPath = path.join(ROOT, 'cloudfunctions/api/index.js');
  const prevEnv = {};
  for (const [k, v] of Object.entries(envOverrides || {})) {
    prevEnv[k] = process.env[k];
    process.env[k] = String(v);
  }
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'wx-server-sdk') return mockSdk;
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve(apiPath)];
    return require(apiPath).main;
  } finally {
    Module._load = origLoad;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function main() {
  console.log('\n========== Suite C: 内容安全与发布频控专项测试（7 项） ==========');

  await test('S-MOD1', '本地违禁词过滤拦截发帖与评论（含空格/标点混淆）', async () => {
    const mock = createSecurityMockCloud(async () => ({ result: { suggest: 'pass' } }));
    const apiMain = loadApiWithEnv(mock.sdk, { POST_RATE_LIMIT: 5, COMMENT_RATE_LIMIT: 15 });

    const r1 = await apiMain({ action: 'createPost', title: '正常标题', content: '这窗口真是 傻.逼 啊' });
    assert.strictEqual(r1.code, 400);

    const okPost = await apiMain({ action: 'createPost', title: '一食堂推荐', content: '今天的糖醋排骨很不错' });
    assert.strictEqual(okPost.code, 0);

    const r2 = await apiMain({ action: 'addComment', postId: okPost.data._id, content: '找人代 写 论 文联系我' });
    assert.strictEqual(r2.code, 400);
  });

  await test('S-MOD2', '微信 msgSecCheck 返回 risky 或 87014 时拦截发布', async () => {
    const mockRisky = createSecurityMockCloud(async () => ({ result: { suggest: 'risky' } }));
    const apiRisky = loadApiWithEnv(mockRisky.sdk, { POST_RATE_LIMIT: 5 });
    const r1 = await apiRisky({ action: 'createPost', title: '普通标题', content: '普通正文触发云端风控' });
    assert.strictEqual(r1.code, 400);

    const mock87014 = createSecurityMockCloud(async () => {
      const err = new Error('risky content');
      err.errCode = 87014;
      throw err;
    });
    const api87014 = loadApiWithEnv(mock87014.sdk, { POST_RATE_LIMIT: 5 });
    const r2 = await api87014({ action: 'createPost', title: '普通标题', content: '触发 87014 错误码' });
    assert.strictEqual(r2.code, 400);
  });

  await test('S-MOD3', '微信 msgSecCheck 异常降级不阻断正常内容发布', async () => {
    const mockErr = createSecurityMockCloud(async () => {
      throw new Error('openapi permission not configured');
    });
    const apiMain = loadApiWithEnv(mockErr.sdk, { POST_RATE_LIMIT: 5 });
    const res = await apiMain({ action: 'createPost', title: '正常发帖', content: '二食堂牛肉面味道很好' });
    assert.strictEqual(res.code, 0);
  });

  await test('S-RATE1', '发帖滑动窗口频控：超出阈值返回 429', async () => {
    const mock = createSecurityMockCloud(async () => ({ result: { suggest: 'pass' } }));
    const apiMain = loadApiWithEnv(mock.sdk, { POST_RATE_LIMIT: 2 });

    assert.strictEqual((await apiMain({ action: 'createPost', title: '帖1', content: '内容1' })).code, 0);
    assert.strictEqual((await apiMain({ action: 'createPost', title: '帖2', content: '内容2' })).code, 0);
    const blocked = await apiMain({ action: 'createPost', title: '帖3', content: '内容3' });
    assert.strictEqual(blocked.code, 429);
  });

  await test('S-RATE2', '评论滑动窗口频控：超出阈值返回 429', async () => {
    const mock = createSecurityMockCloud(async () => ({ result: { suggest: 'pass' } }));
    const apiMain = loadApiWithEnv(mock.sdk, { POST_RATE_LIMIT: 5, COMMENT_RATE_LIMIT: 2 });

    const p = await apiMain({ action: 'createPost', title: '讨论帖', content: '大家今天吃什么' });
    assert.strictEqual(p.code, 0);

    assert.strictEqual((await apiMain({ action: 'addComment', postId: p.data._id, content: '评论1' })).code, 0);
    assert.strictEqual((await apiMain({ action: 'addComment', postId: p.data._id, content: '评论2' })).code, 0);
    const blocked = await apiMain({ action: 'addComment', postId: p.data._id, content: '评论3' });
    assert.strictEqual(blocked.code, 429);
  });

  await test('S-DUP1', '60 秒内重复发送相同帖子或评论被拦截（400）', async () => {
    const mock = createSecurityMockCloud(async () => ({ result: { suggest: 'pass' } }));
    const apiMain = loadApiWithEnv(mock.sdk, { POST_RATE_LIMIT: 5, COMMENT_RATE_LIMIT: 10 });

    const p1 = await apiMain({ action: 'createPost', title: '重复测试', content: '完全一样的正文' });
    assert.strictEqual(p1.code, 0);
    const pDup = await apiMain({ action: 'createPost', title: '重复测试', content: '完全一样的正文' });
    assert.strictEqual(pDup.code, 400);

    const c1 = await apiMain({ action: 'addComment', postId: p1.data._id, content: '重复评论测试' });
    assert.strictEqual(c1.code, 0);
    const cDup = await apiMain({ action: 'addComment', postId: p1.data._id, content: '重复评论测试' });
    assert.strictEqual(cDup.code, 400);
  });

  await test('S-API1', '前端 api.js 透传云端 400/429 业务拦截且不降级本地模式', async () => {
    const storage = new Map();
    global.wx = {
      getStorageSync: (k) => (storage.has(k) ? JSON.parse(JSON.stringify(storage.get(k))) : ''),
      setStorageSync: (k, v) => storage.set(k, JSON.parse(JSON.stringify(v))),
      removeStorageSync: (k) => storage.delete(k),
      cloud: {
        async callFunction({ data }) {
          if (data.action === 'ping') return { result: { code: 0, data: { pong: true } } };
          if (data.action === 'listPosts') return { result: { code: 0, data: [{ _id: 'p1', title: 't', content: 'c', createdAt: Date.now() }] } };
          if (data.action === 'listMessages' || data.action === 'listBlacklist') return { result: { code: 0, data: [] } };
          if (data.action === 'login') return { result: { code: 0, data: { openid: 'u1', user: { nickName: '测试' } } } };
          if (data.action === 'createPost') return { result: { code: 429, message: '发帖过于频繁，请稍后再试' } };
          if (data.action === 'addComment') return { result: { code: 400, message: '内容包含不适宜词汇，请修改后再发布' } };
          return { result: { code: 0, data: null } };
        }
      }
    };
    global.getApp = () => ({ globalData: { forceLocal: false, dataMode: 'unknown', unread: 0 } });

    const apiFile = path.join(ROOT, 'utils/api.js');
    delete require.cache[require.resolve(apiFile)];
    const api = require(apiFile);
    assert.strictEqual(await api.boot(), 'cloud');

    let postErr = null;
    try {
      await api.createPost({ title: '测试标题', content: '测试正文内容' });
    } catch (e) {
      postErr = e;
    }
    assert(postErr && postErr.code === 429 && /频繁/.test(postErr.message));
    assert.strictEqual(api.getMode(), 'cloud');

    let cmtErr = null;
    try {
      await api.addComment({ postId: 'p1', content: '办假证' });
    } catch (e) {
      cmtErr = e;
    }
    assert(cmtErr && cmtErr.code === 400 && /不适宜/.test(cmtErr.message));
    assert.strictEqual(api.getMode(), 'cloud');
  });

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log('\n==================== 安全与频控测试汇总 ====================');
  console.log(`总用例: ${results.length} | 通过: ${results.length - failed.length} | 失败: ${failed.length}`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
