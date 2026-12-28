# 烬林守夜 · Ashwood Vigil

原创 2D 非对称 RTS 生存游戏。四位守夜人在随机生成的烬林里筑墙、造塔、开采琥珀，两头噬林魔在夜色中猎杀他们——撑过 15 分钟到黎明，或者把两头噬林魔各打倒两次。

纯 TypeScript + Canvas 2D + Vite，没有任何图片素材：全部由代码绘制。画风是“墨线暖光”：纸上的黑色墨线，只有火光和琥珀有颜色；`?art=story` 可以看早期的彩色童话风。

## 玩法

| 阵营 | 目标 | 手段 |
| --- | --- | --- |
| **守夜人**（兔子 / 小熊 / 狐狸 / 猫） | 坚守 15 分钟到黎明、10:00 后建成并守住破晓祭坛，或把两头噬林魔各击倒 2 次 | 建庇护所、琥珀泉发展经济，用墙、门、弩塔 / 霜塔 / 焰矛构筑防线，书阁解锁科技 |
| **噬林魔**（赤瞳 / 灰鬃，两头墨团怪兽） | 耗尽所有守夜人的生命（每人 3 条命） | 撕咬建筑与守夜人获得魂火，购买角 / 爪 / 甲遗物强化，后期进化 |

- 每局地图按种子随机生成，`?seed=123` 可固定地图。
- 可以单人对 AI，也可以多人联机（锁步同步，见下文）。
- 一局节奏：0:35 噬林魔苏醒 → 3:30 中期 → 7:00 后期（兵营反攻）→ 10:00 破晓祭坛可建 → 12:00 血月（不再复活）→ 15:00 黎明。
- 详细规则、经济与攻防公式见 [docs/DESIGN.md](docs/DESIGN.md)。

## 操作

默认是**简易操作**，只用左键点：

| 点哪里 | 会怎样 |
| --- | --- |
| 没安家时的地面 | 守夜人走过去；走进哪间空房，哪间就归你，庇护所自动搭好。数字是房里的格子数 |
| 房里的空格 | 弹出建造菜单，一格一座，人不用跑 |
| 自己的建筑 | 升级、连升、全部升一级、修理、拆除、招兵 |
| 闪烁的门口 | 装上林门；每间房只有一个门，装一次就封好 |
| 屋外的地面 / 噬林魔 | 先问要不要派守夜人出门 / 攻击 |

建造和升级都是**点了就好**，没有等待。琥珀泉、弩塔、霜塔、焰矛塔、墙和门各有 **20 级**，每级的名字和样子都不同，塔、墙、门每 5 级质变一次。手痒可以押一个**盲匣**：随机开出一座建筑，可能是空的，也可能直接是高级塔，越晚概率越好。倒下或丢了房间后，接下来两个盲匣便宜、不会空、强度跟着时间走，帮你翻身。

从第 2 分钟起，每两分半送来一次**祝福**：三张随机卡选一张，比如塔射速 +30%、多一条命、下一个盲匣必出稀有，或者抛硬币赌琥珀翻倍。30 秒不选会替你选一张；兽群同时也会分到魂火和经验。

键盘：方向键或 WASD 按住走路，松手停下（噬林魔的字母键是技能和装备，只用方向键）。在自己房里走动不会打断正在建的东西。

拖动看地图，滚轮缩放，空格回到守夜人。主菜单和局内菜单都能切换到**经典操作**（框选、右键指令、Shift 排队、QWER 快捷键），选择会被记住；`?controls=classic` 或 `?controls=simple` 可临时指定。

## 快速开始

需要 Node.js 18+。

```bash
npm install
npm run dev          # http://localhost:5199
```

## 常用命令

```bash
npm test               # vitest 单元 / 集成测试（含同种子确定性）
npm run typecheck      # TypeScript 类型检查
npm run simulate       # 无渲染 AI 对局，对比各策略胜率，用于调参
npm run build          # 输出静态 dist/

# 以下需要先运行 npm run dev
npm run playtest       # Playwright 用真实鼠标键盘做实机验收
npm run playtest:simple # 简易操作（只用左键点）验收
npm run playtest:late  # 后期对局验收
npm run playtest:net   # 两个浏览器页面联机对局验收
node scripts/shots-style.mjs   # 标题 / 大厅 / 对局截图
node scripts/shots-units.mjs   # 全部角色放大总览图
node scripts/shots-all.mjs     # 所有画面 + 战斗 / 血月 / 噬林魔视角
node scripts/shots-buildings.mjs  # 泉、塔、墙、门的 20 级对照表
node scripts/shots-levels.mjs  # 其余建筑 + 玩家头像牌对照表
```

截图输出到 `playtest-shots/`（不入库）。

## 联机

游戏本体是纯静态页面，联机靠一个很小的 WebSocket 中继服务器转发指令：

```bash
npm run server         # 中继，默认端口 8787（PORT 环境变量可改）
```

在大厅里填入中继地址即可建房 / 加入。想让外网朋友加入，可以用 Cloudflare 快速隧道把游戏和中继都暴露出去：

```bash
cloudflared tunnel --url http://localhost:5199   # 游戏
cloudflared tunnel --url http://localhost:8787   # 中继
```

然后把链接发给朋友：`https://<游戏隧道>.trycloudflare.com/?server=wss://<中继隧道>.trycloudflare.com`，大厅会自动填好中继地址。快速隧道地址每次重启都会变。

## 部署

`npm run build` 后，`dist/` 可直接部署到任意静态托管，例如 Cloudflare Pages：

```bash
npx wrangler pages deploy dist
```

注意 Pages 只托管游戏页面，联机中继仍需单独运行。

## 项目结构

```
src/
  sim/       纯逻辑：确定性模拟、命令队列、地图生成、寻路、AI（不碰 DOM / 时间 / Math.random）
  render/    程序化美术：地形、建筑、角色、特效、镜头
  ui/        HUD、输入、小地图、大厅、标题背景
  net/       锁步联机客户端、协议、校验
  config/    数值（balance.ts 是唯一数值来源）
server/      WebSocket 中继
scripts/     模拟器、Playwright 验收与截图脚本
tests/       vitest 测试
docs/        设计文档
```

## 设计原则

- **模拟与渲染分离**：`src/sim` 无渲染、可确定性重放，所有玩家操作都是可序列化的 `Command`，天然支持锁步联机。
- **数值集中**：所有数值都在 `src/config/`，不散落在逻辑里。
- **后期靠机制不靠堆数值**：后期体验通过进化、遗物与塔阵机制拉开，而不是单纯放大血量和伤害。
