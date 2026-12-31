import { DAILY_BRIEF_SETTINGS_FOCUS } from '@/router/settingsNavigation';
import { notificationTypes, type SettingsIndexSectionId } from './settingsRegistry';

export interface SettingsTarget {
  section: SettingsIndexSectionId;
  focus?: string;
  panel?: 'tools' | 'contract' | 'browser';
}

type Context = {
  mobile: boolean;
  desktop: boolean;
  guest: boolean;
  admin: boolean;
  root: boolean;
  manor: boolean;
  push: boolean;
  android: boolean;
};

export interface SettingsEntry extends SettingsTarget {
  key: string;
  selector?: string;
  group?: string;
  alias?: string;
}

/** 搜索和深链接共用显隐条件与定位白名单。URL 中的字符串不能直接用作选择器。 */
export function settingsEntries(ctx: Context) {
  const items: SettingsEntry[] = [];
  function add(
    section: SettingsIndexSectionId,
    key: string,
    focus: string,
    selector: string,
    group?: string,
    alias?: string,
  ) {
    items.push({ section, key, focus, selector, group, alias });
  }
  add('appearance', 'settings.theme', 'theme', '#set-theme', undefined, 'settingsRefine.themeAlias');
  add('appearance', 'settings.language', 'lang', '[data-pref="lang"]');
  if (ctx.desktop) add('appearance', 'settings.uiScale', 'density', '#set-ui-density', undefined, 'settingsRefine.sizeAlias');

  const pref = (name: string, key: string, group?: string, alias?: string) =>
    add('general', key, name, '[data-pref="' + name + '"]', group, alias);
  if (!ctx.guest) {
    if (!ctx.mobile) pref('homePage', 'settings.defaultHome');
    pref('dailyReviewEnabled', 'growth.dailyReviewTitle');
    if (!ctx.admin) {
      add('general', 'settings.ai.dailyBriefTitle', DAILY_BRIEF_SETTINGS_FOCUS, '#daily-brief-preference');
      add('general', 'settings.ai.dailyBriefAutoTitle', 'brief-auto', '#set-brief-options');
    }
  }
  pref('openBookmarkIn', 'generalFields.open', 'navigation.bookmark');
  add('general', 'settingsRefine.bookmarkScope', 'bookmark-scope', '#set-bookmark-scope');
  pref('hideEmptyTags', 'settings.hideEmptyTags');
  if (ctx.mobile) pref('mobileBookmarkView', 'generalFields.view', 'navigation.bookmark');
  pref('noteViewMode', 'generalFields.view', 'navigation.note');
  if (!ctx.mobile) {
    pref('noteDirectEdit', 'settings.noteDirectEdit');
    pref('parentNoteClickBehavior', 'settings.noteParentOpenMode', 'navigation.note', 'settingsRefine.parentAlias');
  }
  if (!ctx.guest) pref('noteCreatePosition', 'settings.noteCreatePosition');
  pref('cloudView', 'generalFields.view', 'navigation.cloudSpace');
  add(
    'general',
    'settingsRefine.fileScope',
    'file-scope',
    '#set-file-scope',
    'navigation.cloudSpace',
    'generalFields.scope',
  );
  pref('todoView', 'generalFields.view', 'navigation.todo');
  add('general', 'settings.todoSubitemsExpanded', 'todo-subitems', '#todo-subitems-preference');
  pref('tagView', 'settings.tagView', 'navigation.tag', 'generalFields.view');
  add('general', 'generalFields.resources', 'tag-scope', '#set-tag-scope', 'navigation.tag', 'generalFields.scope');
  if (!ctx.mobile) pref('resourceView', 'generalFields.view', 'navigation.resourceCenter');
  pref('resourceSort', 'generalFields.sort', 'navigation.resourceCenter');
  if (!ctx.mobile) {
    if (!ctx.android) add('general', 'settings.installTitle', 'install', '#set-install');
    add('general', 'settings.shortcutSearch', 'shortcuts', '#set-install .shortcut-field', undefined, 'settingsRefine.install');
  }

  const notificationAliases: Record<string, string> = {
    notifyStreakRisk: 'settingsRefine.streakAlias',
    weeklyReport: 'settingsRefine.reportAlias',
  };
  for (const name of ['notificationsInApp', 'notificationsEmail', ...notificationTypes(ctx.guest)]) {
    add('notification', 'settings.' + name, name, '[data-pref="' + name + '"]', undefined, notificationAliases[name]);
  }
  if (!ctx.mobile && ctx.push) {
    add('notification', 'settings.notificationsBrowser', 'browser', '.browser-push-settings__head');
    add('notification', 'settings.notificationsDnd', 'quiet-hours', '.browser-push-quiet-hours');
  }
  if (!ctx.guest) add('notification', 'settingsRefine.chat', 'chat', '.settings-chat-panel');
  if (ctx.manor && !ctx.guest) {
    add('notification', 'settings.manorTitle', 'manor', '#set-manor');
    add('notification', 'settings.manorEntryDot', 'manorEntryDot', '[data-pref="manorEntryDot"]');
  }

  items.push({ section: 'agent', key: 'agentIntegration.title', alias: 'settingsRefine.agentAlias' });
  if (!ctx.guest) {
    add('agent', 'agentIntegration.addAuthorization', 'authorize', '.agent-connection', undefined, 'settingsRefine.authorizationAlias');
    add('agent', 'agentIntegration.grantsTitle', 'grants', '.agent-history-heading');
    add('account', 'accountSettings.changeEmail', 'email', '#set-email', undefined, 'accountSettings.loginEmail');
    add('account', 'accountSettings.configurePassword', 'password', '#set-password', undefined, 'accountSettings.loginPassword');
    add('account', 'accountSettings.binding', 'binding', '.binding', undefined, 'settingsRefine.bindingAlias');
    add('account', 'accountSettings.devices', 'devices', '#set-devices', undefined, 'settingsRefine.deviceAlias');
    add('account', 'accountSettings.delete', 'deletion', '.danger-zone');
    add('export', 'dataExport.customize', 'backup', '.backup-actions', undefined, 'settingsRefine.backupAlias');
    add('export', 'dataRestore.title', 'restore', '.backup-restore');
    add('export', 'dataExport.includesTitle', 'includes', '.backup-includes', undefined, 'settingsRefine.includesAlias');
    add('export', 'dataExport.promiseTitle', 'promise', '#set-export-promise');
  }
  items.push({ section: 'agent', key: 'agentIntegration.tabs.tools', panel: 'tools' });
  if (ctx.root && !ctx.guest)
    items.push({ section: 'agent', key: 'agentIntegration.tabs.contract', panel: 'contract' });
  if (!ctx.mobile) items.push({ section: 'agent', key: 'settings.browserCaptureTitle', panel: 'browser', alias: 'settingsRefine.toolsAlias' });
  add('privacy', 'settings.privacyPolicy', 'policy', '#set-policy');
  add('privacy', 'settings.userAgreement', 'agreement', '#set-agreement');
  if (ctx.android) add('privacy', 'settings.appFiling', 'filing', '.app-filing-link');
  if (!ctx.mobile) add('privacy', 'settings.developerToolbox', 'toolbox', '.settings-developer-link');
  return items;
}
