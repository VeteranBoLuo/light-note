import { localTestPorts } from './util/localTestPorts.js';
import { startSignupSourceSurveyScheduler } from './util/services/signupSourceSurveyService.js';
import { startPublicResourceReviewScheduler } from './util/publicResources/reviewWorker.js';
import { startPublicResourceEventScheduler } from './util/publicResources/notifications.js';
import { startCommunityReviewScheduler } from './util/communityFeed/reviewWorker.js';
import { publicFormsRouter } from './router/collectionForms.js';
import { startCommunityFeedScheduler } from './util/communityFeed/scheduler.js';
import { ensureBookmarkArchiveSchema } from './util/bookmarkArchiveJobs.js';
import express from 'express';
import huaweiPushReceiptRouter, { HUAWEI_PUSH_RECEIPT_PATH } from './router/huaweiPushReceipt.js';
import bodyParser from 'body-parser';
import { logFunction } from './util/log.js';
import { baseRouter } from './util/common.js';
import { accountBanMiddleware, authMiddleware, startSessionMaintenance } from './util/auth.js';
import { adminRoutePolicyMiddleware } from './util/adminRoutePolicy.js';
import { attackMonitor, ensureSecurityTables, cleanupExpiredSecurityEvents } from './util/security/index.js';
import { cleanupAllExpiredTrash } from './router_handle/trashHandle.js';
import { generateWeeklyReports } from './util/weeklyReport.js';
import { scheduleAnnualReportNotices } from './util/annualReport/notice.js';
import { scheduleDataBackupNudges } from './util/dataExport/nudge.js';
import { notificationSchedulerEnabled } from './util/notificationSchedulerPolicy.js';
import { startInfraAlertScheduler } from './util/infraAlerts.js';
import { ensureNotificationTable } from './util/notification.js';
import { initLogExclude } from './util/logExclude.js';
import { ensurePointsSchema } from './util/points.js';
import { assertPointsEconomyActivationReady } from './util/pointsEconomyOperations.js';
import { ensureGrowthTaskSchema } from './util/growthTaskSchema.js';
import { ensureGrowthCenterSchema } from './util/growthCenterSchema.js';
import { ensureDailyReviewSchema } from './util/dailyReviewSchema.js';
import { assertPointsEarningActivationReady, getPointsEarningRuntime } from './util/pointsEarningPolicy.js';
import { getPointsCampaignRuntime } from './util/pointsCampaignService.js';
import { generateGrowthNudges } from './util/growth.js';
import { startManorNudgeScheduler } from './util/services/knowledgeManorNudges.js';
import { assertLeaderboardReady, startLeaderboardScheduler } from './util/services/leaderboardSettlement.js';
import { getLeaderboardConfig } from './util/leaderboardPolicy.js';
import { ensureOrganizeSchema } from './util/organizeSchema.js';
import { startTodoReminderV2Scheduler } from './util/todoReminderV2.js';
import { startTodoSeriesScheduler } from './util/todoSeriesScheduler.js';
import { getTodoPlanFeatureState } from './util/todoPlanFeature.js';
import { startEmailDeliveryLogCleanupScheduler } from './util/emailDelivery.js';
import { startAccountEmailHealthScheduler } from './util/services/accountEmailHealthService.js';
import { earlyAnonymousRateLimiter, globalRateLimiter } from './util/requestRateLimit.js';
import { ensureFeatureRequestTables } from './util/featureRequestSchema.js';
import { ensureAiDocumentSchema } from './util/aiDocumentSchema.js';
import { ensureFilePreviewSchema } from './util/filePreviewSchema.js';
import { ensureNoteTreeSchema } from './util/noteTreeSchema.js';
import { startAiProductEventRetentionScheduler } from './util/aiProductTelemetry.js';
import { startAiResponseRecoveryCleanupScheduler } from './util/aiResponseRecoveryService.js';
import { startAiExecutionRecoveryScheduler } from './util/aiExecution/recovery.js';
import { getAiArtifactRetentionConfig, startAiArtifactRetentionScheduler } from './util/aiArtifactRetention.js';
import { startAiBalanceSnapshotScheduler } from './util/agent/providerBalanceSnapshot.js';
import { stableAgentErrorCode } from './util/agent/logSafety.js';
import { getUploadStaticDirectories, isPublicBookmarkIconFileName } from './util/bookmarkIconStorage.js';
import { canReadAdminNoteImage, canReadNoteImage, sendNoteImageFile } from './util/noteImageAccess.js';
import { startAccountDeletionCleanupScheduler } from './util/accountDeletion.js';
import { startOperationalLogRetentionScheduler } from './util/operationalLogRetention.js';
import { requestTraceMiddleware } from './util/requestTrace.js';
import { httpErrorHandler } from './util/httpErrorHandler.js';
import { ensureResourceGovernanceSchema } from './util/resourceGovernanceSchema.js';
import { ensureCommunityChatSchema } from './util/communityChatSchema.js';
import { registerCommunityChatRealtimeHub } from './util/communityChat/realtimeHub.js';
import { startCommunityChatImageCleanupScheduler } from './util/services/communityChatImageService.js';
import { startCommunityChatFileCleanupScheduler } from './util/services/communityChatFileService.js';
import { startCommunityChatCustomStickerCleanupScheduler } from './util/services/communityChatCustomStickerService.js';
import { ensureAfdianSupportOrderPurposeBackfill, ensureAfdianSupportSchema } from './util/afdianSupportSchema.js';
import { ensureAfdianSupportRewardSchema } from './util/afdianSupportRewardSchema.js';
import { ensureAfdianSupportPackageSchema } from './util/afdianSupportPackageSchema.js';
import { ensureMembershipSchema, startMembershipCards } from './util/lifetimeMembership.js';
import { ensureSupportAlipaySchema } from './util/supportAlipaySchema.js';
import { startAlipayReconciliationScheduler } from './util/supportAlipayService.js';
import { startAfdianReconciliationScheduler } from './util/afdianSupportService.js';
import { startSeoPushScheduler } from './util/services/seoPushService.js';
import { ensureAiBonusWalletSchema } from './util/aiBonusWalletSchema.js';
import { ensureAiLevelGiftSchema } from './util/aiLevelGiftSchema.js';
import { ensureToolboxSchema } from './util/toolboxSchema.js';
import { ensureDailyBriefSchema } from './util/dailyBriefSchema.js';
import { knowledgeManorSchemaReady } from './util/services/knowledgeManorSchema.js';
import { knowledgeManorAdminSchemaReady } from './util/services/knowledgeManorAdminSchema.js';
import agentIntegrationRouter, { authenticateAgentRequest } from './router/agentIntegration.js';
import { AGENT_ROUTE } from './util/agentIntegration/requestPolicy.js';

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import pool from './db/index.js';

