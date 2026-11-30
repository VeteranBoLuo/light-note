<template>
  <section class="ln-extension-view extension-home">
    <section class="extension-collect" aria-labelledby="extension-collect-heading">
      <h1 id="extension-collect-heading">{{ t('browserExtension.home.collect') }}</h1>
      <div class="extension-collect__actions">
        <BButton
          v-for="entry in collectEntries"
          :key="entry.type"
          class="extension-collect__action"
          :type="entry.type === 'bookmark' ? 'primary' : undefined"
          :class="{ 'is-primary': entry.type === 'bookmark' }"
          :aria-label="t(entry.label)"
          @click="emit('select', entry.type)"
        >
          <span class="extension-collect__icon" aria-hidden="true"><SvgIcon :src="entry.icon" size="17" /></span>
          <span class="extension-collect__copy">
            <strong>{{ t(entry.label) }}</strong>
            <small>{{ t(entry.description) }}</small>
          </span>
          <SvgIcon class="extension-home__arrow" :src="icon.arrow_right" size="15" aria-hidden="true" />
        </BButton>
      </div>
    </section>

    <section class="extension-quick" aria-labelledby="extension-quick-heading">
      <h2 id="extension-quick-heading">{{ t('browserExtension.home.quickAdd') }}</h2>
      <div class="extension-quick__actions">
        <BButton
          v-for="entry in quickEntries"
          :key="entry.type"
          class="extension-quick__action"
          :class="'is-' + entry.type"
          @click="emit('select', entry.type)"
        >
          <SvgIcon class="extension-quick__icon" :src="entry.icon" size="17" aria-hidden="true" />
          <span>{{ t(entry.label) }}</span>
          <SvgIcon class="extension-home__arrow" :src="icon.arrow_right" size="15" aria-hidden="true" />
        </BButton>
      </div>
      <p class="extension-quick__pin">
        <SvgIcon :src="icon.contextMenu.pin" size="14" aria-hidden="true" />
        <span>{{ t('browserExtension.home.pinHint') }}</span>
      </p>
    </section>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import type { ExtensionEntry } from '../types';

  const emit = defineEmits<{ select: [type: ExtensionEntry] }>();
  const { t } = useI18n();

  const collectEntries = [
    {
      type: 'bookmark',
      label: 'browserExtension.home.currentPage',
      description: 'browserExtension.home.currentPageDescription',
      icon: icon.resource.bookmark,
    },
    {
      type: 'batch',
      label: 'browserExtension.batch.title',
      description: 'browserExtension.home.batchDescription',
      icon: icon.common.batchSelect,
    },
  ] as const;
  const quickEntries = [
    { type: 'note', label: 'browserExtension.home.newNote', icon: icon.resource.note },
    { type: 'todo', label: 'browserExtension.todo.title', icon: icon.todoWorkspace.checkSquare },
    { type: 'file', label: 'browserExtension.home.uploadFile', icon: icon.resource.file },
  ] as const;
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .extension-home {
    display: grid;
    gap: .ui-space(21px)[];
    align-items: start;
  }

  .extension-collect {
    min-width: 0;
    display: grid;
    gap: .ui-space(15px)[];
    padding: .ui-space(16px)[];
    border: 1px solid var(--workspace-border);
    border-radius: 13px;
    background: var(--workspace-content);

    h1 { margin: 0; font-size: .ui-font(22px)[]; line-height: 1.3; }
  }

  .extension-collect__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: .ui-space(8px)[];
  }

  .extension-collect__action.b_btn {
    width: 100%;
    height: auto;
    min-height: .ui-control(41px)[];
    gap: .ui-space(8px)[];
    padding: .ui-space(7px)[] .ui-space(9px)[];
    border: 1px solid transparent;
    border-radius: 8px;
    transition: none;
    font-weight: 650;
    line-height: 1.4;
    white-space: normal;

    &.default_btn {
      border-color: var(--workspace-border);
      background: var(--workspace-content);
    }

    &.default_btn:hover { background: var(--workspace-hover); }
  }

  .extension-collect__icon { display: flex; flex: none; }
  .extension-collect__copy strong { font-weight: inherit; }
  .extension-collect__copy small,
  .extension-home .extension-home__arrow { display: none; }

  .extension-quick {
    min-width: 0;

    h2 {
      margin: 0 0 .ui-space(8px)[];
      color: var(--workspace-muted);
      font-size: .ui-font(12px)[];
      line-height: 1.5;
    }
  }

  .extension-quick__actions {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    background: var(--workspace-content);
  }

  .extension-quick__action.b_btn {
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: .ui-control(58px)[];
    flex-direction: column;
    gap: .ui-space(5px)[];
    padding: .ui-space(7px)[] .ui-space(4px)[];
    border-radius: 0;
    background: transparent;
    transition: none;
    font-size: .ui-font(13px)[];
    font-weight: 620;
    line-height: 1.35;
    white-space: normal;

    &:first-child { border-radius: 9px 0 0 9px; }
    &:last-child { border-radius: 0 9px 9px 0; }
    &:hover { background: var(--workspace-hover); }
    & + & { border-inline-start: 1px solid var(--workspace-divider); }
    &.is-note .extension-quick__icon { color: var(--workspace-note-text); }
    &.is-todo .extension-quick__icon { color: var(--todo-module-color); }
    &.is-file .extension-quick__icon { color: var(--workspace-file-text); }
  }

  .extension-quick__icon { flex: none; }

  .extension-quick__pin {
    display: flex;
    align-items: flex-start;
    gap: .ui-space(6px)[];
    margin: .ui-space(16px)[] 0 0;
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    line-height: 1.5;

    :deep(svg) { flex: none; margin-top: .ui-space(2px)[]; }
  }

  /* 这是扩展独立文档的可用宽度，等同原生侧栏内宽。 */
  @media (min-width: 365px) {
    .extension-collect__actions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .extension-quick__action.b_btn {
      min-height: .ui-control(46px)[];
      flex-direction: row;
      gap: .ui-space(7px)[];
    }
  }

  @media (min-width: 535px) {
    .extension-home {
      grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
      gap: .ui-space(24px)[];
    }

    .extension-collect {
      gap: .ui-space(12px)[];
      h1 { font-size: .ui-font(20px)[]; }
    }

    .extension-collect__actions { grid-template-columns: minmax(0, 1fr); gap: .ui-space(6px)[]; }

    .extension-collect__action.b_btn {
      justify-content: flex-start;
      min-height: .ui-control(62px)[];
      gap: .ui-space(10px)[];
      color: var(--workspace-text);
      text-align: start;

      &.default_btn { border-color: transparent; }
      &.is-primary {
        border-color: color-mix(in srgb, var(--primary-color) 38%, var(--workspace-border));
        background: var(--workspace-purple-selected);
      }

      &.is-primary:hover { background: var(--surface-card-hover-bg); }
    }

    .extension-collect__icon {
      display: grid;
      place-items: center;
      width: .ui-layout(32px)[];
      height: .ui-layout(32px)[];
      border-radius: 8px;
      background: var(--workspace-hover);
      color: var(--workspace-muted);
    }

    .is-primary .extension-collect__icon {
      background: var(--workspace-content);
      color: var(--workspace-purple-text);
    }

    .extension-collect__copy {
      display: grid;
      flex: 1;
      min-width: 0;
      gap: .ui-space(2px)[];
      overflow-wrap: anywhere;

      small {
        display: block;
        color: var(--workspace-text);
        color: color-mix(in srgb, var(--workspace-muted) 82%, var(--workspace-text));
        font-size: .ui-font(12px)[];
        font-weight: 400;
      }
    }

    .extension-home .extension-home__arrow { display: block; flex: none; color: var(--workspace-muted); }

    .extension-quick {
      padding-top: .ui-space(17px)[];
      h2 {
        margin: 0 0 .ui-space(6px)[] .ui-space(5px)[];
        color: var(--workspace-text);
        font-size: .ui-font(16px)[];
      }
    }

    .extension-quick__actions {
      grid-template-columns: minmax(0, 1fr);
      border: 0;
      background: transparent;
    }

    .extension-quick__action.b_btn {
      justify-content: flex-start;
      min-height: .ui-control(44px)[];
      gap: .ui-space(9px)[];
      padding-inline: .ui-space(5px)[];
      border-radius: 0;
      text-align: start;
      font-size: .ui-font(14px)[];

      &:first-child,
      &:last-child { border-radius: 0; }
      & + & { border-inline-start: 0; border-top: 1px solid var(--workspace-divider); }
      > span { flex: 1; }
    }

    .extension-quick__pin { margin: .ui-space(11px)[] 0 0 .ui-space(5px)[]; }
  }
</style>
