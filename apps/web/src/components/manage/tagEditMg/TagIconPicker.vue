<template>
  <div class="tag-icon-picker">
    <template v-if="!compact">
      <span v-if="!libraryOnly" class="picker-label">{{ t('tagManage.icon') }}</span>
      <div class="picker-controls">
        <span class="icon-preview" :class="{ empty: !previewSrc }">
          <SvgIcon :src="previewSrc || icon.nullImg" :color="savedPreviewColor" size="20" />
        </span>

        <BButton
          class="picker-smart"
          :disabled="disabled"
          :type="libraryOnly ? undefined : 'primary'"
          @click="openPicker"
        >
          {{ t(libraryOnly ? 'organizeIcons.change' : 'tagManage.smartChooseIcon') }}
        </BButton>
        <BButton v-if="!libraryOnly" class="picker-upload" @click="uploadIcon">{{ t('tagManage.uploadIcon') }}</BButton>

        <BInput
          v-if="!libraryOnly"
          v-model:value="value"
          class="advanced-input"
          :placeholder="t('tagManage.iconPlaceholder')"
          clearable
          @blur="normalizeIconInput"
        />
      </div>
    </template>
    <component
      :is="compact ? TagIconDropdown : BModal"
      v-model:visible="pickerVisible"
      v-bind="
        compact
          ? { disabled, value, onOpen: openPicker, onPick: applyValue, onUpload: uploadIcon }
          : {
              title: t('tagManage.iconPickerTitle'),
              showFooter: false,
              width: 'min(var(--ui-layout-720, 720px), calc(100vw - var(--ui-space-32, 32px)))',
            }
      "
    >
      <div class="picker-modal-body" :class="{ 'picker-inline': compact }">
        <div class="search-row" role="search" :aria-label="t('tagManage.searchLibrary')">
          <BInput
            v-model:value="searchQuery"
            :placeholder="t(compact ? 'tagManage.searchLibrary' : 'tagManage.iconSearchPlaceholder')"
            :maxlength="80"
            clearable
            @enter.prevent="runSearch(0)"
          >
            <template v-if="compact" #prefix><SvgIcon :src="icon.navigation.phone_search" size="16" /></template>
          </BInput>
          <BButton
            :loading="searching"
            :disabled="compact && (!searchQuery.trim() || resolving)"
            :type="hasDraft ? 'soft' : 'primary'"
            @click="runSearch(0)"
            >{{ t('tagManage.iconSearchButton') }}</BButton
          >
        </div>

        <BButton v-if="freeSearch" :loading="searching" @click="runSearch(0, true)">{{
          t('organizeIcons.aiExpand')
        }}</BButton>
        <p v-if="freeSearch" class="translation-hint">{{ t('organizeIcons.aiHint') }}</p>
        <div v-if="!compact && translatedQuery" class="translation-hint">
          {{ t('tagManage.iconSearchKeywords', { keywords: translatedQuery }) }}
        </div>

        <template v-if="compact">
          <div class="icon-section">
            <strong>{{ t(searched ? 'tagManage.iconResults' : 'tagManage.suggestedIcons') }}</strong>
            <BButton v-if="searched" type="text" @click="showSuggestions">{{ t('tagManage.showSuggested') }}</BButton>
          </div>
          <BLoading
            v-auto-scrollbar
            class="icon-options"
            :loading="searching || resolving"
            :content-inert="searching || resolving"
          >
            <div v-if="searchFailed || (searched && !resultIcons.length)" class="icon-empty" role="status">
              <strong>{{ t(searchFailed ? 'tagManage.iconSearchRetry' : 'tagManage.iconSearchEmptyTitle') }}</strong>
              <span v-if="!searchFailed">{{ t('tagManage.iconSearchEmptyDesc') }}</span>
            </div>
            <TagIconGrid
              v-else
              :key="searched ? submittedQuery + ':' + page : 'suggestions'"
              :icons="searched ? resultIcons : undefined"
              :tag-name="tagName"
              :value="previewSrc"
              :style="{ '--swatch-bg': searched || tinted ? contrastSurface : undefined }"
              :color="selectedPreviewColor"
              :tint="tinted ? selectedColor : undefined"
              :selected-icon="selectedIcon"
              @pick="applyValue"
              @resolve="chooseIcon"
            />
          </BLoading>
          <div v-if="searched && !searchFailed" class="library-nav">
            <a href="https://icon-sets.iconify.design/" target="_blank" rel="noopener noreferrer">{{
              t('tagManage.openIconify')
            }}</a>
            <div v-if="page > 0 || hasMore" class="page-actions">
              <BButton
                type="text"
                :aria-label="t('tagManage.previousIcons')"
                :disabled="page === 0 || searching || resolving"
                @click="runSearch(page - 1, aiMode)"
              >
                <SvgIcon :src="icon.arrow_left" size="13" />
              </BButton>
              <span>{{ page + 1 }}</span>
              <BButton
                type="text"
                :aria-label="t('tagManage.nextIcons')"
                :disabled="!hasMore || searching || resolving"
                @click="runSearch(page + 1, aiMode)"
              >
                <SvgIcon :src="icon.arrow_right" size="13" />
              </BButton>
            </div>
          </div>
        </template>

        <div class="color-picker-row">
          <span class="color-picker-label">{{ t(compact ? 'tagManage.paletteLabel' : 'tagManage.iconColor') }}</span>
          <div class="color-options" role="group" :aria-label="t('tagManage.iconColor')">
            <BButton
              v-for="color in colorOptions"
              :key="color"
              size="small"
              class="color-option"
              :class="{ selected: selectedColor === color, 'is-default': color === DEFAULT_TAG_ICON_COLOR }"
              :title="colorOptionLabel(color)"
              :aria-label="colorOptionLabel(color)"
              :aria-pressed="selectedColor === color"
              @click="selectIconColor(color)"
            >
              <span
                class="color-dot"
                :class="{ 'color-dot--theme': color === DEFAULT_TAG_ICON_COLOR }"
                :style="color === DEFAULT_TAG_ICON_COLOR ? undefined : { backgroundColor: color }"
              ></span>
              <span v-if="!compact && color === DEFAULT_TAG_ICON_COLOR" class="default-color-text">
                {{ t('tagManage.iconColorDefault') }}
              </span>
            </BButton>
            <BPopover
              v-model:open="customColorOpen"
              trigger="click"
              placement="bottom-right"
              overlay-class-name="tag-icon-color-popover"
              :get-popup-container="compact ? colorContainer : undefined"
            >
              <BButton
                size="small"
                class="color-option color-option--custom"
                :class="{ selected: isCustomColor || customColorOpen }"
                :title="t('tagManage.iconColorCustom')"
                :aria-label="t('tagManage.iconColorCustom')"
                :aria-pressed="isCustomColor"
              >
                <span
                  class="color-dot color-dot--custom"
                  :class="{ 'has-custom-color': isCustomColor }"
                  :style="isCustomColor ? { background: selectedColor } : undefined"
                ></span>
                <span v-if="!compact" class="custom-color-text">{{ t('tagManage.iconColorCustom') }}</span>
              </BButton>
              <template #content>
                <div class="tag-icon-color-picker">
                  <div
                    ref="saturationRef"
                    class="tag-icon-color-plane"
                    :style="{ '--picker-hue': customHsv.h }"
                    role="slider"
                    tabindex="0"
                    :aria-label="t('tagManage.iconColorArea')"
                    @pointerdown="startSaturationSelection"
                    @pointermove="moveSaturationSelection"
                    @pointerup="endSaturationSelection"
                    @pointercancel="endSaturationSelection"
                    @keydown="handleColorPlaneKeydown"
                  >
                    <span
                      class="tag-icon-color-handle"
                      :style="{ left: `${customHsv.s * 100}%`, top: `${(1 - customHsv.v) * 100}%` }"
                    ></span>
                  </div>
                  <!-- 项目暂无 B 系列滑块组件；色相需要连续拖动，使用原生 range 并封装在 BPopover 内。 -->
                  <input
                    class="tag-icon-hue-slider"
                    type="range"
                    min="0"
                    max="359"
                    step="1"
                    :value="Math.round(customHsv.h)"
                    :aria-label="t('tagManage.iconColorHue')"
                    @input="handleHueInput"
                  />
                  <div class="tag-icon-color-value">
                    <span class="tag-icon-color-preview" :style="{ backgroundColor: customHex }"></span>
                    <BInput
                      class="tag-icon-color-hex"
                      :value="customHex"
                      :maxlength="7"
                      :placeholder="t('tagManage.iconColorHex')"
                      @update:value="handleCustomHexInput"
                    />
                  </div>
                </div>
              </template>
            </BPopover>
          </div>
        </div>

        <BLoading v-if="!compact" :loading="searching || resolving" style="min-height: var(--ui-layout-240, 240px)">
          <div v-if="resultIcons.length" :key="page" v-auto-scrollbar class="icon-grid">
            <BButton
              v-for="iconName in resultIcons"
              :key="iconName"
              class="icon-option"
              :class="{ selected: selectedIcon === iconName }"
              :title="iconName"
              @click="chooseIcon(iconName)"
            >
              <Icon
                :icon="iconName"
                :width="dimension(30, 'icon')"
                :height="dimension(30, 'icon')"
                :style="{ color: selectedPreviewColor }"
              />
              <span>{{ iconLabel(iconName) }}</span>
            </BButton>
          </div>
          <div v-else-if="searched" class="empty-state">
            <strong>{{ t('tagManage.iconSearchEmptyTitle') }}</strong>
            <span>{{ t('tagManage.iconSearchEmptyDesc') }}</span>
          </div>
          <div v-else class="empty-state">
            <strong>{{ t('tagManage.iconSearchStartTitle') }}</strong>
            <span>{{ t('tagManage.iconSearchStartDesc') }}</span>
          </div>
        </BLoading>

        <div v-if="!compact" class="picker-footer">
          <div class="page-actions">
            <BButton v-if="page > 0" size="small" @click="runSearch(page - 1, aiMode)">{{
              t('tagManage.previousIcons')
            }}</BButton>
            <BButton v-if="hasMore" size="small" @click="runSearch(page + 1, aiMode)">{{
              t('tagManage.nextIcons')
            }}</BButton>
          </div>
          <a href="https://icon-sets.iconify.design/" target="_blank" rel="noopener noreferrer">
            {{ t('tagManage.openIconify') }}
          </a>
        </div>
      </div>
      <template v-if="compact" #apply>
        <BButton
          v-if="hasDraft"
          class="apply-icon"
          type="primary"
          :disabled="resolving"
          @click="applyValue(normalizeTagIconValue(candidate))"
        >
          <span class="candidate" :style="{ backgroundColor: contrastSurface }"
            ><SvgIcon :src="candidate" :color="selectedPreviewColor" size="16"
          /></span>
          {{ t('tagManage.useIcon') }}
        </BButton>
      </template>
    </component>
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { Icon } from '@iconify/vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { vAutoScrollbar } from '@/directives/autoScrollbar';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import TagIconGrid from './TagIconGrid.vue';
  import TagIconDropdown from './TagIconDropdown.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { getAiQuotaErrorPresentation } from '@/utils/aiQuotaErrorPresentation';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { resolveTagIcon, searchTagIcons, type TagIconSearchResult } from '@/api/tagIconApi.ts';
  import { normalizeTagIconValue } from '@/utils/tagIcon.ts';
  import {
    applyTagIconColor,
    DEFAULT_TAG_ICON_COLOR,
    getTagIconColor,
    hexToHsv,
    hsvToHex,
    TAG_ICON_COLOR_OPTIONS,
    type HsvColor,
  } from './tagIconColor.ts';

  const props = defineProps<{
    tagName?: string;
    freeSearch?: boolean;
    libraryOnly?: boolean;
    compact?: boolean;
    initialIconName?: string;
    disabled?: boolean;
  }>();
  const emit = defineEmits<{ choice: [value: { iconName: string; iconUrl: string; color: string }] }>();
  const value = defineModel<string | undefined>('value', { default: '' });
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const pickerVisible = ref(false);
  // 下拉内搜索、调色只更新预览，确认后才写回外层表单。
  const draft = ref('');
  const candidate = computed({
    get: () => (props.compact ? draft.value : value.value),
    set: (next: string) => {
      if (props.compact) draft.value = next;
      else value.value = next;
    },
  });
  const colorContainer = (trigger: HTMLElement) => trigger.closest<HTMLElement>('.tag-icon-overlay');
  function applyValue(next: string) {
    value.value = next;
    if (props.compact) pickerVisible.value = false;
  }
  function dismiss() {
    if (!pickerVisible.value) return false;
    if (customColorOpen.value) customColorOpen.value = false;
    else pickerVisible.value = false;
    return true;
  }
  defineExpose({ dismiss });
  const searchQuery = ref('');
  const submittedQuery = ref('');
  const searchFailed = ref(false);
  const tinted = ref(false);
  const resultIcons = ref<string[]>([]);
  const translatedQuery = ref('');
  const selectedIcon = ref('');
  const searching = ref(false);
  const resolving = ref(false);
  const searched = ref(false);
  const page = ref(0);
  const hasMore = ref(false);
  const lastAutoQuery = ref('');
  const aiMode = ref(false);
  let requestGeneration = 0;
  watch(
    () => props.tagName,
    () => {
      requestGeneration++;
      searching.value = false;
      resolving.value = false;
      pickerVisible.value = false;
    },
  );
  watch(pickerVisible, (visible) => {
    if (!visible) {
      customColorOpen.value = false;
      requestGeneration++;
      searching.value = false;
      resolving.value = false;
    }
  });
  onBeforeUnmount(() => {
    requestGeneration++;
  });
  const selectedColor = ref<string>(DEFAULT_TAG_ICON_COLOR);
  const colorOptions = [DEFAULT_TAG_ICON_COLOR, ...TAG_ICON_COLOR_OPTIONS];
  const customColorOpen = ref(false);
  const customHex = ref('#615CED');
  const customHsv = reactive<HsvColor>(hexToHsv(customHex.value));
  const saturationRef = ref<HTMLElement | null>(null);

  const MAX_UPLOAD_SIZE = 5 * 1024 * 1024;
  const MAX_ICON_SIDE = 256;

  const selectedPreviewColor = computed(() => colorPreviewValue(selectedColor.value));
  const hasDraft = computed(() => props.compact && !!draft.value && draft.value !== value.value);
  // 极深或极浅的自选色在同色主题下容易消失。只调整预览底色，保留实际图标颜色。
  const contrastSurface = computed(() => {
    const color = selectedColor.value;
    if (color === DEFAULT_TAG_ICON_COLOR) return;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
    if (brightness < 112) return 'var(--icon-dark-ink-bg)';
    if (brightness > 185) return 'var(--icon-light-ink-bg)';
  });
  const isCustomColor = computed(
    () =>
      selectedColor.value !== DEFAULT_TAG_ICON_COLOR &&
      !TAG_ICON_COLOR_OPTIONS.includes(selectedColor.value as (typeof TAG_ICON_COLOR_OPTIONS)[number]),
  );
  const previewSrc = computed(() => normalizeTagIconValue(value.value));
  const savedPreviewColor = computed(() =>
    colorPreviewValue(getTagIconColor(value.value || '') || DEFAULT_TAG_ICON_COLOR),
  );

  function colorPreviewValue(color: string) {
    return color === DEFAULT_TAG_ICON_COLOR ? 'var(--text-color)' : color;
  }

  function colorOptionLabel(color: string) {
    return color === DEFAULT_TAG_ICON_COLOR ? t('tagManage.iconColorFollowDefault') : color;
  }

  function selectIconColor(color: string) {
    tinted.value = true;
    selectedColor.value = color;
    if (getTagIconColor(candidate.value || '') !== null) {
      const next = applyTagIconColor(candidate.value || '', color);
      candidate.value = next;
      if (!props.compact && selectedIcon.value) emit('choice', { iconName: selectedIcon.value, iconUrl: next, color });
    }
  }

  function setCustomHsv(color: HsvColor, apply = true) {
    customHsv.h = color.h;
    customHsv.s = color.s;
    customHsv.v = color.v;
    customHex.value = hsvToHex(customHsv);
    if (apply) selectIconColor(customHex.value);
  }

  function updateSaturationSelection(event: PointerEvent) {
    const element = saturationRef.value;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const s = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const v = 1 - Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setCustomHsv({ h: customHsv.h, s, v });
  }

  function startSaturationSelection(event: PointerEvent) {
    saturationRef.value?.setPointerCapture(event.pointerId);
    updateSaturationSelection(event);
  }

  function moveSaturationSelection(event: PointerEvent) {
    if (saturationRef.value?.hasPointerCapture(event.pointerId)) updateSaturationSelection(event);
  }

  function endSaturationSelection(event: PointerEvent) {
    if (saturationRef.value?.hasPointerCapture(event.pointerId)) {
      saturationRef.value.releasePointerCapture(event.pointerId);
    }
  }

  function handleHueInput(event: Event) {
    const h = Number((event.target as HTMLInputElement).value);
    setCustomHsv({ h, s: customHsv.s, v: customHsv.v });
  }

  function handleCustomHexInput(value: string) {
    const next = String(value || '').toUpperCase();
    customHex.value = next;
    if (/^#[0-9A-F]{6}$/.test(next)) setCustomHsv(hexToHsv(next));
  }

  function handleColorPlaneKeydown(event: KeyboardEvent) {
    const step = event.shiftKey ? 0.1 : 0.02;
    let s = customHsv.s;
    let v = customHsv.v;
    if (event.key === 'ArrowLeft') s -= step;
    else if (event.key === 'ArrowRight') s += step;
    else if (event.key === 'ArrowUp') v += step;
    else if (event.key === 'ArrowDown') v -= step;
    else return;
    event.preventDefault();
    setCustomHsv({ h: customHsv.h, s: Math.min(1, Math.max(0, s)), v: Math.min(1, Math.max(0, v)) });
  }

  watch(customColorOpen, (open) => {
    if (!open) return;
    const initialColor = selectedColor.value === DEFAULT_TAG_ICON_COLOR ? customHex.value : selectedColor.value;
    setCustomHsv(hexToHsv(initialColor), false);
  });

  function iconLabel(iconName: string) {
    return iconName.split(':')[1]?.replace(/-/g, ' ') || iconName;
  }

  function openPicker() {
    if (props.disabled) return;
    selectedIcon.value = props.initialIconName || '';
    tinted.value = false;
    draft.value = value.value || '';
    pickerVisible.value = true;
    selectedColor.value = getTagIconColor(value.value || '') || DEFAULT_TAG_ICON_COLOR;
    // 下拉里的标签名只用于本地推荐，搜索框只显示用户输入的内容。
    if (props.compact) {
      showSuggestions();
      return;
    }

    const tagName = String(props.tagName || '').trim();
    const currentQuery = String(searchQuery.value || '').trim();
    const canUseAutoQuery = !currentQuery || currentQuery === lastAutoQuery.value;
    if (tagName && canUseAutoQuery) {
      searchQuery.value = tagName;
      lastAutoQuery.value = tagName;
    } else if (!tagName && currentQuery === lastAutoQuery.value) {
      searchQuery.value = '';
      lastAutoQuery.value = '';
    }

    resetSearchResults();
  }

  watch(searchQuery, (query) => {
    if (props.compact && (searched.value || searching.value) && query.trim() !== submittedQuery.value)
      resetSearchResults();
  });

  function showSuggestions() {
    searchQuery.value = '';
    resetSearchResults();
  }

  function resetSearchResults() {
    if (searching.value || resolving.value) {
      requestGeneration++;
      searching.value = false;
      if (resolving.value) selectedIcon.value = '';
      resolving.value = false;
    }
    submittedQuery.value = '';
    searchFailed.value = false;
    resultIcons.value = [];
    translatedQuery.value = '';
    searched.value = false;
    page.value = 0;
    hasMore.value = false;
  }

  async function runSearch(targetPage = 0, useAi = !props.freeSearch) {
    const query = String(searchQuery.value || '').trim();
    if (!query || searching.value || resolving.value) return;
    const generation = ++requestGeneration;
    submittedQuery.value = query;
    searching.value = true;
    try {
      // 只保留统一语义搜索入口。服务端会让中文走 AI 关键词转换，英文仍直接匹配 Iconify。
      const res = props.freeSearch
        ? await searchTagIcons(query, targetPage, useAi, 'recommend')
        : await searchTagIcons(query, targetPage, useAi);
      if (generation !== requestGeneration) return;
      aiMode.value = useAi;
      if (res.status !== 200) throw new Error(res.msg || 'search failed');
      searchFailed.value = false;
      const data = (res.data || {}) as TagIconSearchResult;
      resultIcons.value = data.icons || [];
      translatedQuery.value = data.translatedQuery || '';
      page.value = data.page || 0;
      hasMore.value = !!data.hasMore;
      searched.value = true;
      if (!props.libraryOnly) recordOperation({ module: '标签详情', operation: `搜索标签图标【${query}】` });
    } catch (error: any) {
      if (generation !== requestGeneration) return;
      if (props.compact && targetPage === 0) {
        searched.value = true;
        searchFailed.value = true;
        resultIcons.value = [];
      }
      console.error('search tag icons failed', error);
      const quotaFailure = getAiQuotaErrorPresentation(error, (key, params) => t(key, params));
      if (quotaFailure) {
        message.warning(quotaFailure.message);
      } else {
        message.error(t('tagManage.iconAiSearchFailed'));
      }
    } finally {
      if (generation === requestGeneration) searching.value = false;
    }
  }

  async function chooseIcon(iconName: string) {
    if (resolving.value || searching.value) return;
    const generation = requestGeneration;
    resolving.value = true;
    selectedIcon.value = iconName;
    try {
      const res = await resolveTagIcon(iconName);
      if (generation !== requestGeneration) return;
      const iconUrl = String(res?.data?.iconUrl || '');
      if (res.status !== 200 || !iconUrl) throw new Error(res.msg || 'resolve failed');
      const next = applyTagIconColor(iconUrl, selectedColor.value);
      candidate.value = next;
      if (!props.compact) emit('choice', { iconName, iconUrl: next, color: selectedColor.value });
      // 选图不是终点：用户挑完图往往还要调颜色、或者换一个再比较，所以既不关弹框也不弹「成功」。
      // 选中态已经由候选图的 selected 描边表达；图标真正生效要用户点「保存标签」，
      // 这里提前说「成功」会让人以为已经存下了。
      if (!props.libraryOnly) recordOperation({ module: '标签详情', operation: `选择标签图标【${iconName}】` });
    } catch (error) {
      if (generation !== requestGeneration) return;
      selectedIcon.value = '';
      console.error('resolve tag icon failed', error);
      message.error(t('tagManage.iconResolveFailed'));
    } finally {
      if (generation === requestGeneration) resolving.value = false;
    }
  }

  function uploadIcon() {
    const generation = ++requestGeneration;
    searching.value = false;
    resolving.value = false;
    // 项目暂无 B 系列文件选择器；文件选择必须由浏览器原生 file input 触发。
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file || generation !== requestGeneration) return;
      if (file.size > MAX_UPLOAD_SIZE) {
        message.warning(t('tagManage.iconUploadTooLarge'));
        return;
      }
      try {
        const next = await createUploadedIconDataUrl(file);
        if (generation !== requestGeneration) return;
        applyValue(next);
        recordOperation({ module: '标签详情', operation: '上传标签图标' });
      } catch (error) {
        if (generation !== requestGeneration) return;
        console.error('process tag icon upload failed', error);
        message.error(t('tagManage.iconUploadFailed'));
      }
    });
    input.click();
  }

  async function createUploadedIconDataUrl(file: File): Promise<string> {
    if (file.type === 'image/svg+xml') return normalizeTagIconValue(await file.text());

    const originalUrl = await readFileAsDataUrl(file);
    const image = await loadImage(originalUrl);
    const scale = Math.min(1, MAX_ICON_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas context unavailable');
    context.drawImage(image, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/webp', 0.84);
    return compressed.startsWith('data:image/') ? compressed : originalUrl;
  }

  function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('read image failed'));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('load image failed'));
      image.src = src;
    });
  }

  function normalizeIconInput() {
    value.value = normalizeTagIconValue(value.value);
  }
