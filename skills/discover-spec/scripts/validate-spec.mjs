#!/usr/bin/env node
// 校验 spec.md 是否满足 discover-spec 的硬规则。
// 用法: node validate-spec.mjs <path-to-spec.md>
// 退出码: 0 = 通过(可有 warning); 1 = 硬失败; 2 = 文件读不到。
//
// v2:不再只查 3 件事。新增 AC 六要素齐、EARS 句式、Mode B 差异化非空、阻塞型未决项。
// 起因:PaycheckCity dogfood 发现旧脚本对"差异化空白 + 缺 EARS"的残废 spec 仍 exit 0。
//
// v3(0.9):加查核心动线、首版划分、关键判断的依据与出处、一页确认单 confirm.md。
// 起因:两份真实 spec 有 4.7 万和 6.3 万字符,用户审不动;其中一份有三处推理批准后被实测数据替换。
// v3.1:再查首页内容清单、名字和域名、语言和设备、关键页真实内容。起因:这些没定就去画,画完全要返工。
// 旧项目只想查结构时加 --legacy,v3 起新增的检查都降为 warning。
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = process.argv.slice(2);
const legacy = args.includes('--legacy');
const path = args.find((a) => !a.startsWith('--'));
if (!path) { console.error('用法: node validate-spec.mjs <path-to-spec.md>'); process.exit(2); }
let text;
try { text = readFileSync(path, 'utf8'); }
catch { console.error(`读不到文件: ${path}`); process.exit(2); }

const errors = [];
const warnings = [];
const lines = text.split('\n');

// --- 1. 至少一条 AC-NNN ---
if (!/AC-\d{2,}/.test(text)) errors.push('缺少验收标准:未发现任何 AC-NNN 编号的验收标准。');

// --- 2. out-of-scope 段 ---
if (!/(out of scope|out-of-scope|不做|超出范围|范围之外)/i.test(text)) {
  errors.push('缺少 Out of scope 段:必须明确这版不做什么。');
}

