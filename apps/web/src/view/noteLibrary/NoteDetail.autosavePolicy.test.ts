import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'NoteDetail.vue'), 'utf8');
const detailDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../components/noteLibrary/detail',
);
const versionHistorySource = fs.readFileSync(path.resolve(detailDirectory, 'NoteVersionHistory.vue'), 'utf8');
const zhLocaleSource = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../i18n/locales/zh-CN-core.ts'),
  'utf8',
);
const enLocaleSource = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../i18n/locales/en-US-core.ts'),
  'utf8',
);

describe('NoteDetail autosave policy', () => {
  it('正文使用 1.5 秒合并窗口，但离开路由前仍强制落库', () => {
    expect(source).toContain('const TEXT_SAVE_DEBOUNCE_DELAY = 1_500');
    expect(source).toContain('timer.value = setTimeout(');
    expect(source).toContain('onBeforeRouteLeave(async (to) =>');
    expect(source).toContain('const saved = await persistBeforeLeave()');
    expect(source).toContain('if (!saved) return false');
    expect(source).toContain("noteWorkspace.libraryRootEntryRequestToken !== null && to.path === '/noteLibrary'");
    expect(source).toContain('const saved = await flushPendingSave()');
  });

  it('没写标题时在保存前自动取标题，只看不改和光标在标题框时不动', () => {
    const start = source.indexOf('function fillUntitledTitle');
    const fill = source.slice(start, source.indexOf('function syncDesktopTitleToNote', start));
    expect(fill).toContain('if (!requestedSaveVersion || readonly.value || isDrawingNote.value) return false');
    expect(fill).toContain('titleInputRef.value?.inputEl === document.activeElement');
    // 用户写过标题后，既不等于默认标题，也不等于上次自动取的标题，就不再改。
    expect(fill).toContain('if (note.title !== autoTitle && !isUntitledNoteTitle(note.title)) return false');
    // 必须先取标题再生成本次保存的快照，否则标题会晚一次保存。
    expect(source).toMatch(/async function saveNote\(isMsg\?: boolean\) \{\n\s+fillUntitledTitle\(\);/);
    // 切换笔记后不能沿用上一篇的自动标题。
    const reset = source.slice(source.indexOf('function resetPerNoteRuntime'), source.indexOf('contentAutosaveReady.value = false', source.indexOf('function resetPerNoteRuntime')));
    expect(reset).toContain("autoTitle = ''");
  });

  it('Command/Ctrl+S 只立即普通保存，不创建手动历史版本', () => {
    const shortcutStart = source.indexOf('const handleKeyDown = (event) =>');
    const shortcutEnd = source.indexOf('function captureTitleBeforeLeave', shortcutStart);
    const shortcutSource = source.slice(shortcutStart, shortcutEnd);

    expect(shortcutSource).toContain('event.preventDefault()');
    expect(shortcutSource).toContain('event.repeat || readonly.value');
    expect(shortcutSource).toContain('void saveImmediately(true)');
    expect(shortcutSource).not.toContain('saveManualVersion');
  });

  it('历史版本按后端 reason 区分手动与自动保存', () => {
    const reasonStart = versionHistorySource.indexOf('function versionReasonLabel');
    const reasonEnd = versionHistorySource.indexOf('onMounted(fetchVersions)', reasonStart);
    const reasonSource = versionHistorySource.slice(reasonStart, reasonEnd);

    expect(reasonSource).toContain("'manual'");
    expect(reasonSource).toContain("normalized === 'drawing_autosave'");
    expect(reasonSource).toContain("knownReasons.has(normalized) ? normalized : 'other'");
    expect(zhLocaleSource).toContain("manual: '手动保存'");
    expect(zhLocaleSource).toContain("other: '其他版本'");
    expect(enLocaleSource).toContain("manual: 'Manual save'");
    expect(enLocaleSource).toContain("other: 'Other version'");
  });

  it('历史版本标题区解释普通保存与版本留档的边界，并在移动端纵向排布', () => {
    expect(versionHistorySource).toContain('<template #title>');
    expect(versionHistorySource).toContain("$t('noteDetail.history.archiveHint')");
    expect(versionHistorySource).toContain('class="note-version-history-title"');
    expect(versionHistorySource).toContain('&.mobile');
    expect(versionHistorySource).toContain('flex-direction: column');
    expect(zhLocaleSource).toContain('普通保存与 Command/Ctrl+S 不会每次生成历史版本');
    expect(enLocaleSource).toContain('regular saves and Command/Ctrl+S do not create one every time');
  });
});
