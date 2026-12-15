import { clearBrowserPush } from '@/composables/useBrowserPush';
import { apiBaseGet, apiBasePost, type RequestOptions } from '@/http/request';

const userApi = {
  getUserInfoById(data) {
    return apiBaseGet('/api/user/getUserInfo', data);
  },
  updateUserInfo(user, options?: RequestOptions) {
    return apiBasePost('/api/user/saveUserInfo', user, options);
  },
  markFeatureAnnouncementSeen(payload: { announcementId: string; version: string; opened: boolean }) {
    return apiBasePost('/api/user/feature-announcements/seen', payload, { silent: true });
  },
  saveAdminUserRemark(targetUserId: string, remarkName: string) {
    return apiBasePost('/api/user/admin/remark', { targetUserId, remarkName });
  },
  getAdminUserDetail(userId: string) {
    return apiBasePost('/api/user/admin/detail', { userId });
  },
  updateAdminUser(payload: {
    userId: string;
    alias: string;
    email: string;
    role: string;
    reason: string;
    confirmed: true;
    confirmText: string;
  }) {
    return apiBasePost('/api/user/admin/update', payload);
  },
  disableAdminUser(userId: string, action: { reason: string; confirmed: true; confirmText: string }) {
    return apiBasePost('/api/user/admin/disable', { userId, ...action });
  },
  restoreAdminUser(userId: string, action: { reason: string; confirmed: true; confirmText: string }) {
    return apiBasePost('/api/user/admin/restore', { userId, ...action });
  },
  async logout() {
    await clearBrowserPush().catch(() => {});
    return apiBasePost('/api/user/logout');
  },
  startAdminContext(targetUserId: string, mode: 'readonly' | 'maintain') {
    // 启动失败由用户管理入口统一反馈，避免请求层与页面重复弹出同一条错误。
    return apiBasePost('/api/user/adminContext/start', { targetUserId, mode }, { silent: true });
  },
  getAdminContextStatus() {
    return apiBaseGet('/api/user/adminContext/status');
  },
  endAdminContext(token?: string) {
    return apiBasePost('/api/user/adminContext/end', token ? { contextToken: token } : undefined);
  },
};

export default userApi;