</script>

<style scoped lang="less">
  .tag-icon-picker {
    font-size: var(--ui-font-16, 16px);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }

  // 以标题和说明的底边定位下拉面板，只让图标本身接收点击。
  .tag-icon-picker :deep(.tag-icon-anchor) {
    flex: 1;
    align-items: flex-start;
    pointer-events: none;
  }

  .picker-inline {
    .search-row {
      gap: var(--ui-space-8, 8px);
      .input-container {
        flex: 1;
        min-width: 0;
        color: var(--desc-color);
      }
      :deep(.b-input),
      .b_btn {
        height: var(--ui-control-36, 36px);
      }
      :deep(.b-input) {
        font-size: var(--ui-font-14, 14px);
      }
      .b_btn {
        min-width: var(--ui-control-64, 64px);
      }
    }
    .icon-section {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      margin: var(--ui-space-10, 10px) 0 var(--ui-space-6, 6px);
      min-height: var(--ui-control-26, 26px);
      font-size: var(--ui-font-13, 13px);
      strong {
        flex: none;
        font-weight: 600;
      }
      .b_btn {
        height: var(--ui-control-26, 26px);
        padding: 0;
        color: var(--workspace-purple-text);
        font-size: inherit;
        margin-left: auto;
        flex: none;
      }
    }
    .icon-empty {
      display: flex;
      flex-direction: column;
      justify-content: center;
      text-align: center;
      gap: var(--ui-space-6, 6px);
      height: var(--icon-grid-min, var(--ui-layout-148, 148px));
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      strong {
        color: var(--text-color);
      }
    }
    .color-picker-row {
      background: transparent;
      border: 0;
      padding: 0;
      flex-direction: row;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      margin-top: var(--ui-space-12, 12px);
    }
    .color-picker-label {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }
    .color-options {
      flex: 1;
      min-width: 0;
      justify-content: space-between;
      flex-wrap: nowrap;
      gap: 0;
    }
    .color-option.b_btn {
      border-radius: 50%;
      padding: 0;
      width: var(--ui-control-26, 26px);
      height: var(--ui-control-26, 26px);
      min-width: 0;
      border: 1px solid transparent;
      box-shadow: none;
      background: transparent;
      &.selected,
      &:focus-visible {
        border-color: var(--workspace-purple-text);
      }
      &:hover {
        background: var(--surface-panel-bg);
      }
    }
    .color-dot {
      width: var(--ui-layout-16, 16px);
      height: var(--ui-layout-16, 16px);
    }
    .library-nav {
      display: flex;
      justify-content: space-between;
      align-items: center;
      min-height: var(--ui-control-28, 28px);
      margin-top: var(--ui-space-6, 6px);
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      a {
        color: inherit;
        text-decoration: none;
        &:hover {
          color: var(--workspace-purple-text);
        }
      }
      .page-actions {
        gap: var(--ui-space-6, 6px);
        font-variant-numeric: tabular-nums;
      }
      .b_btn {
        width: var(--ui-control-28, 28px);
        height: var(--ui-control-28, 28px);
        padding: 0;
        color: var(--text-color);
        background: var(--surface-panel-bg);
      }
      .b_btn:not(:disabled):hover {
        color: var(--workspace-purple-text);
        background: var(--workspace-purple-selected);
      }
      .b_btn:disabled {
        opacity: 0.4;
      }
    }
  }
  .apply-icon.b_btn {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    padding-inline: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    font-size: var(--ui-font-13, 13px);
    height: var(--ui-control-32, 32px);
    .candidate {
      display: grid;
      place-items: center;
      width: var(--ui-layout-22, 22px);
      height: var(--ui-layout-22, 22px);
      border-radius: 6px;
      background: var(--card-background);
    }
  }
  @media (max-width: 360px) {
    .picker-inline .color-picker-label {
      display: none;
    }
  }
  .picker-controls {
    display: grid;
    grid-template-columns: var(--ui-layout-32, 32px) auto auto minmax(var(--ui-layout-180, 180px), 1fr);
    grid-template-areas: 'preview smart upload input';
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }

  .search-row,
  .picker-footer,
  .page-actions {
    display: flex;
    align-items: center;
  }

  .picker-footer {
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .page-actions {
    gap: var(--ui-space-8, 8px);
  }

  .picker-label,
  .translation-hint,
  .color-picker-label {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }

  .icon-preview {
    grid-area: preview;
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--card-border-color);
    box-sizing: border-box;
    border-radius: 7px;
    color: var(--text-color);
    background: var(--background-color);
  }

  .icon-preview.empty {
    opacity: 0.55;
  }

  .picker-smart {
    grid-area: smart;
  }

  .picker-upload {
    grid-area: upload;
  }

  :deep(.picker-upload.b_btn) {
    border: 1px solid var(--surface-divider-color);
    background: var(--surface-panel-bg);
  }

  :deep(.picker-upload.b_btn:hover),
  :deep(.picker-upload.b_btn:focus-visible) {
    border-color: color-mix(in srgb, var(--primary-color) 40%, var(--surface-border-color));
    background: color-mix(in srgb, var(--primary-color) 6%, var(--surface-panel-bg));
  }

  .advanced-input {
    grid-area: input;
    min-width: 0;
  }

  .picker-modal-body {
    font-size: var(--ui-font-16, 16px);
    min-width: 0;
  }

  .search-row {
    gap: var(--ui-space-10, 10px);
  }

  .translation-hint {
    margin-top: var(--ui-space-8, 8px);
  }

  .color-picker-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-10, 10px);
    padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px);
    border: 1px solid color-mix(in srgb, var(--card-border-color) 58%, transparent);
    border-radius: 10px;
    background: color-mix(in srgb, var(--resource-tag-color) 4%, var(--background-color));
  }

  .color-picker-label {
    flex: 0 0 auto;
  }

  .color-options {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
  }

  :deep(.color-option) {
    width: var(--ui-control-26, 26px);
    height: var(--ui-control-26, 26px);
    min-width: var(--ui-control-26, 26px);
    padding: 0;
    border: 1px solid transparent;
    border-radius: 7px;
    background: transparent;
    color: var(--text-color);
  }

  :deep(.color-option.is-default) {
    width: auto;
    padding: 0 var(--ui-space-7, 7px);
    gap: var(--ui-space-5, 5px);
  }

  :deep(.color-option--custom) {
    width: auto;
    padding: 0 var(--ui-space-7, 7px);
    gap: var(--ui-space-5, 5px);
  }

  :deep(.color-option:hover) {
    background: var(--primary-btn-h-bg-color);
  }

  :deep(.color-option.selected) {
    border-color: color-mix(in srgb, var(--primary-color) 72%, transparent);
    background: color-mix(in srgb, var(--primary-color) 9%, var(--background-color));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary-color) 18%, transparent);
  }

  .color-dot {
    width: var(--ui-layout-14, 14px);
    height: var(--ui-layout-14, 14px);
    flex: 0 0 auto;
    border: 1px solid color-mix(in srgb, var(--text-color) 18%, transparent);
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.34);
  }

  .color-dot--theme {
    border-color: color-mix(in srgb, var(--text-color) 28%, transparent);
    background: linear-gradient(135deg, #f8fafc 0 45%, #94a3b8 45% 55%, #1f2937 55% 100%);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.38),
      0 0 0 1px color-mix(in srgb, var(--background-color) 80%, transparent);
  }

  .color-dot--custom {
    background: conic-gradient(#ef4444, #f59e0b, #00a884, #2563eb, #615ced, #ec4899, #ef4444);
  }

  .color-dot--custom.has-custom-color {
    background: none;
  }

  .default-color-text,
  .custom-color-text {
    font-size: var(--ui-font-11, 11px);
  }

  .icon-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-16, 16px) 0;
  }

  :deep(.icon-option) {
    width: 100%;
    height: var(--ui-layout-76, 76px);
    padding: var(--ui-space-8, 8px) var(--ui-space-4, 4px);
    flex-direction: column;
    gap: var(--ui-space-7, 7px);
    line-height: 1.1;
    overflow: hidden;
    color: var(--text-color);
  }

  :deep(.icon-option span) {
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-10, 10px);
    color: var(--desc-color);
  }

  :deep(.icon-option.selected) {
    outline: 2px solid var(--resource-tag-color);
  }

  .empty-state {
    min-height: var(--ui-layout-240, 240px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
    text-align: center;
    color: var(--desc-color);
  }

  .empty-state strong {
    color: var(--text-color);
  }

  .picker-footer {
    min-height: var(--ui-layout-32, 32px);
  }

  .picker-footer a {
    color: var(--resource-tag-color);
    font-size: var(--ui-font-12, 12px);
  }

  @media (max-width: 720px) {
    .picker-controls {
      grid-template-columns: 32px repeat(2, minmax(0, 1fr));
      grid-template-areas:
        'preview smart upload'
        'input input input';
    }

    :deep(.picker-smart),
    :deep(.picker-upload) {
      width: 100%;
    }

    .icon-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .search-row {
      align-items: stretch;
    }

    .color-picker-row {
      align-items: flex-start;
      flex-direction: column;
      gap: 7px;
    }
  }
</style>

<style lang="less">
  /* BPopover 会 Teleport 到 body，取色浮层样式必须使用非 scoped 选择器。 */
  .tag-icon-color-popover {
    width: var(--ui-layout-224, 224px);
    padding: var(--ui-space-12, 12px);
    box-sizing: border-box;
    border: 1px solid color-mix(in srgb, var(--card-border-color) 64%, transparent);
  }

  .tag-icon-color-picker {
    font-size: var(--ui-font-16, 16px);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
  }

  .tag-icon-color-plane {
    position: relative;
    width: 100%;
    height: var(--ui-layout-132, 132px);
    overflow: hidden;
    border-radius: 9px;
    cursor: crosshair;
    touch-action: none;
    outline: none;
    background:
      linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, hsl(var(--picker-hue) 100% 50%));
  }

  .tag-icon-color-plane:focus-visible {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-color) 24%, transparent);
  }

  .tag-icon-color-handle {
    position: absolute;
    width: var(--ui-layout-14, 14px);
    height: var(--ui-layout-14, 14px);
    border: 2px solid #ffffff;
    border-radius: 50%;
    box-sizing: border-box;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
    pointer-events: none;
    transform: translate(-50%, -50%);
  }

  .tag-icon-hue-slider {
    width: 100%;
    height: var(--ui-layout-12, 12px);
    margin: 0;
    border: 0;
    border-radius: 999px;
    appearance: none;
    cursor: pointer;
    background: linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000);
  }

  .tag-icon-hue-slider::-webkit-slider-thumb {
    width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
    border: 2px solid #ffffff;
    border-radius: 50%;
    appearance: none;
    background: transparent;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
  }

  .tag-icon-hue-slider::-moz-range-thumb {
    width: var(--ui-layout-13, 13px);
    height: var(--ui-layout-13, 13px);
    border: 2px solid #ffffff;
    border-radius: 50%;
    background: transparent;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
  }

  .tag-icon-color-value {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .tag-icon-color-preview {
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    flex: 0 0 auto;
    border: 1px solid color-mix(in srgb, var(--text-color) 18%, transparent);
    border-radius: 8px;
  }

  .tag-icon-color-hex {
    min-width: 0;
    flex: 1;
  }
</style>
