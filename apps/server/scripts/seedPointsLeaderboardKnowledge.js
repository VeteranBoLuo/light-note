import { pathToFileURL } from 'node:url';
import pool from '../db/index.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { LEADERBOARD_STORAGE_TRIAL_VERSION, leaderboardRewardRules } from '../util/leaderboardPolicy.js';
import { upsertKnowledgeBase } from '../util/services/knowledgeBaseService.js';

const weekly = leaderboardRewardRules('week');
const monthly = leaderboardRewardRules('month');
const storageTrial = leaderboardRewardRules('month', LEADERBOARD_STORAGE_TRIAL_VERSION);
const entry = {
  title: '积分排行榜怎样计分和发奖',
  category: '帮助中心',
  helpSection: 'AI 与权益',
  status: 'public',
  type: 'markdown',
  content: `# 积分排行榜

在成长中心打开「排行榜」，也可以从知识庄园的「更多」直接进入周榜。有榜分时会自动参与排名，榜单上方显示自己的实际名次。实时榜展示前 20 名的昵称、头像和社区 ID。昵称和头像可在个人资料里修改。

从公开主页的排名卡片可查看「上周排名」或已设月榜奖励的「上月排名」。历史榜按原名次展示前 20 名和其他已领奖的玩家，可分别查看当期榜分和到账奖励。个人卡片可以查看自己的上期成绩。

榜分累计签到、每日任务、周挑战、卖出作物，以及每日前三次免费竿钓获的水族首销积分。会员额外免费竿、鱼饵钓获、鱼苗袋购入、赎回后再次卖出和来源无法核验的水族只增加钱包余额。总榜还计入成就和连签里程碑。抽奖、每日惊喜、活动、后台发放和榜单奖励都计 0 分。消费后已获得的榜分继续保留。

周榜按北京时间每周一零点结算，月榜每月 1 日零点开始新一期，总榜显示历史累计。每个有签到、任务或周挑战积分到账，或成功收获作物的自然日，算 1 个有效日。

观察周只记录排名。发奖周按周榜最终名次发奖。第一、二、三名分别对应 ${weekly.prizes.join('、')} 积分，各自须满 ${weekly.minimumScore} 榜分且至少有 ${weekly.minimumDays} 个有效日。未达标的名次留空。

月榜每月发奖，当月奖项以奖励卡为准。满 ${monthly.minimumScore} 榜分且至少有 ${monthly.minimumDays} 个有效日后，按达标玩家的榜单顺序争取前 ${monthly.prizes.length} 个奖位。前三位分别获 ${monthly.prizes.slice(0, 3).join('、')} 积分，第 4–6 位各获 ${monthly.prizes[3]} 积分，第 7–10 位各获 ${monthly.prizes[6]} 积分。前三位还分别获得 ${storageTrial.storagePrizes.join('、')} MB 永久云空间。周奖和月奖均在结算后自动到账，可在背包获得记录查看。总榜展示历史排名。

## 连冠与成就

正式发奖的周榜和月榜分别按已结算原始名次计算，须达到当期门槛。连续两期夺冠后显示霸榜标签，中断后重新计算。周榜连续 3 周达标并进入前三，会显示「连续前三」标签，其间换了名次也算。两种标签都符合时只显示霸榜。历史有效成绩计入最高连冠纪录，月榜递补奖位不算夺冠。

周榜累计三次达标并进入前三可领取「榜上有名」50 积分。连续 4 周周榜达标并进入前三，可领取「持之以恒」100 积分和永久炫彩头像框「凌云之冠」。周榜或月榜首次达标夺冠可领取「问鼎榜首」50 积分。连续 4 周或连续 2 个月达标夺冠，任选其一，即可领取「一骑绝尘」100 积分和永久聊天气泡「凌云之巅」。每项成就只能领取一次。在成长中心的成就页领取后，可在编辑资料中佩戴头像框或启用聊天气泡。`,
};

/** 本机启动时也用这份内容，见 localTestKnowledge.js。 */
export const ENTRIES = [entry];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.includes('--apply')) {
      const [[root]] = await pool.query("SELECT id FROM user WHERE role = 'root' AND del_flag = 0 ORDER BY create_time LIMIT 1");
      if (!root) throw new Error('KNOWLEDGE_OWNER_MISSING');
      await upsertKnowledgeBase({ userId: root.id, input: entry });
      console.log('[leaderboard-knowledge] saved %s', entry.title);
    } else {
      console.log('[leaderboard-knowledge] %s', entry.title);
    }
  } catch (error) {
    console.error('[leaderboard-knowledge] failed code=%s', stableAgentErrorCode(error));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
