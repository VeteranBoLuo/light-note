/**
 * 同步「知识庄园」公开开放后的帮助中心与 AI 知识库条目。
 *
 * 按标题幂等：已存在则更新正文，不存在才新建，可重复执行。
 * 数值以 packages/shared/manorModel.js 的现行规则为准，调整规则时同步本文件。
 * 用法：node scripts/seedKnowledgeManorKnowledge.js（仅在庄园开放获准上线时执行）
 */
import { pathToFileURL } from 'node:url';
import pool from '../db/index.js';
import { upsertKnowledgeBase } from '../util/services/knowledgeBaseService.js';
import { manorModel } from '@lightnote/shared/manor';

const [oneTaskWater, twoTaskWater, threeTaskWater] = manorModel.RULES.dailyWaterTiers;

export const ENTRIES = [
  {
    title: '知识庄园是什么，怎么玩',
    category: '帮助中心',
    helpSection: 'AI 与权益',
    status: 'public',
    type: 'markdown',
    content: `# 知识庄园

知识庄园是轻笺里的种田与垂钓小游戏：每天在轻笺完成知识任务得到水滴，用水滴浇灌菜地、收获作物，到海湾钓鱼、养鱼，慢慢把庄园升到更高等级。

下面的数值是当前规则，具体以庄园右上角「?」庄园指南中的说明为准。

## 入口

- 电脑端：顶部导航右侧的庄园图标
- 手机与 App：顶部栏的庄园图标

庄园目前只提供中文界面，英文界面下不显示入口；还需要较新的浏览器或系统 WebView，版本过低时会提示升级。

## 第一次进入

收下见面礼（30 滴水 + 3 颗小萝卜种子），按引导完成播种、浇水，再到海湾抛出第一竿。第一竿一定能钓到一条珊瑚小丑鱼，把它放进养鱼舱就完成了新手流程。

## 种植

- 庄园共有 8 块地，开局 4 块，庄园 Lv.2、Lv.4、Lv.7、Lv.18 各再开 1 块。
- 种下种子后按品种浇一次水（4–11 滴）作物开始生长，之后按真实时间生长，不会枯萎，离开庄园也照常长大。
- 连续结果的作物（如小番茄、草莓、蓝莓）首浇后可以收获多轮。复收每轮可选补水 3 滴，提前 15%，最多 3 小时。
- 收获的作物进入仓库，可以在商店出售换积分；玉米可以换鱼饵。

## 肥料

肥料能缩短作物当前这一轮的生长时间，每株每轮最多加速这一轮时长的一半。肥料来自每天草地上的兔子便便、养鱼舱里的产肥鱼和堆肥箱。

## 钓鱼与养鱼

- 每天 3 竿免费，之后每竿消耗 1 份鱼饵。首钓后基础上钩率为 ${manorModel.RULES.success * 100}%。连续空 ${manorModel.RULES.pityCasts - 1} 竿后，第 ${manorModel.RULES.pityCasts} 竿必定上钩。空竿次数跨天保留，超时不累计。鱼一旦上钩，即使逃走也会清零。
- 钓到的生物可以放进养鱼舱（6 个产肥位、3 个观赏位）、出售或放生。产肥鱼每 48 小时产 1 份肥料，最多存 4 份。
- 商店的淡水鱼苗袋每袋必得一位淡水生物，每天最多买 2 袋。

## 设施

诱饵工坊和花园蜂箱在庄园 Lv.6 可建，海水过滤器在 Lv.8 可建（每天额外产水），堆肥箱在 Lv.9 可建。建造与升级都使用积分。

花园蜂箱每天可给最多 ${manorModel.FACILITY_RULES.pollinationDailyLimit} 株生长中的符合条件作物授粉。每次消耗 1 份花粉，让该株下一轮多收 1 份。每株只能授粉一次。

## 等级与图鉴

收获作物、第一次钓到新物种都会获得庄园经验。每升一级可以领取成长奖励，集齐图鉴里的作物和水族还能领取收藏奖励。最珍贵的稀有种子（彩虹玉米、星光南瓜、月光兰）不能购买，只能通过等级奖励、图鉴收藏、连续签到和每周挑战补给获得。`,
  },
  {
    title: '知识庄园的水滴、积分与常见问题',
    category: '帮助中心',
    helpSection: 'AI 与权益',
    status: 'public',
    type: 'markdown',
    content: `# 知识庄园的水滴、积分与常见问题

数值以庄园右上角「?」庄园指南中的当前说明为准。

## 水滴从哪里来

- 庄园的每日任务就是轻笺的三项每日任务。完成任意 1 项可领 ${oneTaskWater} 滴水，完成 2 项共 ${twoTaskWater} 滴，全部完成共 ${threeTaskWater} 滴。
- 在庄园「任务」面板点「去完成」会直接跳到对应的笔记、书签、文件、待办或整理页面。
- 水桶最多装 ${manorModel.RULES.waterCap} 滴。装不下的部分当天还能继续领取，但不会累积到第二天。
- 建成海水过滤器后每天还能领取 6 滴清水，升级后提高到 8 滴、10 滴。

## 积分怎么算

- 庄园和轻笺共用同一个积分余额，不另设货币。
- 购买种子、鱼饵、鱼苗袋以及建造设施会扣除积分；出售作物和水族会获得积分。
- 每笔变动都会记入积分明细，分别显示为「庄园出售」和「庄园购买与建设」。
- 出售的水族 24 小时内可以赎回。新售出水族的赎回价为卖价加 10% 手续费，手续费向上取整且至少为 1 积分；例如卖出获得 2 积分，赎回需要 3 积分。已有出售记录沿用原报价。

## 常见问题

**作物会枯萎吗？** 不会。成熟后会一直等你来收获。

**换设备或多个页面同时打开会怎样？** 进度保存在服务器上，多端会自动同步；如果其他设备已经改动，庄园会提示并刷新到最新状态，请重新操作。

**提示庄园维护中？** 维护期间新的操作会暂停，已有进度、正在生长的作物和已经开始的垂钓都会保留，维护结束后即可继续。

**为什么看不到庄园入口？** 庄园目前只提供中文界面；英文界面、管理员代管状态，以及版本较低的浏览器或系统 WebView 都不会显示入口。

**断网时操作了怎么办？** 结果未确认的操作会在恢复联网后自动核对，不要重复点击。`,
  },
];

async function main() {
  const [[root]] = await pool.query(
    "SELECT id FROM user WHERE role = 'root' AND del_flag = 0 ORDER BY create_time LIMIT 1",
  );
  if (!root?.id) throw new Error('未找到 root 用户，无法写入知识库');

  for (const entry of ENTRIES) {
    const result = await upsertKnowledgeBase({ userId: root.id, input: entry });
    console.log(`[knowledge] ${result.action} → ${result.title}`);
  }
  console.log(`[knowledge] 完成，共 ${ENTRIES.length} 条`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then(() => pool.end())
    .catch(async (error) => {
      console.error('[knowledge] 写入失败:', error?.message || error);
      await pool.end().catch(() => {});
      process.exitCode = 1;
    });
}
