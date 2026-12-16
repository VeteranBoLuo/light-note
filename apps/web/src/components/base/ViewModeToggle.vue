<template>
  <div class="view-mode-toggle" :class="{ 'is-compact': compact }" role="group" :aria-label="$t('note.viewMode')">
    <BButton
      class="view-mode-button"
      :class="{ active: user.preferences.noteViewMode === 'card' }"
      :title="compact ? $t('note.cardView') : undefined"
      :aria-label="$t('note.cardView')"
      :aria-pressed="user.preferences.noteViewMode === 'card'"
      @click="setMode('card')"
    >
      <SvgIcon :src="icon.navigation.portal" size="15" />
      <span v-if="!compact" class="view-label">{{ $t('note.cardView') }}</span>
    </BButton>
    <BButton
      class="view-mode-button"
      :class="{ active: user.preferences.noteViewMode === 'list' }"
      :title="compact ? $t('note.listView') : undefined"
      :aria-label="$t('note.listView')"
      :aria-pressed="user.preferences.noteViewMode === 'list'"
      @click="setMode('list')"
    >
      <SvgIcon :src="icon.filterPanel.list" size="15" />
      <span v-if="!compact" class="view-label">{{ $t('note.listView') }}</span>
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { useUserStore } from '@/store';
  import { recordOperation } from '@/api/commonApi.ts';
  import { updatePreference, isGuestUser } from '@/utils/savePreference';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  // compact：只出图标不出文字。手机端工具栏放不下两个带文字的按钮
  withDefaults(defineProps<{ compact?: boolean }>(), { compact: false });
  const user = useUserStore();
  const emit = defineEmits<{ choose: [] }>();
  const setMode = async (mode: 'card' | 'list') => {
    emit('choose');
    if (user.preferences.noteViewMode === mode) return;
    // 统一走 updatePreference(本地生效 + 游客只本地 + 登录同步后端并失败回滚)
    try {
      await updatePreference({ noteViewMode: mode });
      if (!isGuestUser()) recordOperation({ module: '笔记库', operation: `保存视图模式成功【${mode}】` });
    } catch (err) {
      console.error('后台错误：' + err);
    }
  };
</script>

<style lang="less" scoped>
  .view-mode-toggle {
    display: flex;
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-3, 3px);
    border-radius: 10px;
    background: color-mix(in srgb, var(--card-border-color) 42%, transparent);
  }

  .view-mode-button {
    height: var(--ui-control-30, 30px);
    padding: 0 var(--ui-space-9, 9px);
    gap: var(--ui-space-5, 5px);
    border-radius: 8px;
    color: var(--desc-color);
    background: transparent;
    font-size: var(--ui-font-12, 12px);
  }

  /* 图标态:去掉文字后按钮要收成正方形，否则 padding 让它看着松垮 */
  .view-mode-toggle.is-compact .view-mode-button {
    width: var(--ui-control-32, 32px);
    padding: 0;
    justify-content: center;
  }

  .view-mode-button.active {
    color: var(--resource-note-color, #00a884);
    background: var(--menu-body-bg-color);
    box-shadow: 0 2px 7px color-mix(in srgb, var(--text-color) 12%, transparent);
  }
</style>
