import icon from '@/config/icon';
import { featureShortcuts } from '@lightnote/shared/feature-navigation';

/**
 * 快捷搜索「功能直达」的网页展示配置：电脑端搜索框、手机端搜索层与 Root 的「最近上线」都从这里取。
 * 文案在 i18n `featureShortcut.items.<key>`；aliases 是用户可能搜的说法，中英混写，不进词典。
 * 路由、别名和适用平台由共享清单提供。
 */
export type FeatureShortcutPlatform = 'desktop' | 'mobile';

/** open：直接打开对应页面或弹框；guide：跳到所在页面并提示下一步。 */
export type FeatureShortcutMode = 'open' | 'guide';

/** 目标页面通过 useFeatureIntent 登记的一次性动作。 */
export type FeatureShortcutIntent = 'bookmark-import' | 'note-import' | 'ai-organize' | 'note-reference';

export interface FeatureShortcutDefinition {
  id: string;
  /** i18n 键名：featureShortcut.items.<key> */
  key: string;
  icon: string;
  mode: FeatureShortcutMode;
  platforms: readonly FeatureShortcutPlatform[];
  /** 游客不展示需要个人数据或写入的功能。 */
  requiresLogin: boolean;
  route: { path: string; query?: Record<string, string> };
  intent?: FeatureShortcutIntent;
  /** 目标页没有接住 intent 时，跳转后显示 items.<key>.hint。 */
  hint?: boolean;
  aliases: readonly string[];
  /** 用别名匹配，但在搜索结果中只展示正式名称。 */
  hideAliasHint?: boolean;
}

type ShortcutPresentation = Pick<FeatureShortcutDefinition, 'icon' | 'mode' | 'intent' | 'hint' | 'hideAliasHint'>;
const presentation: Record<string, ShortcutPresentation> = {
  'bookmark-import': { icon: icon.bookmarkManage.importExport, mode: 'open', intent: 'bookmark-import' },
  'note-import': { icon: icon.toolbox.upload, mode: 'open', intent: 'note-import' },
  'note-export': { icon: icon.noteDetail.export, mode: 'guide', hint: true },
  'data-backup': { icon: icon.support.backup, mode: 'open' },
  'ai-organize': { icon: icon.ai.organize, mode: 'guide', intent: 'ai-organize', hint: true },
  'batch-tags': { icon: icon.resource.tag, mode: 'open' },
  'todo-calendar': { icon: icon.common.calendar, mode: 'guide', hint: true },
  'trash': { icon: icon.noteDetail.delete, mode: 'open' },
  'note-templates': { icon: icon.noteDetail.template, mode: 'open' },
  'browser-extension': { icon: icon.navigation.browserExtension, mode: 'open' },
  'browser-capture': { icon: icon.navigation.browserExtension, mode: 'open' },
  'agent-integration': { icon: icon.settings.agent, mode: 'open', hideAliasHint: true },
  'install-app': { icon: icon.pwa.install, mode: 'open' },
  'theme': { icon: icon.navigation.moon, mode: 'open' },
  'ui-density': { icon: icon.settings.appearance, mode: 'open' },
  'shortcuts': { icon: icon.settings.shortcuts, mode: 'open' },
  'co-build': { icon: icon.coBuild.board, mode: 'open' },
  'update-logs': { icon: icon.userCenter.log, mode: 'open' },
  'workshop': { icon: icon.toolbox.home, mode: 'open' },
  'image-workbench': { icon: icon.toolbox.image, mode: 'open' },
  'pdf-workbench': { icon: icon.toolbox.pdf, mode: 'open' },
  'collection-forms': { icon: icon.toolbox.materialNote, mode: 'open' },
  'organize-center': { icon: icon.growth.organize, mode: 'open' },
  'organize-pending': { icon: icon.growth.organize, mode: 'open' },
  'publications': { icon: icon.publicResources.publish, mode: 'open' },
  'community-feed': { icon: icon.navigation.portal, mode: 'open' },
  'community-chat': { icon: icon.ai.conversations, mode: 'open' },
  'points-leaderboard': { icon: icon.growth.trophy, mode: 'open' },
  'manor': { icon: icon.manor.entry, mode: 'open' },
  'note-reference': { icon: icon.noteTree.reference, mode: 'guide', intent: 'note-reference', hint: true },
};

export const FEATURE_SHORTCUTS: readonly FeatureShortcutDefinition[] = featureShortcuts.map((feature) => ({
  ...feature,
  ...presentation[feature.id],
}));

const FEATURE_SHORTCUT_BY_ID = new Map(FEATURE_SHORTCUTS.map((feature) => [feature.id, feature]));

export function getFeatureShortcut(id: string): FeatureShortcutDefinition | undefined {
  return FEATURE_SHORTCUT_BY_ID.get(id);
}
