<template>
  <article class="share-link" :class="{ 'is-recent': recent, 'is-inactive': !active }">
    <div class="share-link__main">
      <span class="share-link__icon" aria-hidden="true">
        <SvgIcon :src="item.requiresCode ? icon.account.lock : icon.noteDetail.toolbar.link" size="17" />
      </span>
      <div class="share-link__copy">
        <strong :title="name">{{ name }}</strong>
        <p>
          <span :class="{ 'is-soon': active && daysLeft <= 0 }" :title="expiresAtText">{{ timing }}</span>
          <template v-for="part in details" :key="part"> · {{ part }}</template>
        </p>
      </div>
      <div class="share-link__actions">
        <template v-if="active">
          <BButton class="share-link__primary" size="small" type="secondary" :disabled="disabled" @click="emit('copy')">
            {{ t(copied ? 'shareLinks.copied' : 'shareLinks.copyLink') }}
          </BButton>
          <BActionMenu
            :items="menu"
            :triggers="['click']"
            placement="bottom-right"
            :z-index="800"
            :disabled="disabled"
            @select="emit('action', $event as ShareLinkAction)"
          >
            <template #default="{ open }">
              <BButton type="ghost" size="small" icon-only :disabled="disabled" :aria-label="t('common.more')" :aria-expanded="open">
                <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
              </BButton>
            </template>
          </BActionMenu>
        </template>
        <template v-else>
          <BButton
            v-if="item.state === 'expired'"
            class="share-link__primary"
            type="text"
            size="small"
            :disabled="disabled"
            @click="emit('action', 'expiry')"
          >
            {{ t('shareLinks.reopen') }}
          </BButton>
          <BButton
            type="ghost"
            tone="danger"
            size="small"
            icon-only
            :disabled="disabled"
            :title="t('shareLinks.deleteRecord')"
            :aria-label="t('shareLinks.deleteRecord')"
            @click="emit('action', 'delete')"
          >
            <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
          </BButton>
        </template>
      </div>
    </div>
    <div v-if="editing" class="share-link__editor">
      <ShareExpiryField
        v-model:value="expiry"
        :title="t(active ? 'shareLinks.editExpiryTitle' : 'shareLinks.reopenTitle')"
        :disabled="disabled"
      />
      <div class="share-link__editor-actions">
        <BButton size="small" type="secondary" :disabled="disabled" @click="emit('cancelEdit')">
          {{ t('common.cancel') }}
        </BButton>
        <BButton size="small" type="primary" :disabled="!shareExpiryInput(expiry)" :loading="disabled" @click="save">
          {{ t('common.save') }}
        </BButton>
      </div>
    </div>
  </article>
</template>

<script lang="ts">
  export type ShareLinkAction = 'expiry' | 'rotate' | 'stop' | 'delete';