// 获取 __dirname 的 ES 模块等效写法
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: process.env.DOTENV_CONFIG_PATH || path.resolve(__dirname, '.env') });

// 建立一个Express服务器
const app = express();
app.set('trust proxy', 1);
app.use(requestTraceMiddleware);
// Provider callbacks authenticate with their own signed header before parsing.
// Keep raw device tokens out of account authentication, API logs and attack reports.
app.use(HUAWEI_PUSH_RECEIPT_PATH, huaweiPushReceiptRouter);
// 在 Body 解析、鉴权和安全正则之前提供高上限的匿名来源保护，先挡住明显资源耗尽流量。
app.use(earlyAnonymousRateLimiter);
app.use('/public/forms', publicFormsRouter);
// Only generated bookmark icons are public in the shared uploads directory.
for (const directory of getUploadStaticDirectories(process.env)) {
  const sendIcon = express.static(directory, {
    index: false,
    redirect: false,
    setHeaders(res, file) {
      if (/[/\\]bookmark-icon-[a-f0-9]{64}\.(?:png|ico|jpe?g|webp|gif|svg)$/.test(file))
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  });
  app.use('/uploads', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let fileName;
    try {
      fileName = decodeURIComponent(req.path).slice(1);
    } catch {
      return res.status(404).end();
    }
    return isPublicBookmarkIconFileName(fileName) ? sendIcon(req, res, next) : next();
  });
}
app.use(bodyParser.json({ limit: '10mb', extended: true }));

// 还原可信登录态
app.use(AGENT_ROUTE, authenticateAgentRequest);
app.use((req, res, next) => req.agentAuthorization ? next() : authMiddleware(req, res, next));
// 管理员预览/维护上下文采用显式语义策略；未声明接口默认拒绝。
app.use(adminRoutePolicyMiddleware);
// 账号封禁只拦业务访问，登录/退出等入口继续放行
app.use(accountBanMiddleware);
// 日志记录中间件
app.use(logFunction);
// 全站兜底限流按真实操作者分桶，避免一个页面的并发初始化请求或同一网络下的用户互相误伤。
// 登录、注册等高风险接口仍在各自路由保留更严格的独立限制。
app.use(globalRateLimiter);
// 路由感知的安全检测放在限流之后，避免过量请求先消耗正则、画像和事件计算。
app.use(attackMonitor);

