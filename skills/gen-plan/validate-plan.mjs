#!/usr/bin/env node
// gen-plan 自检:校验 tasks.md + plan.md 够不够格移交并行执行
// 用法: node validate-plan.mjs docs/sdd/<slug>/ [--legacy]
// 0.9 起多四件:⑦ 难点都有结论,未验证的排批次 0 ⑧ 有设计稿时界面任务要有截图对比 ⑨ 有 design/ 时搬 tokens.css 并跑 check-design ⑩ 有 [P] 时写并行档位,半自动要有任务卡。旧项目加 --legacy 跳过这四件。
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const legacy = args.includes('--legacy');
const dir = args.find((a) => !a.startsWith('--')) || '.';
const fail = [];
const ok = (cond, msg) => { if (!cond) fail.push(msg); };

let tasks = '', plan = '', spec = '';
try { tasks = readFileSync(join(dir, 'tasks.md'), 'utf8'); } catch { fail.push('找不到 tasks.md'); }
try { plan = readFileSync(join(dir, 'plan.md'), 'utf8'); } catch { fail.push('找不到 plan.md'); }
try { spec = readFileSync(join(dir, 'spec.md'), 'utf8'); } catch { /* spec 可选 */ }

const taskLines = tasks.split('\n').filter((l) => /^- \[/.test(l));
ok(taskLines.length > 0, 'tasks.md 里没有任何任务行(- [ ] ...)');

// 1. 无 placeholder
ok(!/\b(TBD|TODO|待定|待完善|待补|加适当)\b/i.test(tasks), 'tasks 里有 placeholder(TBD / TODO / 待定 / 加适当)');

// 文件路径正则:认 Next.js 动态路由段 [lang] / (marketing),否则 monorepo 真实路径会被切成 page.tsx 误判
const PATH = /[\w./\[\]()-]+\.\w+/;

// 2. 每条任务:文件路径(集成任务豁免) + AC 回指
for (const l of taskLines) {
  const isIntegration = /集成|冒烟|smoke/i.test(l);
  if (!isIntegration) ok(PATH.test(l), `任务缺文件路径: ${l.trim().slice(0, 44)}`);
  ok(/AC-?\w+/i.test(l), `任务缺 AC 回指: ${l.trim().slice(0, 44)}`);
}

// 3. 有集成 / 冒烟收尾
ok(/集成|冒烟|smoke/i.test(tasks), '缺集成 / 冒烟收尾任务(并行线合并后没人验端到端)');

// 4. plan 有批次 + 关键路径
ok(/批次|batch/i.test(plan), 'plan 缺批次划分');
ok(/关键路径|critical/i.test(plan), 'plan 缺关键路径标注');

// 5. 同批 [P] 的文件不重叠
const pFiles = {};
for (const l of taskLines) {
  if (/\[P\]/.test(l)) {
    // 跳过行首的 [ ] 复选框与 [P] 标记,取第一个真正的文件路径
    const m = l.replace(/^- \[[ x]\]\s*\S+\s*\[P\]/, '').match(new RegExp(`(${PATH.source})`));
    if (m) pFiles[m[1]] = (pFiles[m[1]] || 0) + 1;
  }
}
for (const [f, c] of Object.entries(pFiles)) ok(c <= 1, `多个 [P] 任务改同一文件 ${f},不能并行(去掉 [P] 或拆开)`);

// 6. spec 每条 AC 都被覆盖
if (spec) {
  const norm = (s) => s.toUpperCase().replace(/-/g, '');
  const acs = new Set([...spec.matchAll(/AC-?\d+/gi)].map((m) => norm(m[0])));
  const tNorm = norm(tasks);
  for (const ac of acs) ok(tNorm.includes(ac), `spec 的 ${ac} 没有对应 task`);
}

if (!legacy && plan) {
  // 7. 难点:有段、每行有结论;已验证的要有实验记录,未验证的必须排在批次 0
  const pl = plan.split('\n');
  const hi = pl.findIndex((l) => /^#{1,4}\s.*难点/.test(l));
  if (hi === -1) fail.push('plan 缺「## 难点」段(没有难点也要写一句为什么全是常规活)');
  else {
    const lv = pl[hi].match(/^#+/)[0].length; let he = pl.length;
    for (let j = hi + 1; j < pl.length; j++) { const m = pl[j].match(/^(#{1,6})\s/); if (m && m[1].length <= lv) { he = j; break; } }
    const body = pl.slice(hi + 1, he);
    const rows = body.filter((l) => /^\s*\|\s*H\d+/.test(l));
    if (!rows.length) ok(/常规活/.test(body.join('\n')), '「难点」段既没有 H1 这样的行,也没写为什么全是常规活');
    ok(rows.length <= 5, `难点有 ${rows.length} 个,最多 5 个:太多等于没排序`);
    for (const r of rows) {
      const id = r.match(/H\d+/)[0];
      const c = r.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
      const verdict = c[c.length - 1] || '';
      if (!/^(已验证|未验证|走保底)/.test(verdict)) fail.push(`${id} 没有结论(已验证 / 未验证 / 走保底)`);
      if (!c[3]) fail.push(`${id} 没写保底办法`);
      if (/^已验证/.test(verdict)) {
        const m = r.match(/spikes\/[\p{L}\p{N}_./-]+/u);
        const f = m && join(dir, m[0].replace(/\/?$/, '/'), 'README.md');
        if (!m || !existsSync(f)) fail.push(`${id} 标了已验证,但找不到实验记录 spikes/…/README.md`);
        else {
          const t = readFileSync(f, 'utf8');
          if (!/合格线/.test(t)) fail.push(`${id} 的实验记录没写合格线`);
          if (!/证据/.test(t)) fail.push(`${id} 的实验记录没有证据`);
        }
      }
      if (/^未验证/.test(verdict)) ok(/批次\s*0/.test(plan) && new RegExp(`批次\\s*0[\\s\\S]{0,1500}${id}\\b`).test(plan), `${id} 未验证,必须出现在批次 0`);
    }
  }
  // 8. 有设计稿:至少一条界面任务的判据里有截图对比
  const hasDesign = ['design.md', 'DESIGN.md', 'design'].some((f) => existsSync(join(dir, f)));
  const hasUI = /\.(css|scss|tsx|jsx|vue|svelte|html|swift)\b/i.test(tasks);
  if (hasDesign && hasUI) ok(/截图/.test(tasks), '有设计稿,但没有任何界面任务的判据写截图对比');
  // 9. 有 design/tokens.css:要搬进项目,也要查有没有写死颜色
  if (existsSync(join(dir, 'design', 'tokens.css')) && hasUI) {
    ok(/tokens\.css/.test(tasks), '有 design/tokens.css,但没有任务把它搬进项目');
    ok(/check-design/.test(tasks), '有 design/tokens.css,但没有界面任务的判据跑 check-design(查写死的颜色)');
  }
  // 10. 有 [P]:并行档位写明;半自动要有任务卡,六栏齐
  const pCount = taskLines.filter((l) => /\[P\]/.test(l)).length;
  if (pCount > 0) {
    const m = plan.match(/并行档位\s*[:：]\s*\**(全自动|半自动|一个个做)/);
    if (!m) fail.push('plan 没写「并行档位:全自动 / 半自动 / 一个个做」');
    else if (m[1] === '半自动') {
      const cards = plan.split(/^.*任务卡\s*[A-Z0-9]+/m).slice(1);
      ok(cards.length >= 2, `半自动档要给每条线一张任务卡,现在只有 ${cards.length} 张`);
      cards.forEach((c, i) => {
        const miss = ['做什么', '只能改', '不能碰', '先看', '怎么算做完', '合并'].filter((k) => !new RegExp(`${k}\\s*[:：]\\s*\\S`).test(c));
        if (miss.length) fail.push(`第 ${i + 1} 张任务卡缺:${miss.join('、')}`);
      });
    }
  }
}

if (fail.length) {
  console.log('NOT READY for execution:');
  for (const f of fail) console.log('  - ' + f);
  process.exit(1);
} else {
  console.log(`READY: tasks.md + plan.md 通过${legacy ? '六' : '十'}项自检,可移交并行执行。`);
}
