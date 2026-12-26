<template>
  <div class="note-import-pick">
    <NoteImportStage
      :title="view.title"
      :description="view.description"
      :state="view.state"
      :failed="Boolean(problem)"
      live
    >
      <template v-if="busy">
        <BProgress
          v-if="busy.percent !== null"
          class="note-import-pick__progress"
          :percent="busy.percent"
          trail-color="var(--note-import-track)"
          :aria-label="view.title"
        />
        <div class="note-import-pick__actions">
          <BButton type="secondary" :loading="canceling" @click="emit('cancel')">{{ t('common.cancel') }}</BButton>
        </div>
      </template>
      <div v-else class="note-import-pick__actions" :class="{ 'is-hidden': over }">
        <BButton type="primary" size="large" @click="choose('files')">
          {{ t(problem ? 'noteTransfer.reselect' : 'noteTransfer.selectFiles') }}
        </BButton>
        <BButton v-if="problem?.toCloud" type="secondary" size="large" @click="emit('cloud')">
          {{ t('noteTransfer.toCloud') }}
        </BButton>
        <BButton v-else-if="!mobile" type="secondary" size="large" @click="choose('folder')">
          {{ t('noteTransfer.selectFolder') }}
        </BButton>
      </div>
    </NoteImportStage>
    <aside v-auto-scrollbar class="note-import-pick__sources" :class="{ 'is-waiting': busy }" :inert="Boolean(busy)">
      <div v-if="pending && !busy" class="note-import-pick__pending">
        <div>
          <strong>{{ t('noteTransfer.pendingTitle', { name: pending.name }) }}</strong>
          <small>{{ t('noteTransfer.pendingMeta', { count: pending.count, time: pending.time }) }}</small>
        </div>
        <BButton type="primary" @click="emit('resume')">{{ t('noteTransfer.resume') }}</BButton>
      </div>
      <h4>{{ t('noteTransfer.sourcesTitle') }}</h4>
      <BButton
        v-for="source in sources"
        :key="source.key"
        type="text"
        class="note-import-pick__source"
        @click="choose(source.picker)"
      >
        <SvgIcon :src="icon.noteImport[source.key]" size="48" aria-hidden="true" />
        <span>
          <strong>{{ t(`noteTransfer.from.${source.key}.name`) }}</strong>
          <small>{{ t(source.hint) }}</small>
        </span>
        <SvgIcon class="note-import-pick__arrow" :src="icon.arrow_right" size="16" aria-hidden="true" />
      </BButton>
      <p>
        {{
          t('noteTransfer.limits', {
            count: NOTE_IMPORT_LIMITS.documents,
            size: NOTE_IMPORT_LIMITS.uploadBytes / 1024 / 1024,
          })
        }}
      </p>
    </aside>
    <BUpload
      ref="uploadRef"
      triggerless
      raw-file
      :multiple="picker !== 'folder'"
      :directory="picker === 'folder'"
      :accept="accept"
      :max-total-size="null"
      @change="onPicked"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { NOTE_IMPORT_EXTENSIONS, NOTE_IMPORT_LIMITS } from '@lightnote/shared/note-transfer';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { pickedFromInput, type PickedImportFile } from '@/utils/noteImportFiles';
  import NoteImportStage from './NoteImportStage.vue';

  type Picker = 'files' | 'folder' | 'zip' | 'word';
  const props = defineProps<{
    mobile: boolean;
    over: boolean;
    /** 正在整理、上传或读取；百分比未知时不画进度条。 */
    busy: { title: string; description: string; percent: number | null } | null;
    canceling?: boolean;
    problem: { title: string; description: string; toCloud?: boolean } | null;
    pending: { name: string; count: number; time: string } | null;
  }>();
  const emit = defineEmits<{ pick: [files: PickedImportFile[]]; cancel: []; resume: []; cloud: [] }>();
  const { t } = useI18n();
  const uploadRef = ref<InstanceType<typeof BUpload> | null>(null);
  const picker = ref<Picker>('files');
  const accept = computed(() =>
    picker.value === 'zip'
      ? '.zip'
      : picker.value === 'word'
        ? '.docx'
        : picker.value === 'folder'
          ? ''
          : NOTE_IMPORT_EXTENSIONS.join(','),
  );
  // 手机浏览器不能选文件夹，Obsidian 仓库改为先压缩。
  const sources = computed(() => [
    {
      key: 'obsidian' as const,
      picker: (props.mobile ? 'zip' : 'folder') as Picker,
      hint: `noteTransfer.from.obsidian.${props.mobile ? 'mobileHint' : 'hint'}`,
    },
    { key: 'notion' as const, picker: 'zip' as Picker, hint: 'noteTransfer.from.notion.hint' },
    { key: 'word' as const, picker: 'word' as Picker, hint: 'noteTransfer.from.word.hint' },
    { key: 'lightnote' as const, picker: 'zip' as Picker, hint: 'noteTransfer.from.lightnote.hint' },
  ]);
  const view = computed(() => {
    if (props.busy) return { ...props.busy, state: 'in' as const };
    if (props.over)
      return { title: t('noteTransfer.releaseTitle'), description: t('noteTransfer.pickHint'), state: 'over' as const };
    if (props.problem) return { ...props.problem, state: 'idle' as const };
    return {
      title: t(props.mobile ? 'noteTransfer.chooseTitle' : 'noteTransfer.dropTitle'),
      description: t('noteTransfer.pickHint'),
      state: 'idle' as const,
    };
  });

  async function choose(next: Picker) {
    picker.value = next;
    // 先让文件框换成对应的格式或文件夹模式，再打开。
    await nextTick();
    uploadRef.value?.open();
  }
  function onPicked(files: File[]) {
    emit('pick', pickedFromInput(files));
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import-pick {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) .ui-layout(390px) [];
    min-height: 0;
  }
  .note-import-pick__actions {
    display: flex;
    flex-wrap: wrap;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(24px) [];
  }
  .note-import-pick__actions.is-hidden {
    visibility: hidden;
  }
  .note-import-pick__progress {
    width: .ui-layout(300px) [];
    max-width: 100%;
    margin-top: .ui-space(26px) [];
  }
  .note-import-pick__progress + .note-import-pick__actions {
    margin-top: .ui-space(18px) [];
  }
  .note-import-pick__sources {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: .ui-space(26px) [] .ui-space(16px) [] .ui-space(20px) [];
    overflow: auto;
    transition: opacity 0.2s;
  }
  .note-import-pick__sources.is-waiting {
    opacity: 0.4;
  }
  h4 {
    margin: 0;
    padding: 0 .ui-space(12px) [] .ui-space(10px) [];
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  .note-import-pick__sources > p {
    margin: auto 0 0;
    padding: .ui-space(16px) [] .ui-space(12px) [] 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
  }
  .note-import-pick__source.b_btn {
    justify-content: flex-start;
    gap: .ui-space(14px) [];
    width: 100%;
    height: auto;
    padding: .ui-space(14px) [] .ui-space(12px) [];
    border-radius: 12px;
    color: var(--text-color);
    text-align: start;
    white-space: normal;
  }
  .note-import-pick__source > :first-child {
    flex: none;
  }
  .note-import-pick__source > span {
    flex: 1;
    min-width: 0;
  }
  .note-import-pick__source strong {
    display: block;
    font-size: .ui-font(15px) [];
    font-weight: 600;
    line-height: 1.45;
  }
  small {
    display: block;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-weight: 400;
    line-height: 1.5;
  }
  .note-import-pick__arrow {
    flex: none;
    color: var(--desc-color);
    opacity: 0.7;
  }
  .note-import-pick__pending {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    margin: 0 .ui-space(8px) [] .ui-space(18px) [];
    padding: .ui-space(14px) [] .ui-space(14px) [] .ui-space(14px) [] .ui-space(16px) [];
    border-radius: 12px;
    background: var(--workspace-purple-selected);
  }
  .note-import-pick__pending > div {
    flex: 1;
    min-width: 0;
  }
  .note-import-pick__pending strong {
    display: block;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .note-import-pick__pending .b_btn {
    flex: none;
  }
  @media (hover: hover) {
    .note-import-pick__source.b_btn:hover {
      background: var(--surface-card-hover-bg);
    }
    .note-import-pick__source:hover .note-import-pick__arrow {
      color: var(--workspace-purple-text);
      opacity: 1;
    }
  }
  @media (max-width: 767px) {
    .note-import-pick {
      display: flex;
      flex-direction: column;
      overflow: auto;
    }
    .note-import-pick__actions {
      margin-top: .ui-space(16px) [];
    }
    .note-import-pick__actions .b_btn {
      flex: 1;
      min-height: .ui-control(46px) [];
    }
    .note-import-pick__progress {
      width: 100%;
    }
    .note-import-pick__sources {
      flex: none;
      padding: .ui-space(20px) [] .ui-space(8px) [] .ui-space(28px) [];
      overflow: visible;
    }
  }
</style>