// --- 把文档切成 AC 定义块,逐块查六要素 ---
const isAcDef = (ln) => /AC-\d{2,}/.test(ln) && (/^#{1,6}\s/.test(ln) || /^\s*[-*]?\s*\*{0,2}AC-\d/.test(ln));
const isTopHeader = (ln) => /^#{1,3}\s/.test(ln) && !/AC-\d/.test(ln);
const acStarts = [];
lines.forEach((ln, i) => { if (isAcDef(ln)) acStarts.push(i); });

const ANCHORS = [
  ['起始条件', /起始条件|前置条件|起始状态/],
  ['触发', /触发/],
  ['预期产出', /预期产出|预期|产出/],
  ['禁止副作用', /禁止副作用|禁止|副作用/],
  ['验证方法', /验证方法|验证/],
  ['优先级', /优先级|P[012]\b/],
];

acStarts.forEach((start, idx) => {
  let end = lines.length;
  for (let j = start + 1; j < lines.length; j++) {
    if (isAcDef(lines[j]) || isTopHeader(lines[j])) { end = j; break; }
  }
  const block = lines.slice(start, end).join('\n');
  const acId = (lines[start].match(/AC-\d{2,}/) || ['AC-??'])[0];
  const missing = ANCHORS.filter(([, re]) => !re.test(block)).map(([n]) => n);
  if (missing.length) errors.push(`${acId} 缺要素: ${missing.join(' / ')}(六要素必须齐)。`);
  // 阻塞型:验证方法里塞了未决项 → 验收口径不稳
  if (/验证方法[\s\S]*?\[NEEDS CLARIFICATION/.test(block)) {
    warnings.push(`${acId} 的验证方法里有 [NEEDS CLARIFICATION],会让验收口径不稳定,进 design 前应定。`);
  }
});

// --- 3. EARS 句式(warning) ---
if (!/\b(WHEN|IF|WHILE)\b[^\n]*\bSHALL\b/i.test(text)) {
  warnings.push('未发现 EARS 句式(WHEN/IF/WHILE … SHALL):AC 散文够清也建议至少压几条成 EARS 可验证句。');
}

// --- 4. Mode B:复刻范围在场则差异化点必须非空、非全占位 ---
if (/复刻范围/.test(text)) {
  // 定位差异化段
  const dStart = lines.findIndex((ln) => /^#{1,6}\s/.test(ln) && /差异化/.test(ln));
  if (dStart === -1) {
    errors.push('Mode B 缺「## 差异化点」段(检测到复刻范围但无差异化点)。');
  } else {
    let dEnd = lines.length;
    for (let j = dStart + 1; j < lines.length; j++) {
      if (/^#{1,3}\s/.test(lines[j])) { dEnd = j; break; }
    }
    const content = lines.slice(dStart + 1, dEnd).filter((l) => l.trim() && !/^[#>|\-\s]*$/.test(l));
    const allPlaceholder = content.length > 0 && content.every((l) => /\[NEEDS CLARIFICATION/.test(l));
    if (content.length === 0) errors.push('Mode B 差异化点整段为空:Mode B 的立项理由不能留白。');
    else if (allPlaceholder) errors.push('Mode B 差异化点整段全是 [NEEDS CLARIFICATION] 占位:至少要有 1 条落地条目或 [ASSUMPTION]。');
  }
}

// --- 5. 未决项盘点(warning + BLOCKER 提醒) ---
const needs = text.match(/\[NEEDS CLARIFICATION[^\]]*\]/gi) || [];
if (needs.length) warnings.push(`残留 ${needs.length} 个 [NEEDS CLARIFICATION];其中阻塞型(改变产品方向/验收口径)进 HARD-GATE 前必须清零。`);
if (/^#{1,3}\s.*BLOCKER/im.test(text)) warnings.push('检测到 BLOCKER 段:这些是阻塞型未决项,用户未拍板不得进设计。');

// --- 6. 空词(warning) ---
const vague = text.match(/(correctly|securely|优雅地|快速地|高效地)/gi) || [];
if (vague.length) warnings.push(`检测到 ${vague.length} 处不可验证空词(${[...new Set(vague)].join(', ')}),拆成可测条件。`);

// --- 7. 具体性(拒绝假大空)---
// 真实样例的标记:代码围栏 / `示例:` 行 / [ILLUSTRATIVE-EXAMPLE]
const fencedBlocks = Math.floor((text.match(/```/g) || []).length / 2);
const exampleLines = (text.match(/^\s*[-*]?\s*\*{0,2}示例\*{0,2}\s*[:：]/gm) || []).length;
const illustrative = (text.match(/\[ILLUSTRATIVE-EXAMPLE/gi) || []).length;
const concreteCount = fencedBlocks + exampleLines + illustrative;
const p0Count = (text.match(/^#{1,6}.*\(P0\)/gm) || []).length;
if (concreteCount === 0) {
  errors.push('假大空:全文没有任何真实样例(代码围栏 / `示例:` 行 / [ILLUSTRATIVE-EXAMPLE])。每个核心主张要有真实文案/数据/页面样例锚住,不能只有抽象 AC。');
} else if (p0Count > 0 && concreteCount < p0Count) {
  warnings.push(`具体性偏弱:真实样例 ${concreteCount} 处 < P0 AC ${p0Count} 条。每条核心价值 AC 应附 ≥1 条真实样例(\`示例:\` 行)。`);
}

// --- 8. 品牌与产品体系段(warning)---
if (!/(品牌|定位陈述|产品体系|positioning)/i.test(text)) {
  warnings.push('缺「品牌与产品体系」段:spec 不能只描述功能,要含定位/命名/声音/系统主线(见 references/brand-system.md)。');
}

// --- 9. website 形态的 SEO/GEO(warning)---
const looksWebsite = /(网站|内容站|落地页|landing\s?page|website|官网|建站|在线\w*站)/i.test(text);
const hasSeoGeo = /\bSEO\b/i.test(text) || /\bGEO\b/i.test(text) || /关键词|搜索意图/.test(text);
if (looksWebsite && !hasSeoGeo) {
  warnings.push('疑似 website 形态但无 SEO/GEO 段:网站类"被找到"是立项级,需真实关键词簇 + 真实标题/meta(见 references/product-form-strategy.md)。');
}

// --- 10. 页面与功能清单(warning)---
if (!/(页面与功能|页面清单|页面列表|屏清单|page inventory|有哪些页)/i.test(text)) {
  warnings.push('缺「页面与功能清单」段:设计工具需要它(有哪些页 + 每页功能 + 状态),见 SKILL.md 必含段 5。');
}

// --- 11. 技术可行性初判(warning)---
// 只查「这一步该有的」:段在不在 + 有没有逐功能给难度量级。
// 架构 / 选型 / 真实链接是 tech-spec 的活,这里不要,要了就是逼 spec 越界。
const FEASIBILITY = /(技术可行性初判|可行性初判|技术可行性|技术预判)/;
const isFeasHeader = (ln) => FEASIBILITY.test(ln) && (/^#{1,6}\s/.test(ln) || /^\s*\*{2}[^*]+\*{2}\s*$/.test(ln));
const feasStart = lines.findIndex(isFeasHeader);
if (feasStart === -1) {
  warnings.push('缺「技术可行性初判」段:每个功能要一句话说清靠什么实现、有没有现成轮子、难度量级,用来挡下做不了或做不起的功能(见 SKILL.md 必含段 8)。');
} else {
  const level = (lines[feasStart].match(/^#+/) || ['###'])[0].length;
  let feasEnd = lines.length;
  for (let j = feasStart + 1; j < lines.length; j++) {
    const m = lines[j].match(/^(#{1,6})\s/);
    if (m && m[1].length <= level) { feasEnd = j; break; }
  }
  const body = lines.slice(feasStart + 1, feasEnd);
  const content = body.filter((l) => l.trim() && !/^[#>|\-\s:]*$/.test(l));
  const hasGrade = /(难度|量级|复杂度|工作量|人天|简单|中等|复杂|现成|轮子|自己写)/.test(body.join('\n'));
  if (content.length === 0) {
    warnings.push('「技术可行性初判」段是空的:哪怕一句"全靠现成轮子,难度低"也要写,否则做不了的功能会一路漏到 tech-spec。');
  } else if (!hasGrade) {
    warnings.push('「技术可行性初判」没看到难度量级:逐个功能给"靠什么实现 + 有没有现成轮子 + 难度(低/中/高)",别只写一句"技术上没问题"。');
  }
}

// ---------- v3 新增四项 ----------
const hard = (m) => (legacy ? warnings : errors).push(m);
// 取一个标题下的内容,到同级或更高级标题为止
const section = (re) => {
  const i = lines.findIndex((ln) => (/^#{1,6}\s/.test(ln) || /^\s*[-*]?\s*\*{2}[^*]+\*{2}/.test(ln)) && re.test(ln));
  if (i === -1) return null;
  const lv = (lines[i].match(/^#+/) || ['######'])[0].length;
  let e = lines.length;
  for (let j = i + 1; j < lines.length; j++) { const m = lines[j].match(/^(#{1,6})\s/); if (m && m[1].length <= lv) { e = j; break; } }
  return lines.slice(i + 1, e);
};
const cellsOf = (ln) => ln.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const tableRows = (ls) => ls.filter((l) => /^\s*\|/.test(l) && !/^\s*\|[\s:|-]+\|?\s*$/.test(l));

// --- 12. 核心动线:一条,3 到 7 步 ---
const flow = section(/核心动线/);
if (!flow) hard('缺「核心动线」:写一条 3 到 7 步的主线,每步「用户做什么 → 屏上变成什么 → 对应 AC」。');
else {
  const steps = flow.filter((l) => /^\s*\d+[.、)]\s/.test(l)).length || Math.max(0, tableRows(flow).length - 1);
  if (steps < 3 || steps > 7) hard(`核心动线有 ${steps} 步,要 3 到 7 步。太少说明没写清,太多说明不止一条线。`);
  if (!/AC-\d{2,}/.test(flow.join('\n'))) hard('核心动线没有回指任何 AC:每步要能说清靠哪条 AC 验收。');
}

// --- 13. 首版划分 ---
if (!/首版必须/.test(text) || !/以后再说/.test(text)) hard('功能没有分「首版必须」和「以后再说」:用「拿掉它,核心动线还走得通吗」来分。');

// --- 14. 关键判断表:每行有依据,查到的要有出处 ---
const judge = section(/关键判断/);
if (!judge) hard('缺「关键判断」表:3 到 7 条,每条标查到的 / 推断的 / 猜的(见 references/evidence-table.md)。');
else {
  const rows = tableRows(judge); const head = rows.length ? cellsOf(rows[0]) : [];
  const col = head.findIndex((h) => /依据/.test(h)); const data = rows.slice(1);
  if (col === -1) hard('「关键判断」表没有「依据」这一列。');
  else {
    if (data.length < 3 || data.length > 7) hard(`关键判断有 ${data.length} 条,要 3 到 7 条。`);
    data.forEach((r, i) => {
      const basis = cellsOf(r)[col] || '';
      if (!/查到|推断|猜/.test(basis)) hard(`关键判断第 ${i + 1} 条没标依据(查到的 / 推断的 / 猜的)。`);
      if (/查到/.test(basis)) {
        if (!/(https?:\/\/|\]\(|[^\s|]+\.(csv|json|md|txt|xlsx|png|jpg|html|pdf))/.test(r)) hard(`关键判断第 ${i + 1} 条标了「查到的」,但没有链接或文件路径。`);
        if (!/20\d{2}[-/年.]\s?\d{1,2}/.test(r)) hard(`关键判断第 ${i + 1} 条标了「查到的」,但没写查的日期。`);
      }
    });
  }
}

// --- 15. 一页确认单 ---
const cpath = join(dirname(path), 'confirm.md');
if (!existsSync(cpath)) hard('缺 confirm.md:用户看的是这一页,不是整份 spec(见 references/confirm-sheet.md)。');
else {
  const c = readFileSync(cpath, 'utf8');
  const n = c.replace(/```[\s\S]*?```/g, '').replace(/[#>*|\-\s`]/g, '').length;
  if (n > 1400) hard(`confirm.md 有 ${n} 个字,超过一页(上限 1200,容差到 1400)。`);
  [['给谁', /给谁/], ['怎么用', /怎么用/], ['首版做', /首版/], ['不做', /不做/], ['怎么被找到', /找到/], ['怎么收钱', /收钱|免费|收费/], ['最没把握', /没把握/], ['技术上可能卡住', /卡住/], ['要你拍板', /拍板/]]
    .forEach(([nm, re]) => { if (!re.test(c)) hard(`confirm.md 缺「${nm}」。`); });
  if (/AC-\d{2,}/.test(c)) hard('confirm.md 里出现了 AC 编号:用户看不懂,换成人话。');
}

// ---------- v3.1:交给设计之前必须定的 ----------
// 占位词:写了等于没写
const PLACEHOLDER = /^(待定|待补|待填|tbd|todo|xxx+|…+|\.{3,}|n\/a|无|略|-|<[^>]*>|\[NEEDS CLARIFICATION[^\]]*\])[。.]?$/i;
const rowValue = (ls, re) => {
  for (const r of tableRows(ls)) {
    const cs = cellsOf(r);
    if (re.test(cs[0] || '')) return cs.slice(1).join(' | ').trim();
  }
  for (const l of ls) {
    const m = l.match(/^\s*(?:[-*]|\d+[.、)])?\s*\*{0,2}([^:：|*]{1,16})\*{0,2}\s*[:：]\s*(.+)$/);
    if (m && re.test(m[1])) return m[2].trim();
  }
  return null;
};
const filled = (x) => x !== null && x.replace(/\[已确认\]|\[待确认\]/g, '').trim() !== '' && !PLACEHOLDER.test(x.trim());

// --- 16. 首页内容清单 ---
const home = section(/首页内容清单/);
const homeNA = /首页内容清单\s*[:：]\s*不适用.{3,}/.test(text);
if (!home && !homeNA) hard('缺「首页内容清单」:9 项逐项写真实文案;没有首页的产品写一行「首页内容清单:不适用」加理由(见 references/homepage-and-handoff.md)。');
else if (home && !homeNA) {
  [['一句话介绍', /一句话/], ['主按钮', /主按钮/], ['真实样例', /样例/], ['怎么用', /怎么用/], ['凭什么信你', /信你|信任|凭什么/], ['最大的担心', /担心/], ['价格', /价格/], ['常见问题', /常见问题|FAQ/i], ['页脚', /页脚/]]
    .forEach(([nm, re]) => {
      const x = rowValue(home, re);
      const okNone = nm === '凭什么信你' && x !== null && /^没有/.test(x);
      if (!okNone && !filled(x)) hard(`首页内容清单「${nm}」没写或写的是占位词。`);
    });
  const foot = rowValue(home, /页脚/) || '';
  if (filled(foot) && !(/隐私/.test(foot) && /条款/.test(foot) && /联系|邮箱|@/.test(foot))) hard('首页内容清单「页脚」要有隐私政策、使用条款、联系方式。');
  const price = rowValue(home, /价格/) || '';
  if (/(\$|￥|¥|€|£|美元|日元|元|付费|订阅|收费)/.test(price) && !/退款/.test(foot)) hard('首页写了收费,页脚却没有退款政策。');
}

// --- 17. 交给设计的输入:名字、域名、撞名、语言、设备 ---
const hand = section(/交给设计的输入/);
if (!hand) hard('缺「交给设计的输入」:名字、域名、撞名、首发语言、主要设备、关键页真实内容(见 references/homepage-and-handoff.md)。');
else {
  const inherit = (x) => x !== null && /沿用/.test(x);
  const name = rowValue(hand, /^名字|^品牌名|^产品名/);
  if (!filled(name)) hard('「交给设计的输入」没定名字:要 1 个定好的名字。');
  else if (!inherit(name) && (/候选|[12二三]\s*选|待定|\[待确认\]/.test(name) || /\s\/\s|、| or /.test(name))) hard('名字还没定死:只能有 1 个,不能是候选或 [待确认]。');
  const dom = rowValue(hand, /域名/);
  if (!filled(dom)) hard('「交给设计的输入」没写域名。');
  else if (!inherit(dom)) {
    if (!/20\d{2}[-/年.]\s?\d{1,2}/.test(dom)) hard('域名没写查的日期。');
    if (/(不能注册|不可注册|被占|被注册)/.test(dom) || !/(可注册|能注册|已买|没查到)/.test(dom)) hard('域名没写结果(能注册 / 已买 / 没查到)。被占了就换一个。');
  }
  const dup = rowValue(hand, /撞名/);
  if (!filled(dup) && !inherit(name)) hard('「交给设计的输入」没写撞名查询:搜了什么词、结果是什么。');
  if (!filled(rowValue(hand, /语言/))) hard('「交给设计的输入」没写首发语言。');
  const dev = rowValue(hand, /设备/);
  if (!filled(dev) || !/(手机|电脑|平板|手表|桌面|iPhone|iPad)/i.test(dev)) hard('「交给设计的输入」没写主要设备(手机或电脑,选 1 个)。');

  // --- 18. 关键页真实内容 ---
  const kp = [];
  hand.forEach((l, i) => { if (/^#{2,6}\s.*关键页/.test(l)) kp.push(i); });
  if (!kp.length) hard('「交给设计的输入」没有关键页:首页、核心功能页、结果页,各写标题、主按钮、样例。');
  kp.forEach((i, k) => {
    const blk = hand.slice(i + 1, k + 1 < kp.length ? kp[k + 1] : hand.length);
    const nm = hand[i].replace(/^#+\s*/, '');
    [['标题', /标题/], ['主按钮', /主按钮/], ['样例', /样例/]].forEach(([f, re]) => {
      if (!filled(rowValue(blk, re))) hard(`${nm} 缺「${f}」的真实内容。`);
    });
  });
}
if (existsSync(cpath)) {
  const c2 = readFileSync(cpath, 'utf8');
  [['名字', /名字/], ['域名', /域名/]].forEach(([nm, re]) => { if (!re.test(c2)) hard(`confirm.md 缺「${nm}」。`); });
}

warnings.forEach((w) => console.log(`⚠️  ${w}`));
if (errors.length) {
  errors.forEach((e) => console.error(`❌ ${e}`));
  console.error(`\nspec 未通过硬规则校验(${errors.length} 项)。`);
  process.exit(1);
}
console.log('✅ spec 通过硬规则校验' + (warnings.length ? `(${warnings.length} 条 warning,见上)` : '') + '。');
process.exit(0);