app.use(AGENT_ROUTE, agentIntegrationRouter);
baseRouter.forEach((item) => {
  app.use(item.path, item.router);
});
app.get('/uploads/:fileName', async (req, res) => {
  const fileName = req.params.fileName;
  const userId = (req.resourceUser || req.user)?.id;
  if (await canReadNoteImage({ db: pool, userId, fileName })) {
    return sendNoteImageFile(res, fileName, { preview: Boolean(req.adminContext) });
  }
  if (await canReadAdminNoteImage({ db: pool, req, fileName })) {
    return sendNoteImageFile(res, fileName, { preview: true });
  }
  return res.set('Cache-Control', 'private, no-store').status(404).end();
});
// 必须挂在全部路由之后：兜住未捕获异常，避免默认错误页向客户端回显堆栈。
app.use(httpErrorHandler);

startSessionMaintenance();
// 安全策略与复核接口依赖新增列和策略表，启动监听前先完成幂等迁移，避免首批请求撞上半初始化 Schema。
try {
  await ensureSecurityTables();
} catch (err) {
  console.error('安全模块初始化失败 code=%s，终止启动', stableAgentErrorCode(err));
  process.exit(1);
}
ensureNotificationTable().catch((err) => console.error('通知表初始化失败 code=%s', stableAgentErrorCode(err)));
// 内部设备缓存必须在开始接请求前加载完:否则重启后的空窗期(异步加载未完成)会漏过滤、记下本该跳过的自己人日志(如部署后立刻在内部设备上以游客身份操作)
await initLogExclude().catch((err) => console.error('内部设备过滤初始化失败 code=%s', stableAgentErrorCode(err)));
// 成长中心读取接口必须保持纯只读，因此相关 Schema 在监听 HTTP 前完成，而不是在 GET 内兜底建表。
try {
  await ensurePointsSchema();
  await ensureAiBonusWalletSchema();
  await ensureAiLevelGiftSchema();
  await assertPointsEconomyActivationReady();
  await ensureGrowthTaskSchema();
  await ensureGrowthCenterSchema();
  if (
    (process.env.KNOWLEDGE_MANOR_ENABLED === 'true' || getLeaderboardConfig().openWeek) &&
    (!(await knowledgeManorSchemaReady(pool)) || !(await knowledgeManorAdminSchemaReady(pool)))
  ) {
    throw new Error('KNOWLEDGE_MANOR_SCHEMA_MISSING');
  }
  await assertLeaderboardReady(pool);
  await ensureDailyReviewSchema();
  await assertPointsEarningActivationReady({
    db: pool,
    runtime: getPointsEarningRuntime(),
    campaignRuntime: getPointsCampaignRuntime(),
  });
} catch (err) {
  console.error('成长中心 Schema 初始化失败 code=%s，终止启动', stableAgentErrorCode(err));
  process.exit(1);
}
// 工具箱报价/任务依赖积分收据与 AI 文档表，必须在开始接请求前一次性失败关闭，
// 否则首个用户可能已经预占积分，却在创建输入或任务记录时撞上半初始化 Schema。
try {
  await ensureAiDocumentSchema();
  await ensureToolboxSchema();
} catch (err) {
  console.error('知识工具箱 Schema 初始化失败 code=%s，终止启动', stableAgentErrorCode(err));
  process.exit(1);
}
try {
  await ensureDailyBriefSchema();
} catch (err) {
  console.error('每日简报 Schema 初始化失败 code=%s，终止启动', stableAgentErrorCode(err));
  process.exit(1);
}
try {
  await ensureAfdianSupportSchema();
  await ensureAfdianSupportRewardSchema();
  await ensureAfdianSupportPackageSchema();
  await ensureSupportAlipaySchema();
  await ensureMembershipSchema();
  startMembershipCards();
  await ensureAfdianSupportOrderPurposeBackfill();
} catch (err) {
  console.error('爱发电支持模块 Schema 初始化失败 code=%s，终止启动', stableAgentErrorCode(err));
  process.exit(1);
}
ensureNoteTreeSchema().catch((err) => console.error('笔记页面树初始化失败 code=%s', stableAgentErrorCode(err)));
await ensureBookmarkArchiveSchema().catch((err) =>
  console.error('书签快照表初始化失败 code=%s', stableAgentErrorCode(err)),
);
await ensureOrganizeSchema().catch((err) => {
  console.error('整理中心 Schema 初始化失败 code=%s，整理接口将失败关闭', stableAgentErrorCode(err));
});
ensureFeatureRequestTables().catch((err) =>
  console.error('共建轻笺数据表初始化失败 code=%s', stableAgentErrorCode(err)),
);
const filePreviewSchemaReady = ensureFilePreviewSchema();
filePreviewSchemaReady.catch((err) => console.error('文件预览数据表初始化失败 code=%s', stableAgentErrorCode(err)));
// 治理接口必须先有完整快照/审计表；这里只做幂等 Schema 就绪，不在 HTTP 进程执行任何扫描或清理。
await ensureResourceGovernanceSchema().catch((err) => {
  console.error('资源治理 Schema 初始化失败 code=%s，治理接口将失败关闭', stableAgentErrorCode(err));
});
ensureCommunityChatSchema()
  .then(async () => {
    startCommunityChatImageCleanupScheduler().catch((err) =>
      console.error('社区客厅图片清理调度启动失败 code=%s', stableAgentErrorCode(err)),
    );
    try {
      await filePreviewSchemaReady;
      startCommunityChatFileCleanupScheduler().catch((err) =>
        console.error('社区客厅文件清理调度启动失败 code=%s', stableAgentErrorCode(err)),
      );
    } catch {
      // 文件清理必须等预览表可用，避免原文件先删而派生预览残留；Schema 错误已在上方记录。
    }
    startCommunityChatCustomStickerCleanupScheduler().catch((err) =>
      console.error('社区客厅自定义表情清理调度启动失败 code=%s', stableAgentErrorCode(err)),
    );
  })
  .catch((err) => console.error('社区客厅基础数据表初始化失败 code=%s', stableAgentErrorCode(err)));
