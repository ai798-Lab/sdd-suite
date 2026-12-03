# 第一次启动:问要不要装品味 skill

design-flow 管流程,不管审美。品味 skill 让页面更好看。**不装也能走完。**

## 先查,再决定问不问

按顺序查,命中就停:

1. `docs/sdd/taste-skill.md` 已经有了 → **不问**,照上次的选择走。记着"不装"也一样不问。
2. 你的 skill 列表里,或这些文件夹里,已经有 `oil-ui` 或 `impeccable` → **不问**,说一句"你已经装了 ××,这次就用它",写进记录。
   - 项目里:`.claude/skills`、`.agents/skills`、`.cursor/skills`、`.trae/skills`、`.trae-cn/skills`、`.qoder/skills`、`.zcode/skills`
   - 电脑上:`~/.claude/skills`、`~/.codex/skills`、`~/.agents/skills`、`~/.cursor/skills`、`~/.trae/skills`、`~/.trae-cn/skills`、`~/.qoder/skills`、`~/.zcode/skills`
   - 旧名字 `oiloil-ui-ux-guide` 不是 oil-ui,不算
3. 不能跑命令(网页版)→ **不问**,按"都不装"走,说一句原因。
4. 没人在场回答(自动跑)→ **不问,不装,也不写记录**。下次有人在,再问。
5. 都没命中 → 问。

## 照这个问

单选。工具有选择题就用选择题,没有就发这段:

> 开始出设计之前,问你一件事:要不要装一个品味 skill?它能让页面更好看,不装也能做完。
>
> **A. 装 oil-ui:擅长从零开始画。** 能出 3 个差别很大的方向,让你并排挑。**没有喜欢的网站,选它。** MIT 协议,免费版就够。
> <https://github.com/oil-oil/oil-ui>
>
> **B. 装 Impeccable:擅长挑毛病、改页面。** 会查 62 种常见的"AI 味"问题,还能说一句"大胆点""安静点"就改。也能从零画。**已经有参考网站或现成页面,选它。** Apache-2.0 协议,免费。
> <https://github.com/pbakaus/impeccable>
>
> **C. 都不装。** 用自带的提示词和检查清单。**想先跑通,选它。**
>
> 选 A 或 B,我会在这个项目里跑一条安装命令,从 GitHub 和 npm 下载,要联网,要有 Node。以后随时可以说"换一个"或"装一个"。

每个选项里已经写了谁适合选。已经知道情况的,直接说推荐哪个:没有参考 → A;有参考或老页面 → B;电脑没有 Node → C。还不知道的,不硬推。

## 选了才装

**用户选了哪个,就只许装哪个。** 没选的不装,不顺手升级别的,不装付费版。装之前把命令原样给用户看一眼,不用再问第二遍。命令里的地址不许改,不许换成名字像的仓库。

先跑 `node -v`。没有 Node,或 oil-ui 要的 22.20 不够 → 告诉用户,按 C 走,不替他装 Node。

| 选了 | 命令(在项目根目录跑) |
| --- | --- |
| oil-ui | `npx skills add oil-oil/oil-ui -a <工具名>` |
| Impeccable | `npx impeccable install --providers=<工具名> --scope=project --no-hooks` |

- `<工具名>`换成用户在用的。oil-ui:`claude-code`、`codex`、`cursor`、`antigravity`、`kimi-code-cli`、`trae`、`trae-cn`、`qoder`、`zcode`。Impeccable:`claude`、`codex`、`cursor`;别的工具照它 README 写的名字填,查不到就让用户自己跑 `npx impeccable install` 选。
- 默认只装在这个项目里。用户说"以后都用",oil-ui 加 `-g`,Impeccable 用 `--scope=global`。
- 命令停下来等人选,就把选项给用户看,让他选。**不许替他按"同意"。**

装 Impeccable 多说两句:

- **自动检查默认不开**(`--no-hooks`)。开了以后,每次改页面都会自动跑它的程序,不再经过你同意。想开,用户自己跑 `npx impeccable install`。
- **匿名统计它会问一次**,默认是开。告诉用户不想开就选否;选否以后,它给新设计抽方向的功能也会关掉。

## 装完查一遍

1. 找到它的 `SKILL.md` → 算装上了。
2. 列表里还没有它 → 先直接读那份 `SKILL.md` 照着做;读不了,就请用户重开一次会话,说"继续出设计"。
3. 失败 → 一句话说清为什么,按 C 走。**同一条命令不试第二次。**

## 记下来

写进 `docs/sdd/taste-skill.md`,下次不再问:

```
选择:oil-ui / impeccable / 不装
状态:已装好 / 原来就有 / 安装失败(原因)/ 不装
装在哪:<文件夹>
日期:YYYY-MM-DD
```

用户说"换一个""装一个""不用了" → 重新问一遍,改这份记录。不替他删已经装好的。

## 装了以后怎么用

| 哪一步 | 有 oil-ui | 有 Impeccable | 都没有 |
| --- | --- | --- | --- |
| 有 design.md,出 1 套首页 | 把洗过的参考和 brief 给它画 | 你先画,再让它 `critique` | 你画 |
| 没参考,出 3 套 | 让它出 3 个方向并排 | 让它出 3 个方向,要大胆 | `no-skill-prompt.md` |
| 挑毛病 | `nitpick.md` | `critique`、`audit` | `nitpick.md` |

- 两个原来就都装了:oil-ui 管画,Impeccable 管挑毛病。**别让两个一起定风格。**
- Impeccable 第一次会要一份产品说明(`init`)。答案从 `spec.md` 和 `design/brief.md` 拿,别让用户再答一遍。它写在项目根目录的 `DESIGN.md` 不算数,算数的是 `design/DESIGN.md`。
- oil-ui 提到生图积分、付费版 → 不买,接着用免费版。
