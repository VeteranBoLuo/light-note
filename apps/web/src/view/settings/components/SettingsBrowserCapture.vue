<template>
  <div id="set-quicksave" class="browser-capture" :aria-label="t('settings.browserCaptureTitle')">
    <div class="browser-capture-options">
      <BCard as="article" class="browser-capture-card" padding="22px">
        <div class="browser-capture-card__head">
          <img src="/favicon.svg?v=7" alt="" />
          <div>
            <h2>{{ t('settings.browserCaptureExtensionTitle') }}</h2>
            <p>{{ t('settings.browserCaptureExtensionDesktop') }}</p>
          </div>
        </div>
        <div>
          <p>{{ t('settings.browserCaptureExtensionSummary') }}</p>
          <div class="browser-capture-card__features">
            <BChip tone="bookmark">{{ t('settings.browserCaptureExtensionBookmark') }}</BChip>
            <BChip tone="note">{{ t('settings.browserCaptureExtensionNote') }}</BChip>
            <BChip tone="todo">{{ t('settings.browserCaptureExtensionTodo') }}</BChip>
            <BChip tone="file">{{ t('settings.browserCaptureExtensionFile') }}</BChip>
          </div>
          <p class="browser-capture-card__hint">{{ t('settings.browserCaptureExtensionAi') }}</p>
        </div>
        <div class="browser-capture-card__actions">
          <BButton type="primary" :leading-icon="icon.noteTree.openPage" @click="showExtensionDetails">
            {{ t('settings.browserCaptureExtensionDetails') }}
          </BButton>
        </div>
      </BCard>
      <BCard as="article" class="browser-capture-card bookmarklet-card" padding="22px">
        <div class="bookmarklet-copy">
          <div class="browser-capture-card__head">
            <span class="browser-capture-bookmark-icon">
              <SvgIcon :src="icon.resource.bookmark" size="22" />
            </span>
            <div>
              <h2>{{ t('settings.browserCaptureBookmarkletTitle') }}</h2>
              <p>{{ t('settings.browserCaptureBookmarkletSubtitle') }}</p>
            </div>
          </div>
          <div>
            <p>{{ t('settings.browserCaptureBookmarkletDesc') }}</p>
            <p class="browser-capture-card__hint">{{ t('settings.browserCaptureBookmarkletSave') }}</p>
          </div>
        </div>
        <div class="bookmarklet-action">
          <div class="bookmarklet-handle">
            <SvgIcon class="bookmarklet-grip" :src="icon.todo.drag" size="16" aria-hidden="true" />
            <!-- 原生链接用于拖入浏览器书签栏，图标置于链接外以保留纯文本书签名称。 -->
            <a
              ref="bmRef"
              class="qs-bookmarklet"
              draggable="true"
              aria-describedby="bookmarklet-drag-hint"
              @click.prevent="message.info(t('settings.quickSaveDragTip'))"
              v-text="t('settings.quickSaveBtn')"
            ></a>
          </div>
          <span id="bookmarklet-drag-hint" class="browser-capture-card__hint">{{
            t('settings.browserCaptureDragToBar')
          }}</span>
        </div>
      </BCard>
    </div>
    <p class="browser-capture-privacy">
      <SvgIcon :src="icon.settings.privacy" size="15" />
      {{ t('settings.browserCapturePrivacy') }}
    </p>
  </div>
</template>

<script setup lang="ts">
  import { ref, watchEffect } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { openBrowserExtensionLanding } from '@/config/browserExtension.ts';
  import { recordOperation } from '@/api/commonApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const { t } = useI18n();
  const bmRef = ref<HTMLAnchorElement | null>(null);

  function showExtensionDetails() {
    openBrowserExtensionLanding();
    void recordOperation({ module: '浏览器收集', operation: '从设置打开浏览器插件介绍页' });
  }

  watchEffect(() => {
    const o = window.location.origin;
    const code =
      "javascript:(function(){var o='" +
      o +
      "';var u=encodeURIComponent(location.href),t=encodeURIComponent(document.title||''),s='';try{s=encodeURIComponent((''+(window.getSelection?window.getSelection():'')).slice(0,500))}catch(e){}window.open(o+'/quick-save?u='+u+'&t='+t+'&d='+s,'ln_qs','width=480,height=680')})();";
    bmRef.value?.setAttribute('href', code);
  });
</script>

<style scoped lang="less">
  .browser-capture,
  .browser-capture-options {
    display: grid;
    gap: var(--ui-space-18, 18px);
  }
  .browser-capture-options {
    grid-template-columns: minmax(0, 1fr);
  }
  .browser-capture-card {
    --b-card-shadow: none;
    border: 0;
    &:first-child {
      background: var(--settings-banner);
    }
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: var(--ui-space-18, 18px);
  }
  .browser-capture-card h2 {
    font-size: var(--ui-font-17, 17px);
    margin: 0 0 var(--ui-space-4, 4px);
  }
  .browser-capture-card p {
    margin: 0;
    line-height: 1.65;
  }
  .browser-capture-card__head,
  .browser-capture-card__actions,
  .browser-capture-card__features,
  .browser-capture-privacy {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .browser-capture-card__head img,
  .browser-capture-bookmark-icon {
    flex: none;
    inline-size: var(--ui-layout-36, 36px);
    block-size: var(--ui-layout-36, 36px);
  }
  .browser-capture-bookmark-icon {
    display: grid;
    place-items: center;
    border-radius: 8px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .browser-capture-card__head p,
  .browser-capture-card__hint,
  .browser-capture-privacy {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .browser-capture-card__features {
    --chip-note-fg: #fff;
    --chip-note-bg: var(--reference-chip-note-bg);
    --chip-note-border: var(--chip-note-bg);
    --chip-file-fg: #fff;
    --chip-file-bg: var(--reference-chip-file-bg);
    --chip-file-border: var(--chip-file-bg);
    margin-block: var(--ui-space-8, 8px);
  }
  .browser-capture-card__actions,
  .browser-capture-card__features {
    flex-wrap: wrap;
  }
  .browser-capture-privacy {
    margin: 0;
    padding-inline: var(--ui-space-22, 22px);
  }
  .bookmarklet-card {
    --b-card-background: var(--workspace-canvas);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: var(--ui-space-32, 32px);
  }
  .bookmarklet-copy {
    flex: 1 1 var(--ui-layout-460, 460px);
    display: grid;
    gap: var(--ui-space-14, 14px);
    min-width: 0;
  }
  .bookmarklet-copy .browser-capture-card__hint {
    margin-top: var(--ui-space-6, 6px);
  }
  .bookmarklet-action {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .bookmarklet-handle {
    position: relative;
    display: flex;
    align-items: center;
    color: var(--workspace-purple-text);
  }
  .bookmarklet-grip {
    position: absolute;
    inset-inline-start: var(--ui-space-10, 10px);
    pointer-events: none;
  }
  .qs-bookmarklet {
    padding: var(--ui-space-10, 10px) var(--ui-space-18, 18px);
    padding-inline-start: var(--ui-space-32, 32px);
    border: 1px dashed var(--workspace-purple-text);
    border-radius: 8px;
    color: inherit;
    background: var(--workspace-content);
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    cursor: grab;
    text-decoration: none;
    &:hover,
    &:focus-visible {
      background: var(--workspace-purple-selected);
      text-decoration: none;
    }
    &:active {
      cursor: grabbing;
    }
  }
</style>
