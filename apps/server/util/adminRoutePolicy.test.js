import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

vi.mock('./adminContextAudit.js', () => ({
  attachAdminContextRequestAudit: vi.fn(),
}));

const { adminRoutePolicyMiddleware, getDeclaredAdminRoutePolicies } = await import('./adminRoutePolicy.js');

function createReq(path, method = 'POST', mode = 'readonly', subjectRole = 'user') {
  return {
    method,
    originalUrl: `/api${path}`,
    adminContext: { id: 'ctx-1', mode, subjectRole },
  };
}

function createRes() {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe('adminRoutePolicyMiddleware', () => {
  it.each(['readonly', 'maintain'])('助手入口、个人内容和任务控制均拒绝 %s 代管', (mode) => {
    for (const [method, suffix] of [
      ['GET', 'entry'],
      ['GET', 'guide'],
      ['POST', 'material'],
      ['GET', 'window'],
      ['POST', 'preferences'],
      ['POST', 'turns'],
      ['GET', 'status'],
      ['POST', 'respond'],
      ['POST', 'stop'],
    ]) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/assistant/' + suffix, method, mode), res, next);
      expect(next, suffix).not.toHaveBeenCalled();
      expect(res.status, suffix).toHaveBeenCalledWith(403);
    }
  });

  it.each(['readonly', 'maintain'])('模型与用量和余额只允许 Root 本人，拒绝 %s 代管', (mode) => {
    for (const suffix of ['usage', 'usage/balance']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/admin/ai-operations/assistant/' + suffix, 'POST', mode), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    }
  });

  it.each(['readonly', 'maintain'])('会员每日 AI 领取拒绝 %s 代管', (mode) => {
    const next = vi.fn(), res = createRes();
    adminRoutePolicyMiddleware(createReq('/support/membership/daily-ai', 'POST', mode), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it.each(['readonly', 'maintain'])('管理员私有头像拒绝 %s 代管上下文', (mode) => {
    const next = vi.fn(), res = createRes();
    adminRoutePolicyMiddleware(createReq('/user/admin/avatar?userId=target', 'GET', mode), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
  it.each(['readonly', 'maintain'])('更换邮箱全部入口拒绝 %s 代管', (mode) => {
    for (const [method, suffix] of [['GET', 'status'], ['POST', 'request'], ['POST', 'confirm']]) {
      const next = vi.fn(), res = createRes();
      adminRoutePolicyMiddleware(createReq(`/user/email-change/${suffix}`, method, mode), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    }
  });
  it.each(['readonly', 'maintain'])('GitHub 绑定确认拒绝 %s 代管', (mode) => {
    const next = vi.fn(), res = createRes();
    adminRoutePolicyMiddleware(createReq('/user/github/bind', 'POST', mode), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
  it.each(['readonly', 'maintain'])('全部公开资源接口拒绝 %s 代管', (mode) => {
    const id = '10000000-0000-4000-8000-000000000001';
    for (const [method, path] of [
      ['GET', 'capabilities'],
      ['GET', 'workspace'],
      ['GET', 'saved-source'],
      ['GET', 'search'],
      ['POST', 'search/combined'],
      ['GET', id],
      ['POST', id + '/save'],
      ['POST', 'submit'],
      ['POST', 'batch/preview'],
      ['POST', 'batch'],
      ['POST', 'moderation/batch'],
      ['GET', 'own'],
      ['POST', 'own/resolve'],
      ['GET', 'moderation'],
      ['POST', 'moderation/' + id + '/decide'],
      ['GET', 'moderation/reports/' + id],
      ['GET', 'moderation/' + id + '/history'],
    ]) {
      const next = vi.fn(),
        res = createRes();
      adminRoutePolicyMiddleware(createReq('/public-resources/' + path, method, mode), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    }
  });
  it.each(['readonly', 'maintain'])('allows only explicit community preview reads in %s', (mode) => {
    for (const path of [
      '/community/feed/capabilities',
      '/community/topics',
      '/community/topics/autumn',
      '/community/posts',
      '/community/posts/post',
      '/community/comments',
      '/community/comments/context',
      '/community/profiles/person',
      '/community/relations',
      '/community/resources/resource',
      '/community/images/image',
      '/community/posts/post/avatar',
      '/community/posts/post/html',
      '/community/profiles/person/avatar',
    ]) {
      const next = vi.fn();
      adminRoutePolicyMiddleware(createReq(path, 'GET', mode), createRes(), next);
      expect(next, path).toHaveBeenCalledOnce();
    }
    for (const [method, path] of [
      ['GET', '/community/profiles/options/me'],
      ['GET', '/community/posts/post/saved'],
      ['GET', '/community/unknown'],
      ['POST', '/community/posts'],
      ['POST', '/community/posts/html'],
      ['PUT', '/community/moderation/posts/pin'],
      ['PUT', '/community-chat/rooms/general/read'],
      ['POST', '/community-chat/presence'],
      ['POST', '/growth/claimAll'],
    ]) {
      const next = vi.fn();
      adminRoutePolicyMiddleware(createReq(path, method, mode), createRes(), next);
      expect(next, path).not.toHaveBeenCalled();
    }
  });

  it.each(['readonly', 'maintain'])('项目删除拒绝 %s 代管上下文', (mode) => {
    const next = vi.fn();
    const res = createRes();
    adminRoutePolicyMiddleware(createReq('/toolbox/workspaces/project', 'DELETE', mode), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
  it('所有现有业务路由都显式声明策略', () => {
    const dirname = path.dirname(fileURLToPath(import.meta.url));
    const routerDir = path.resolve(dirname, '../router');
    const prefixes = {
      'assistant.js': '/assistant',
      'bookmark.js': '/bookmark',
      'adminAiOperations.js': '/admin/ai-operations',
      'chat.js': '/chat',
      'common.js': '/common',
      'dailyReview.js': '/daily-review',
      'file.js': '/file',
      'featureRequest.js': '/featureRequest',
      'growth.js': '/growth',
      'inbox.js': '/inbox',
      'infra.js': '/infra',
      'todo.js': '/todo',
      'toolbox.js': '/toolbox',
      'json.js': '/json',
      'knowledgeBase.js': '/knowledgeBase',
      'noteLibrary.js': '/note',
      'notification.js': '/notification',
      'opinion.js': '/opinion',
      'organize.js': '/organize',
      'resourceGovernance.js': '/resource-governance',
      'search.js': '/search',
      'publicResources.js': '/public-resources',
      'security.js': '/security',
      'seo.js': '',
      'support.js': '/support',
      'trash.js': '/trash',
      'updateLog.js': '/updateLog',
      'user.js': '/user',
      'workbench.js': '/workbench',
    };
    const declared = getDeclaredAdminRoutePolicies();
    const missing = [];
    for (const [file, prefix] of Object.entries(prefixes)) {
      const source = fs.readFileSync(path.join(routerDir, file), 'utf8').replace(/^\s*\/\/.*$/gm, '');
      const matcher = /router\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g;
      for (const match of source.matchAll(matcher)) {
        const key = `${match[1].toUpperCase()} ${prefix}${match[2]}`;
        if (!declared.has(key)) missing.push(key);
      }
    }
    expect(missing).toEqual([]);
  });

  it('管理员私有用户备注不允许在目标用户代管上下文中写入', () => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/user/admin/remark', 'POST', mode), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
    }
  });

  it('工具箱结果可随主体只读检查，但报价、扣积分、取消和保存均不可代执行', () => {
    for (const path of [
      '/toolbox/home',
      '/toolbox/jobs/job-1',
      '/toolbox/artifacts/artifact-1',
      '/toolbox/workspaces/workspace-1',
    ]) {
      const next = vi.fn();
      adminRoutePolicyMiddleware(createReq(path, 'GET', 'readonly'), createRes(), next);
      expect(next).toHaveBeenCalledTimes(1);
    }
    for (const path of [
      '/toolbox/quotes',
      '/toolbox/workspaces',
      '/toolbox/workspaces/workspace-1/resources',
      '/toolbox/workspaces/workspace-1/sessions',
      '/toolbox/workspaces/workspace-1/open',
      '/toolbox/jobs',
      '/toolbox/jobs/job-1/cancel',
      '/toolbox/artifacts/artifact-1/save',
    ]) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq(path, 'POST', 'maintain'), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
    }
  });

  it('插件授权与授权码交换不能在管理员代管上下文中代表目标用户执行', () => {
    for (const mode of ['readonly', 'maintain']) {
      for (const path of ['/user/extension/authorize', '/user/extension/exchange']) {
        const next = vi.fn();
        const res = createRes();
        adminRoutePolicyMiddleware(createReq(path, 'POST', mode), res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }),
        );
      }
    }
  });

  it('功能公告已读只能写入真实登录账号，管理员代管上下文不能代点', () => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/user/feature-announcements/seen', 'POST', mode), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
    }
  });

  it('资源治理查询、重试和取消在任何代管上下文都失败关闭', () => {
    for (const [method, path] of [
      ['POST', '/resource-governance/findings/query'],
      ['POST', '/resource-governance/invalid-owners/cleanup'],
      ['GET', '/resource-governance/jobs/job-1'],
      ['POST', '/resource-governance/jobs/job-1/retry'],
      ['POST', '/resource-governance/jobs/job-1/cancel'],
    ]) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq(path, method, 'maintain'), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
    }
  });

  it('服务器指标、日志和动作在任何管理员代管上下文都失败关闭', () => {
    for (const [method, path] of [
      ['GET', '/infra/dashboard'],
      ['GET', '/infra/diagnostics'],
      ['GET', '/infra/services'],
      ['GET', '/infra/storage'],
      ['GET', '/infra/security'],
      ['GET', '/infra/logs/nginx'],
      ['POST', '/infra/actions'],
      ['POST', '/infra/silences'],
      ['POST', '/infra/silences/remove'],
    ]) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq(path, method, 'maintain'), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
    }
  });

  it('批量补存档仅在可维护时允许写入', () => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      adminRoutePolicyMiddleware(createReq('/bookmark/batchArchive', 'POST', mode), createRes(), next);
      expect(next).toHaveBeenCalledTimes(mode === 'maintain' ? 1 : 0);
    }
  });

  it.each(['/bookmark/getBookmarkList', '/bookmark/getArchiveStates', '/bookmark/getArchiveBatchProgress', '/bookmark/previewArchiveBatch'])('%s 在 readonly 与 maintain 模式都放行', (path) => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      adminRoutePolicyMiddleware(createReq(path, 'POST', mode), createRes(), next);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });

  it('整理中心查询在 readonly 与 maintain 模式放行，动态问题路径也能命中声明', () => {
    for (const mode of ['readonly', 'maintain']) {
      for (const [method, path] of [
        ['GET', '/organize/suggestions/workspace'],
        ['GET', '/organize/suggestions/runs/run-1/items/suggestion-1/archive-preview'],
        ['GET', '/organize/summary'],
        ['GET', '/organize/issues/untagged'],
        ['GET', '/organize/duplicate-bookmarks/group-1/preview'],
        ['GET', '/organize/bookmark-health'],
      ]) {
        const next = vi.fn();
        const res = createRes();
        adminRoutePolicyMiddleware(createReq(path, method, mode), res, next);
        expect(next).toHaveBeenCalledTimes(1);
        expect(res.json).not.toHaveBeenCalled();
      }
    }
  });

  it('整理建议的批量应用在两种代管模式都失败关闭', () => {
    for (const mode of ['readonly', 'maintain']) {
      for (const [method, path] of [['POST', '/organize/suggestions/runs/run-1/apply-batch']]) {
        const next = vi.fn();
        const res = createRes();
        adminRoutePolicyMiddleware(createReq(path, method, mode), res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }),
        );
      }
    }
  });

  it('整理中心写操作在 readonly 阻断、maintain 放行，动态资源路径也能命中声明', () => {
    for (const [method, path] of [
      ['POST', '/organize/untagged/ignore'],
      ['DELETE', '/organize/untagged/ignore'],
      ['POST', '/organize/duplicate-bookmarks/group-1/resolve'],
      ['POST', '/organize/duplicate-bookmarks/group-1/ignore'],
      ['DELETE', '/organize/duplicate-bookmarks/group-1/ignore'],
      ['POST', '/organize/bookmark-health/scan'],
      ['POST', '/organize/bookmark-health/bookmark-1/recheck'],
      ['POST', '/organize/bookmark-health/bookmark-1/mark-normal'],
      ['DELETE', '/organize/bookmark-health/bookmark-1/mark-normal'],
    ]) {
      const readonlyNext = vi.fn();
      const readonlyRes = createRes();
      adminRoutePolicyMiddleware(createReq(path, method, 'readonly'), readonlyRes, readonlyNext);
      expect(readonlyNext).not.toHaveBeenCalled();
      expect(readonlyRes.status).toHaveBeenCalledWith(403);
      expect(readonlyRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ data: { code: 'ADMIN_PREVIEW_READONLY' } }),
      );

      const maintainNext = vi.fn();
      const maintainRes = createRes();
      adminRoutePolicyMiddleware(createReq(path, method, 'maintain'), maintainRes, maintainNext);
      expect(maintainNext).toHaveBeenCalledTimes(1);
      expect(maintainRes.json).not.toHaveBeenCalled();
    }
  });

  it('批量导出笔记读取在 readonly 与 maintain 模式都放行', () => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/note/getNotesForExport', 'POST', mode), res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.json).not.toHaveBeenCalled();
    }
  });

  it('卡片缩略图动态 GET 路径在 readonly 与 maintain 模式都按只读接口放行', () => {
    const fileName = `${'a'.repeat(64)}.webp`;
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq(`/note/image-thumbnail/${fileName}`, 'GET', mode), res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.json).not.toHaveBeenCalled();
    }
  });

  it('手绘位图缩略图读取按只读接口放行，上传仍受内容写权限约束', () => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/note/drawing-thumbnail/drawing-1/4.webp', 'GET', mode), res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.json).not.toHaveBeenCalled();
    }

    const headNext = vi.fn();
    const headRes = createRes();
    adminRoutePolicyMiddleware(
      createReq('/note/drawing-thumbnail/drawing-1/4.webp', 'HEAD', 'maintain'),
      headRes,
      headNext,
    );
    expect(headNext).toHaveBeenCalledTimes(1);
    expect(headRes.json).not.toHaveBeenCalled();

    const readonlyNext = vi.fn();
    const readonlyRes = createRes();
    adminRoutePolicyMiddleware(
      createReq('/note/uploadDrawingThumbnail', 'POST', 'readonly'),
      readonlyRes,
      readonlyNext,
    );
    expect(readonlyNext).not.toHaveBeenCalled();
    expect(readonlyRes.json).toHaveBeenCalled();
  });

  it('原生通知同步拒绝只读和维护代操作上下文', () => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/notification/native/sync', 'POST', mode), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    }
  });

  it('管理员预览时放行目标用户的通知查询', () => {
    for (const path of ['/notification/list', '/notification/unreadCount']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq(path), res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.json).not.toHaveBeenCalled();
    }
  });

  it('聊天室访问能力与房间角标查询只读放行，不包含推进已读位置的接口', () => {
    const declared = getDeclaredAdminRoutePolicies();
    for (const path of ['/community-chat/access', '/community-chat/rooms']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq(path, 'GET'), res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.json).not.toHaveBeenCalled();
    }
    expect(declared.has('PUT /community-chat/rooms/:slug/read')).toBe(false);
  });

  it('管理员预览时通知状态写入降级为空操作', () => {
    for (const path of ['/notification/markRead', '/notification/markAllRead', '/notification/delete']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq(path), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { noop: true, adminContext: true } }));
    }
  });

  it('readonly 模式拒绝内容写入并返回稳定错误码', () => {
    const next = vi.fn();
    const res = createRes();
    adminRoutePolicyMiddleware(createReq('/note/updateNote'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_PREVIEW_READONLY' } }));
  });

  it('只读代看允许临时图片预览，仍拒绝创建持久预览任务', () => {
    const next = vi.fn();
    adminRoutePolicyMiddleware(createReq('/file/preview/temporary-image'), createRes(), next);
    expect(next).toHaveBeenCalledTimes(1);

    const res = createRes();
    adminRoutePolicyMiddleware(createReq('/file/preview/prepare'), res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_PREVIEW_READONLY' } }));
  });

  it('笔记公开分享不允许管理员代替目标用户创建、撤销或轮换', () => {
    for (const mode of ['readonly', 'maintain']) {
      for (const path of ['/note/share/create', '/note/share/revoke', '/note/share/delete', '/note/share/copy', '/note/share/rotate']) {
        const next = vi.fn();
        const res = createRes();
        adminRoutePolicyMiddleware(createReq(path, 'POST', mode), res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }),
        );
      }
    }
  });

  it('待办日历范围补齐属于账号写入，管理员代管上下文不能替目标用户生成实例', () => {
    for (const mode of ['readonly', 'maintain']) {
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(createReq('/todo/v2/calendar-range', 'POST', mode), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
    }
  });

  it('管理员上下文可读取目标账号成长数据，但成长权益写入始终拒绝', () => {
    for (const path of [
      '/growth/me',
      '/growth/dashboard',
      '/growth/tasks',
      '/growth/ranks',
      '/growth/weeklyReport',
      '/growth/heatmap',
      '/growth/shop',
      '/growth/inventory',
      '/growth/inventory/acquisitions',
      '/growth/lottery',
      '/growth/lottery/history',
      '/growth/claimable',
      '/growth/preferences',
      '/growth/weekly',
      '/growth/points/log',
    ]) {
      const next = vi.fn();
      adminRoutePolicyMiddleware(createReq(path, 'GET', 'readonly'), createRes(), next);
      expect(next).toHaveBeenCalledTimes(1);
    }

    for (const mode of ['readonly', 'maintain']) {
      for (const path of [
        '/growth/checkin',
        '/growth/tasks/claim',
        '/growth/shop/buy',
        '/growth/lottery/draw',
        '/growth/achievement/claim',
        '/growth/claimAll',
        '/growth/weekly/claim',
      ]) {
        const next = vi.fn();
        const res = createRes();
        adminRoutePolicyMiddleware(createReq(path, 'POST', mode), res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
      }
      const preferencesNext = vi.fn();
      const preferencesRes = createRes();
      adminRoutePolicyMiddleware(createReq('/growth/preferences', 'PUT', mode), preferencesRes, preferencesNext);
      expect(preferencesNext).not.toHaveBeenCalled();
      expect(preferencesRes.status).toHaveBeenCalledWith(403);
    }
  });

  it('管理员可只读检查已有每日回顾，但不能替目标账号生成、处理或跳过', () => {
    for (const mode of ['readonly', 'maintain']) {
      const readNext = vi.fn();
      adminRoutePolicyMiddleware(createReq('/daily-review/today', 'GET', mode), createRes(), readNext);
      expect(readNext).toHaveBeenCalledTimes(1);

      for (const path of [
        '/daily-review/today/ensure',
        '/daily-review/today/action',
        '/daily-review/items/3412f2d3-22a2-49b5-9485-5653c5eb8e62/action',
      ]) {
        const next = vi.fn();
        const res = createRes();
        adminRoutePolicyMiddleware(createReq(path, 'POST', mode), res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
      }
    }
  });

  it('管理员可读取目标账号已有简报，但不能替目标账号自动生成、手动更新或修改开关', () => {
    for (const mode of ['readonly', 'maintain']) {
      for (const path of ['/workbench/daily-brief', '/workbench/daily-brief/preference']) {
        const next = vi.fn();
        adminRoutePolicyMiddleware(createReq(path, 'GET', mode), createRes(), next);
        expect(next).toHaveBeenCalledTimes(1);
      }

      for (const path of ['/workbench/daily-brief/ensure', '/workbench/daily-brief/refresh']) {
        const next = vi.fn();
        const res = createRes();
        adminRoutePolicyMiddleware(createReq(path, 'POST', mode), res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
      }

      const preferenceNext = vi.fn();
      const preferenceRes = createRes();
      adminRoutePolicyMiddleware(
        createReq('/workbench/daily-brief/preference', 'PUT', mode),
        preferenceRes,
        preferenceNext,
      );
      expect(preferenceNext).not.toHaveBeenCalled();
      expect(preferenceRes.status).toHaveBeenCalledWith(403);
    }
  });

  it('maintain 模式放行可逆内容写入并抑制成长/转化副作用', () => {
    for (const path of ['/bookmark/updateBookmark', '/file/clearFolderFiles']) {
      const next = vi.fn();
      const req = createReq(path, 'POST', 'maintain');
      adminRoutePolicyMiddleware(req, createRes(), next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(req.suppressUserRewards).toBe(true);
      expect(req.suppressConversionTracking).toBe(true);
    }
  });

  it('游客维护上下文允许云空间可逆写入并继续抑制副作用', () => {
    const next = vi.fn();
    const req = createReq('/file/uploadFiles', 'POST', 'maintain', 'visitor');
    adminRoutePolicyMiddleware(req, createRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.suppressUserRewards).toBe(true);
    expect(req.suppressConversionTracking).toBe(true);
    expect(req.isVisitorWorkspaceContentWrite).toBe(true);
  });

  it('游客维护上下文仍拒绝永久删除等不可逆操作', () => {
    const next = vi.fn();
    const res = createRes();
    adminRoutePolicyMiddleware(createReq('/trash/permanentDelete', 'POST', 'maintain', 'visitor'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
  });

  it('后台轮询/埋点在上下文内降级为空操作', () => {
    const next = vi.fn();
    const res = createRes();
    adminRoutePolicyMiddleware(createReq('/common/recordConversion'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { noop: true, adminContext: true } }));
  });

  it('未声明接口默认拒绝', () => {
    const next = vi.fn();
    const res = createRes();
    adminRoutePolicyMiddleware(createReq('/unknown/action'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_CONTEXT_POLICY_MISSING' } }));
  });
});

it.each(['pause', 'resume'])('整理 %s 不能在管理员代管中消耗目标账号额度', (action) => {
  const next = vi.fn(),
    res = createRes();
  adminRoutePolicyMiddleware(createReq(`/organize/suggestions/runs/run-1/${action}`, 'POST', 'maintain'), res, next);
  expect(next).not.toHaveBeenCalled();
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_MAINTENANCE_FORBIDDEN' } }));
});

it.each(['managedUploadBatch', 'prepareManagedUpload', 'confirmManagedUpload', 'abortManagedUpload', 'setFilePin'])(
  '文件写接口 %s 保持统一的代管权限及奖励边界',
  (operation) => {
    for (const subjectRole of ['user', 'visitor']) {
      const readonly = createReq(`/file/${operation}`, 'POST', 'readonly', subjectRole);
      const denied = createRes();
      const blockedNext = vi.fn();
      adminRoutePolicyMiddleware(readonly, denied, blockedNext);
      expect(blockedNext).not.toHaveBeenCalled();
      expect(denied.status).toHaveBeenCalledWith(403);
      expect(denied.json).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'ADMIN_PREVIEW_READONLY' } }));

      const maintain = createReq(`/file/${operation}`, 'POST', 'maintain', subjectRole);
      const allowedNext = vi.fn();
      adminRoutePolicyMiddleware(maintain, createRes(), allowedNext);
      expect(allowedNext).toHaveBeenCalledOnce();
      expect(maintain.adminCapability.policy).toBe('content_write');
      expect(maintain.suppressUserRewards).toBe(true);
      expect(maintain.suppressConversionTracking).toBe(true);
      expect(maintain.isVisitorWorkspaceContentWrite).toBe(subjectRole === 'visitor');
    }
  },
);

const visitorOrganizePaths = [
  '/organize/suggestions/previews',
  ...['start', 'pause', 'resume', 'cancel', 'retry-preview', 'apply-batch'].map(
    (action) => `/organize/suggestions/runs/run-1/${action}`,
  ),
  '/organize/suggestions/runs/run-1/items/item-1/actions',
];
it.each(visitorOrganizePaths)('游客整理维护权限矩阵 %s', (path) => {
  for (const role of ['visitor', 'user', 'test', 'root']) {
    for (const mode of ['readonly', 'maintain']) {
      const req = createReq(path, 'POST', mode, role);
      const next = vi.fn();
      const res = createRes();
      adminRoutePolicyMiddleware(req, res, next);
      if (role === 'visitor' && mode === 'maintain') {
        expect(next).toHaveBeenCalledOnce();
        expect(req.suppressUserRewards).toBe(true);
        expect(req.suppressConversionTracking).toBe(true);
        expect(req.isVisitorWorkspaceContentWrite).toBe(true);
      } else {
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
      }
    }
  }
});
