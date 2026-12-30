<template>
  <template v-if="mobile">
    <BButton
      class="help"
      type="text"
      icon-only
      :aria-label="t('todoEditor.modeHelp')"
      :aria-expanded="open"
      @click="open = true"
    >
      <SvgIcon :src="icon.drawingNote.help" size="17" />
    </BButton>
    <BDrawer :open="open" placement="bottom" height="auto" :title="heading" @close="open = false">
      <div class="examples">
        <section v-for="example in examples" :key="example.title">
          <SvgIcon :src="example.symbol" size="18" aria-hidden="true" />
          <div>
            <strong>{{ example.title }}</strong>
            <p v-if="example.sample">{{ example.sample }}</p>
            <i18n-t :keypath="example.key" tag="p" scope="global">
              <template #mode
                ><b>{{ example.mode }}</b></template
              >
            </i18n-t>
          </div>
        </section>
      </div>
    </BDrawer>
  </template>
  <BPopover v-else v-model:open="open" placement="bottom-left">
    <BButton class="help" type="text" :aria-expanded="open">
      <SvgIcon :src="icon.drawingNote.help" size="16" />{{ t('todoEditor.modeHelp') }}
    </BButton>
    <template #content>
      <div class="examples popover">
        <header
          >{{ heading
          }}<BButton type="text" icon-only :aria-label="t('common.close')" @click="open = false">
            <SvgIcon :src="icon.common.close" size="16" /> </BButton
        ></header>
        <section v-for="example in examples" :key="example.title">
          <SvgIcon :src="example.symbol" size="18" aria-hidden="true" />
          <div>
            <strong>{{ example.title }}</strong>
            <p v-if="example.sample">{{ example.sample }}</p>
            <i18n-t :keypath="example.key" tag="p" scope="global">
              <template #mode
                ><b>{{ example.mode }}</b></template
              >
            </i18n-t>
          </div>
        </section>
      </div>
    </template>
  </BPopover>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{ mobile: boolean; canUsePeriodic: boolean }>();
  const { t } = useI18n();
  const open = ref(false);
  const heading = computed(() => t(props.canUsePeriodic ? 'todoEditor.guideTitle' : 'todoEditor.modeHelp'));
  const examples = computed(() => [
    {
      title: t(props.canUsePeriodic ? 'todoEditor.askRemind' : 'todoEditor.single'),
      symbol: icon.settings.notification,
      sample: props.canUsePeriodic ? t('todoEditor.remindExample') : '',
      key: props.canUsePeriodic ? 'todoEditor.howRemind' : 'todoEditor.same',
      mode: t('todoEditor.single'),
    },
    {
      title: t('todoEditor.askSeries'),
      symbol: icon.todo.repeat,
      sample: t('todoEditor.seriesExample'),
      key: 'todoEditor.howSeries',
      mode: t('todoEditor.seriesMode'),
    },
  ]);
</script>

<style scoped lang="less">
  .help.b_btn {
    gap: var(--ui-space-4, 4px);
    padding: 0 var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    &:hover,
    &[aria-expanded='true'] {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
  }
  .examples {
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    &.popover {
      width: min(var(--ui-layout-320, 320px), 80vw);
      padding: var(--ui-space-8, 8px);
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: var(--ui-space-14, 14px);
      font-weight: 600;
      font-size: var(--ui-font-16, 16px);
    }
    section {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: var(--ui-space-8, 8px);
      line-height: 1.5;
      > :first-child {
        margin-top: var(--ui-space-2, 2px);
        color: var(--workspace-purple-text);
      }
    }
    b {
      color: var(--workspace-purple-text);
      font-weight: 600;
    }
    &.popover p {
      font-size: var(--ui-font-13, 13px);
    }
    section + section {
      margin-top: var(--ui-space-14, 14px);
      padding-top: var(--ui-space-14, 14px);
      border-top: 1px solid var(--surface-divider-color);
    }
    p {
      margin: var(--ui-space-5, 5px) 0 0;
      line-height: 1.65;
      & + p {
        color: var(--desc-color);
      }
    }
  }
</style>
