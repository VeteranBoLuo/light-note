import { SUPPORT_PACKAGE_CATALOG } from '@lightnote/shared';
import type { SupportBenefit } from '@/api/supportApi';
import { formatAiQuotaTokens } from '@/composables/useAiQuotaStatus';

export function getStorePackageTier(
  skuId?: string | null,
  packages: readonly Pick<(typeof SUPPORT_PACKAGE_CATALOG)[number], 'skuId' | 'category'>[] = SUPPORT_PACKAGE_CATALOG,
) {
  const item = packages.find((candidate) => candidate.skuId === skuId);
  if (!item) return '';
  const index = packages.filter((candidate) => candidate.category === item.category).indexOf(item);
  return ['light', 'regular', 'frequent', 'heavy'][Math.min(index, 3)];
}

export function formatStoreStorage(storageMb: number) {
  return storageMb >= 1024 ? Number((storageMb / 1024).toFixed(2)) + ' GB' : storageMb + ' MB';
}

export function formatStorePackageBenefit(
  { aiTokens, storageMb }: SupportBenefit,
  locale: string,
  translate: (key: string, values: { amount: string }) => string,
) {
  const parts: string[] = [];
  if (aiTokens > 0)
    parts.push(translate('entitlementStore.aiAmount', { amount: formatAiQuotaTokens(aiTokens, locale) }));
  if (storageMb > 0) {
    const amount = formatStoreStorage(storageMb);
    parts.push(translate('entitlementStore.storageAmount', { amount }));
  }
  return parts.join(' + ');
}
