<template>
  <div class="bookmark-editor" :class="{ 'bookmark-editor--mobile': mobile }">
    <section class="bookmark-editor__form" :inert="saving">
      <div class="bookmark-field bookmark-field--url" :class="{ 'is-error': errors.url }">
        <div class="bookmark-field__heading">
          <label for="bookmark-editor-url">
            {{ $t('bookmarkMg.bookmarkUrl') }} <span class="required-mark">*</span>
          </label>
          <MemberToolAllowanceLink v-if="!unavailable && remaining !== null" tool="bookmark" :remaining="remaining" />
        </div>
        <div class="bookmark-url-row">
          <BInput
            id="bookmark-editor-url"
            ref="urlInput"
            v-model:value="bookmarkData.url"
            :disabled="saving"
            class="bookmark-url-input"
            theme="al-day"
            height="40px"
            :placeholder="$t('bookmarkEditor.urlPlaceholder')"
            :clearable="!saving"
            @enter="$emit('generate')"
          />
          <BTooltip
            :title="
              resolvingUrl
                ? $t('bookmarkEditor.checkingUrl')
                : generating
                  ? $t('bookmarkEditor.stopGenerating')
                  : $t('bookmarkMg.generateMetaDesc')
            "
          >
            <BButton
              class="bookmark-generate-button"
              :class="{ 'bookmark-generate-button--stop': generating }"
              :loading="resolvingUrl"
              :disabled="resolvingUrl || saving"
              @click="handleGenerateClick"
              v-click-log="{
                module: '书签详情',
                operation: generating ? '停止智能生成' : '点击智能生成',
              }"
            >
              <SvgIcon
                v-if="!resolvingUrl"
                :src="generating ? icon.common.stop : icon.common.magicWand"
                color="currentColor"
              />
              <span>
                {{
                  resolvingUrl
                    ? $t('bookmarkEditor.checkingUrl')
                    : generating
                      ? $t('bookmarkEditor.stopGenerating')
                      : $t('bookmarkEditor.smartRecognize')
                }}
              </span>
            </BButton>
          </BTooltip>
        </div>
        <span v-if="errors.url" class="bookmark-field__error">{{ errors.url }}</span>
        <BookmarkRecognitionNotice
          v-if="recognitionFailure"
          :failure="recognitionFailure"
          :disabled="saving || resolvingUrl || generating"
          @retry="$emit('generate')"
          @manual="focusManualField"
        />
        <div v-if="suggestions?.length" class="bookmark-suggestions">
          <strong>{{ $t('bookmarkMg.reviewFields') }}</strong>
          <BCheckbox
            v-for="item in suggestions" :key="item.field" controlled
            :checked="chosen.includes(item.field)" :disabled="saving"
            @update:checked="setChosen(item.field, $event)"
          >
            <b>{{ $t(item.field === 'name' ? 'bookmarkMg.bookmarkName' : 'bookmarkMg.description') }}</b>
            <span>{{ item.text }}</span>
          </BCheckbox>
          <div class="suggestion-actions">
            <BButton size="small" :disabled="saving" @click="emit('dismissSuggestions')">{{ $t('common.cancel') }}</BButton>
            <BButton size="small" type="primary" :disabled="!chosen.length || saving" @click="emit('applySuggestions', chosen)">
              {{ $t('bookmarkMg.applyFields') }}
            </BButton>
          </div>
        </div>
        <div class="bookmark-field__hints">
          <div v-if="!suggestions?.length && updatedFields.length" class="bookmark-meta-feedback" role="status">
            <span>{{
              $t(
                updatedFields.length === 2
                  ? 'bookmarkMeta.updatedBoth'
                  : updatedFields[0] === 'name'
                    ? 'bookmarkMeta.updatedName'
                    : 'bookmarkMeta.updatedDescription',
              )
            }}</span>
            <span aria-hidden="true" class="bookmark-meta-feedback__separator">·</span>
            <BButton class="bookmark-meta-undo" :disabled="!canUndoMeta || saving" @click="$emit('undoMeta')">{{
              $t('bookmarkMeta.undo')
            }}</BButton>
          </div>
          <div v-else-if="!suggestions?.length" class="bookmark-ai-note">
            {{ $t(unavailable ? 'quickSave.aiCostHint' : remaining === 0 ? 'quickSave.aiQuotaHint' : membershipActive === false ? 'quickSave.aiPaidHint' : 'bookmarkEditor.aiHint') }}
          </div>
          <!-- 编辑时:网页快照入口紧挨网址(快照存的就是该网址的正文),比原来藏在页面右上角更易发现 -->
          <BButton v-if="handleType === 'edit'" class="bookmark-snapshot-entry" @click="$emit('viewSnapshot')">
            <SvgIcon :src="icon.bookmarkManage.snapshot" size="14" color="currentColor" />
            <span>{{ $t('bookmarkMg.snapshot') }}</span>
          </BButton>
        </div>
      </div>

      <div class="bookmark-field" :class="{ 'is-error': errors.name }">
        <label for="bookmark-editor-name">
          {{ $t('bookmarkMg.bookmarkName') }} <span class="required-mark">*</span>
        </label>
        <BInput
          id="bookmark-editor-name"
          ref="nameInput"
          v-model:value="bookmarkData.name"
          :disabled="saving"
          theme="al-day"
          height="40px"
          :placeholder="$t('bookmarkEditor.namePlaceholder')"
          :clearable="!saving"
        />
        <span v-if="errors.name" class="bookmark-field__error">{{ errors.name }}</span>
      </div>

      <div class="bookmark-field">
        <div class="bookmark-field__heading">
          <label>{{ $t('bookmarkMg.relatedTag') }}</label>
          <span class="bookmark-field__hint">
            {{ $t(tagLimitReached ? 'quickSave.tagMax' : 'bookmarkEditor.optional') }}
          </span>
        </div>
        <BSelect
          v-model:value="bookmarkData.relatedTags"
          :disabled="saving"
          class="bookmark-tag-select"
          variant="default"
          :aria-label="$t('bookmarkMg.relatedTag')"
          mode="multiple"
          chip-tone="tag"
          search-in-dropdown
          :max-tag-count="3"
          :options="selectableTags"
          :placeholder="$t('bookmarkEditor.tagPlaceholder')"
          :show-search="true"
          :filter-option="SelectionSearch"
        >
          <template v-if="user.adminContext?.mode !== 'readonly'" #dropdown-footer="{ close }">
            <BButton
              class="bookmark-add-tag"
              :disabled="tagLimitReached || saving || generating || resolvingUrl"
              @click="openTagDialog(close)"
              v-click-log="{ module: '书签详情', operation: '下拉里新增标签' }"
            >
              <SvgIcon :src="icon.common.add" size="16" />
              <span>{{ $t('navigation.newTag') }}</span>
            </BButton>
          </template>
        </BSelect>
        <TagEditorDialog
          origin="bookmark"
          v-if="tagDialogOpen"
          v-model:visible="tagDialogOpen"
          tag-id="add"
          :exclude-bookmark-id="bookmarkData.id"
          @saved="(id, name) => emit('tagCreated', id, name)"
        />
      </div>

      <div class="bookmark-field bookmark-description-field">
        <div class="bookmark-field__heading">
          <label for="bookmark-editor-description">{{ $t('bookmarkMg.description') }}</label>
          <span class="bookmark-field__hint">{{ $t('bookmarkEditor.optional') }}</span>
        </div>
        <BInput
          id="bookmark-editor-description"
          v-model:value="bookmarkData.description"
          :disabled="saving"
          type="textarea"
          :rows="3"
          :maxlength="1000"
          :placeholder="$t('bookmarkEditor.descriptionPlaceholder')"
        />
      </div>

      <div v-if="handleType === 'add'" class="bookmark-snapshot-setting">
        <div class="bookmark-snapshot-setting__icon">
          <SvgIcon :src="icon.bookmarkManage.snapshot" size="20" />
        </div>
        <div class="bookmark-snapshot-setting__content">
          <strong>{{ $t('bookmarkMg.saveSnapshotOpt') }}</strong>
          <span>{{ $t('bookmarkMg.saveSnapshotOptDesc') }}</span>
        </div>
        <BSwitch v-model:checked="saveSnapshot" :disabled="saving" />
      </div>

      <footer v-if="showActions" class="bookmark-editor__footer">
        <BButton class="bookmark-editor__cancel-button" :disabled="saving" @click="$emit('cancel')">
          {{ $t('common.cancel') }}
        </BButton>
        <BButton
          class="bookmark-editor__save-button"
          type="primary"
          :loading="saving"
          :disabled="resolvingUrl || generating"
          @click="$emit('submit')"
        >
          {{ saveLabel }}
        </BButton>
      </footer>
    </section>
  </div>
