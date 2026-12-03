---
name: sdd-router
description: SDD 套件的入口与路由。触发词:继续上次的项目 / 我做到哪一步了 / 做个产品 / 开发新功能 / 从需求开始 / 立项 / 写 spec / 技术方案 / 架构 / SDD / 需求评审。读取已落盘的中间态,判断用户该进 discover-spec(需求)、进 design-flow(设计)、进 tech-spec(一步出技术方案 + 落地计划)还是直接开发,或交给 sdd-orchestrate 编排;计划要推倒重排时才路由到 gen-plan。Use when starting to build a product or feature, when unsure which step to take, or when resuming an in-progress SDD project.
---

# SDD Router

把任意"我要做个东西"的请求,接进 SDD 流水线的正确入口。你只做路由与状态判断,不做实际的需求 / 设计 / 技术工作,那是各阶段 skill 的事。

主流程四步:**需求(discover-spec)→ 设计(design-flow)→ 技术方案与计划(tech-spec,一步做完,含两道确认门)→ 开发**。

## 启动动作

1. 读 `CONSTITUTION.md`(插件根)。整个会话遵守它。
2. 确定项目 slug(短横线命名)。中间态都落在 `docs/sdd/<slug>/`。
3. 做 **State Detection**:检查已有哪些中间态,决定从哪一段接上。

```bash
ls docs/sdd/<slug>/ 2>/dev/null
# 看是否存在 spec.md / confirm.md / design/ / explain.md / plan.md / tasks.md
```

## State Detection → 入口

| 已落盘的中间态 | 用户在哪 | 路由到 |
| --- | --- | --- |
| 无 | 从零开始 | `discover-spec`(先把需求问清楚) |
| 已有 `spec.md` 和 `confirm.md`(已批准),没有 `design/` 或没定稿 | 需求已定 | **`design-flow`** → 问 5 个选择题 → 首页 → 核心功能页 → 全部页面 → 交 `design/` |
| 已有 `spec.md` + `design/`(check-design pack 通过) | 该定技术了 | **`tech-spec`** → 一步出技术方案 + 落地计划:走查核心动线 + 挑难点 + 查透 + 先试 + 数据模型 + 接口契约 + 六维自检 →(确认门 1)→ tasks.md + plan.md →(确认门 2)→ 交开发 |
| 已有技术方案 + 计划,两道门都过了 | 该动手了 | 移交实现(按 plan.md 写的并行档位走:全自动、半自动贴任务卡、一个个做) |
| 已有技术方案与计划,但计划要推倒重排 | 砍了范围 / 加了人手 / 并行线切错 | `gen-plan` → 只重写 tasks.md + plan.md 的执行计划段 |
| 用户想一把跑完 / 不确定规模 | 需要编排 | `sdd-orchestrate`(它来判档 + 串 gate) |

## Routing Table(按意图)

- "做个产品 / 这个功能要怎么做 / 帮我想清楚需求" → `discover-spec`
- "需求定了,出设计 / UI / 首页长什么样 / 我有个喜欢的网站" → `design-flow`
- "出技术方案 / 这能不能做出来 / 技术难点 / 选型 / 架构 / 数据模型 / 接口 / 用什么技术 / 部署 / 成本" → `tech-spec`(需 spec.md;要出界面的还要 `design/`)
- "拆任务 / 排开发顺序 / 怎么开干" → 同样是 `tech-spec`:排期已并入它,别再单独走一步
- "计划要重排 / 范围砍了 / 批次要重划" → `gen-plan`(技术方案已存在时的独立重排工具)
- "整个流程帮我跑 / 这个改动该走多重的流程" → `sdd-orchestrate`

## 铁律

- **不跳阶段**:用户直接说"帮我写代码",但 `docs/sdd/<slug>/` 是空的 → 先回到 `discover-spec`,除非用户显式声明走"轻档"(见 CONSTITUTION 第 6 条)。
- **不替用户决定**:阶段之间的 review gate 由用户批准,你只负责把人送到正确的门口并说明现在在第几段。
- 路由完成后,明确告诉用户:当前 slug、检测到的状态、即将进入哪个阶段、为什么。
