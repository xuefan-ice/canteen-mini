/**
 * 通用工具函数
 * 这里放的都是「和业务无关、到处都要用」的小工具
 */

/** 相对时间：刚刚 / 12分钟前 / 3小时前 / 2天前 / 10月8日 */
function formatTime(ts) {
  if (!ts) return '';
  const diff = Date.now() - Number(ts);
  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  if (diff < 0) return '刚刚';
  if (diff < MIN) return '刚刚';
  if (diff < HOUR) return Math.floor(diff / MIN) + '分钟前';
  if (diff < DAY) return Math.floor(diff / HOUR) + '小时前';
  if (diff < 7 * DAY) return Math.floor(diff / DAY) + '天前';

  const d = new Date(Number(ts));
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

/** 给列表批量补一个 timeText 字段，WXML 里不能调用 JS 方法，只能提前算好 */
function withTimeText(list) {
  return (list || []).map(function (item) {
    return Object.assign({}, item, { timeText: formatTime(item.createdAt) });
  });
}

/**
 * 等级：发帖 +3 分，获赞 +1 分
 *
 * 门槛改成递增（2026-11 调整）：原来每 20 分升一级、Lv6 封顶，
 * 发 34 条帖或获 100 个赞就到顶，太容易，等级没有区分度。
 * 现在 10 级，前两级温和（7 条帖升 Lv2），越往上越陡：
 *   Lv2 20 / Lv3 50 / Lv4 90 / Lv5 140 / Lv6 200
 *   Lv7 280 / Lv8 380 / Lv9 500 / Lv10 650
 * 满分 650 分 ≈ 217 条帖或 650 个赞，够一个学期用。
 */
const POST_POINTS = 3;
const LIKE_POINTS = 1;
const LEVEL_STEPS = [0, 20, 50, 90, 140, 200, 280, 380, 500, 650];

function levelInfo(postCount, likeCount) {
  const score = (postCount || 0) * POST_POINTS + (likeCount || 0) * LIKE_POINTS;
  const MAX = LEVEL_STEPS.length;

  let level = 1;
  for (let i = 0; i < MAX; i++) {
    if (score >= LEVEL_STEPS[i]) level = i + 1;
  }

  const isMax = level >= MAX;
  const base = LEVEL_STEPS[level - 1];
  const next = isMax ? 0 : LEVEL_STEPS[level];
  const span = isMax ? 1 : next - base;
  const rest = isMax ? 0 : score - base;

  return {
    level: level,
    score: score,
    progress: isMax ? 100 : Math.round((rest / span) * 100),
    remain: isMax ? 0 : next - score,
    next: next,
    isMax: isMax,
    maxLevel: MAX
  };
}

/** 根据昵称生成一个稳定的头像底色，省得每个人都去传头像图 */
const AVATAR_COLORS = ['#2E9E90', '#E8823C', '#5B8DEF', '#B56CD6', '#E2615F', '#4FA36B', '#C99A2E'];
function avatarColor(seed) {
  const s = String(seed || 'U');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/** 取昵称首字，做纯文字头像 */
function avatarText(nickName) {
  const s = String(nickName || '同').trim();
  return s.slice(0, 1);
}

/** 本地唯一 id */
function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** 数组按字段排序（简单版） */
function sortBy(list, key, desc) {
  const arr = (list || []).slice();
  arr.sort(function (a, b) {
    const va = a[key] || 0;
    const vb = b[key] || 0;
    return desc ? vb - va : va - vb;
  });
  return arr;
}

/** 数字友好显示：1234 -> 1.2k */
function shortNum(n) {
  const v = Number(n) || 0;
  if (v < 1000) return String(v);
  return (v / 1000).toFixed(1) + 'k';
}

/**
 * 给帖子补上 WXML 里要用的派生字段。
 * WXML 不能调用 JS 方法，所以头像色、时间文案、缩写数字都要提前算好。
 */
function decoratePost(p) {
  const a = p.author || {};
  const name = p.anonymous ? '匿名同学' : (a.nickName || '同学');
  return Object.assign({}, p, {
    displayName: name,
    authorInitial: avatarText(name),
    authorColor: p.anonymous ? '#B7C1C6' : avatarColor(a.openid || name),
    timeText: formatTime(p.createdAt),
    likeText: shortNum(p.likeCount),
    commentText: shortNum(p.commentCount)
  });
}

/** 批量处理帖子列表 */
function decoratePosts(list) {
  return (list || []).map(decoratePost);
}

module.exports = {
  decoratePost: decoratePost,
  decoratePosts: decoratePosts,
  formatTime: formatTime,
  withTimeText: withTimeText,
  levelInfo: levelInfo,
  POST_POINTS: POST_POINTS,
  LIKE_POINTS: LIKE_POINTS,
  LEVEL_STEPS: LEVEL_STEPS,
  avatarColor: avatarColor,
  avatarText: avatarText,
  uid: uid,
  sortBy: sortBy,
  shortNum: shortNum
};