</script>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { parseAdminDateTime } from '@/utils/adminDateTime';
  import { defaultShareExpiry, shareDaysLeft, shareExpiryInput, type ShareExpiryInput } from '@/utils/shareExpiry';
  import ShareExpiryField from './ShareExpiryField.vue';
  import type { ShareLinkItem } from './shareLinks';

  const props = defineProps<{
    item: ShareLinkItem;
    editing: boolean;
    disabled: boolean;
    copied: boolean;
    recent: boolean;
  }>();
  const emit = defineEmits<{
    copy: [];
    action: [action: ShareLinkAction];
    saveExpiry: [expiry: ShareExpiryInput];
    cancelEdit: [];
  }>();
  const { t, locale } = useI18n();
  const expiry = ref(defaultShareExpiry());
  watch(
    () => props.editing,
    () => (expiry.value = defaultShareExpiry()),
  );

  const active = computed(() => props.item.state === 'active');
  const expiresAt = computed(() => parseAdminDateTime(props.item.expiresAt));
  const daysLeft = computed(() => (expiresAt.value ? shareDaysLeft(expiresAt.value) : 0));
  const expiresAtText = computed(() => format(expiresAt.value, { dateStyle: 'medium', timeStyle: 'short' }));
  const scope = computed(() =>
    props.item.scope ? t(props.item.scope === 'subtree' ? 'shareLinks.scopeSubtree' : 'shareLinks.scopeSingle') : '',
  );
  const name = computed(
    () =>
      props.item.description ||
      scope.value ||
      t('shareLinks.createdOn', { date: day(parseAdminDateTime(props.item.createTime)) }),
  );
  const timing = computed(() => {
    if (active.value) {
      if (daysLeft.value > 1) return t('shareLinks.daysLeft', { count: daysLeft.value });
      return t(daysLeft.value === 1 ? 'shareLinks.expiresTomorrow' : 'shareLinks.expiresToday', {
        time: format(expiresAt.value, { timeStyle: 'short' }),
      });
    }
    if (props.item.state === 'expired') return t('shareLinks.expiredOn', { date: day(expiresAt.value) });
    if (props.item.state === 'revoked')
      return t('shareLinks.stoppedOn', { date: day(parseAdminDateTime(props.item.revokedAt)) });
    return t(props.item.state.endsWith('_limit_reached') ? 'shareLinks.usedUp' : 'shareLinks.unavailable');
  });
  const details = computed(() => {
    const parts = [usage('visits', props.item.accessCount, props.item.maxAccessCount)];
    if (props.item.downloadCount !== undefined)
      parts.push(usage('downloads', props.item.downloadCount, props.item.maxDownloadCount));
    if (props.item.description && scope.value) parts.unshift(scope.value);
    if (props.item.requiresCode) parts.push(t('shareLinks.hasCode'));
    return parts;
  });
  const menu = computed(() => [
    { key: 'expiry', label: t('shareLinks.editExpiry'), icon: icon.todoWorkspace.clock },
    { key: 'rotate', label: t('shareLinks.rotate'), icon: icon.infrastructure.refresh },
    { key: 'divider', divider: true },
    { key: 'stop', label: t('shareLinks.stop'), icon: icon.noteTree.stopShare, danger: true },
  ]);

  function usage(kind: 'visits' | 'downloads', count: number, limit?: number | null) {
    return limit ? t(`shareLinks.${kind}Limited`, { count, limit }) : t(`shareLinks.${kind}`, { count });
  }

  function format(date: Date | null, options: Intl.DateTimeFormatOptions) {
    return date ? new Intl.DateTimeFormat(locale.value, options).format(date) : '-';
  }

  function day(date: Date | null) {
    const sameYear = date?.getFullYear() === new Date().getFullYear();
    return format(date, { year: sameYear ? undefined : 'numeric', month: 'long', day: 'numeric' });
  }

  function save() {
    const input = shareExpiryInput(expiry.value);
    if (input) emit('saveExpiry', input);
  }
</script>

<style scoped lang="less">
  .share-link {
    padding: var(--ui-space-12, 12px) 0;
    border-top: 1px solid var(--surface-divider-color);
  }

  .share-link.is-recent {
    background: var(--workspace-purple-selected);
    box-shadow: 0 0 0 var(--ui-space-6, 6px) var(--workspace-purple-selected);
    border-radius: 2px;
  }

  .share-link__main {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-12, 12px);
  }

  .share-link__icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    border-radius: 8px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }

  .share-link__copy {
    min-width: 0;

    strong {
      display: block;
      overflow: hidden;
      color: var(--text-color);
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    p {
      margin: var(--ui-space-3, 3px) 0 0;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      line-height: 1.5;
    }

    .is-soon {
      color: var(--warning-color);
    }
  }

  .is-inactive .share-link__icon {
    color: var(--desc-color);
    background: var(--surface-panel-bg);
  }

  .is-inactive .share-link__copy strong {
    color: var(--desc-color);
  }

  .share-link__actions,
  .share-link__editor-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }

  .share-link__editor {
    display: grid;
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px);
    border-radius: 10px;
    background: var(--surface-panel-bg);
  }

  .share-link__editor-actions {
    justify-content: flex-end;
  }

  @media (max-width: 767px) {
    .is-inactive .share-link__main {
      gap: var(--ui-space-8, 8px);
    }

    .share-link:not(.is-inactive) .share-link__main {
      grid-template-columns: auto minmax(0, 1fr);
    }

    .share-link:not(.is-inactive) .share-link__actions {
      grid-column: 1 / -1;

      .share-link__primary {
        flex: 1 1 auto;
      }
    }

    .share-link__actions :deep(.b_btn),
    .share-link__editor-actions :deep(.b_btn) {
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      min-height: var(--mobile-touch-size, 44px);
    }

    .share-link__actions :deep(.b_btn.is-icon-only) {
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      width: var(--mobile-touch-size, 44px);
    }

    .share-link__editor-actions .b_btn {
      flex: 1 1 0;
    }
  }
</style>
