<template>
  <div class="settings-section-stack" id="set-appearance">
    <SettingsSectionCard id="set-theme" :title="t('settings.theme')">
      <div class="theme-previews" role="group" :aria-label="t('settings.theme')">
        <BButton
          v-for="option in themes"
          :key="option.value"
          class="theme-preview"
          :class="[option.value, { 'is-selected': (user.preferences.theme || 'system') === option.value }]"
          :aria-pressed="(user.preferences.theme || 'system') === option.value"
          :disabled="pending('theme')"
          @click="saveTheme(option.value)"
        >
          <span class="theme-preview__art" aria-hidden="true">
            <span
              v-for="mode in option.value === 'system' ? ['day', 'night'] : [option.value]"
              :key="mode"
              class="scene"
              :class="mode"
            >
              <span class="orb"></span><span class="wave"></span><span class="mini"><em /></span>
            </span>
          </span>
          <span class="theme-preview__label"
            ><SvgIcon class="preview-icon" :src="option.icon" size="16" aria-hidden="true" />{{ option.label }}</span
          >
        </BButton>
      </div>
      <SettingsSaveStatus :keys="['theme']" />
    </SettingsSectionCard>
    <SettingsSectionCard :title="t('settingsRefine.display')">
      <SettingsPreferenceField
        pref-key="lang"
        :label="t('settings.language')"
        :description="t('settings.languageDesc')"
        default-value="zh-CN"
        :options="[
          { v: 'zh-CN', label: '中文' },
          { v: 'en-US', label: 'English' },
        ]"
      />
      <SettingsPreferenceField
        v-if="bookmark.isDesktop"
        id="set-ui-density"
        pref-key="uiScale"
        :label="t('settings.uiScale')"
        :description="t('settings.uiScaleDesc')"
        default-value="medium"
        :options="densities"
      />
    </SettingsSectionCard>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, useUserStore } from '@/store';
  import { updatePreference, usePreferenceSaveState } from '@/utils/savePreference';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import SettingsSectionCard from './SettingsSectionCard.vue';
  import SettingsPreferenceField from './SettingsPreferenceField.vue';
  import SettingsSaveStatus from './SettingsSaveStatus.vue';
  const user = useUserStore(),
    bookmark = bookmarkStore();
  const { t } = useI18n();
  const { pending } = usePreferenceSaveState();
  const themes = computed(() => [
    { value: 'system', icon: icon.pwa.desktop, label: t('navigation.followSystem') },
    { value: 'day', icon: icon.navigation.sun, label: t('navigation.light') },
    { value: 'night', icon: icon.navigation.moon, label: t('navigation.dark') },
  ]);
  const densities = computed(() => [
    { v: 'small', label: t('settings.uiScaleSmall') },
    { v: 'medium', label: t('settings.uiScaleMedium') },
    { v: 'large', label: t('settings.uiScaleLarge') },
  ]);
  const saveTheme = (theme: string) => {
    if (!pending('theme') && theme !== user.preferences.theme) void updatePreference({ theme }).catch(() => {});
  };