</template>

<script lang="ts" setup>
  import MemberToolAllowanceLink from '@/view/membership/MemberToolAllowanceLink.vue';
  import { useMemberToolRemaining } from '@/composables/useMemberToolRemaining';
  import { computed, ref, watch } from 'vue';
  import { useUserStore } from '@/store';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { BOOKMARK_TAG_LIMIT } from '@/config/bookmarkCfg';
  import { buildResourceReadScope } from '@/utils/resourceReadScope';
  import TagEditorDialog from '@/components/manage/tagEditMg/TagEditorDialog.vue';
  import BookmarkRecognitionNotice from '@/components/bookmark/BookmarkRecognitionNotice.vue';
  import type { BookmarkRecognitionFailure } from '@/utils/bookmarkRecognitionFailure';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { SelectionSearch } from '@/components/base/BasicComponents/BForm/FormRenders.vue';
  import icon from '@/config/icon';
  import type { BookmarkEditorData, BookmarkEditorErrors, BookmarkTagOption } from '@/composables/useBookmarkEditor';

  type TextField = 'name' | 'description';
  const props = withDefaults(
    defineProps<{
      mobile?: boolean;
      showActions?: boolean;
      handleType: 'add' | 'edit';
      saveLabel: string;
      saving: boolean;
      resolvingUrl: boolean;
      generating: boolean;
      suggestions?: { field: TextField; text: string }[];
      updatedFields: TextField[];
      canUndoMeta: boolean;
      recognitionFailure?: BookmarkRecognitionFailure | null;
      errors: BookmarkEditorErrors;
      tagOptions: BookmarkTagOption[];
    }>(),
    { mobile: false, showActions: true },
  );

  const { remaining, membershipActive, unavailable, refresh } = useMemberToolRemaining('bookmark');
  watch(() => props.generating, (busy, wasBusy) => {
    if (wasBusy && !busy) void refresh();
  });
  const bookmarkData = defineModel<BookmarkEditorData>('bookmarkData', { required: true });
  const saveSnapshot = defineModel<boolean>('saveSnapshot', { default: true });
  const nameInput = ref<InstanceType<typeof BInput> | null>(null);
  const urlInput = ref<InstanceType<typeof BInput> | null>(null);
  function focusManualField(target: 'name' | 'url') {
    (target === 'url' ? urlInput.value : nameInput.value)?.focus();
  }

  const emit = defineEmits<{
    applySuggestions: [fields: TextField[]];
    dismissSuggestions: [];
    generate: [];
    undoMeta: [];
    stopGenerate: [];
    submit: [];
    cancel: [];
    tagCreated: [id: string, name: string];
    viewSnapshot: [];
  }>();

  const chosen = ref<TextField[]>([]);
  watch(() => props.suggestions, (items, previous) => {
    const fields = (items || []).map(item => item.field);
    chosen.value = previous?.length ? chosen.value.filter(field => fields.includes(field)) : fields;
  }, { immediate: true });
  function setChosen(field: TextField, checked: boolean) {
    chosen.value = checked ? [...chosen.value, field] : chosen.value.filter(item => item !== field);
  }
  const user = useUserStore();
  const tagDialogOpen = ref(false);
  const tagLimitReached = computed(() => bookmarkData.value.relatedTags.length >= BOOKMARK_TAG_LIMIT);
  const selectableTags = computed(() =>
    tagLimitReached.value
      ? props.tagOptions.map((tag) => ({ ...tag, disabled: !bookmarkData.value.relatedTags.includes(tag.value) }))
      : props.tagOptions,
  );
  let restoreTagFocus: (() => void) | undefined;

  function openTagDialog(close: () => void) {
    close();
    if (blockGuestWrite('add-tag')) return;
    restoreTagFocus = close;
    tagDialogOpen.value = true;
  }

  watch(
    tagDialogOpen,
    (open) => {
      if (open) return;
      restoreTagFocus?.();
      restoreTagFocus = undefined;
    },
    { flush: 'post' },
  );

  watch([() => buildResourceReadScope(user), () => bookmarkData.value.id], () => {
    tagDialogOpen.value = false;
  });

  function handleGenerateClick() {
    if (props.resolvingUrl || props.saving) return;
    if (props.generating) emit('stopGenerate');
    else emit('generate');
  }
