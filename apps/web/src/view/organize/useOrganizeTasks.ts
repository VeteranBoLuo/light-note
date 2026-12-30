import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { OrganizeSummary } from '@/api/organizeApi';
import icon from '@/config/icon';

// 侧栏、分类标题和总览使用同一份口径。重复网址按组计，待整理独立于治理发现。
export function useOrganizeTasks(getSummary: () => OrganizeSummary | null | undefined) {
  const { t, locale } = useI18n();
  return computed(() => {
    const summary = getSummary();
    const pending = summary?.pendingShortcut;
    const issues = summary?.issues;
    const duplicate = issues?.duplicateBookmark;
    const tasks = [
      {
        key: 'pending',
        label: t('organize.views.pending'),
        icon: icon.contextMenu.inbox,
        source: pending,
        value: pending?.count,
        unit: t('organize.summaryView.resources'),
        description: t('organize.summaryView.pendingMetric'),
      },
      {
        key: 'untagged',
        label: t('organize.views.untagged'),
        icon: icon.resource.tag,
        source: issues?.untagged,
        value: issues?.untagged.findingCount,
        unit: t('organize.summaryView.resources'),
        description: t('organize.summaryView.untaggedMetric'),
      },
      {
        key: 'duplicate_bookmark',
        label: t('organize.views.duplicateBookmark'),
        icon: icon.infrastructure.copy,
        source: duplicate,
        value: duplicate?.groupCount ?? duplicate?.findingCount,
        unit: t('organize.summaryView.groups'),
        description: t('organize.summaryView.duplicateMetric'),
      },
      {
        key: 'bookmark_health',
        label: t('organize.views.bookmarkHealth'),
        icon: icon.bookmarkManage.healthCheck,
        source: issues?.bookmarkHealth,
        value: issues?.bookmarkHealth.findingCount,
        unit: t('organize.summaryView.bookmarks'),
        description: t('organize.summaryView.healthMetric'),
      },
    ] as const;
    const health = issues?.bookmarkHealth;
    const unchecked = health?.unchecked;
    const clearHint = (key: string) => {
      if (key === 'duplicate_bookmark') return t('organize.summaryView.noDuplicates');
      if (key === 'pending') return t('organize.overview.pendingEmpty');
      // 还有书签没检测时，不能说没有问题。
      if (key === 'bookmark_health') {
        if (unchecked == null) return t('organize.summaryView.unavailable');
        if (unchecked > 0)
          return t('organize.summaryView.uncheckedMetric', { count: unchecked.toLocaleString(locale.value) });
      }
      return t('organize.summaryView.clear');
    };
    return tasks.map(({ source, value, ...task }) => {
      const ready = source?.state === 'ready' && value != null;
      const more = source && 'hasMore' in source && source.hasMore;
      const hint = !ready
        ? t('organize.summaryView.unavailable')
        : value === 0 && !more
          ? clearHint(task.key)
          : task.description;
      const needsCheck = task.key === 'bookmark_health' && ready && value === 0 && !more && (unchecked ?? 0) > 0;
      const notStarted = needsCheck && health?.coverage?.checked === 0;
      const count = ready && !notStarted ? value.toLocaleString(locale.value) + (more ? '+' : '') : '—';
      const complete = ready && !more && value === 0 && (task.key !== 'bookmark_health' || unchecked === 0);
      const warning = needsCheck || (task.key === 'bookmark_health' && ready && value > 0);
      return { ...task, count, hint, needsCheck, notStarted, complete, warning, exact: ready && !more };
    });
  });
}