// 搜索引擎主动提交：每天把新增或更新的公开帮助地址推给百度与 IndexNow（仅生产运行时）。
startSeoPushScheduler({ db: pool });
startAiProductEventRetentionScheduler().catch((err) =>
  console.error('AI 产品事件清理调度启动失败 code=%s', stableAgentErrorCode(err)),
);
startAiResponseRecoveryCleanupScheduler().catch((err) =>
  console.error('AI 响应恢复清理调度启动失败 code=%s', stableAgentErrorCode(err)),
);
startAiExecutionRecoveryScheduler().catch((err) =>
  console.error('AI Execution 租约回收调度启动失败 code=%s', stableAgentErrorCode(err)),
);
const aiArtifactRetentionConfig = getAiArtifactRetentionConfig();
if (!aiArtifactRetentionConfig.enabledDomains.length && aiArtifactRetentionConfig.invalidDomains.length) {
  console.warn(
    'AI 产物保留清理配置无效 code=AI_ARTIFACT_RETENTION_CONFIG_INVALID domains=%s',
    aiArtifactRetentionConfig.invalidDomains.join(','),
  );
}
if (aiArtifactRetentionConfig.enabledDomains.length) {
  startAiArtifactRetentionScheduler().catch((err) =>
    console.error('AI 产物保留清理调度启动失败 code=%s', stableAgentErrorCode(err)),
  );
}
startAiBalanceSnapshotScheduler();
startAccountDeletionCleanupScheduler().catch((err) =>
  console.error('账号注销清理调度启动失败 code=%s', stableAgentErrorCode(err)),
);
startOperationalLogRetentionScheduler();
startAfdianReconciliationScheduler();
startAlipayReconciliationScheduler();
// 服务器告警：每分钟评估诊断，异常持续 3 分钟才通知 Root（仅生产运行时）。
startInfraAlertScheduler();

// 回收站定时清理（每天凌晨 3:00）
function scheduleTrashCleanup() {
  const now = new Date();
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  next.setHours(3, 0, 0, 0);
  const delay = next.getTime() - now.getTime();

  setTimeout(() => {
    cleanupAllExpiredTrash();
    setInterval(cleanupAllExpiredTrash, 24 * 60 * 60 * 1000);
  }, delay);

  console.log(`[回收站] 定时清理已注册，首次执行: ${next.toLocaleString('zh-CN')}`);
}
scheduleTrashCleanup();

// 安全事件保留期清理（每天凌晨 4:00，错开回收站清理的 3:00，避免同机同时跑）
function scheduleSecurityEventsCleanup() {
  const now = new Date();
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  next.setHours(4, 0, 0, 0);
  const delay = next.getTime() - now.getTime();

  setTimeout(() => {
    cleanupExpiredSecurityEvents();
    setInterval(cleanupExpiredSecurityEvents, 24 * 60 * 60 * 1000);
  }, delay);

  console.log(`[安全] 事件保留期清理已注册，首次执行: ${next.toLocaleString('zh-CN')}`);
}
scheduleSecurityEventsCleanup();

