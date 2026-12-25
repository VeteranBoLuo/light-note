import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
import type { MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
import icon from '@/config/icon';

/**
 * 资料类菜单（笔记、书签、文件、文件夹、标签）的统一定义：同一操作在各入口同名、同图标、同顺序。
 * 页面只声明自己有哪些操作；个别名称不同时用 label 覆盖（如「新建子文件夹」）。
 */
const GROUPS = [
  {
    openPage: ['note.openPageBody', icon.noteTree.openPage],
    browseChildren: ['note.browseChildPages', icon.noteTree.sidebarOpen],
    openTagSpace: ['tagSpace.openTagSpace', icon.resource.tag],
    reference: ['note.reference.referenceThisNote', icon.noteTree.reference],
    openWindow: ['note.reference.openInNewWindow', icon.noteTree.openPage],
    locate: ['resourceCenter.locateFile', icon.toolbox.locate],
  },
  {
    pin: ['common.pin', icon.contextMenu.pin],
    rename: ['common.reName', icon.cloudSpace.rename],
    edit: ['common.edit', icon.table_edit],
    tags: ['note.relateTags', icon.manage_categoryBtn_tag],
    move: ['note.moveThisPage', icon.cloudSpace.moveFile],
  },
  {
    createChild: ['note.newChildPage', icon.common.add],
    addBookmark: ['home.menuAddBookmark', icon.manage_categoryBtn_bookmark],
    attach: ['note.addExistingPages', icon.noteTree.attachPage],
    import: ['noteTransfer.importHere', icon.noteTree.importPage],
    upload: ['cloudSpace.uploadFile', icon.file_upload],
  },
  {
    ask: ['materialReview.title', icon.ai.summary],
    joinProject: ['toolbox.project.join', icon.toolbox.joinProject],
    inbox: ['inbox.addExisting', icon.contextMenu.inbox],
  },
  {
    history: ['noteDetail.history.entry', icon.noteDetail.history],
    saveTemplate: ['note.saveAsTemplate', icon.noteDetail.template],
    manageTemplates: ['note.templateManager.title', icon.noteDetail.template],
  },
  {
    archive: ['resourceCenter.readArchive', icon.bookmarkManage.snapshot],
    copyLink: ['common.copyLink', icon.cloudSpace.preview.copy],
    share: ['noteShare.shareAction', icon.cloudSpace.share],
    export: ['noteTransfer.export', icon.noteDetail.exportLine],
    download: ['cloudSpace.download', icon.cloudSpace.download],
  },
  {
    clearFiles: ['cloudSpace.clearFolderFilesAction', icon.table_delete],
    trash: ['note.moveToTrash', icon.table_delete],
    delete: ['common.delete', icon.table_delete],
  },
] as const satisfies readonly Record<string, readonly [label: string, icon: string]>[];

type KeysOfUnion<T> = T extends unknown ? keyof T : never;
export type ResourceActionId = KeysOfUnion<(typeof GROUPS)[number]>;

export interface ResourceActionEntry {
  /** 菜单选中时回传的 key，默认与操作 ID 相同。 */
  key?: string;
  label?: string;
  icon?: string;
  disabled?: boolean;
  /** 已置顶、已加入待整理：显示相反的操作。 */
  active?: boolean;
}

/** 值为 false / undefined 的操作不显示；传入顺序不影响菜单顺序。 */
export type ResourceActionMap = Partial<Record<ResourceActionId, ResourceActionEntry | boolean | undefined>>;

const DANGER = GROUPS.length - 1;

export function resourceActionMenu(t: (key: string) => string, actions: ResourceActionMap): BActionMenuItem[] {
  const groups: BActionMenuItem[][] = [];
  GROUPS.forEach((definitions, index) => {
    const items = Object.entries(definitions).flatMap(([id, [label, glyph]]) => {
      const entry = actions[id as ResourceActionId];
      if (!entry) return [];
      const { key = id, active, ...override } = entry === true ? ({} as ResourceActionEntry) : entry;
      const inverse: Partial<BActionMenuItem> =
        active && id === 'pin'
          ? { label: t('common.unpin'), icon: icon.contextMenu.unpin }
          : active && id === 'inbox'
            ? { label: t('inbox.removeExisting') }
            : {};
      const item: BActionMenuItem = { key, label: t(label), icon: glyph, ...inverse, ...override };
      if (index === DANGER) item.danger = true;
      return [item];
    });
    if (!items.length) return;
    // 只有一项的分组并入上一组，避免分隔线把菜单切碎；危险操作始终单独一组。
    if (items.length === 1 && index !== DANGER && groups.length) groups[groups.length - 1].push(...items);
    else groups.push(items);
  });
  return groups.flatMap((items, index) => (index ? [{ key: `divider-${index}`, divider: true }, ...items] : items));
}

/** 手机抽屉用 dividerBefore 表示分隔线。 */
export function toMobilePageActions(items: BActionMenuItem[]): MobilePageActionItem[] {
  let dividerBefore = false;
  return items.flatMap((item) => {
    if (item.divider) {
      dividerBefore = true;
      return [];
    }
    const { divider: _divider, label = '', ...action } = item;
    const result = { ...action, label, dividerBefore };
    dividerBefore = false;
    return [result];
  });
}