</script>
<style scoped lang="less">
  .theme-previews {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(var(--ui-space-12, 12px), 1.5vw, var(--ui-space-22, 22px));
    padding: var(--ui-space-8, 8px) var(--ui-space-5, 5px) var(--ui-space-6, 6px);
  }
  .theme-preview.b_btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ui-space-15, 15px);
    padding: 0;
    white-space: normal;
    width: 100%;
    height: auto;
    border: 0;
    background: transparent;
    box-shadow: none;
    &:hover .theme-preview__art {
      filter: brightness(1.04);
    }
    &:focus-visible {
      outline: 2px solid var(--focus-ring-color);
      outline-offset: 4px;
    }
  }
  .theme-preview__art {
    position: relative;
    flex: none;
    display: block;
    width: 100%;
    height: clamp(var(--ui-layout-108, 108px), 11.8vw, var(--ui-layout-194, 194px));
    border-radius: 13px;
    overflow: hidden;
    isolation: isolate;
  }
  .theme-preview__label {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-7, 7px);
    line-height: 1.4;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
  }
  .is-selected {
    .theme-preview__art {
      box-shadow:
        0 0 0 3px var(--card-background),
        0 0 0 5px var(--primary-color);
    }
    .theme-preview__label {
      color: var(--workspace-purple-text);
      font-weight: 600;
    }
    .theme-preview__label::after {
      content: '';
      width: var(--ui-layout-6, 6px);
      height: var(--ui-layout-6, 6px);
      border-radius: 50%;
      background: var(--primary-color);
    }
  }
  /* 缩略图分别演示固定的浅色和深色工作区，保持独立于当前主题。 */
  .scene {
    position: absolute;
    inset: 0;
    background: linear-gradient(150deg, #a3a9fa, #d1caff 40%, #ffdfcc 94%);
  }
  .system .scene.night {
    clip-path: inset(0 0 0 50%);
  }
  .system .scene.day .orb {
    left: 11%;
    top: 10%;
    height: 14%;
  }
  .scene .orb {
    position: absolute;
    top: 12%;
    right: 14%;
    height: 19%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: #fff7e2;
    box-shadow: 0 0 33px 12px #fff5ce8a;
  }
  .scene .wave {
    position: absolute;
    inset: 0;
    background: linear-gradient(135deg, #a497ff, #dfbcf2);
    clip-path: polygon(0 15%, 17% 36%, 39% 48%, 61% 52%, 83% 44%, 100% 23%, 100% 100%, 0 100%);
  }
  .scene .wave:after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(160deg, #989bf9, #6f68db);
    clip-path: polygon(0 44%, 26% 68%, 51% 71%, 86% 64%, 100% 51%, 100% 100%, 0 100%);
  }
  .scene.night {
    background:
      radial-gradient(circle at 76% 20%, #f7efff 0 1px, transparent 1.5px),
      radial-gradient(circle at 45% 12%, #f7efff 0 1px, transparent 1.5px),
      radial-gradient(circle at 14% 22%, #f7efff 0 1px, transparent 1.5px),
      linear-gradient(145deg, #262345, #5e56a5 60%, #b7a0f5);
  }
  .night .wave {
    background: linear-gradient(135deg, #373876, #8075dc);
  }
  .night .wave:after {
    background: linear-gradient(140deg, #302d68, #423886);
  }
  .night .orb {
    background: transparent;
    box-shadow: -6px 3px #f9ecff;
    top: 9%;
    right: 10%;
    height: 15%;
  }
  .mini {
    position: absolute;
    bottom: -3%;
    left: 12%;
    width: 76%;
    height: 73%;
    background: #fff;
    border-radius: 9px 9px 0 0;
    box-shadow: 0 4px 20px #24275a36;
    overflow: hidden;
    --tone1: #d8dcef;
    --tone2: #eeeff9;
    --tone3: #eae8ff;
    --tone4: #9584fa;
  }
  .mini:before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 27%;
    background: var(--tone2);
  }
  .mini:after {
    content: '';
    position: absolute;
    left: 5%;
    top: 15%;
    width: 16%;
    height: 55%;
    background: linear-gradient(
      var(--tone4) 0 9%,
      transparent 9% 30%,
      var(--tone1) 30% 39%,
      transparent 39% 60%,
      var(--tone1) 60% 69%,
      transparent 69% 90%,
      var(--tone1) 90%
    );
  }
  .mini em {
    position: absolute;
    inset: 16% 9% 18% 35%;
    background:
      linear-gradient(90deg, var(--tone1) 60%, transparent 60%) 0 0/100% 10% no-repeat,
      linear-gradient(var(--tone3), var(--tone3)) 0 40%/100% 34% no-repeat,
      linear-gradient(var(--tone2), var(--tone2)) 0 75%/100% 8% no-repeat,
      linear-gradient(var(--tone2), var(--tone2)) 0 100%/78% 8% no-repeat;
  }
  .night .mini {
    background: #29293e;
    --tone2: #3b3c55;
    --tone1: #606081;
    --tone3: #494265;
  }

  :global(.settings-page.is-mobile .theme-previews) {
    gap: var(--ui-space-10, 10px);
  }
  :global(.settings-page.is-mobile .theme-preview__art) {
    height: clamp(var(--ui-layout-78, 78px), 22vw, var(--ui-layout-126, 126px));
    border-radius: 9px;
  }
  :global(.settings-page.is-mobile .theme-preview__label) {
    font-size: var(--ui-font-12, 12px);
    gap: var(--ui-space-3, 3px);
  }
  :global(.settings-page.is-mobile .theme-preview__label .preview-icon) {
    display: none;
  }
  :global(.settings-page.is-mobile #set-appearance .settings-field-row) {
    flex-direction: column;
    align-items: flex-start;
  }
</style>
