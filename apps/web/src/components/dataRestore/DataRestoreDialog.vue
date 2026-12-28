<template>
  <BModal
    v-model:visible="store.visible"
    :title="heading"
    width="min(var(--ui-layout-1080, 1080px), calc(100% - 32px))"
    height="min(86vh, var(--ui-layout-700, 700px))"
    fullscreen-mobile
    :mask-closable="false"
    :show-footer="false"
    modal-class="data-restore-modal"
    content-class="data-restore-modal__content"
    initial-focus=".data-restore"
  >
    <template #title>
      <div class="data-restore-head">
        <BButton v-if="listOpen" type="ghost" icon-only :aria-label="t('common.back')" @click="listLayer.leave()">
          <SvgIcon :src="icon.noteDetail.back" size="18" aria-hidden="true" />
        </BButton>
        <span class="data-restore-head__title">{{ heading }}</span>
        <BButton
          v-if="screen === 'ready' && !mobile"
          type="ghost"
          class="data-restore-source"
          :title="backupTime"
          @click="upload?.open()"
        >
          <SvgIcon :src="getFileIcon({ fileName: 'x.zip' })" size="17" aria-hidden="true" />
          <span>{{ t('dataRestore.backupOf', { date: backupDate }) }}</span>
          <small
            >{{ t('dataRestore.items', { count: plan!.total }, plan!.total) }} · {{ t('dataRestore.change') }}</small
          >
        </BButton>
      </div>
    </template>

    <div class="data-restore" tabindex="-1" @keydown.esc="onEscape">
      <template v-if="screen === 'ready' && plan">
        <div v-if="!mobile" class="data-restore__columns">
          <DataRestoreChoices :plan="plan" :mobile="false" />
          <section class="data-restore__detail">
            <h3 v-if="plan.fresh">{{ t('dataRestore.tab.fresh') }} {{ store.add.length }}</h3>
            <BTabs v-else v-model:active-tab="tab" variant="pill" class="data-restore__tabs" :options="tabs" />
            <DataRestoreCompare v-if="tab === 'changed'" v-bind="compare" @choose="choose" />
            <DataRestoreItems v-else :key="tab" v-bind="list" @toggle="skip" />
          </section>
        </div>
        <section v-else-if="listOpen" class="data-restore__detail">
          <DataRestoreCompare v-if="tab === 'changed'" v-bind="compare" @choose="choose" />
          <DataRestoreItems v-else v-bind="list" @toggle="skip" />
        </section>
        <div v-else class="data-restore__summary">
          <BButton type="ghost" class="data-restore-source" @click="upload?.open()">
            <SvgIcon :src="getFileIcon({ fileName: 'x.zip' })" size="17" aria-hidden="true" />
            <span>{{ t('dataRestore.backupOf', { date: backupDate }) }}</span>
            <small
              >{{ t('dataRestore.items', { count: plan.total }, plan.total) }} · {{ t('dataRestore.change') }}</small
            >
          </BButton>
          <DataRestoreChoices :plan="plan" mobile>
            <nav class="data-restore__links">
              <BButton
                v-for="item in tabs"
                :key="item.key"
                type="text"
                :disabled="!item.badge"
                @click="openList(item.key)"
              >
                <span>{{ item.label }}</span>
                <small>{{ item.hint }}</small>
                <b>{{ item.badge }}</b>
                <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
              </BButton>
            </nav>
          </DataRestoreChoices>
        </div>
      </template>

      <div
        v-else
        class="data-restore__columns"
        :class="{ 'is-single': !steps, 'is-plain': !steps || Boolean(outcome?.failure) }"
      >
        <DataRestoreSteps v-if="steps && !mobile" :done="screen === 'done'" />
        <NoteImportStage
          :title="stage.title"
          :description="stage.description"
          :state="stage.state"
          :failed="stage.failed"
          full
          live
          restore
        >
          <BProgress
            v-if="screen === 'running'"
            class="data-restore__progress"
            :percent="store.total ? (store.finished / store.total) * 100 : 0"
            trail-color="var(--note-import-track)"
            :aria-label="stage.title"
          />
          <BLoading v-else-if="screen === 'reading'" class="data-restore__loading" inline loading />
          <ul v-if="screen === 'problem' && store.problem === 'legacy'" class="data-restore__card data-restore__legacy">
            <li v-for="item in legacy" :key="item.name">
              <SvgIcon :class="`is-${item.kind}`" :src="item.icon" size="19" aria-hidden="true" />
              <span
                ><b>{{ item.name }}</b
                >{{ item.text }}</span
              >
            </li>
          </ul>
          <div v-if="screen === 'done' && outcome?.failure" class="data-restore__card data-restore__failure">
            <NoteImportMark mark="failed" />
            <div>
              <strong>{{ outcome.failure }}</strong>
              <small>{{ outcome.reason }}</small>
              <details v-if="outcome.items.length > 1">
                <summary>{{ t('dataRestore.view') }}</summary>
                <p v-for="item in outcome.items.slice(0, 50)" :key="item.key">{{ item.title }}</p>
              </details>
            </div>
            <BButton v-if="outcome.retryable" type="secondary" @click="store.retry()">
              {{ t('dataRestore.failure.retry') }}
            </BButton>
          </div>
        </NoteImportStage>
        <DataRestoreSteps v-if="steps && mobile" :done="screen === 'done'" />
      </div>

      <footer v-if="footer.length || space" class="data-restore__footer">
        <p v-if="space" class="data-restore__space" :class="{ 'is-short': short }">
          <SvgIcon v-if="short" :src="icon.message.warning" size="16" aria-hidden="true" />{{ space }}
        </p>
        <BButton
          v-for="action in footer"
          :key="action.label"
          :type="action.type"
          :class="{ 'is-start': action.start }"
          :disabled="action.disabled"
          @click="action.run"
        >
          {{ action.label }}
        </BButton>
      </footer>
    </div>

    <BUpload
      ref="upload"
      triggerless
      raw-file
      :multiple="false"
      :max-total-size="null"
      :accept="BACKUP_ACCEPT"
      @change="pick"
    />
    <BModalSheet
      v-model:visible="confirming"
      :title="t('dataRestore.confirm.title', { date: backupDate })"
      width="min(var(--ui-layout-440, 440px), 92vw)"
      mobile-height="auto"
    >
      <ul class="data-restore-confirm">
        <li v-for="row in confirmRows" :key="row.text"
          ><b>{{ row.count }}</b
          >{{ row.text }}</li
        >
      </ul>
      <p class="data-restore-confirm__note">{{ t('dataRestore.confirm.unchanged') }}</p>
      <template #footer>
        <BModalActions>
          <template #hint>
            <BButton type="text" class="data-restore-confirm__first" @click="backUpFirst">
              {{ t('dataRestore.confirm.backupFirst') }}
            </BButton>
          </template>
          <BButton type="secondary" @click="confirming = false">{{ t('common.cancel') }}</BButton>
          <BButton type="primary" @click="submit">{{ t('dataRestore.confirm.ok') }}</BButton>
        </BModalActions>
      </template>
    </BModalSheet>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import NoteImportMark from '@/components/noteLibrary/transfer/NoteImportMark.vue';
  import NoteImportStage from '@/components/noteLibrary/transfer/NoteImportStage.vue';
  import { useMobileLayer } from '@/composables/useMobileLayer';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import icon from '@/config/icon';
  import { formatFileSize } from '@/constants/cloudFileCategory';
  import useDataRestoreStore from '@/store/dataRestore';
  import { BACKUP_ACCEPT } from '@/utils/dataRestore/request';
  import { getFileIcon } from '@/utils/fileIcon';
  import DataRestoreChoices from './DataRestoreChoices.vue';
  import DataRestoreCompare from './DataRestoreCompare.vue';
  import DataRestoreItems from './DataRestoreItems.vue';
  import DataRestoreSteps from './DataRestoreSteps.vue';
  import { useRestoreText } from './useRestoreText';

  type Tab = 'add' | 'changed' | 'extra';
  const store = useDataRestoreStore();
  const router = useRouter();
  const mobile = useMobileLayout();
  const { t, locale } = useI18n();
  const { backupDate, outcome } = useRestoreText();
  const upload = ref<InstanceType<typeof BUpload> | null>(null);
  const confirming = ref(false);
  const tab = ref<Tab>('add');
  const listLayer = useMobileLayer(mobile);

  const plan = computed(() => store.plan);
  const screen = computed(() => (store.stage === 'ready' && store.same ? 'same' : store.stage));
  const listOpen = computed(() => mobile.value && screen.value === 'ready' && listLayer.active.value);
  const steps = computed(() => ['running', 'done'].includes(screen.value) && Boolean(store.progress));
  const merging = computed(() => store.mode === 'merge');
  const backupTime = computed(() =>
    plan.value
      ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'long', timeStyle: 'short' }).format(
          new Date(plan.value.backup.createdAt),
        )
      : '',
  );

  const tabs = computed(() => {
    if (!plan.value) return [];
    const { add, changed, extra, fresh } = plan.value;
    const option = (key: Tab, label: string, badge: number, hint = '') => ({
      key,
      label: t(`dataRestore.tab.${label}`),
      badge,
      hint,
    });
    const { size } = store.replaced;
    const picked =
      store.add.length < add.length ? t('dataRestore.picked', { count: store.add.length, total: add.length }) : '';
    if (fresh) return [option('add', 'fresh', add.length, picked)];
    if (!merging.value)
      return [
        option('extra', 'extra', extra.length),
        option('changed', 'changedBack', changed.length),
        option('add', 'add', add.length),
      ];
    return [
      option('add', 'add', add.length, picked),
      option(
        'changed',
        'changed',
        changed.length,
        !changed.length ? '' : size ? t('dataRestore.usingBackup', { count: size }) : t('dataRestore.keepNow'),
      ),
    ];
  });
  // 换恢复方式或换备份后，停在第一张有内容的清单。
  watch(
    [() => store.mode, plan],
    () => (tab.value = (tabs.value.find((item) => item.badge) || tabs.value[0])?.key || 'add'),
    { immediate: true },
  );
  watch([screen, plan], () => {
    confirming.value = false;
    if (listLayer.active.value) listLayer.leave();
  });
  const heading = computed(() => {
    const current = listOpen.value && tabs.value.find((item) => item.key === tab.value);
    return current ? `${current.label} ${current.badge}` : t('dataRestore.title');
  });

  const list = computed(() => ({
    items: tab.value === 'extra' ? plan.value!.extra : plan.value!.add,
    empty: t(`dataRestore.empty.${tab.value}`),
    mobile: mobile.value,
    selectable: merging.value && tab.value === 'add',
    skipped: merging.value ? store.skipped : undefined,
  }));
  const compare = computed(() => ({
    items: plan.value!.changed,
    replaced: store.replaced,
    mobile: mobile.value,
    selectable: merging.value,
  }));
  const skip = (keys: string[], off: boolean) => store.toggle('skipped', keys, off);
  const choose = (keys: string[], backup: boolean) => store.toggle('replaced', keys, backup);
  function openList(key: Tab) {
    tab.value = key;
    listLayer.enter();
  }

  const short = computed(() => store.needBytes > store.freeBytes);
  const space = computed(() => {
    if (screen.value !== 'ready' || listOpen.value || !store.needBytes) return '';
    const sizes = { need: formatFileSize(store.needBytes), free: formatFileSize(store.freeBytes) || '0 B' };
    if (!short.value) return t('dataRestore.space', sizes);
    return t('dataRestore.spaceShort', sizes) + t(merging.value ? 'dataRestore.spaceMerge' : 'dataRestore.spaceBack');
  });

  const legacy = computed(() => [
    { kind: 'note', icon: icon.resource.note, name: t('dataRestore.kind.notes'), text: t('dataRestore.legacy.notes') },
    {
      kind: 'bookmark',
      icon: icon.resource.bookmark,
      name: t('dataRestore.legacy.bookmarksName'),
      text: t('dataRestore.legacy.bookmarks'),
    },
    { kind: 'file', icon: icon.resource.file, name: t('dataRestore.kind.files'), text: t('dataRestore.legacy.files') },
  ]);
  /** 对比、恢复和各种结果共用一幅画面，只换文字和插画。 */
  const stage = computed<{ title: string; description: string; state: 'idle' | 'in' | 'done'; failed: boolean }>(() => {
    const view = { description: '', state: 'idle' as const, failed: false };
    switch (screen.value) {
      case 'running':
        return {
          title: t('dataRestore.running', { done: store.finished, total: store.total }),
          description: t('dataRestore.runningHint'),
          state: 'in',
          failed: false,
        };
      case 'done':
        return {
          title: outcome.value?.title || '',
          description: outcome.value?.description || '',
          state: outcome.value?.failed ? 'idle' : store.result?.interrupted ? 'in' : 'done',
          failed: Boolean(outcome.value?.failed),
        };
      case 'same':
        return {
          title: t('dataRestore.same'),
          description: t('dataRestore.sameHint', { count: plan.value!.total }, plan.value!.total),
          state: 'done',
          failed: false,
        };
      case 'problem':
        return {
          ...view,
          title: t(`dataRestore.problem.${store.problem}`),
          description: t(`dataRestore.problem.${store.problem}Hint`),
        };
      default:
        return {
          title: t('dataRestore.reading'),
          description: t('dataRestore.readingHint'),
          state: 'in',
          failed: false,
        };
    }
  });

  const confirmRows = computed(() =>
    (['extra', 'changed', 'add'] as const)
      .map((key) => ({ count: plan.value?.[key].length || 0, text: t(`dataRestore.confirm.${key}`) }))
      .filter((row) => row.count),
  );
  interface Action {
    label: string;
    type: 'primary' | 'secondary' | 'ghost';
    run: () => unknown;
    disabled?: boolean;
    start?: boolean;
  }
  const footer = computed<Action[]>(() => {
    const close: Action = { label: t('dataRestore.finish'), type: 'primary', run: () => (store.visible = false) };
    const another = (type: Action['type']): Action => ({
      label: t('dataRestore.pickAnother'),
      type,
      run: () => upload.value?.open(),
    });
    switch (screen.value) {
      case 'ready': {
        if (listOpen.value)
          return merging.value
            ? [{ label: t('dataRestore.choicesDone'), type: 'primary', run: () => listLayer.leave() }]
            : [];
        const count = store.add.length + store.replace.length + (merging.value ? 0 : plan.value!.extra.length);
        return [
          {
            label: merging.value ? t('dataRestore.submit', { count }, count) : t('dataRestore.submitBack'),
            type: 'primary',
            disabled: !count || short.value,
            run: () => (merging.value ? submit() : (confirming.value = true)),
          },
        ];
      }
      case 'running':
        return [{ label: t('dataRestore.stop'), type: 'ghost', start: true, run: () => store.stop() }];
      case 'done':
        return store.result?.trashed
          ? [{ label: t('dataRestore.done.openTrash'), type: 'ghost', start: true, run: () => leave('/trash') }, close]
          : [close];
      case 'same':
        return [another('secondary'), close];
      case 'problem':
        if (store.problem === 'request')
          return [
            another('secondary'),
            { label: t('dataRestore.failure.retry'), type: 'primary', run: () => store.reread() },
          ];
        if (store.problem === 'unsupported') return [close];
        return [another('primary')];
      default:
        return [{ label: t('common.cancel'), type: 'secondary', run: () => (store.visible = false) }];
    }
  });

  function submit() {
    confirming.value = false;
    const count = store.exposed;
    if (!count) return void store.start();
    Alert.alert({
      title: t('dataRestore.share.title'),
      content: t('dataRestore.share.content', { count }, count),
      okText: t('dataRestore.share.ok'),
      onOk: () => store.start(true),
    });
  }
  function pick(files: File[]) {
    if (files[0]) void store.read(files[0]);
  }
  async function leave(path: string) {
    await listLayer.exit();
    store.visible = false;
    await router.push(path);
  }
  async function backUpFirst() {
    confirming.value = false;
    await leave('/settings?section=export');
    message.info(t('dataRestore.confirm.backupFirstHint'));
  }
  // 二级清单里按 Esc 先回到上一级。
  function onEscape(event: KeyboardEvent) {
    if (!listOpen.value) return;
    event.stopPropagation();
    listLayer.leave();
  }
