import express from 'express';
import rateLimit from 'express-rate-limit';
const router = express.Router();

import dataExports from './dataExports.js';
router.use('/dataExports', dataExports);
import dataRestore from './dataRestore.js';
router.use('/dataRestore', dataRestore);

import * as userHandle from '../router_handle/userHandle.js';
import * as accountEmailHandle from '../router_handle/accountEmailHandle.js';
import { saveAdminUserRemark } from '../router_handle/adminUserRemarkHandle.js';
import { disableAdminUser, restoreAdminUser, updateAdminUser } from '../router_handle/adminUserOperationsHandle.js';

const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 8,
  message: { data: null, status: 429, msg: '登录尝试过于频繁，请5分钟后再试' },
});

// 注册限流:注册本该很少见,按 IP 每小时最多 10 次,防脚本批量刷号(每次注册还写 seed 数据)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { data: null, status: 429, msg: '注册过于频繁，请稍后再试' },
});

// 发送邮件验证码限流:每 IP 每 10 分钟 5 次,防 SMTP 被滥用轰炸他人邮箱
const sendEmailLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  message: { data: null, status: 429, msg: '验证码发送过于频繁，请稍后再试' },
});

// 校验验证码限流:每 IP 每 10 分钟 10 次,防 6 位重置码被暴力枚举(码本身 5 分钟过期)
const verifyCodeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { data: null, status: 429, msg: '尝试次数过多，请稍后再试' },
});

const accountDeletionCodeLimiter = rateLimit({
  windowMs: 30 * 60 * 1000,
  max: 3,
  message: { data: null, status: 429, msg: '注销验证码发送过于频繁，请稍后再试' },
});

const accountDeletionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { data: null, status: 429, msg: '注销验证尝试次数过多，请稍后再试' },
});

const githubOAuthStartLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: { data: null, status: 429, msg: 'GitHub 授权请求过于频繁，请稍后再试' },
});

const githubOAuthCallbackLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 12,
  message: { data: null, status: 429, msg: 'GitHub 登录尝试过于频繁，请稍后再试' },
});

const extensionAuthorizeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: { data: null, status: 429, msg: '插件授权请求过于频繁，请稍后再试' },
});

const extensionExchangeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: { data: null, status: 429, msg: '插件登录尝试过于频繁，请稍后再试' },
});

router.post('/login', loginLimiter, userHandle.login);

router.get('/getUserInfo', userHandle.getUserInfo);

router.get('/me', userHandle.me);

router.post('/adminContext/start', userHandle.startAdminContext);

router.get('/adminContext/status', userHandle.getAdminContextStatus);

router.post('/adminContext/end', userHandle.endAdminContext);

router.post('/getUserList', userHandle.getUserList);

router.get('/admin/avatar', userHandle.getAdminUserAvatar);

router.post('/admin/detail', userHandle.getUserAdminDetail);

router.post('/admin/remark', saveAdminUserRemark);

router.post('/admin/update', updateAdminUser);

router.post('/admin/disable', disableAdminUser);

router.post('/admin/restore', restoreAdminUser);

router.post('/registerUser', registerLimiter, userHandle.registerUser);

router.post('/saveUserInfo', userHandle.saveUserInfo);

router.post('/feature-announcements/seen', userHandle.markFeatureAnnouncementSeen);


router.post('/github/authorize', githubOAuthStartLimiter, userHandle.startGithubOAuth);

router.post('/github', githubOAuthCallbackLimiter, userHandle.github);
router.post('/github/bind', githubOAuthCallbackLimiter, userHandle.bindGithub);

router.post('/extension/authorize', extensionAuthorizeLimiter, userHandle.authorizeExtension);

router.post('/extension/exchange', extensionExchangeLimiter, userHandle.exchangeExtensionAuthorization);

router.post('/logout', userHandle.logout);

router.post('/configPassword', verifyCodeLimiter, userHandle.configPassword);

router.get('/email-change/status', accountEmailHandle.status);
router.post('/email-change/request', sendEmailLimiter, accountEmailHandle.requestCode);
router.post('/email-change/confirm', verifyCodeLimiter, accountEmailHandle.confirm);

router.post('/getMySessions', userHandle.getMySessions);

router.post('/revokeSession', userHandle.revokeSession);

router.post('/requestAccountDeletionCode', accountDeletionCodeLimiter, userHandle.requestAccountDeletionCode);

router.post('/deleteMyAccount', accountDeletionLimiter, userHandle.deleteMyAccount);

router.post('/sendEmail', sendEmailLimiter, userHandle.sendEmail);

router.post('/verifyCode', verifyCodeLimiter, userHandle.verifyCode);

router.post('/appeal', userHandle.submitAppeal);

router.post('/exportData', userHandle.exportData);
router.post('/importData', userHandle.importData);

export default router;
