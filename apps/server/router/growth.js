import express from 'express';
import multer from 'multer';
import { ensureUserOrAdminPolicy } from '../util/auth.js';
import { resultData } from '../util/common.js';
import * as growthHandle from '../router_handle/growthHandle.js';
import * as annualReportHandle from '../router_handle/annualReportHandle.js';
import { getLeaderboard, getLeaderboardAvatar, getWeeklyLeaderboardRank } from '../router_handle/leaderboardHandle.js';
import { getKnowledgeManor, getKnowledgeManorAttention, runKnowledgeManorCommand } from '../router_handle/knowledgeManorHandle.js';
import * as manorAdmin from '../router_handle/manorAdminHandle.js';
import { manorReadLimit, manorCommandLimit, manorAdminWriteLimit } from '../util/manorRateLimit.js';

const router = express.Router();

router.get('/manor', manorReadLimit, getKnowledgeManor);
router.get('/manor/attention', manorReadLimit, getKnowledgeManorAttention);
router.post('/manor/commands', manorCommandLimit, runKnowledgeManorCommand);
router.get('/admin/manor/status', manorReadLimit, manorAdmin.getManorAdminStatus);
router.get('/admin/manor/overview', manorReadLimit, manorAdmin.getManorAdminOverview);
router.get('/admin/manor/summary', manorReadLimit, manorAdmin.getManorAdminSummary);
router.get('/admin/manor/players', manorReadLimit, manorAdmin.getManorAdminPlayers);
router.get('/admin/manor/players/:userId', manorReadLimit, manorAdmin.getManorAdminPlayer);
router.get('/admin/manor/operations', manorReadLimit, manorAdmin.getManorAdminOperations);
router.post('/admin/manor/runtime', manorAdminWriteLimit, manorAdmin.updateManorAdminRuntime);

router.get('/me', growthHandle.getMyGrowth);
router.get('/leaderboard', getLeaderboard);
router.get('/leaderboard/weekly-rank', getWeeklyLeaderboardRank);
router.get('/leaderboard/avatar/:communityId', getLeaderboardAvatar);
router.get('/dashboard', growthHandle.getDashboard);
router.get('/tasks', growthHandle.getGrowthTasksHandle);
router.post('/tasks/claim', growthHandle.claimGrowthTaskHandle);
router.get('/heatmap', growthHandle.getHeatmap);
router.get('/ranks', growthHandle.getRanks);
router.post('/checkin', growthHandle.doCheckin);
router.post('/useProtectCard', growthHandle.doUseProtectCard);
router.get('/weeklyReport', growthHandle.getWeeklyReport);
const weeklyCardUpload = multer({ limits: { files: 1, fields: 5, parts: 7, fieldSize: 48_000, fileSize: 2 * 1024 * 1024 } }).single('card');
router.post('/weeklyReport/archive', (req, res, next) => {
  if (!ensureUserOrAdminPolicy(req, res)) return;
  weeklyCardUpload(req, res, (error) => error
    ? res.send(resultData(null, 400, '周报卡或草稿过大，请缩短后重试'))
    : next());
}, growthHandle.saveWeeklyReport);
router.get('/annual-report/status', annualReportHandle.getAnnualReportStatus);
router.get('/annual-report', annualReportHandle.getAnnualReport);
router.post('/annual-report/complete', annualReportHandle.completeAnnualReport);
const annualCardUpload = multer({ limits: { files: 1, fields: 2, parts: 4, fieldSize: 32, fileSize: 6 * 1024 * 1024 } }).single('card');
router.post('/annual-report/archive', (req, res, next) => {
  if (!ensureUserOrAdminPolicy(req, res)) return;
  annualCardUpload(req, res, (error) => error
    ? res.send(resultData({ code: 'ANNUAL_INVALID' }, 400, '请检查年度海报和统计日期后重试'))
    : next());
}, annualReportHandle.archiveAnnualReport);
router.post('/admin/userGrowth', growthHandle.getUserGrowthForAdmin);
router.post('/admin/adjust', growthHandle.doAdminAdjustGrowth);
router.post('/claimDailyBonus', growthHandle.claimDailyBonus);
router.get('/shop', growthHandle.getShop);
router.post('/shop/buy', growthHandle.buyShopItem);
router.get('/inventory', growthHandle.getInventoryHandle);
router.get('/inventory/acquisitions', growthHandle.getInventoryAcquisitionsHandle);
router.post('/item/use', growthHandle.useItemHandle);
router.post('/equipTitle', growthHandle.equipTitleHandle);
router.post('/equipFrame', growthHandle.equipFrameHandle);
router.post('/equipBackground', growthHandle.equipBackgroundHandle);
router.post('/equipChatBubble', growthHandle.equipChatBubbleHandle);
router.get('/lottery', growthHandle.getLottery);
router.get('/lottery/history', growthHandle.getLotteryHistoryHandle);
router.post('/lottery/draw', growthHandle.doDrawLottery);
router.post('/achievement/claim', growthHandle.doClaimAchievement);
router.get('/claimable', growthHandle.getClaimable);
router.post('/claimAll', growthHandle.doClaimAll);
router.get('/preferences', growthHandle.getPreferences);
router.put('/preferences', growthHandle.putPreferences);
router.get('/weekly', growthHandle.getWeekly);
router.post('/weekly/claim', growthHandle.doClaimWeekly);
router.get('/points/log', growthHandle.getMyPointsLog);
router.get('/points/summary', growthHandle.getPointsSummary);
router.put('/preferences/points-goal', growthHandle.putPointsGoal);
router.post('/admin/pointsOverview', growthHandle.getPointsOverviewForAdmin);
router.post('/admin/userPoints', growthHandle.getUserPointsForAdmin);
router.post('/admin/searchUsers', growthHandle.searchUsersForPointsAdmin);
router.post('/admin/grantPoints', growthHandle.doAdminGrantPoints);
router.post('/admin/pointsGovernanceOverview', growthHandle.getPointsGovernanceOverviewForAdmin);
router.post('/admin/pointsGovernanceDailyDetails', growthHandle.getPointsGovernanceDailyDetailsForAdmin);
router.post('/admin/pointsGovernanceSources', growthHandle.getPointsGovernanceSourcesForAdmin);
router.post('/admin/pointsAnomalies', growthHandle.getPointsAnomaliesForAdmin);
router.post('/admin/pointsReconciliation', growthHandle.getPointsReconciliationForAdmin);
router.post('/admin/pointsCorrection', growthHandle.doPointsCorrectionForAdmin);
router.post('/admin/pointsSimulator', growthHandle.simulatePointsPolicyForAdmin);
router.post('/admin/campaigns/list', growthHandle.listPointsCampaignsForAdmin);
router.post('/admin/campaigns/create', growthHandle.createPointsCampaignForAdmin);
router.post('/admin/campaigns/preview', growthHandle.previewPointsCampaignForAdmin);
router.post('/admin/campaigns/freeze', growthHandle.freezePointsCampaignForAdmin);
router.post('/admin/campaigns/confirm', growthHandle.confirmPointsCampaignForAdmin);
router.post('/admin/campaigns/execute', growthHandle.executePointsCampaignForAdmin);
router.post('/admin/campaigns/detail', growthHandle.getPointsCampaignDetailForAdmin);
router.post('/admin/campaigns/delete', growthHandle.deletePointsCampaignForAdmin);
router.post('/notices/read', growthHandle.readNotices);

export default router;