// 成长周报（每周一凌晨 5:00 生成上周报告并推送「系统」通知,错开清理任务的 3:00/4:00）
function scheduleWeeklyReport() {
  if (!notificationSchedulerEnabled()) return;
  const now = new Date();
  const next = new Date(now);
  const daysUntilMonday = (8 - next.getDay()) % 7 || 7; // 下一个周一(getDay: 0=周日,1=周一)
  next.setDate(next.getDate() + daysUntilMonday);
  next.setHours(5, 0, 0, 0);
  const delay = next.getTime() - now.getTime();

  setTimeout(() => {
    generateWeeklyReports();
    setInterval(generateWeeklyReports, 7 * 24 * 60 * 60 * 1000);
  }, delay);

  console.log(`[周报] 定时已注册，首次执行: ${next.toLocaleString('zh-CN')}`);
}
scheduleWeeklyReport();

// 每日 20:00 生成成长提醒(连签将断),晚间提醒当天未签到的用户守住连签
function scheduleGrowthNudges() {
  if (!notificationSchedulerEnabled()) return;
  const now = new Date();
  const next = new Date(now);
  next.setHours(20, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  setTimeout(() => {
    generateGrowthNudges();
    setInterval(generateGrowthNudges, 24 * 60 * 60 * 1000);
  }, next.getTime() - now.getTime());
  console.log(`[成长提醒] 定时已注册,首次执行: ${next.toLocaleString('zh-CN')}`);
}
scheduleGrowthNudges();
startManorNudgeScheduler();
startLeaderboardScheduler();
// 年度报告开放通知（开放后第一周每天 10:00 检查，同一账号最多一条）
scheduleAnnualReportNotices();
// 资料较多且从未备份的账号收到一次备份提醒（每天 10:30 检查，同一账号只发一次）
scheduleDataBackupNudges();
startCommunityFeedScheduler();
startCommunityReviewScheduler();
startPublicResourceReviewScheduler();
startPublicResourceEventScheduler();
if (getTodoPlanFeatureState().schedulerEnabled) {
  startTodoReminderV2Scheduler();
  startTodoSeriesScheduler();
} else {
  console.log('[todo-plan-v2] scheduler disabled by feature flag');
}
startEmailDeliveryLogCleanupScheduler();
startAccountEmailHealthScheduler();
startSignupSourceSurveyScheduler();

// 启动 Express 服务器
// 全局兜底:fire-and-forget 漏 catch 或深层依赖异常时留痕,避免 Node 默认行为下无声崩溃(进程守护由 PM2 负责)。
// unhandledRejection 只记录不退出;uncaughtException 后进程状态不可信,记录后退出交给 PM2 拉起。
process.on('unhandledRejection', (reason) => {
  console.error('[fatal] unhandledRejection code=%s', stableAgentErrorCode(reason));
});
process.on('uncaughtException', (err) => {
  console.error('[fatal] uncaughtException code=%s', stableAgentErrorCode(err));
  process.exit(1);
});

const httpPort = process.env.LIGHTNOTE_LOCAL_TEST === '1' ? localTestPorts().api : 9001;
let listeningReported = false;
const server = app.listen(httpPort, process.env.LIGHTNOTE_LOCAL_TEST === '1' ? '127.0.0.1' : undefined, () => {
  listeningReported = true;
  console.log('服务器已启动：' + new Date().toLocaleString('zh-CN'));
});
registerCommunityChatRealtimeHub(server);

// 端口占用必须是一眼可读的错误。否则它会落进上面的 uncaughtException 兜底,
// 被 stableAgentErrorCode 脱敏成一个看不出原因的码,表现为"重启完前端还连着旧进程"。
// 双栈绑定下 Node 可能先对一个地址族触发 listening、再对另一个报 EADDRINUSE,
// 因此上面那行成功日志可能已经打出去了,这里必须显式否认它,不能让人以为启动成功。
server.on('error', (error) => {
  if (error?.code === 'EADDRINUSE') {
    if (listeningReported) console.error('[启动失败] 上一行「服务器已启动」是误报，进程即将退出。');
    console.error(`[启动失败] 端口 ${httpPort} 已被占用，请先结束原服务后重试。`);
    console.error(`           查看占用：lsof -nP -iTCP:${httpPort} -sTCP:LISTEN`);
    process.exit(1);
  }
  console.error('[启动失败] code=%s', stableAgentErrorCode(error));
  process.exit(1);
});
