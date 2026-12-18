/**
 * 校食坛记 · 静态代码、WXML 绑定、窗口资源与 2MB 主包体积审计脚本
 * 运行方式：在当前目录执行 `node static_audit.js`
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// 自动定位同级项目根目录下的 canteen-mini（支持通过命令行参数覆盖路径）
const root = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, '..');

if (!fs.existsSync(path.join(root, 'app.json'))) {
  console.error('未找到小程序项目根目录（缺少 app.json）：', root);
  process.exit(1);
}

const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
const projCfg = JSON.parse(fs.readFileSync(path.join(root, 'project.config.json'), 'utf8'));
const ignoredFiles = new Set(
  ((projCfg.packOptions && projCfg.packOptions.ignore) || []).map((x) =>
    x.value.replace(/\//g, path.sep)
  )
);

console.log('被测小程序目录:', root);
console.log('\n=== 1. 主包体积红线检查（按 project.config.json packOptions.ignore 过滤） ===');
let totalBytes = 0;
let imagesBytes = 0;
const biggestFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['cloudfunctions', '.git', 'node_modules', '.gitignore'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full);
    if (ignoredFiles.has(rel)) continue;
    if (entry.isDirectory()) walk(full);
    else {
      const sz = fs.statSync(full).size;
      totalBytes += sz;
      if (full.includes(path.sep + 'images' + path.sep)) imagesBytes += sz;
      biggestFiles.push({ file: rel, sz });
    }
  }
}
walk(root);
biggestFiles.sort((a, b) => b.sz - a.sz);
console.log(
  '主包总大小:',
  (totalBytes / 1024 / 1024).toFixed(2),
  'MB (其中图片:',
  (imagesBytes / 1024 / 1024).toFixed(2),
  'MB)'
);
console.log(
  '是否超过微信 2MB 主包上限:',
  totalBytes > 2 * 1024 * 1024 ? '是（超限！）' : '否（安全通过）'
);
console.log('体积 Top 5 文件:');
biggestFiles.slice(0, 5).forEach((x) => console.log('  ', x.file, (x.sz / 1024).toFixed(1) + 'KB'));

console.log('\n=== 2. 全量 JS 语法检查 (node --check) ===');
const jsFiles = [];
function findJs(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findJs(full);
    else if (entry.name.endsWith('.js')) jsFiles.push(full);
  }
}
findJs(root);
const syntaxErrors = [];
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', f]);
  } catch (e) {
    syntaxErrors.push(path.relative(root, f) + ': ' + e.message);
  }
}
console.log('共检查 JS 文件:', jsFiles.length, '个 | 语法错误:', syntaxErrors.length);

console.log('\n=== 3. 页面路由、TabBar 与 WXML 事件绑定核查 ===');
const missingFiles = [];
const missingHandlers = [];
const navIssues = [];
const pageSet = new Set(appJson.pages.map((p) => '/' + p));

for (const tab of appJson.tabBar.list) {
  if (!pageSet.has('/' + tab.pagePath)) navIssues.push('INVALID TAB: ' + tab.pagePath);
  for (const k of ['iconPath', 'selectedIconPath']) {
    if (!fs.existsSync(path.join(root, tab[k]))) missingFiles.push(tab[k]);
  }
}

for (const p of appJson.pages) {
  const base = path.join(root, p);
  for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
    if (!fs.existsSync(base + ext)) missingFiles.push(p + ext);
  }
  const wxml = fs.readFileSync(base + '.wxml', 'utf8');
  const js = fs.readFileSync(base + '.js', 'utf8');
  const evtRe =
    /\b(?:bind|catch|mut-bind):?(?:tap|input|confirm|change|error|load|scroll|scrolltolower|submit|reset|focus|blur|longpress)=["']([a-zA-Z0-9_]+)["']/g;
  let m;
  const handlers = new Set();
  while ((m = evtRe.exec(wxml))) handlers.add(m[1]);
  for (const h of handlers) {
    const fnRe = new RegExp(
      '(?:^|[\\s,{])' + h + '\\s*(?:\\(|:\\s*function|:\\s*async\\s+function)',
      'm'
    );
    if (!fnRe.test(js)) missingHandlers.push(p + ': ' + h);
  }
  const navRe = /url\s*:\s*['"`](\/pages\/[^'"`?]+)/g;
  while ((m = navRe.exec(js))) {
    if (!pageSet.has(m[1])) navIssues.push(p + ' -> ' + m[1]);
  }
}
console.log('已注册页面数:', appJson.pages.length);
console.log('缺失文件:', missingFiles.length, '| 缺失事件函数:', missingHandlers.length, '| 无效跳转路径:', navIssues.length);

console.log('\n=== 4. 52 个食堂窗口与 104 张实拍图片一致性校验 ===');
const mock = require(path.join(root, 'utils/mock.js'));
const missingImgs = [];
const dupIds = [];
const seenIds = new Set();
const emptyMenu = [];
const catSet = new Set(mock.CATEGORIES);
const badCategories = [];

for (const w of mock.WINDOWS) {
  if (seenIds.has(w._id)) dupIds.push(w._id);
  seenIds.add(w._id);
  if (!catSet.has(w.category)) badCategories.push(w._id + ':' + w.category);
  for (const k of ['cover', 'photo']) {
    if (!w[k] || !fs.existsSync(path.join(root, w[k].replace(/^\//, '')))) {
      missingImgs.push(w._id + '.' + k);
    }
  }
  if (!w.menu || !w.menu.length) emptyMenu.push(w._id);
}
const seedTxt = fs.readFileSync(path.join(root, 'cloudfunctions/seedWindows/index.js'), 'utf8');
const matchArr = seedTxt.match(/const WINDOWS = (\[[\s\S]*?\n\]);/);
const seedWindows = matchArr ? new Function('return ' + matchArr[1])() : [];

console.log('本地 mock 窗口数:', mock.WINDOWS.length, '| 云端 seedWindows 窗口数:', seedWindows.length);
console.log('重复 ID:', dupIds.length, '| 非法分类:', badCategories.length, '| 缺失图片:', missingImgs.length, '| 空菜单:', emptyMenu.length);

const failed =
  totalBytes > 2 * 1024 * 1024 ||
  syntaxErrors.length ||
  missingFiles.length ||
  missingHandlers.length ||
  navIssues.length ||
  dupIds.length ||
  badCategories.length ||
  missingImgs.length ||
  mock.WINDOWS.length !== seedWindows.length;

console.log('\n静态审计结论:', failed ? '❌ 存在待整改项' : '✅ 全部静态检查通过');
if (failed) process.exit(1);