</script>

<style lang="less" scoped>
  .bookmark-suggestions {
    display: grid;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-14, 14px);
    border-radius: 12px;
    font-size: var(--ui-font-13, 13px);
    background: var(--workspace-purple-selected);
    color: var(--workspace-text);
    strong { color: var(--workspace-purple-text); }
    .b-checkbox { align-items: flex-start; white-space: normal; }
    :deep(.b-checkbox__label) { display: grid; gap: var(--ui-space-4, 4px); white-space: normal; overflow-wrap: anywhere; }
  }
  .suggestion-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--ui-space-8, 8px); }
  .bookmark-meta-feedback {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    flex-shrink: 0;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
    min-width: 0;
  }

  .bookmark-meta-feedback__separator {
    color: var(--desc-color);
  }

  .bookmark-meta-undo {
    height: var(--ui-control-28, 28px);
    padding: 0 var(--ui-space-2, 2px);
    background: transparent !important;
    border: 0;
    box-shadow: none;
    color: var(--primary-color);
    font-size: inherit;
    line-height: inherit;

    &:hover:not(:disabled) {
      color: var(--primary-color);
    }
  }

  .bookmark-editor {
    width: min(var(--ui-layout-800, 800px), calc(100% - var(--ui-space-48, 48px)));
    min-height: 100%;
    margin: 0 auto;
    padding: var(--ui-space-18, 18px) 0 var(--ui-space-12, 12px);
    box-sizing: border-box;
    color: var(--text-color);
  }

  .bookmark-editor__form {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-18, 18px);
    padding: var(--ui-space-20, 20px);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--workspace-panel-bg-color);
    box-shadow: var(--surface-card-shadow);
  }

  .bookmark-field {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);

    > label,
    .bookmark-field__heading label {
      font-size: var(--ui-font-13, 13px);
      font-weight: 650;
    }
  }

  .bookmark-field__heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .bookmark-field__hint,
  .bookmark-ai-note {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }

  .bookmark-url-row {
    display: flex;
    align-items: stretch;
    gap: var(--ui-space-10, 10px);
  }

  .bookmark-url-input {
    flex: 1 1 auto;
    min-width: 0;
  }

  .bookmark-field__hints {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  .bookmark-field__hints .bookmark-ai-note {
    flex: 1 1 auto;
    min-width: 0;
  }
  .bookmark-snapshot-entry {
    height: auto;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    flex: 0 0 auto;
    padding: var(--ui-space-5, 5px) var(--ui-space-11, 11px);
    border: 1px solid color-mix(in srgb, var(--resource-bookmark-color) 22%, var(--surface-border-color));
    border-radius: 8px;
    background: color-mix(in srgb, var(--resource-bookmark-color) 8%, var(--card-background));
    color: var(--resource-bookmark-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1;
    cursor: pointer;
    transition:
      background 0.15s ease,
      border-color 0.15s ease;
  }
  .bookmark-snapshot-entry:hover {
    border-color: color-mix(in srgb, var(--resource-bookmark-color) 40%, var(--surface-border-color));
    background: color-mix(in srgb, var(--resource-bookmark-color) 14%, var(--card-background));
  }

  .bookmark-generate-button {
    height: var(--ui-control-40, 40px);
    min-width: var(--ui-layout-188, 188px);
    gap: var(--ui-space-7, 7px);
    border: 1px solid color-mix(in srgb, var(--resource-bookmark-color) 20%, var(--surface-border-color));
    border-radius: 9px;
    color: var(--resource-bookmark-color);
    background: color-mix(in srgb, var(--resource-bookmark-color) 10%, var(--card-background)) !important;

    &:hover {
      border-color: color-mix(in srgb, var(--resource-bookmark-color) 38%, var(--surface-border-color));
      background: color-mix(in srgb, var(--resource-bookmark-color) 14%, var(--card-background)) !important;
    }
  }

  .bookmark-generate-button--stop {
    position: relative;
    overflow: hidden;
    border-color: color-mix(in srgb, var(--message-error-color) 32%, var(--surface-border-color));
    color: var(--message-error-color);
    background: color-mix(in srgb, var(--message-error-color) 8%, var(--card-background)) !important;

    &:hover {
      border-color: color-mix(in srgb, var(--message-error-color) 48%, var(--surface-border-color));
      background: color-mix(in srgb, var(--message-error-color) 12%, var(--card-background)) !important;
    }

    /* 生成中:底部一条红色进度光带循环流动,明确「正在生成、没卡住」,按钮本身仍可点击停止 */
    &::after {
      content: '';
      position: absolute;
      left: 0;
      bottom: 0;
      width: 40%;
      height: 2px;
      border-radius: 2px;
      background: var(--message-error-color);
      animation: bookmark-generate-flow 1.1s ease-in-out infinite;
    }
  }

  @keyframes bookmark-generate-flow {
    0% {
      transform: translateX(-120%);
    }
    100% {
      transform: translateX(350%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .bookmark-generate-button--stop::after {
      animation-duration: 2.4s;
    }
  }

  .required-mark,
  .bookmark-field__error {
    color: #fe2c55;
  }

  .bookmark-field__error {
    font-size: var(--ui-font-12, 12px);
  }

  .is-error :deep(.b-input),
  .is-error :deep(.b-textarea) {
    box-shadow: 0 0 0 1px color-mix(in srgb, #fe2c55 70%, transparent) !important;
  }

  :deep(.b-textarea) {
    min-height: var(--ui-layout-88, 88px);
    resize: vertical;
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px) !important;
    border-color: var(--surface-border-color);
    border-radius: 8px;
    background: var(--card-background) !important;
    font-family: inherit;
    line-height: 1.65;
  }

  :deep(.input-al-day) {
    border-color: var(--surface-border-color) !important;
    border-radius: 8px;
    background: var(--card-background) !important;

    &:hover,
    &:focus-visible {
      border-color: color-mix(in srgb, var(--resource-bookmark-color) 48%, var(--surface-border-color)) !important;
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--resource-bookmark-color) 8%, transparent) !important;
    }
  }

  .bookmark-add-tag {
    width: 100%;
    height: var(--ui-control-32, 32px);
    justify-content: flex-start;
    gap: var(--ui-space-7, 7px);
    color: var(--primary-color);
    background: transparent;
  }

  .bookmark-snapshot-setting {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    border: 1px solid color-mix(in srgb, var(--surface-border-color) 72%, transparent);
    border-radius: 10px;
    background: var(--workspace-panel-bg-color);
  }

  .bookmark-snapshot-setting__icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    border-radius: 8px;
    color: var(--resource-bookmark-color);
    background: color-mix(in srgb, var(--resource-bookmark-color) 10%, var(--card-background));
  }

  .bookmark-snapshot-setting__content {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    min-width: 0;

    strong {
      font-size: var(--ui-font-14, 14px);
    }

    span {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      line-height: 1.55;
    }
  }

  .bookmark-editor__footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-2, 2px);
  }

  .bookmark-editor__cancel-button,
  .bookmark-editor__save-button {
    min-width: var(--ui-layout-92, 92px);
    height: var(--ui-control-36, 36px);
    border-radius: 9px;
  }

  .bookmark-editor--mobile {
    width: 100%;
    padding: 0 0 12px;

    .bookmark-editor__form {
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
      gap: 16px;
    }

    .bookmark-meta-feedback :deep(button) {
      min-height: 44px;
    }

    .bookmark-url-row {
      flex-direction: column;
      gap: 8px;
    }

    .bookmark-generate-button {
      width: 100%;
      min-width: 0;
      height: 42px;
      justify-content: center;
    }

    :deep(.b-input) {
      min-height: 44px;
      height: 44px;
    }

    :deep(.b-textarea) {
      min-height: 88px;
    }

    .bookmark-snapshot-setting {
      margin-top: 0;
      padding: 14px 12px;
    }

    .bookmark-editor__footer {
      padding-top: 2px;
    }

    .bookmark-editor__cancel-button {
      width: 96px;
      min-width: 96px;
      height: 42px;
    }

    .bookmark-editor__save-button {
      width: auto;
      min-width: 0;
      height: 42px;
      flex: 1;
    }
  }

  @media (max-width: 900px) {
    .bookmark-editor {
      width: calc(100% - 24px);
    }
  }
</style>
