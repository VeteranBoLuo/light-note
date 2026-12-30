import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import * as handle from '../router_handle/supportHandle.js';

const router = express.Router();

function limiter({ prefix, windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator: (req) => `${prefix}:${req.user?.id || ipKeyGenerator(req.ip || 'unknown')}`,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).send({ data: { code: 'RATE_LIMITED' }, status: 429, msg: '操作过于频繁，请稍后再试' }),
  });
}

const checkoutLimiter = limiter({ prefix: 'afdian-checkout', windowMs: 60 * 60 * 1000, limit: 30 });
const webhookLimiter = limiter({ prefix: 'afdian-webhook', windowMs: 60 * 1000, limit: 120 });
const readLimiter = limiter({ prefix: 'afdian-read', windowMs: 60 * 1000, limit: 120 });
const adminActionLimiter = limiter({ prefix: 'afdian-admin-action', windowMs: 10 * 60 * 1000, limit: 20 });

router.post('/events', readLimiter, handle.events);
router.get('/membership', readLimiter, handle.membershipCenter);
router.post('/membership/daily-ai', readLimiter, handle.claimMemberAi);
router.post('/membership/services', readLimiter, handle.memberServices);
router.get('/membership/auto-check', readLimiter, handle.memberAutoCheck);
router.post('/membership/auto-check', readLimiter, handle.memberAutoCheckUpdate);
router.get('/store/state', readLimiter, handle.storeState);
router.get('/store/orders', readLimiter, handle.storeOrders);
router.get('/campaign-entry', readLimiter, handle.campaignEntry);
router.get('/campaigns/:campaignKey', readLimiter, handle.campaignPresentation);
router.post('/donations', checkoutLimiter, handle.donationCreate);
router.post('/checkout-intents', checkoutLimiter, handle.checkoutCreate);
router.get('/checkout-intents/:intentId', readLimiter, handle.checkoutStatus);
router.post('/checkout-intents/:intentId/resume', readLimiter, handle.checkoutResume);
router.post('/checkout-intents/:intentId/cancel', readLimiter, handle.checkoutCancel);
router.post('/checkout-intents/:intentId/alipay-sync', readLimiter, handle.checkoutAlipaySync);
router.post('/admin/campaigns/:campaignId/visibility', adminActionLimiter, handle.adminCampaignVisibility);
router.get('/catalog', readLimiter, handle.catalog);
router.get('/checkout', checkoutLimiter, handle.checkout);
router.post('/afdian/webhook', webhookLimiter, handle.webhook);
router.post('/alipay/notify', webhookLimiter, express.urlencoded({ extended: false, limit: '16kb', parameterLimit: 80 }), handle.alipayNotify);
router.get('/admin/overview', readLimiter, handle.adminOverview);
router.get('/admin/orders', readLimiter, handle.adminOrders);
router.get('/admin/campaigns', readLimiter, handle.adminCampaigns);
router.get('/admin/campaigns/:campaignId/grants', readLimiter, handle.adminCampaignGrants);
router.post('/admin/campaigns/cost-preview', adminActionLimiter, handle.adminCampaignCostPreview);
router.post('/admin/campaigns', adminActionLimiter, handle.adminCampaignCreate);
router.post('/admin/campaigns/:campaignId/publish', adminActionLimiter, handle.adminCampaignPublish);
router.post('/admin/campaigns/:campaignId/suspend', adminActionLimiter, handle.adminCampaignSuspend);
router.post('/admin/sync', adminActionLimiter, handle.adminSync);
router.post('/admin/orders/:providerOrderNo/reconcile', adminActionLimiter, handle.adminReconcile);
router.post('/admin/orders/:providerOrderNo/reward-approve', adminActionLimiter, handle.adminRewardApprove);

export default router;
