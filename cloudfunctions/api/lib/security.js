/**
 * 内容安全校验与发布频控模块
 *
 * 1. checkTextSafety: 本地敏感词过滤 + 微信云调用 msgSecCheck（可用时自动启用）
 * 2. checkRateLimit: 基于数据库最近写入记录的滑动窗口频控，兼容多实例无状态云函数
 */

const SENSITIVE_WORDS = [
  '傻逼',
  '操你妈',
  '死全家',
  '妈卖批',
  '草泥马',
  '办假证',
  '代写论文',
  '枪手代考',
  '网络博彩',
  '裸聊'
];

const DEFAULT_WINDOW_MS = 60 * 1000;

function parsePositiveInt(val, fallback) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function normalizeForCheck(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s\u200b-\u200d\ufeff.,!?;:'"`~@#$%^&*()_\-+=<>[\]{}|\\/，。！？；：、“”‘’（）【】《》]/g, '');
}

function findSensitiveWord(text) {
  const normalized = normalizeForCheck(text);
  if (!normalized) return '';
  for (const word of SENSITIVE_WORDS) {
    if (normalized.includes(word)) return word;
  }
  return '';
}

/**
 * 文本内容安全校验（先本地违禁词，再调微信 openapi.security.msgSecCheck）
 * @param {object} cloud wx-server-sdk 实例
 * @param {string} openid 用户 openid
 * @param {string} text 待校验文本
 * @param {number} scene 微信场景值：2 评论 / 3 论坛
 */
async function checkTextSafety(cloud, openid, text, scene = 3) {
  const raw = String(text || '').trim();
  if (!raw) return { ok: true };

  const hit = findSensitiveWord(raw);
  if (hit) {
    return { ok: false, message: '内容包含不适宜词汇，请修改后再发布' };
  }

  const secApi = cloud && cloud.openapi && cloud.openapi.security;
  if (!secApi || typeof secApi.msgSecCheck !== 'function') {
    return { ok: true };
  }

  try {
    const res = await secApi.msgSecCheck({
      openid: openid || '',
      scene,
      version: 2,
      content: raw.slice(0, 2500)
    });
    const suggest = res && res.result && res.result.suggest;
    if (suggest === 'risky' || (res && res.errCode === 87014)) {
      return { ok: false, message: '内容未通过安全检测，请修改后再发布' };
    }
    return { ok: true };
  } catch (err) {
    if (err && (err.errCode === 87014 || err.code === 87014)) {
      return { ok: false, message: '内容未通过安全检测，请修改后再发布' };
    }
    // 微信接口配置未开通或网络抖动时不阻断正常业务，仅记录日志
    console.warn('[security] msgSecCheck 跳过：', (err && err.message) || err);
    return { ok: true };
  }
}

/**
 * 滑动窗口发布频控 + 短时重复内容防刷
 * @param {object} db 云数据库实例
 * @param {string} collection 集合名（posts / comments）
 * @param {string} openid 用户 openid
 * @param {object} opts { maxCount, windowMs, label, duplicateKey }
 */
async function checkRateLimit(db, collection, openid, opts = {}) {
  if (!openid) return { ok: true };
  const maxCount = parsePositiveInt(opts.maxCount, 3);
  const windowMs = parsePositiveInt(opts.windowMs, DEFAULT_WINDOW_MS);
  const label = opts.label || '操作';
  const duplicateKey = typeof opts.duplicateKey === 'string' ? opts.duplicateKey.trim() : '';

  try {
    const res = await db
      .collection(collection)
      .where({ 'author.openid': openid })
      .orderBy('createdAt', 'desc')
      .limit(maxCount)
      .get();
    const cutoff = Date.now() - windowMs;
    const recentItems = (res.data || []).filter((item) => (item.createdAt || 0) >= cutoff);
    if (duplicateKey) {
      const hasDup = recentItems.some((item) => {
        const key = collection === 'posts'
          ? `${String(item.title || '').trim()}\n${String(item.content || '').trim()}`
          : String(item.content || '').trim();
        return key === duplicateKey;
      });
      if (hasDup) {
        return {
          ok: false,
          code: 400,
          message: '请勿重复发送相同内容'
        };
      }
    }
    if (recentItems.length >= maxCount) {
      return {
        ok: false,
        code: 429,
        message: `${label}过于频繁，请稍后再试`
      };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[security] 频控查询异常，已放行：', (err && err.message) || err);
    return { ok: true };
  }
}

module.exports = {
  SENSITIVE_WORDS,
  findSensitiveWord,
  checkTextSafety,
  checkRateLimit,
  parsePositiveInt
};
