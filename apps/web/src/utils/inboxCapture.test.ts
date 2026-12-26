import { describe, expect, it, vi } from 'vitest';
import {
  buildCaptureFileMeta,
  buildMarkdownNotePayload,
  detectInboxCaptureType,
  getAvailableQuickCaptureTypes,
  getQuickCaptureInboxTarget,
  hasCaptureBookmarkCandidate,
  isQuickCaptureWorkspaceActive,
  normalizeQuickCaptureType,
  normalizeCaptureUrl,
  readQuickCaptureType,
  rememberQuickCaptureType,
  refreshQuickCaptureStores,
} from './inboxCapture';

describe('inboxCapture', () => {
  it('四种类型均可恢复，游客与代管不会读取或覆盖本人记录', () => {
    const user = { id: 'capture-owner' };
    for (const type of getAvailableQuickCaptureTypes(false)) {
      rememberQuickCaptureType(user, type);
      expect(readQuickCaptureType(user)).toBe(type);
    }
    rememberQuickCaptureType(user, 'file');
    for (const scope of [{ adminContext: {} }, { adminPreview: true }, { role: 'visitor' }, { visitorWorkspace: true }]) {
      const preview = { ...user, ...scope };
      expect(readQuickCaptureType(preview)).toBe('bookmark');
      rememberQuickCaptureType(preview, 'todo');
      expect(readQuickCaptureType(user)).toBe('file');
    }
  });

  it('异常记录或本地存储不可用时回退书签，写入失败不阻断保存', () => {
    const user = { id: 'another-owner' };
    vi.stubGlobal('localStorage', {
      getItem: vi.fn().mockReturnValueOnce('invalid').mockImplementation(() => { throw new Error('blocked'); }),
      setItem: () => { throw new Error('blocked'); },
    });
    try {
      expect(readQuickCaptureType(user)).toBe('bookmark');
      expect(readQuickCaptureType(user)).toBe('bookmark');
      expect(() => rememberQuickCaptureType(user, 'todo')).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('只把完整 http(s) 地址识别为书签并为域名补协议', () => {
    expect(normalizeCaptureUrl('example.com/path')?.href).toBe('https://example.com/path');
    expect(normalizeCaptureUrl('https://boluo66.top')?.protocol).toBe('https:');
    expect(normalizeCaptureUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeCaptureUrl('这是一段普通文字')).toBeNull();
  });

  it('分享文案先识别为书签候选，但不在未确认时静默选定地址', () => {
    const sharedText = '网址放这里：https:// boluo66.top，欢迎体验';
    expect(hasCaptureBookmarkCandidate(sharedText)).toBe(true);
    expect(detectInboxCaptureType(sharedText)).toBe('bookmark');
    expect(normalizeCaptureUrl(sharedText)).toBeNull();
  });

  it('文件优先于网址，普通文本识别为 Markdown 笔记', () => {
    const file = new File(['demo'], 'demo.txt', { type: 'text/plain' });
    expect(detectInboxCaptureType('https://example.com', [file])).toBe('file');
    expect(detectInboxCaptureType('https://example.com')).toBe('bookmark');
    expect(detectInboxCaptureType('# 随手记录')).toBe('note');
    expect(detectInboxCaptureType('12')).toBe('note');
  });

  it('Markdown 笔记保留原文并从首个非空行生成安全短标题', () => {
    const payload = buildMarkdownNotePayload('\n## **今天的想法**\n- 保留正文', '未命名笔记');
    expect(payload).toEqual({
      title: '今天的想法',
      content: '\n## **今天的想法**\n- 保留正文',
      type: 'markdown',
    });
    expect(buildMarkdownNotePayload('   ', '未命名笔记').title).toBe('未命名笔记');
  });

  it('跳过网址和 Markdown 结构行，优先使用标题并清理链接语法', () => {
    expect(buildMarkdownNotePayload('https://example.com\n---\n正文第一句', '未命名笔记').title).toBe('正文第一句');
    expect(buildMarkdownNotePayload('- 临时正文\n# [真正标题](https://example.com)', '未命名笔记').title).toBe(
      '真正标题',
    );
    expect(buildMarkdownNotePayload('```\nconst demo = true\n```', '未命名笔记').title).toBe('const demo = true');
    expect(buildMarkdownNotePayload('```js\nconst demo = true\n```', '未命名笔记').title).toBe('const demo = true');
    expect(buildMarkdownNotePayload('> 引用的一句话', '未命名笔记').title).toBe('引用的一句话');
  });

  it('文件元数据只包含确认上传所需字段', () => {
    const files = [new File(['abc'], '中文.txt', { type: 'text/plain' })];
    expect(buildCaptureFileMeta(files)).toEqual([{ fileName: '中文.txt', fileType: 'text/plain', fileSize: 3 }]);
  });

  it('桌面端和移动端快速添加都提供待办', () => {
    expect(getAvailableQuickCaptureTypes(true)).toEqual(['bookmark', 'note', 'file', 'todo']);
    expect(normalizeQuickCaptureType('todo', true)).toBe('todo');
    expect(getAvailableQuickCaptureTypes(false)).toContain('todo');
    expect(normalizeQuickCaptureType('todo', false)).toBe('todo');
  });

  it('资源整理入口进入整理中心，待办仍进入待办页', () => {
    expect(getQuickCaptureInboxTarget('note', true)).toEqual({ path: '/organize', query: { issue: 'pending' } });
    expect(getQuickCaptureInboxTarget('file', true)).toEqual({ path: '/organize', query: { issue: 'pending' } });
    expect(getQuickCaptureInboxTarget('todo', true)).toEqual({ path: '/inbox', query: { tab: 'todo' } });
    expect(getQuickCaptureInboxTarget('bookmark', false)).toEqual({
      path: '/organize',
      query: { issue: 'pending' },
    });
  });

  it('只在当前可见的待整理或待办工作区刷新对应列表', () => {
    expect(isQuickCaptureWorkspaceActive('note', '/organize', { issue: 'pending' })).toBe(true);
    expect(isQuickCaptureWorkspaceActive('file', '/organize', { issue: 'untagged' })).toBe(false);
    expect(isQuickCaptureWorkspaceActive('bookmark', '/inbox', { tab: 'bookmark' })).toBe(true);
    expect(isQuickCaptureWorkspaceActive('todo', '/inbox', { tab: 'todo' })).toBe(true);
    expect(isQuickCaptureWorkspaceActive('todo', '/inbox', { tab: 'all' })).toBe(false);
  });

  it('快速添加后只刷新对应业务列表，避免待办排序串入待整理请求', async () => {
    const inbox = { refreshList: vi.fn(), refreshCount: vi.fn() };
    const todo = { refreshList: vi.fn(), refreshCount: vi.fn() };

    await refreshQuickCaptureStores('note', true, inbox, todo);
    expect(inbox.refreshList).toHaveBeenCalledTimes(1);
    expect(todo.refreshList).not.toHaveBeenCalled();
    expect(todo.refreshCount).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    await refreshQuickCaptureStores('todo', true, inbox, todo);
    expect(todo.refreshList).toHaveBeenCalledTimes(1);
    expect(inbox.refreshList).not.toHaveBeenCalled();
    expect(inbox.refreshCount).toHaveBeenCalledTimes(1);
  });

  it('不在待处理页时只刷新角标，不额外加载隐藏列表', async () => {
    const inbox = { refreshList: vi.fn(), refreshCount: vi.fn() };
    const todo = { refreshList: vi.fn(), refreshCount: vi.fn() };

    await refreshQuickCaptureStores('todo', false, inbox, todo);

    expect(inbox.refreshCount).toHaveBeenCalledTimes(1);
    expect(todo.refreshCount).toHaveBeenCalledTimes(1);
    expect(inbox.refreshList).not.toHaveBeenCalled();
    expect(todo.refreshList).not.toHaveBeenCalled();
  });
});
