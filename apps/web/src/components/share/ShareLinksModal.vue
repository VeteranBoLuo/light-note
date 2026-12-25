<template>
  <BModal
    v-model:visible="visible"
    :title="t('shareLinks.title', { name })"
    width="var(--ui-layout-520, 520px)"
    :show-footer="showForm"
    fullscreen-mobile
    @close="emit('close')"
  >
    <template #title>
      <span class="share-links__title" :title="name">{{ t('shareLinks.title', { name }) }}</span>
    </template>

    <div class="share-links">
      <div v-if="manualText" class="share-links__notice" role="status">
        <span>{{ t('shareLinks.manualCopy') }}</span>
        <BInput
          type="textarea"
          :rows="manualText.includes('\n') ? 3 : 2"
          :value="manualText"
          readonly
          :aria-label="t('shareLinks.copyLink')"
          @focusin="selectText"
        />
      </div>

      <BLoading v-if="loading" delayed inline loading :title="t('common.loading')" />

      <section v-else-if="showForm" class="share-links__form">
        <div v-if="scopes" class="share-links__field">
          <strong>{{ t('shareLinks.scope') }}</strong>
          <BRadio
            variant="segment"
            block
            v-model:value="scope"
            :options="scopeOptions"
            :disabled="submitting"
            :aria-label="t('shareLinks.scope')"
          />
          <p v-if="scope === 'subtree'" class="share-links__hint">
            <SvgIcon :src="icon.message.info" size="15" aria-hidden="true" />
            {{ t('shareLinks.scopeSubtreeHint') }}
          </p>
        </div>

        <ShareExpiryField v-model:value="expiry" :title="t('shareLinks.expiry')" :disabled="submitting" />

        <div class="share-links__more">
          <BButton class="share-links__toggle" :aria-expanded="advanced" @click="advanced = !advanced">
            <SvgIcon :src="icon.noteTree.chevron" size="13" aria-hidden="true" />
            <strong>{{ t('shareLinks.moreSettings') }}</strong>
            <span v-if="!advanced">{{ settingsSummary }}</span>
          </BButton>
          <div v-if="advanced" class="share-links__settings">
            <div class="share-links__field">
              <label :for="`${uid}-code`">{{ t('shareLinks.accessCode') }}</label>
              <BInput
                :id="`${uid}-code`"
                v-model:value="accessCode"
                :maxlength="12"
                autocomplete="off"
                :placeholder="t('shareLinks.codePlaceholder')"
                :aria-invalid="!codeValid"
              >
                <template #suffix>
                  <BButton type="text" size="inline" @click="accessCode = randomAccessCode()">
                    {{ t('shareLinks.generateCode') }}
                  </BButton>
                </template>
              </BInput>
              <p v-if="!codeValid" class="share-links__error" role="alert">{{ t('shareLinks.codeInvalid') }}</p>
            </div>
            <div class="share-links__field">
              <label :for="`${uid}-visits`">{{ t('shareLinks.visitLimit') }}</label>
              <BInput
                :id="`${uid}-visits`"
                v-model:value="visitLimit"
                inputmode="numeric"
                :maxlength="5"
                :placeholder="t('shareLinks.unlimited')"
                :aria-invalid="!limitValid(visitLimit)"
              />
              <p v-if="!limitValid(visitLimit)" class="share-links__error" role="alert">
                {{ t('shareLinks.limitInvalid') }}
              </p>
            </div>
            <div v-if="downloads" class="share-links__field">
              <label :for="`${uid}-downloads`">{{ t('shareLinks.downloadLimit') }}</label>
              <BInput
                :id="`${uid}-downloads`"
                v-model:value="downloadLimit"
                inputmode="numeric"
                :maxlength="5"
                :placeholder="t('shareLinks.unlimited')"
                :aria-invalid="!limitValid(downloadLimit)"
              />
              <p v-if="!limitValid(downloadLimit)" class="share-links__error" role="alert">
                {{ t('shareLinks.limitInvalid') }}
              </p>
            </div>
            <div class="share-links__field" :class="{ 'is-wide': !downloads }">
              <label :for="`${uid}-note`">{{ t('shareLinks.note') }}</label>
              <BInput
                :id="`${uid}-note`"
                v-model:value="description"
                :maxlength="200"
                :placeholder="t('shareLinks.notePlaceholder')"
              />
            </div>
          </div>
        </div>
      </section>

      <section v-else :aria-label="t('shareLinks.active')">
        <div class="share-links__heading">
          <strong>{{ t('shareLinks.active') }}</strong>
          <span v-if="!nextCursor">{{ activeItems.length }}</span>
          <BButton type="soft" size="small" :leading-icon="icon.common.plus" :disabled="submitting" @click="formOpen = true">
            {{ t('shareLinks.newLink') }}
          </BButton>
        </div>
        <ShareLinkRow
          v-for="item in activeItems"
          :key="item.id"
          :item="item"
          :editing="editingId === item.id"
          :disabled="submitting"
          :copied="copiedId === item.id"
          :recent="recentId === item.id"
          @copy="copyLink(item)"
          @action="handleAction(item, $event)"
          @save-expiry="saveExpiry(item, $event)"
          @cancel-edit="editingId = ''"
        />
      </section>

      <p v-if="loadFailed && !loading" class="share-links__notice is-inline" role="alert">
        <span>{{ t('shareLinks.loadFailed') }}</span>
        <BButton type="text" size="small" @click="load()">{{ t('common.retry') }}</BButton>
      </p>

      <section v-if="inactiveItems.length && !loading && !formOpen" class="share-links__inactive">
        <div class="share-links__heading">
          <BButton class="share-links__toggle" :aria-expanded="inactiveOpen" @click="inactiveOpen = !inactiveOpen">
            <SvgIcon :src="icon.noteTree.chevron" size="13" aria-hidden="true" />
            <strong>{{ t('shareLinks.inactive') }}</strong>
            <span v-if="!nextCursor">{{ inactiveItems.length }}</span>
          </BButton>
          <BButton v-if="inactiveOpen" type="text" tone="muted" size="small" :disabled="submitting" @click="confirmClear">
            {{ t('shareLinks.clearAll') }}
          </BButton>
        </div>
        <template v-if="inactiveOpen">
          <ShareLinkRow
            v-for="item in inactiveItems"
            :key="item.id"
            :item="item"
            :editing="editingId === item.id"
            :disabled="submitting"
            :copied="false"
            :recent="false"
            @action="handleAction(item, $event)"
            @save-expiry="saveExpiry(item, $event)"
            @cancel-edit="editingId = ''"
          />
        </template>
      </section>

      <BButton
        v-if="nextCursor && !loading && !formOpen"
        class="share-links__load-more"
        type="text"
        :disabled="submitting"
        @click="load(true, pages + 1)"
      >
        {{ t('shareLinks.loadMore') }}
      </BButton>
    </div>

    <template #footer>
      <BModalActions>
        <template #hint>{{ hint }}</template>
        <BButton v-if="formOpen" type="secondary" :disabled="submitting" @click="closeForm">{{ t('common.back') }}</BButton>
        <BButton
          type="primary"
          :leading-icon="icon.noteDetail.toolbar.link"
          :loading="submitting"
          :disabled="!canCreate"
          @click="createLink"
        >
          {{ t(accessCode.trim() ? 'shareLinks.createAndCopyWithCode' : 'shareLinks.createAndCopy') }}
        </BButton>
      </BModalActions>
    </template>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { copyPendingText } from '@/utils/clipboard';
  import { defaultShareExpiry, shareExpiryInput, type ShareExpiryInput } from '@/utils/shareExpiry';
  import ShareExpiryField from './ShareExpiryField.vue';
  import ShareLinkRow, { type ShareLinkAction } from './ShareLinkRow.vue';
  import type { ShareLinkCursor, ShareLinkItem, ShareLinksSource } from './shareLinks';

  const props = defineProps<{
    name: string;
    hint: string;
    source: ShareLinksSource;
    /** 笔记可选分享范围；childCount 未取到时传 null，不影响选择。 */
    scopes?: { childCount: number | null };
    downloads?: boolean;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const { t } = useI18n();
  const uid = useId();

  const items = ref<ShareLinkItem[]>([]);
  const nextCursor = ref<ShareLinkCursor>(null);
  const pages = ref(1);
  const loading = ref(false);
  const loadFailed = ref(false);
  const submitting = ref(false);
  const formOpen = ref(false);
  const inactiveOpen = ref(false);
  const editingId = ref('');
  const copiedId = ref('');
  const recentId = ref('');
  const manualText = ref('');

  const scope = ref<'single' | 'subtree'>('single');
  const expiry = ref(defaultShareExpiry());
  const advanced = ref(false);
  const accessCode = ref('');
  const visitLimit = ref('');
  const downloadLimit = ref('');
  const description = ref('');

  // 切换目标或关闭后作废所有在途请求；request 只处理列表自身的先后顺序。
  let session = 0;
  let request = 0;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;

  const activeItems = computed(() => items.value.filter((item) => item.state === 'active'));
  const inactiveItems = computed(() => items.value.filter((item) => item.state !== 'active'));
  const showForm = computed(
    () => formOpen.value || (!loading.value && !activeItems.value.length && !nextCursor.value),
  );
  const scopeOptions = computed(() => [
    { value: 'single', label: t('shareLinks.scopeSingle') },
    {
      value: 'subtree',
      label: props.scopes?.childCount
        ? t('shareLinks.scopeSubtreeCount', { count: props.scopes.childCount })
        : t('shareLinks.scopeSubtree'),
    },
  ]);
  const codeValid = computed(() => /^(?:[A-Za-z0-9]{4,12})?$/.test(accessCode.value.trim()));
  const canCreate = computed(
    () =>
      Boolean(shareExpiryInput(expiry.value)) &&
      codeValid.value &&
      limitValid(visitLimit.value) &&
      limitValid(downloadLimit.value),
  );
  const settingsSummary = computed(() => {
    const limits = [
      visitLimit.value && t('shareLinks.visitLimitSummary', { count: visitLimit.value }),
      downloadLimit.value && t('shareLinks.downloadLimitSummary', { count: downloadLimit.value }),
    ].filter(Boolean);
    return [
      t(accessCode.value.trim() ? 'shareLinks.hasCode' : 'shareLinks.noCode'),
      ...(limits.length ? limits : [t('shareLinks.unlimitedSummary')]),
      description.value.trim(),
    ]
      .filter(Boolean)
      .join(' · ');
  });

  function limitValid(value: string) {
    const text = String(value ?? '').trim();
    return !text || (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 10000);
  }

  function limitNumber(value: string) {
    const text = String(value ?? '').trim();
    return text ? Number(text) : null;
  }

  /** 去掉 0/O、1/l/I 等容易看错的字符。 */
  function randomAccessCode() {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    return Array.from(crypto.getRandomValues(new Uint32Array(6)), (value) => alphabet[value % alphabet.length]).join('');
  }

  function selectText(event: FocusEvent) {
    if (event.target instanceof HTMLTextAreaElement) event.target.select();
  }

  function closeForm() {
    formOpen.value = false;
    advanced.value = false;
    scope.value = 'single';
    expiry.value = defaultShareExpiry();
    accessCode.value = visitLimit.value = downloadLimit.value = description.value = '';
  }

  function reset() {
    session += 1;
    clearTimeout(feedbackTimer);
    items.value = [];
    nextCursor.value = null;
    pages.value = 1;
    loading.value = loadFailed.value = submitting.value = inactiveOpen.value = false;
    editingId.value = copiedId.value = recentId.value = manualText.value = '';
    closeForm();
  }

  async function load(quiet = false, pageCount = pages.value) {
    const current = session;
    const order = ++request;
    if (!quiet) loading.value = true;
    try {
      const loaded: ShareLinkItem[] = [];
      let cursor: ShareLinkCursor = null;
      for (let page = 0; page < pageCount; page += 1) {
        const result = await props.source.list(cursor);
        if (current !== session || order !== request) return;
        loaded.push(...result.items);
        cursor = result.nextCursor;
        if (!cursor) break;
      }
      items.value = loaded;
      nextCursor.value = cursor;
      pages.value = pageCount;
      loadFailed.value = false;
    } catch {
      // 后台刷新失败时保留已显示的列表，下次刷新再更新。
      if (current === session && order === request) loadFailed.value = !quiet || !items.value.length;
    } finally {
      if (current === session && order === request) loading.value = false;
    }
  }

  function markCopied(id: string) {
    clearTimeout(feedbackTimer);
    copiedId.value = id;
    feedbackTimer = setTimeout(() => {
      copiedId.value = recentId.value = '';
    }, 2200);
  }

  /** 所有写操作共用：防重复点击、丢弃过期响应、失败提示并刷新列表。 */
  async function run(action: (isCurrent: () => boolean) => Promise<void>) {
    if (submitting.value) return;
    const current = session;
    const isCurrent = () => current === session;
    submitting.value = true;
    try {
      await action(isCurrent);
    } catch (error) {
      if (!isCurrent()) return;
      message.error((error instanceof Error && error.message) || t('shareLinks.actionFailed'));
      if (items.value.length) await load(true);
    } finally {
      if (isCurrent()) submitting.value = false;
    }
  }

  async function publish(create: () => Promise<{ id: string; url: string }>, success: string, code = '') {
    await run(async (isCurrent) => {
      const pending = create();
      let text = '';
      const copied = await copyPendingText(
        pending.then(({ url }) => (text = code ? t('shareLinks.copyText', { url, code }) : url)),
      );
      const { id } = await pending;
      if (!isCurrent()) return;
      closeForm();
      recentId.value = id;
      markCopied(copied ? id : '');
      manualText.value = copied ? '' : text;
      if (copied) message.success(success);
      await load(true, 1);
    });
  }

  function createLink() {
    const input = shareExpiryInput(expiry.value);
    if (!canCreate.value || !input) return;
    const code = accessCode.value.trim();
    void publish(
      () =>
        props.source.create({
          scope: scope.value,
          expiry: input,
          accessCode: code,
          description: description.value.trim(),
          maxAccessCount: limitNumber(visitLimit.value),
          maxDownloadCount: limitNumber(downloadLimit.value),
        }),
      t(code ? 'shareLinks.linkAndCodeCopied' : 'shareLinks.linkCopied'),
      code,
    );
  }

  function copyLink(item: ShareLinkItem) {
    if (!item.copyable) return confirmRotate(item, true);
    void run(async (isCurrent) => {
      let text = '';
      const copied = await copyPendingText(props.source.resolveUrl(item).then((url) => (text = url)));
      if (!isCurrent()) return;
      manualText.value = copied ? '' : text;
      if (copied) markCopied(item.id);
    });
  }

  function saveExpiry(item: ShareLinkItem, input: ShareExpiryInput) {
    void run(async (isCurrent) => {
      await props.source.setExpiry(item.id, input);
      if (!isCurrent()) return;
      editingId.value = '';
      message.success(t(item.state === 'active' ? 'shareLinks.expiryUpdated' : 'shareLinks.reopened'));
      await load(true);
    });
  }

  function handleAction(item: ShareLinkItem, action: ShareLinkAction) {
    if (action === 'expiry') editingId.value = editingId.value === item.id ? '' : item.id;
    else if (action === 'rotate') confirmRotate(item);
    else if (action === 'stop')
      confirmChange('shareLinks.stop', 'shareLinks.stopConfirm', 'shareLinks.stopped', () => props.source.stop(item.id));
    else
      confirmChange(
        'shareLinks.deleteRecord',
        item.state.endsWith('_limit_reached') ? 'shareLinks.deleteUsedUpConfirm' : 'shareLinks.deleteConfirm',
        'shareLinks.deleted',
        () => props.source.remove(item.id),
      );
  }

  function confirmClear() {
    confirmChange('shareLinks.clearAll', 'shareLinks.clearConfirm', 'shareLinks.cleared', () =>
      props.source.clearInactive(),
    );
  }

  function confirmRotate(item: ShareLinkItem, unavailable = false) {
    const current = session;
    Alert.alert({
      title: t('shareLinks.rotate'),
      content: t(unavailable ? 'shareLinks.rotateUnavailable' : 'shareLinks.rotateConfirm'),
      okText: t('shareLinks.rotate'),
      cancelText: t('common.cancel'),
      onOk: () => {
        if (current === session) void publish(() => props.source.rotate(item.id), t('shareLinks.rotated'));
      },
    });
  }

  function confirmChange(title: string, content: string, success: string, action: () => Promise<void>) {
    const current = session;
    Alert.alert({
      title: t(title),
      content: t(content),
      okText: t(title),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => {
        if (current !== session) return;
        void run(async (isCurrent) => {
          await action();
          if (!isCurrent()) return;
          editingId.value = manualText.value = '';
          message.success(t(success));
          await load(true);
        });
      },
    });
  }

  function refresh() {
    if (!document.hidden && !submitting.value && !loading.value) void load(true);
  }

  // source 随分享目标变化；重新打开或换目标都从头加载，不保留上一项的内容。
  watch(
    [visible, () => props.source],
    ([open], _previous, onCleanup) => {
      reset();
      if (!open) return;
      void load();
      window.addEventListener('focus', refresh);
      document.addEventListener('visibilitychange', refresh);
      const timer = window.setInterval(refresh, 15000);
      onCleanup(() => {
        window.clearInterval(timer);
        window.removeEventListener('focus', refresh);
        document.removeEventListener('visibilitychange', refresh);
      });
    },
    { immediate: true },
  );
  onBeforeUnmount(reset);
</script>

<style scoped lang="less">
  .share-links__title {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .share-links,
  .share-links__form {
    display: grid;
    gap: var(--ui-space-18, 18px);
  }

  .share-links__field {
    display: grid;
    gap: var(--ui-space-8, 8px);
    align-content: start;
    min-width: 0;

    > strong {
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }

    > label {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }

    &.is-wide {
      grid-column: 1 / -1;
    }
  }

  .share-links__hint,
  .share-links__error {
    display: flex;
    gap: var(--ui-space-6, 6px);
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }

  .share-links__hint > :first-child {
    flex-shrink: 0;
    /* ui-density-fixed: 与文字基线对齐的 1px 微调。 */
    margin-top: 1px;
  }

  .share-links__error {
    color: var(--danger-color);
  }

  .share-links__more {
    display: grid;
    gap: var(--ui-space-10, 10px);
  }

  .share-links__toggle.b_btn {
    flex: 1 1 auto;
    min-width: 0;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: 0;
    background: transparent;

    strong {
      flex-shrink: 0;
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }

    > span {
      overflow: hidden;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &[aria-expanded='false'] > :first-child {
      transform: rotate(-90deg);
    }
  }

  .share-links__settings {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-12, 12px);
  }

  .share-links__heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-height: var(--ui-control-34, 34px);
    margin-bottom: var(--ui-space-8, 8px);

    > strong {
      color: var(--text-color);
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
    }

    > span {
      margin-inline-end: auto;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }

    > :last-child:not(.share-links__toggle) {
      margin-inline-start: auto;
    }
  }

  .share-links__inactive .share-links__heading {
    margin-bottom: 0;
  }

  .share-links__notice {
    display: grid;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border-radius: 8px;
    background: var(--surface-panel-bg);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);

    &.is-inline {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
  }

  .share-links__load-more {
    justify-self: center;
  }

  @media (max-width: 767px) {
    .share-links {
      align-content: start;
      box-sizing: border-box;
      height: 100%;
      padding: var(--ui-space-16, 16px);
      overflow-y: auto;
    }

    .share-links__settings {
      grid-template-columns: minmax(0, 1fr);
    }

    .share-links__toggle.b_btn,
    .share-links__heading :deep(.b_btn) {
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      min-height: var(--mobile-touch-size, 44px);
    }
  }
</style>