</script>

<style lang="less">
  @import (reference) '../noteLibrary/transfer/transferDialog.less';
  .modal-view.data-restore-modal {
    .transfer-modal-shell(data-restore-modal__content);
  }
</style>
<style scoped lang="less">
  @import (reference) '../noteLibrary/transfer/transferDialog.less';
  .data-restore {
    .transfer-stage-palette();
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    outline: 0;
    color: var(--text-color);
  }
  html[data-theme='night'] .data-restore {
    .transfer-stage-palette-night();
  }
  .data-restore-head {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    min-width: 0;
  }
  .data-restore-head > .b_btn:first-child {
    flex: none;
    margin-inline: calc(-1 * .ui-space(10px) []);
  }
  .data-restore-head__title {
    flex: none;
    font-size: .ui-font(17px) [];
    font-weight: 600;
    white-space: nowrap;
  }
  .data-restore-source.b_btn {
    gap: .ui-space(8px) [];
    min-width: 0;
    height: .ui-control(34px) [];
    padding: 0 .ui-space(12px) [] 0 .ui-space(10px) [];
    border-radius: 9px;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: .ui-font(14px) [];
    font-weight: 600;
  }
  .data-restore-source > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .data-restore-source > small {
    flex: none;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-weight: 400;
  }
  .data-restore__columns {
    display: grid;
    flex: 1;
    grid-template-columns: .ui-layout(370px) [] minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
  }
  .data-restore__columns.is-single {
    grid-template-columns: minmax(0, 1fr);
  }
  .data-restore__detail {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--workspace-canvas);
  }
  .data-restore__detail > h3 {
    margin: 0;
    padding: .ui-space(18px) [] .ui-space(24px) [] .ui-space(12px) [];
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  .data-restore__tabs.tab-container {
    flex: none;
    padding: .ui-space(14px) [] .ui-space(24px) [] .ui-space(10px) [];
  }
  .data-restore :deep(.note-import-stage__copy > p) {
    max-width: .ui-layout(560px) [];
    white-space: pre-line;
  }
  // 没有左侧清单时画面更宽，插画靠右并淡入，不压住左上角的文字。
  @media (min-width: 768px) {
    .is-single :deep(.note-import-scene) {
      left: auto;
      right: 0;
      width: 76%;
      height: auto;
      aspect-ratio: 680 / 400;
      -webkit-mask: linear-gradient(90deg, transparent, #000 24%);
      mask: linear-gradient(90deg, transparent, #000 24%);
    }
  }
  @media (max-width: 767px) {
    :deep(.note-import-scene .fly) {
      display: none;
    }
  }
  .is-plain :deep(.note-import-scene .fly) {
    display: none;
  }
  .data-restore__progress {
    width: .ui-layout(340px) [];
    max-width: 100%;
    margin-top: .ui-space(26px) [];
  }
  .data-restore__loading {
    width: fit-content;
    margin-top: .ui-space(20px) [];
  }
  .data-restore__card {
    width: fit-content;
    max-width: 100%;
    box-sizing: border-box;
    margin: .ui-space(20px) [] 0 0;
    border-radius: 14px;
    background: var(--menu-body-bg-color);
    box-shadow: 0 8px 24px -10px rgba(42, 34, 96, 0.25);
    font-size: .ui-font(14px) [];
  }
  .data-restore__legacy {
    padding: .ui-space(10px) [] .ui-space(20px) [] .ui-space(10px) [] .ui-space(16px) [];
    list-style: none;
  }
  .data-restore__legacy li {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    min-height: .ui-control(40px) [];
    line-height: 1.5;
  }
  .data-restore__legacy b {
    margin-inline-end: .ui-space(8px) [];
    font-weight: 600;
  }
  .is-note {
    color: var(--resource-note-color);
  }
  .is-bookmark {
    color: var(--resource-bookmark-color);
  }
  .is-file {
    color: var(--resource-file-color);
  }
  .data-restore__failure {
    display: flex;
    align-items: flex-start;
    gap: .ui-space(12px) [];
    padding: .ui-space(12px) [] .ui-space(14px) [];
  }
  .data-restore__failure > .note-import-mark {
    margin-top: .ui-space(2px) [];
  }
  .data-restore__failure > div {
    flex: 1;
    min-width: 0;
  }
  .data-restore__failure strong {
    display: block;
    font-weight: 600;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .data-restore__failure small,
  .data-restore__failure details {
    display: block;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
  }
  .data-restore__failure summary {
    width: fit-content;
    color: var(--workspace-purple-text);
    cursor: pointer;
  }
  .data-restore__failure details p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .data-restore__failure details[open] {
    max-height: .ui-layout(160px) [];
    overflow: auto;
  }
  .data-restore__failure > .b_btn {
    flex: none;
    align-self: center;
    margin-inline-start: .ui-space(8px) [];
  }
  .data-restore__footer {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: flex-end;
    gap: .ui-space(10px) [];
    min-height: .ui-layout(64px) [];
    box-sizing: border-box;
    padding: .ui-space(8px) [] .ui-space(24px) [];
    border-top: 1px solid var(--surface-divider-color);
  }
  .data-restore__footer .b_btn {
    min-height: .ui-control(36px) [];
  }
  .data-restore__footer .primary_btn {
    padding-inline: .ui-space(20px) [];
    font-weight: 600;
  }
  .data-restore__footer .is-start {
    margin-inline: calc(-1 * .ui-space(10px) []) auto;
  }
  .data-restore__space {
    display: flex;
    flex: 1;
    align-items: center;
    gap: .ui-space(7px) [];
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
  }
  .data-restore__space.is-short {
    color: var(--warning-color);
  }
  .data-restore-confirm {
    margin: 0;
    padding: .ui-space(10px) [] .ui-space(16px) [];
    border-radius: 12px;
    background: var(--surface-panel-bg);
    list-style: none;
  }
  .data-restore-confirm li {
    font-size: .ui-font(14px) [];
    line-height: 2.1;
  }
  .data-restore-confirm b {
    display: inline-block;
    /* ui-density-fixed: 按字号留两位数的宽度 */
    min-width: 1.8em;
    margin-inline-end: .ui-space(6px) [];
    font-size: .ui-font(17px) [];
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .data-restore-confirm__note {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    line-height: 1.6;
  }
  .data-restore-confirm__first.b_btn {
    padding-inline: 0;
    font-size: .ui-font(14px) [];
  }
  @media (max-width: 767px) {
    .data-restore-head > .b_btn:first-child {
      min-width: .ui-control(40px) [];
      min-height: .ui-control(40px) [];
    }
    .data-restore-head__title {
      font-size: .ui-font(16px) [];
    }
    .data-restore__summary {
      flex: 1;
      min-height: 0;
      padding: .ui-space(8px) [] .ui-space(16px) [] .ui-space(14px) [];
      overflow: auto;
      overscroll-behavior: contain;
    }
    .data-restore-source.b_btn {
      display: flex;
      justify-content: flex-start;
      width: 100%;
      height: .ui-control(44px) [];
      margin-bottom: .ui-space(16px) [];
      padding-inline: .ui-space(14px) [];
      border-radius: 12px;
    }
    .data-restore-source > span {
      flex: 1;
      text-align: start;
    }
    .data-restore__links {
      margin-top: .ui-space(6px) [];
    }
    .data-restore__links .b_btn {
      display: flex;
      justify-content: flex-start;
      gap: .ui-space(10px) [];
      width: 100%;
      height: auto;
      min-height: .ui-control(48px) [];
      padding: 0 .ui-space(4px) [];
      border-bottom: 1px solid var(--surface-divider-color);
      border-radius: 0;
      color: var(--text-color);
      font-size: .ui-font(15px) [];
      font-weight: 400;
    }
    .data-restore__links small {
      flex: 1;
      color: var(--desc-color);
      font-size: .ui-font(13px) [];
      text-align: start;
    }
    .data-restore__links b {
      font-weight: 600;
    }
    .data-restore__columns {
      display: flex;
      flex-direction: column;
      overflow: auto;
    }
    .data-restore__progress {
      width: 100%;
    }
    .data-restore__card {
      width: 100%;
    }
    .data-restore__failure {
      flex-wrap: wrap;
    }
    .data-restore__failure > .b_btn {
      width: 100%;
      min-height: .ui-control(44px) [];
      margin: 0;
    }
    .data-restore__footer {
      flex-wrap: wrap;
      padding: .ui-space(10px) [] .ui-space(16px) [];
      padding-bottom: calc(.ui-space(10px) [] + env(safe-area-inset-bottom));
    }
    .data-restore__footer .b_btn {
      flex: 1;
      min-height: .ui-control(46px) [];
      margin: 0;
    }
    .data-restore__space {
      flex: 0 0 100%;
      justify-content: center;
    }
    .data-restore__space.is-short {
      justify-content: flex-start;
    }
  }
</style>
