# CLAUDE.md

## 项目简介

斗地主网页游戏：单机（客户端 AI 对战）+ 在线对战（Socket.IO 房间 / 快速匹配）。
免注册昵称即玩，战绩存 localStorage，代码预留账号系统扩展点。

本项目实现的是**自定义叫牌变体**，不是标准 1/2/3 叫分：

- 叫地主选项：**叫一半**（底分 1）/ **叫满**（底分 2）/ **不叫**；有人叫过之后轮到的玩家可选 **踹**（不叫但与地主的输赢 ×2）
- 叫满立即锁定地主，但未表态玩家仍依次获得踹的机会；叫一半可被后家叫满抢走；全不叫重发（3 次封顶后强制首叫位当地主）
- 地主拿底牌后，可对每个踹者单独 **反踹**（该农民个人倍数 ×2 → ×4）
- 结算按农民个人倍数分别进行：底分 × 全局倍数（炸弹/王炸/春天 ×2）× 个人踹倍数

## 常用命令

```bash
npm install          # 根目录安装（npm workspaces）
npm run dev          # 同时启动 server(:3001) + client(:5173)，Vite 代理 /socket.io
npm test             # Vitest，shared 引擎测试（含 500 局 AI 自对弈）
npm run typecheck    # 三个包全部 tsc --noEmit
npm run build        # typecheck + 构建 client/dist
npm start            # 生产模式：server 托管 client/dist，单端口 3001
```

冒烟脚本（先 `npm start`）：

```bash
npx tsx server/scripts/smoke.ts            # 无头客户端 vs 2 机器人打完整局
npx tsx server/scripts/reconnect-smoke.ts  # 断线 → AI 接管 → 凭 token 重连
npx tsx server/scripts/match-smoke.ts      # 3 客户端快速匹配进同一局
```

## 架构

npm workspaces 三包：`shared/`、`server/`、`client/`。

- **shared/ (@ddz/shared)**：纯 TypeScript 游戏引擎，零运行时依赖。**所有规则只住在这里**：
  - `cards.ts` 牌与发牌（id 0-53；rankValue 3-17，2=15、小王=16、大王=17）
  - `patterns.ts` 牌型识别/比较 —— 正确性核心，`parsePattern` 返回多候选解读，`selectPattern(cards, toBeat)` 按"能压过"优先消歧
  - `game.ts` 状态机 `bidding → counterKick(可跳过) → playing → ended`，纯 reducer：`applyAction(state, action) → { state, events }`；`getVisibleState(state, seat)` 输出脱敏视图
  - `scoring.ts` 按农民个人倍数结算；`ai/` 规则型机器人（拆牌 + 跟牌/配合启发式）
  - `protocol.ts` Socket.IO 类型化事件协议 —— **改协议先改这里**
  - `identity.ts` 玩家身份抽象（未来账号系统从 `IdentityService` 接入）
- **server/ (@ddz/server)**：权威服务端。`GameRoom` 用共享引擎校验每个动作，按座位广播脱敏视图；30s 回合计时；断线 15s 宽限后 AI 接管；`Matchmaker` FIFO 凑 3 人自动开局；`sessions.ts` 管 sessionToken（重连凭据 + 账号扩展缝）
- **client/ (@ddz/client)**：Vite + React + Zustand。`GameController` 接口双实现 —— `SinglePlayerController`（本地引擎+2 bot）与 `OnlineController`（socket），**牌桌 UI 两模式 100% 复用**；`gameStore.applyUpdate(view, events)` 是唯一入口：view 硬重置状态，events 只驱动动画/横幅

## 关键约定

- 引擎是纯 reducer：永不可变更传入 state，非法动作抛 `GameError`
- 服务端每次状态变化推送单条 `game:update { view, events }`；**重连只发全量快照（events 为空），永不重放事件**
- 回合 deadline 以服务端 `game:turn` 为准，客户端计时只是装饰
- 动画全部纯 CSS transform/keyframes + 一个自制粒子 Canvas（`effects/particles.ts`），**不引入动画库**
- 客户端依赖只有 react / react-dom / socket.io-client / zustand，保持轻量

## 测试要求

- 引擎（shared/）任何改动必须带 Vitest 覆盖，尤其 `patterns.test.ts`
- 自对弈测试断言：机器人永不出非法牌、对局必然终止、积分零和
- 联机改动用 3 个浏览器标签页 + 上述冒烟脚本验证

## 易错点

- 顺子/连对/飞机不能含 2 和王；王炸只能是双王；四带二不是炸弹、其两张单不能是王炸
- `333444555666` 这类牌存在纯飞机 vs 飞机带翅膀多解 —— 依赖 `selectPattern` 的 toBeat 消歧，别绕过它直接取 `parsePattern()[0]`
- 叫满后 bidding 阶段不会立即结束：未表态者还有踹的机会；之后才进 counterKick
- 自由出牌（lastPlay 为 null）不能过牌；连续两家过牌后引擎自动清空 lastPlay
- `@ddz/shared` 的 main/types 直接指向 `src/index.ts`（Vite 与 tsx 从源码消费），不要加构建产物
- GameRoom 中 bot 行动前会原子检查座位控制权，防止"人类恰好重连时 bot 双重出牌"
