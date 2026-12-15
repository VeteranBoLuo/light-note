import icon from '@/config/icon';

interface MobileResourceHubActionItem {
  key: MobileResourceHubActionKey;
  label: string;
  icon: string;
  description?: string;
  groupLabel?: string;
}

export type MobileResourceHubActionKey = 'resource-center' | 'organize-center' | 'toolbox';
export type MobileResourceHubPath = '/search' | '/organize' | '/toolbox';

const PATHS: Record<MobileResourceHubActionKey, MobileResourceHubPath> = {
  'resource-center': '/search',
  'organize-center': '/organize',
  toolbox: '/toolbox',
};

const createIcons = {
  bookmark: icon.resource.bookmark,
  note: icon.resource.note,
  file: icon.file_upload,
  todo: icon.todoWorkspace.checkSquare,
  tag: icon.resource.tag,
};

export function mobileCreateAction(
  t: (key: string) => string,
  kind: keyof typeof createIcons,
  label?: string,
) {
  return {
    key: 'create',
    label: label || t(kind === 'tag' ? 'tagSpace.createTag' : `mobileNavigation.createHub.${kind}`),
    description: t(`mobileNavigation.createHub.${kind}Description`),
    icon: createIcons[kind],
    primary: true,
  };
}

export function createMobileResourceHubActions(t: (key: string) => string): MobileResourceHubActionItem[] {
  return [
    {
      key: 'resource-center',
      label: t('navigation.resourceCenter'),
      icon: icon.navigation.search,
      groupLabel: t('mobileNavigation.commonEntries'),
    },
    { key: 'organize-center', label: t('organize.title'), icon: icon.ai.organize },
    {
      key: 'toolbox',
      label: t('mobileNavigation.createHub.toolbox'),
      description: t('mobileNavigation.createHub.toolboxDescription'),
      icon: icon.toolbox.home,
    },
  ];
}

export function mobileResourceHubPath(key: string): MobileResourceHubPath | null {
  return PATHS[key as MobileResourceHubActionKey] || null;
}
