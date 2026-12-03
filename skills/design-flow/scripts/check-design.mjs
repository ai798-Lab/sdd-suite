#!/usr/bin/env node
// 查设计文件夹够不够交(pack),查正式代码有没有照着用(code)。只看文件,不联网。
// 用法: node check-design.mjs pack <design 目录>
//       node check-design.mjs code <源码目录或文件> <tokens.css 路径>
// 退出码: 0 通过(可有提醒); 1 不通过; 2 用法错
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, basename, extname, relative } from 'node:path';

const [mode, target, tokensArg] = process.argv.slice(2);
const usage = () => { console.error('用法: check-design.mjs pack <design 目录> | code <源码目录> <tokens.css>'); process.exit(2); };
if (!['pack', 'code'].includes(mode) || !target || (mode === 'code' && !tokensArg)) usage();

const fails = [], warns = [];
const read = (p) => readFileSync(p, 'utf8');
const walk = (d, out = []) => {
  if (statSync(d).isFile()) return out.concat(d);
  for (const n of readdirSync(d)) {
    if (/^(node_modules|dist|build|out|coverage|\.git|\.next|\.nuxt|\.astro|\.svelte-kit|\.vercel|__tests__|__snapshots__)$/.test(n)) continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
};
const tokenNames = (css) => [...new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))];
const COLOR_LIT = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[\d.]/gi;
const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/url\([^)]*\)/gi, (m) => m.replace(/[^\n]/g, ' '));
// 只从会影响样子的地方找颜色:<style>、style="…"、填色属性;svg 图形本身不算
const htmlStyles = (s) => {
  const clean = s.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/<svg[\s\S]*?<\/svg>/gi, (m) => m.replace(/[^\n]/g, ' ')).replace(/data:[^"')\s]+/g, (m) => ' '.repeat(m.length));
  const keep = clean.replace(/[^\n]/g, ' ').split('');
  const mark = (re) => { for (const m of clean.matchAll(re)) for (let i = 0; i < m[0].length; i++) keep[m.index + i] = clean[m.index + i]; };
  mark(/<style[^>]*>[\s\S]*?<\/style>/gi); mark(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi); mark(/\s(?:bgcolor|color)\s*=\s*("[^"]*"|'[^']*')/gi);
  return keep.join('');
};
const hits = (src, re) => { const out = []; src.split('\n').forEach((l, i) => { for (const m of l.matchAll(re)) out.push([i + 1, m[0]]); }); return out; };

if (mode === 'pack') {
  const d = target;
  if (!existsSync(d) || !statSync(d).isDirectory()) { console.error(`找不到设计文件夹: ${d}`); process.exit(1); }
  const pdir = join(d, 'pages');
  const pages = existsSync(pdir) ? readdirSync(pdir).filter((f) => /\.html?$/.test(f)) : [];
  if (!pages.length) fails.push('pages/ 里没有页面');
  if (pages.length && !pages.includes('index.html')) fails.push('pages/ 里没有首页 index.html');
  const drafts = pages.filter((f) => /^_/.test(f));
  if (drafts.length) fails.push(`还有没删的草稿: ${drafts.join('、')}`);
  const real = pages.filter((f) => !/^_/.test(f));

  const tp = join(d, 'tokens.css');
  let names = [];
  if (!existsSync(tp)) fails.push('缺 tokens.css');
  else {
    names = tokenNames(read(tp));
    if (names.length < 8) fails.push(`tokens.css 只有 ${names.length} 个变量,颜色、字号、间距、圆角都要有`);
    [['颜色', /color|bg|ink|text|surface|accent|brand|paper|line|fg/i], ['字号', /text-|font-size|size-|fs-|step/i], ['间距', /space|gap|sp-/i]]
      .forEach(([n, re]) => { if (!names.some((x) => re.test(x))) warns.push(`tokens.css 好像没有「${n}」变量`); });
  }

  let used = new Set();
  for (const f of real) {
    const src = read(join(pdir, f));
    if (names.length && !/tokens\.css/.test(src)) fails.push(`${f} 没有引用 tokens.css`);
    for (const m of src.matchAll(/var\(\s*(--[\w-]+)/g)) used.add(m[1]);
    const lit = hits(stripCss(htmlStyles(src)), COLOR_LIT);
    if (lit.length) fails.push(`${f} 写死了 ${lit.length} 处颜色,例:第 ${lit[0][0]} 行 ${lit[0][1]}`);
    const text = src.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
    const ph = text.match(/lorem ipsum|这里放[图文一]|占位|placeholder text|标题文字|your text here|TODO|TBD|待补|xxx+/i);
    if (ph) fails.push(`${f} 有占位文字:${ph[0]}`);
    for (const m of src.matchAll(/(?:src|href|poster)\s*=\s*["']([^"'#?]+)[^"']*["']/gi)) {
      const u = m[1].trim();
      if (!u || /^(https?:|data:|mailto:|tel:|javascript:|\/\/)/i.test(u) || u.startsWith('/')) continue;
      if (/\.(png|jpe?g|webp|avif|gif|svg|css|js|woff2?|ttf|otf|mp4|webm)$/i.test(u) && !existsSync(resolve(pdir, u))) fails.push(`${f} 引用的文件不存在:${u}`);
    }
    if (!/<meta[^>]+viewport/i.test(src)) fails.push(`${f} 没有 viewport,手机上会缩成一团`);
    const stem = f.replace(/\.html?$/, '');
    for (const w of [390, 1440]) if (!existsSync(join(d, 'shots', `${stem}-${w}.png`))) fails.push(`缺截图 shots/${stem}-${w}.png`);
  }
  if (names.length && real.length) {
    const unused = names.filter((n) => !used.has(n) && !new RegExp(`var\\(\\s*${n}\\b`).test(read(tp)));
    if (used.size === 0) fails.push('tokens.css 的变量一个都没用上');
    else if (unused.length > names.length * 0.4) warns.push(`tokens.css 有 ${unused.length}/${names.length} 个变量没用上`);
    const undef = [...used].filter((n) => !names.includes(n) && !real.some((f) => new RegExp(`${n}\\s*:`).test(read(join(pdir, f)))));
    if (undef.length) fails.push(`页面用了没定义的变量:${undef.slice(0, 5).join('、')}`);
  }

  const st = existsSync(join(d, 'states.md')) ? read(join(d, 'states.md')) : '';
  const need = [['loading', '加载'], ['error', '出错'], ['empty', '空']];
  const spec = ['spec.md', '../spec.md'].map((x) => join(d, x)).find(existsSync);
  if (spec && /(付费墙|paywall|订阅|收费|Stripe|Paddle)/i.test(read(spec))) need.push(['paywall', '付费']);
  for (const [k, n] of need) if (!real.some((f) => new RegExp(`--${k}\\b`).test(f)) && !new RegExp(`(${n}|${k}).{0,12}(不适用|不会出现|没有这个状态)`).test(st)) fails.push(`没画「${n}」状态(*--${k}.html),也没在 states.md 写理由`);

  const dm = join(d, 'DESIGN.md');
  if (!existsSync(dm)) fails.push('缺 DESIGN.md');
  else {
    const t = read(dm);
    [['颜色', /颜色|color/i], ['字体', /字体|typograph|font/i], ['间距', /间距|spacing/i], ['组件', /组件|按钮|component|button/i], ['不能做', /不能做|不许|不要|don'?t/i]].forEach(([n, re]) => { if (!re.test(t)) fails.push(`DESIGN.md 没写「${n}」`); });
    if (t.length < 600) fails.push(`DESIGN.md 只有 ${t.length} 个字,没画到的地方照不了`);
    const miss = [...new Set([...t.matchAll(/(?<![\w-])(--[a-z][\w-]+)/g)].map((m) => m[1]))].filter((n) => names.length && !names.includes(n) && !/-$/.test(n));
    if (miss.length) fails.push(`DESIGN.md 提到了 tokens.css 里没有的变量:${miss.slice(0, 5).join('、')}`);
  }
  const bf = join(d, 'brief.md');
  if (!existsSync(bf)) fails.push('缺 brief.md(5 个答案和定稿日期)');
  else if (!/首页定稿\s*[:：]\s*20\d{2}/.test(read(bf))) fails.push('brief.md 没写「首页定稿:日期」,用户还没点头');
  if (!existsSync(join(d, 'assets'))) fails.push('缺 assets/(没有图也要有,里面放 README.md 说明)');
  else {
    const as = walk(join(d, 'assets')).filter((f) => /\.(png|jpe?g|webp|avif|svg|woff2?|ttf|otf|mp4)$/i.test(f));
    if (as.length && !existsSync(join(d, 'assets', 'README.md'))) fails.push('assets/ 有文件却没有 README.md 写来源和授权');
  }
} else {
  if (!existsSync(target)) { console.error(`找不到: ${target}`); process.exit(1); }
  if (!existsSync(tokensArg)) { console.error(`找不到 tokens: ${tokensArg}`); process.exit(1); }
  const tokAbs = resolve(tokensArg);
  const names = tokenNames(read(tokensArg));
  const TW = /\b(?:bg|text|border|from|to|via|ring|fill|stroke|shadow|outline|decoration|accent|caret|divide|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
  const HEX_JS = /#(?:[0-9a-f]{8}|[0-9a-f]{6})\b|\b(?:rgba?|hsla?|oklch)\(\s*[\d.]/gi;
  let files = 0, uses = 0; const used = new Set(); const bad = [];
  for (const f of walk(target)) {
    const ext = extname(f).toLowerCase();
    if (!['.css', '.scss', '.sass', '.less', '.tsx', '.jsx', '.ts', '.js', '.mjs', '.vue', '.svelte', '.astro', '.html'].includes(ext)) continue;
    if (/\.(test|spec|stories|config)\.[a-z]+$/.test(f) || /\.min\./.test(f)) continue;
    const raw = read(f);
    if (resolve(f) === tokAbs || (basename(f) === basename(tokensArg) && raw === read(tokensArg))) continue;
    files++;
    for (const m of raw.matchAll(/var\(\s*(--[\w-]+)/g)) if (names.includes(m[1])) { used.add(m[1]); uses++; }
    const okLine = raw.split('\n').map((l) => /design-ok\s*[:：]\s*\S/.test(l));
    const push = (list) => list.forEach(([ln, v]) => { if (!okLine[ln - 1]) bad.push(`${relative(process.cwd(), f)}:${ln} ${v}`); });
    if (['.css', '.scss', '.sass', '.less'].includes(ext)) push(hits(stripCss(raw), COLOR_LIT));
    else {
      const noSvg = raw.replace(/<svg[\s\S]*?<\/svg>/gi, (m) => m.replace(/[^\n]/g, ' ')).replace(/data:[^"'`)\s]+/g, (m) => ' '.repeat(m.length)).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
      const styleOnly = ['.html', '.vue', '.svelte', '.astro'].includes(ext) ? hits(stripCss(htmlStyles(raw)), COLOR_LIT) : [];
      push(styleOnly);
      if (!['.html'].includes(ext)) { const seen = new Set(styleOnly.map(String)); push(hits(noSvg, HEX_JS).filter((x) => !seen.has(String(x)))); }
      push(hits(noSvg, TW));
    }
  }
  if (!files) fails.push('没找到可查的源码文件');
  if (bad.length) { fails.push(`写死了 ${bad.length} 处颜色(改成 var(--…),确实要写死的在行尾加 design-ok: 理由):`); bad.slice(0, 12).forEach((b) => fails.push(`   ${b}`)); if (bad.length > 12) fails.push(`   …还有 ${bad.length - 12} 处`); }
  if (!used.size) fails.push('tokens.css 的变量一个都没用上:只引入文件不算');
  else if (used.size < Math.min(6, names.length)) fails.push(`只用了 ${used.size} 个变量(共 ${names.length} 个),页面基本没照设计做`);
  console.log(`查了 ${files} 个文件,用到 ${used.size}/${names.length} 个变量,共 ${uses} 次。`);
}
warns.forEach((w) => console.log(`⚠️  ${w}`));
if (fails.length) { fails.forEach((f) => console.error(f.startsWith('   ') ? f : `❌ ${f}`)); process.exit(1); }
console.log(mode === 'pack' ? '✅ 设计文件夹齐了。好不好看还得人来看。' : '✅ 颜色都来自 tokens.css。长得像不像还得看截图。');
