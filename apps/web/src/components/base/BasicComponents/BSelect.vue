<template>
  <div
    class="b-select"
    ref="containerRef"
    :data-b-select-id="selectId"
    :data-variant="variant"
    :class="{
      'is-highlighted': variant === 'compact' && highlighted,
      'is-multiple': isMultiple,
      'is-open': isOpen,
      'is-disabled': disabled,
      'is-input-invalid': editable && !inlineInputValid,
      'is-tag-tone': chipTone === 'tag',
    }"
  >
    <div
      class="select-trigger"
      :role="usesInlineInput ? undefined : 'combobox'"
      :tabindex="usesInlineInput || disabled ? -1 : 0"
      :aria-expanded="usesInlineInput ? undefined : isOpen"
      :aria-disabled="disabled || undefined"
      :aria-busy="loading || undefined"
      :aria-controls="usesInlineInput ? undefined : listboxId"
      :aria-haspopup="usesInlineInput ? undefined : 'listbox'"
      :aria-activedescendant="usesInlineInput ? undefined : activeOptionDomId"
      :aria-label="usesInlineInput ? undefined : ariaLabel || rowLabel || undefined"
      :aria-labelledby="usesInlineInput ? undefined : ariaLabelledby || undefined"
      @click="toggleOpen"
      @keydown="handleTriggerKeydown"
      @mouseenter="isHovering = true"
      @mouseleave="isHovering = false"
      ref="triggerRef"
    >
      <span v-if="$slots.prefix || leadingIcon" class="select-prefix" aria-hidden="true">
        <slot name="prefix"><SvgIcon v-if="leadingIcon" :src="leadingIcon" :size="16" /></slot>
      </span>
      <span v-if="variant === 'row' && rowLabel" class="select-row-label">{{ rowLabel }}</span>
      <!-- 单选：显示文字 -->
      <template v-if="!isMultiple">
        <input
          v-if="usesInlineInput"
          v-model="searchText"
          class="select-search-inline"
          :class="{
            'has-selected-value': Boolean(displayText),
            'is-select-on-focus': selectOnFocus,
          }"
          :placeholder="displayText || placeholderText"
          :inputmode="inputmode"
          :maxlength="maxlength || undefined"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="isOpen"
          :aria-busy="loading || undefined"
          :aria-controls="listboxId"
          :aria-activedescendant="activeOptionDomId"
          :aria-label="ariaLabel || rowLabel || undefined"
          :aria-labelledby="ariaLabelledby || undefined"
          :aria-invalid="editable && !inlineInputValid ? 'true' : undefined"
          :disabled="disabled"
          @click.stop="handleInlineClick"
          @input="handleSearchInput"
          @focus="handleInlineFocus"
          @blur="handleInlineBlur"
          @keydown.stop="handleTriggerKeydown"
        />
        <span
          v-else
          class="select-text"
          :class="{ 'is-placeholder': !displayText, 'truncate-start': truncateStart }"
          :title="truncateStart ? displayText : undefined"
        >
          <slot name="selected-label" :value="value">
            <bdi v-if="truncateStart">{{ displayText || placeholderText }}</bdi>
            <template v-else>{{ displayText || placeholderText }}</template>
          </slot>
        </span>
      </template>

      <!-- 多选：显示标签 -->
      <template v-else>
        <span v-for="tag in visibleTags" :key="tag.value" class="select-tag" :title="tag.label">
          <span class="select-tag-label">{{ tag.label }}</span>
          <span class="select-tag-remove" @click.stop="removeTag(tag.value)">&times;</span>
        </span>
        <span v-if="overflowCount > 0" class="select-tag is-overflow">+{{ overflowCount }}</span>
        <span v-if="selectedTags.length === 0" class="select-text is-placeholder">{{ placeholderText }}</span>
      </template>

      <!-- 后缀 -->
      <span class="select-suffix">
        <span v-if="loading" class="select-loading" aria-hidden="true"></span>
        <span v-else-if="showClear" class="select-clear" @click.stop="handleClear">&times;</span>
        <span v-else class="select-arrow" aria-hidden="true">
          <slot name="arrow"><SvgIcon :src="icon.noteTree.chevron" :size="16" /></slot>
        </span>
      </span>
    </div>

    <Teleport to="body">
      <div
        ref="dropdownRef"
        class="select-dropdown"
        :data-variant="panelVariant"
        :id="searchInDropdown ? undefined : listboxId"
        :role="searchInDropdown ? undefined : 'listbox'"
        :aria-multiselectable="(!searchInDropdown && isMultiple) || undefined"
        :aria-busy="(!searchInDropdown && loading) || undefined"
        :data-b-select-id="selectId"
        :class="[
          dropdownClassName,
          {
            'has-footer': $slots['dropdown-footer'],
            'is-tag-tone': chipTone === 'tag',
            'has-dropdown-search': constrainedPanel,
          },
        ]"
        v-show="isOpen"
        :style="[dropdownStyle, { zIndex: dropdownZIndex }]"
        @click.stop
        @keydown="handleDropdownKeydown"
      >
        <div v-if="showSearch && (isMultiple || searchInDropdown)" class="select-search-bar">
          <SvgIcon v-if="panelVariant" class="select-search-icon" :src="icon.navigation.phone_search" :size="16" aria-hidden="true" />
          <input
            ref="dropdownSearchRef"
            v-model="searchText"
            class="select-search-input"
            :placeholder="searchPlaceholder || t('common.searchPlaceholder')"
            role="combobox"
            aria-autocomplete="list"
            :aria-expanded="isOpen"
            :aria-busy="loading || undefined"
            :aria-controls="listboxId"
            :aria-activedescendant="activeOptionDomId"
            :aria-label="ariaLabel || rowLabel || undefined"
            :aria-labelledby="ariaLabelledby || undefined"
            @click.stop
            @input="handleSearchInput"
            @keydown.stop="handleTriggerKeydown"
          />
        </div>
        <div
          ref="optionsRef"
          class="select-options"
          :id="searchInDropdown ? listboxId : undefined"
          :role="searchInDropdown ? 'listbox' : 'presentation'"
          :aria-label="searchInDropdown ? ariaLabel || rowLabel || undefined : undefined"
          :aria-labelledby="searchInDropdown ? ariaLabelledby || undefined : undefined"
          :aria-multiselectable="(searchInDropdown && isMultiple) || undefined"
          :aria-busy="(searchInDropdown && loading) || undefined"
        >
          <div
            v-for="(item, optionIndex) in filteredOptions"
            :key="item.value"
            :id="optionDomId(optionIndex)"
            class="select-option"
            :class="{
              'is-selected': isSelected(item.value),
              'is-disabled': item.disabled,
              'is-active': activeOptionIndex === optionIndex,
            }"
            role="option"
            :aria-selected="isSelected(item.value)"
            :aria-disabled="Boolean(item.disabled)"
            @mousedown.left="keepMultipleFocus"
            @click="selectOption(item)"
          >
            <span v-if="isMultiple" class="select-option-check" aria-hidden="true">
              <span v-if="isSelected(item.value)" class="check-icon">&#10003;</span>
            </span>
            <slot v-if="panelVariant" name="option-prefix" :option="item" />
            <span class="select-option-label">{{ item.label }}</span>
            <SvgIcon
              v-if="panelVariant && !isMultiple && isSelected(item.value)"
              class="select-tick"
              :src="icon.organize.check"
              :size="17"
              aria-hidden="true"
            />
          </div>
          <div v-if="filteredOptions.length === 0" class="select-no-data">{{ t('common.noMatch') }}</div>
        </div>
        <div v-if="$slots['dropdown-footer']" class="select-dropdown-footer">
          <slot name="dropdown-footer" :close="closeDropdownSearch" />
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
  import { useUiDensity } from '@/composables/useUiDensity';
  import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
  import type { BaseOptions } from '@/config/bookmarkCfg.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  import { useI18n } from 'vue-i18n';

  const props = withDefaults(
    defineProps<{
      options: BaseOptions[];
      /** 不指定样式时保留已接入的时间输入、分页等专用外观。 */
      variant?: 'default' | 'row' | 'compact';
      /** 编辑器、分页等保留专用触发器，仅复用标准下拉面板。 */
      standardPanel?: boolean;
      rowLabel?: string;
      leadingIcon?: string;
      highlighted?: boolean;
      truncateStart?: boolean;
      placeholder?: string;
      allowClear?: boolean;
      mode?: 'single' | 'multiple';
      showSearch?: boolean;
      searchInDropdown?: boolean;
      searchPlaceholder?: string;
      filterOption?: (value: string, option: BaseOptions) => boolean;
      maxTagCount?: number;
      chipTone?: 'default' | 'tag';
      ariaLabel?: string;
      ariaLabelledby?: string;
      disabled?: boolean;
      loading?: boolean;
      editable?: boolean;
      inputmode?: 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
      maxlength?: number;
      dropdownClassName?: string;
      /** Fit compact selectors to their options while retaining the trigger minimum width. */
      dropdownWidth?: 'content';
      /** 下拉面板的高度上限（标准密度像素）。选项固定且需要一眼看全时调高，仍受可视区限制。 */
      dropdownMaxHeight?: number;
      selectOnFocus?: boolean;
    }>(),
    {
      options: () => [],
      placeholder: '',
      allowClear: false,
      mode: 'single',
      showSearch: false,
      maxTagCount: 0,
      chipTone: 'default',
      ariaLabel: '',
      ariaLabelledby: '',
      disabled: false,
      loading: false,
      editable: false,
      inputmode: 'text',
      maxlength: 0,
      dropdownClassName: '',
      dropdownMaxHeight: 280,
      selectOnFocus: false,
    },
  );

  const emit = defineEmits<{
    change: [value: any];
    search: [value: string];
    openChange: [open: boolean];
    validityChange: [valid: boolean];
  }>();

  const modelValue = defineModel('value');

  const { t } = useI18n();
  const placeholderText = computed(() => props.placeholder || t('common.pleaseSelect'));

  const isMultiple = computed(() => props.mode === 'multiple');
  const panelVariant = computed(() => props.variant ?? (props.standardPanel ? 'default' : undefined));
  const constrainedPanel = computed(() => props.searchInDropdown || Boolean(panelVariant.value));
  const usesInlineInput = computed(
    () => !isMultiple.value && (props.editable || (props.showSearch && !props.searchInDropdown)),
  );
  const isOpen = ref(false);
  const isHovering = ref(false);
  const searchText = ref('');
  const containerRef = ref<HTMLElement>();
  const dropdownZIndex = ref(500);

  function updateDropdownLayer() {
    // Teleport 脱离所属浮层：页面菜单使用 500，浮层内菜单使用其上方一档。
    let layer = 500;
    let parent = containerRef.value?.parentElement;
    while (parent) {
      const style = window.getComputedStyle(parent);
      const zIndex = Number.parseInt(style.zIndex, 10);
      if (Number.isFinite(zIndex) && zIndex >= 500) {
        layer = Math.max(layer, (Math.floor(zIndex / 100) + 1) * 100);
      }
      parent = parent.parentElement;
    }
    dropdownZIndex.value = layer;
  }
  const triggerRef = ref<HTMLElement>();
  const dropdownSearchRef = ref<HTMLInputElement>();
  const optionsRef = ref<HTMLElement>();
  const dropdownStyle = ref<{ top: string; left: string; width: string; maxHeight?: string }>({
    top: '0px',
    left: '0px',
    width: '0px',
  });
  const dropdownRef = ref<HTMLElement>();
  const selectId = `b-select-${Math.random().toString(36).slice(2, 10)}`;
  const listboxId = `${selectId}-listbox`;
  const activeOptionIndex = ref(-1);
  const inlineInputValid = ref(true);
  const selectingCurrentValue = ref(false);
  let placementAbove = false;

  // 当前选中值（标准化为数组）
  const currentValues = computed<any[]>(() => {
    const v = modelValue.value;
    if (isMultiple.value) {
      return Array.isArray(v) ? v : [];
    }
    return v != null && v !== '' ? [v] : [];
  });

  // 选中项标签
  const selectedTags = computed(() => {
    return props.options.filter((opt) => currentValues.value.includes(opt.value));
  });

  // 可见标签（受 maxTagCount 限制）
  const visibleTags = computed(() => {
    if (props.maxTagCount > 0 && selectedTags.value.length > props.maxTagCount) {
      return selectedTags.value.slice(0, props.maxTagCount);
    }
    return selectedTags.value;
  });

  // 溢出数量
  const overflowCount = computed(() => {
    if (props.maxTagCount > 0 && selectedTags.value.length > props.maxTagCount) {
      return selectedTags.value.length - props.maxTagCount;
    }
    return 0;
  });

  // 是否可清除
  const showClear = computed(() => {
    if (!props.allowClear) return false;
    if (isMultiple.value) return currentValues.value.length > 0;
    return (modelValue.value != null && modelValue.value !== '') || (props.showSearch && Boolean(searchText.value));
  });

  // 单选显示文本
  const displayText = computed(() => {
    if (isMultiple.value) return '';
    const v = modelValue.value;
    if (v == null || (v === '' && !props.variant)) return '';
    const matched = props.options.find((opt) => opt.value === v);
    return matched ? matched.label : String(v);
  });

  // 过滤后的选项
  const filteredOptions = computed(() => {
    if (selectingCurrentValue.value) return props.options;
    if (!searchText.value) return props.options;
    const kw = searchText.value;
    if (props.filterOption) {
      return props.options.filter((opt) => props.filterOption!(kw, opt));
    }
    // 默认：不区分大小写搜索 label 和 value
    const upper = kw.toUpperCase();
    return props.options.filter(
      (opt) => String(opt.label).toUpperCase().includes(upper) || String(opt.value).toUpperCase().includes(upper),
    );
  });

  const activeOptionDomId = computed(() =>
    isOpen.value && activeOptionIndex.value >= 0 ? optionDomId(activeOptionIndex.value) : undefined,
  );

  function optionDomId(index: number) {
    return `${selectId}-option-${index}`;
  }

  function firstEnabledIndex() {
    return filteredOptions.value.findIndex((item) => !item.disabled);
  }

  function lastEnabledIndex() {
    for (let index = filteredOptions.value.length - 1; index >= 0; index -= 1) {
      if (!filteredOptions.value[index]?.disabled) return index;
    }
    return -1;
  }

  function moveActiveOption(direction: 1 | -1) {
    const options = filteredOptions.value;
    if (!options.length) {
      activeOptionIndex.value = -1;
      return;
    }
    let index = activeOptionIndex.value;
    for (let attempts = 0; attempts < options.length; attempts += 1) {
      index = (index + direction + options.length) % options.length;
      if (!options[index]?.disabled) {
        activeOptionIndex.value = index;
        return;
      }
    }
    activeOptionIndex.value = -1;
  }

  function openForKeyboard(direction: 1 | -1) {
    if (!isOpen.value) {
      isOpen.value = true;
      const selectedIndex = filteredOptions.value.findIndex((item) => isSelected(item.value) && !item.disabled);
      activeOptionIndex.value =
        selectedIndex >= 0 ? selectedIndex : direction === 1 ? firstEnabledIndex() : lastEnabledIndex();
      if (props.searchInDropdown) void nextTick(() => dropdownSearchRef.value?.focus());
      return;
    }
    moveActiveOption(direction);
  }

  function handleTriggerKeydown(event: KeyboardEvent) {
    if (props.disabled) return;
    // 中文等输入法在候选词组成阶段会用 Enter / 方向键确认或切换候选。
    // 此时不能把按键当作下拉导航，否则会误选当前高亮项。
    if (event.isComposing || event.key === 'Process' || event.keyCode === 229) return;

    const typingInSearch = event.target instanceof HTMLInputElement;
    if (event.key === 'Tab' && isOpen.value && props.searchInDropdown && dropdownSearchRef.value) {
      if (typingInSearch && event.shiftKey) {
        event.preventDefault();
        closeDropdownSearch();
      } else if (!typingInSearch && !event.shiftKey) {
        event.preventDefault();
        dropdownSearchRef.value?.focus();
      }
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openForKeyboard(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (event.key === 'Home' && isOpen.value && !typingInSearch) {
      event.preventDefault();
      activeOptionIndex.value = firstEnabledIndex();
      return;
    }
    if (event.key === 'End' && isOpen.value && !typingInSearch) {
      event.preventDefault();
      activeOptionIndex.value = lastEnabledIndex();
      return;
    }
    if (event.key === 'Escape' && isOpen.value) {
      event.preventDefault();
      // 收起下拉时阻止冒泡:否则 Esc 会继续冒泡到外层(如 BDrawer)把整个抽屉一起关掉。
      event.stopPropagation();
      if (props.editable) {
        searchText.value = '';
        selectingCurrentValue.value = false;
        setInlineInputValid(true);
      }
      if (props.searchInDropdown || isMultiple.value) closeDropdownSearch();
      else isOpen.value = false;
      return;
    }
    if (event.key === 'Enter' && props.editable && typingInSearch && searchText.value.trim()) {
      event.preventDefault();
      const match = findEditableMatch(searchText.value, true);
      if (match) {
        selectOption(match);
      } else {
        setInlineInputValid(false);
      }
      return;
    }
    if (event.key === 'Enter' || (event.key === ' ' && !typingInSearch)) {
      event.preventDefault();
      if (!isOpen.value) {
        openForKeyboard(1);
        return;
      }
      const item = filteredOptions.value[activeOptionIndex.value];
      if (item && !item.disabled) selectOption(item);
    }
  }

  function isSelected(value: any): boolean {
    // “全部优先级”“不关联项目”等明确提供的空字符串选项也要显示选中标记。
    if (props.variant && !isMultiple.value && value === '') return modelValue.value === '';
    return currentValues.value.includes(value);
  }

  // 多选面板会保持打开。点击传送到 body 的选项时，保留触发器或搜索框的焦点，
  // 让下一次 Escape 先由当前下拉处理，同时避免主动聚焦输入框唤起软键盘。
  function keepMultipleFocus(event: MouseEvent) {
    if (isMultiple.value) event.preventDefault();
  }

  function selectOption(item: BaseOptions) {
    if (props.disabled || item.disabled) return;
    if (isMultiple.value) {
      if (!isOwnedEventTarget(document.activeElement)) triggerRef.value?.focus({ preventScroll: true });
      const arr = [...currentValues.value];
      const idx = arr.indexOf(item.value);
      if (idx > -1) {
        arr.splice(idx, 1);
      } else {
        arr.push(item.value);
      }
      modelValue.value = arr;
      emit('change', arr);
      searchText.value = '';
    } else {
      modelValue.value = item.value;
      emit('change', item.value);
      searchText.value = '';
      selectingCurrentValue.value = false;
      setInlineInputValid(true);
      isOpen.value = false;
      activeOptionIndex.value = -1;
      if (props.searchInDropdown) closeDropdownSearch();
    }
  }

  function closeDropdownSearch() {
    isOpen.value = false;
    searchText.value = '';
    activeOptionIndex.value = -1;
    triggerRef.value?.focus({ preventScroll: true });
  }

  function handleDropdownKeydown(event: KeyboardEvent) {
    if (!props.searchInDropdown || event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    closeDropdownSearch();
  }

  function removeTag(value: any) {
    if (props.disabled || !isMultiple.value) return;
    const arr = currentValues.value.filter((v: any) => v !== value);
    modelValue.value = arr;
    emit('change', arr);
  }

  function handleClear() {
    if (props.disabled) return;
    if (isMultiple.value) {
      modelValue.value = [];
      emit('change', []);
    } else {
      modelValue.value = '';
      emit('change', '');
    }
    searchText.value = '';
    setInlineInputValid(true);
    if (props.showSearch) emit('search', '');
    isOpen.value = false;
  }

  function toggleOpen() {
    if (props.disabled) return;
    if (usesInlineInput.value && props.selectOnFocus) {
      const input = triggerRef.value?.querySelector<HTMLInputElement>('.select-search-inline');
      if (input) {
        keepOpen();
        input.focus();
        selectInlineValue(input);
      }
      return;
    }
    isOpen.value = !isOpen.value;
    // 打开时的定位统一交给 watch(isOpen),覆盖 toggleOpen / 内联搜索框 @focus @input / keepOpen 所有打开路径
    if (isOpen.value) {
      searchText.value = '';
      setInlineInputValid(true);
      activeOptionIndex.value = -1;
    } else {
      activeOptionIndex.value = -1;
    }
  }

  function keepOpen() {
    if (props.disabled) return;
    if (!isOpen.value) isOpen.value = true;
  }

  function selectInlineValue(input: HTMLInputElement | null) {
    if (!props.selectOnFocus) return;
    if (!input) return;
    if (!searchText.value && displayText.value) {
      searchText.value = displayText.value;
      selectingCurrentValue.value = true;
    }
    requestAnimationFrame(() => input.select());
  }

  function handleInlineFocus(event: FocusEvent) {
    keepOpen();
    selectInlineValue(event.currentTarget as HTMLInputElement);
  }

  function handleInlineClick(event: MouseEvent) {
    if (props.selectOnFocus) keepOpen();
    selectInlineValue(event.currentTarget as HTMLInputElement);
  }

  function handleSearchInput() {
    selectingCurrentValue.value = false;
    keepOpen();
    if (props.editable) {
      const raw = searchText.value.trim();
      const exactMatch = raw ? findEditableMatch(raw, false) : undefined;
      const pendingMatch = raw && !exactMatch ? findEditableMatch(raw, true) : undefined;
      if (exactMatch) {
        if (modelValue.value !== exactMatch.value) {
          modelValue.value = exactMatch.value;
          emit('change', exactMatch.value);
        }
        // 直接输入完整有效值后无需继续展示只剩一项的浮层，避免时间选择器内遮挡日历。
        isOpen.value = false;
        activeOptionIndex.value = -1;
      }
      // 空文本仍表示“展示当前选中值”；可补零的单数字也是有效编辑中状态，失焦时再正式提交。
      setInlineInputValid(!raw || Boolean(exactMatch || pendingMatch));
    }
    emit('search', searchText.value);
  }

  function handleInlineBlur() {
    if (!props.editable) return;
    selectingCurrentValue.value = false;
    const raw = searchText.value.trim();
    if (!raw) {
      setInlineInputValid(true);
      return;
    }
    const match = findEditableMatch(raw, true);
    if (!match) {
      setInlineInputValid(false);
      return;
    }
    if (modelValue.value !== match.value) {
      modelValue.value = match.value;
      emit('change', match.value);
    }
    searchText.value = '';
    setInlineInputValid(true);
  }

  function findEditableMatch(raw: string, allowNumericAlias: boolean) {
    const normalized = raw.trim().toLocaleLowerCase();
    const exactMatches = props.options.filter(
      (option) =>
        !option.disabled &&
        (String(option.value).trim().toLocaleLowerCase() === normalized ||
          String(option.label).trim().toLocaleLowerCase() === normalized),
    );
    if (exactMatches.length === 1) return exactMatches[0];
    if (!allowNumericAlias || !/^\d+$/.test(normalized)) return undefined;
    const numericValue = Number(normalized);
    const numericMatches = props.options.filter((option) => {
      if (option.disabled) return false;
      const value = String(option.value).trim();
      return /^\d+$/.test(value) && Number(value) === numericValue;
    });
    return numericMatches.length === 1 ? numericMatches[0] : undefined;
  }

  function setInlineInputValid(valid: boolean) {
    if (inlineInputValid.value === valid) return;
    inlineInputValid.value = valid;
    emit('validityChange', valid);
  }

  function updateDropdownPosition() {
    if (!triggerRef.value) return;

    const rect = triggerRef.value.getBoundingClientRect();
    const rTop = rect.top;
    const rBottom = rect.bottom;
    const rLeft = rect.left;
    const triggerWidth = rect.width;
    const viewportWidth = document.documentElement.clientWidth;
    const viewportGutter = 8;
    const availableWidth = Math.max(viewportWidth - viewportGutter * 2, 0);
    let preferredMinWidth = viewportWidth <= 720 && !panelVariant.value ? triggerWidth : dimension(180, 'layout');
    if (props.dropdownWidth === 'content' && dropdownRef.value) {
      const panel = dropdownRef.value;
      const previousWidth = panel.style.width;
      panel.style.width = 'max-content';
      preferredMinWidth = panel.getBoundingClientRect().width;
      panel.style.width = previousWidth;
    }
    const alignEnd = props.variant === 'row' && viewportWidth > 720;
    const anchorWidth = alignEnd ? Math.min(triggerWidth, dimension(320, 'layout')) : triggerWidth;
    const dropdownWidth = Math.min(Math.max(anchorWidth, preferredMinWidth), availableWidth);
    const dropdownLeft = Math.min(
      Math.max(alignEnd ? rect.right - dropdownWidth : rLeft, viewportGutter),
      Math.max(viewportGutter, viewportWidth - viewportGutter - dropdownWidth),
    );

    if (constrainedPanel.value && dropdownRef.value && optionsRef.value) {
      const panel = dropdownRef.value;
      const options = optionsRef.value;
      // 先按最终宽度排版，长路径换行后的高度决定面板向上还是向下展开。
      if (panelVariant.value) panel.style.width = `${dropdownWidth}px`;
      const visualViewport = window.visualViewport;
      const viewportTop = visualViewport?.offsetTop ?? 0;
      const viewportBottom = viewportTop + (visualViewport?.height ?? window.innerHeight);
      const gap = 4;
      const above = Math.max(0, Math.min(rTop, viewportBottom) - viewportTop - gap);
      const below = Math.max(0, viewportBottom - Math.max(rBottom, viewportTop) - gap);
      const heightLimit = dimension(props.dropdownMaxHeight, 'layout');
      const preferredHeight = Math.min(
        heightLimit,
        panel.offsetHeight - options.offsetHeight + options.scrollHeight,
      );
      const placeAbove = below < preferredHeight && above > below;
      const maxHeight = Math.min(placeAbove ? above : below, heightLimit);
      const top = placeAbove
        ? Math.min(rTop, viewportBottom) - Math.min(preferredHeight, maxHeight) - gap
        : Math.max(rBottom, viewportTop) + gap;
      dropdownStyle.value = {
        top: `${top}px`,
        left: `${dropdownLeft}px`,
        width: `${dropdownWidth}px`,
        maxHeight: `${maxHeight}px`,
      };
      return;
    }

    if (placementAbove) {
      // 已翻到上面，保持上方，重新计算高度
      requestAnimationFrame(() => {
        if (!dropdownRef.value) return;
        const dh = dropdownRef.value.offsetHeight;
        dropdownStyle.value = {
          top: `${rTop - dh - 4}px`,
          left: `${dropdownLeft}px`,
          width: `${dropdownWidth}px`,
        };
      });
      return;
    }

    // 先放下面
    dropdownStyle.value = {
      top: `${rBottom + 4}px`,
      left: `${dropdownLeft}px`,
      width: `${dropdownWidth}px`,
    };

    // 等渲染完成后测量实际高度，空间不够就翻到上面
    requestAnimationFrame(() => {
      if (!dropdownRef.value) return;
      const dh = dropdownRef.value.offsetHeight;
      const spaceBelow = document.documentElement.clientHeight - rBottom - 4;
      if (spaceBelow < dh && rTop - 4 > dh) {
        placementAbove = true;
        dropdownStyle.value = {
          top: `${rTop - dh - 4}px`,
          left: `${dropdownLeft}px`,
          width: `${dropdownWidth}px`,
        };
      } else {
        placementAbove = false;
      }
    });
  }

  function isOwnedEventTarget(target: EventTarget | null) {
    if (!(target instanceof Element)) return false;
    const dropdown = target.closest<HTMLElement>('.select-dropdown[data-b-select-id]');
    return Boolean(containerRef.value?.contains(target) || dropdown?.dataset.bSelectId === selectId);
  }

  // 外层 BPopover 会阻止 click 冒泡，必须在捕获阶段识别兄弟选择器并关闭当前浮层。
  function handleClickOutside(e: MouseEvent) {
    if (isOwnedEventTarget(e.target)) return;
    isOpen.value = false;
  }

  // 键盘 Tab 在相邻可输入选择器间移动时也保持同一时间只展开一个浮层。
  function handleFocusOutside(e: FocusEvent) {
    if (isOwnedEventTarget(e.target)) return;
    isOpen.value = false;
  }

  onMounted(() => {
    document.addEventListener('click', handleClickOutside, true);
    document.addEventListener('focusin', handleFocusOutside, true);
    if (isMultiple.value) {
      searchText.value = '';
    }
  });

  onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
    document.removeEventListener('focusin', handleFocusOutside, true);
    stopTrackingDropdownPosition();
  });

  function stopTrackingDropdownPosition() {
    window.removeEventListener('scroll', updateDropdownPosition, true);
    window.removeEventListener('resize', updateDropdownPosition);
    window.visualViewport?.removeEventListener('resize', updateDropdownPosition);
    window.visualViewport?.removeEventListener('scroll', updateDropdownPosition);
    document.removeEventListener('transitionend', handleAnchorTransitionEnd, true);
  }

  function handleAnchorTransitionEnd(event: TransitionEvent) {
    if (
      event.propertyName === 'transform' &&
      event.target instanceof Element &&
      event.target.contains(triggerRef.value || null)
    ) {
      updateDropdownPosition();
    }
  }

  // 窗口滚动/缩放时更新位置
  watch(isOpen, (val) => {
    emit('openChange', val);
    if (val) {
      // 无论从哪条路径打开(点击 / 单选可搜索时内联 input 的 focus·input / keepOpen),都在此统一算定位。
      // 修复:「单选+可搜索」的内联 input 带 @click.stop 绕过了 toggleOpen,导致面板从未计算位置、停在左上角(0,0)。
      updateDropdownLayer();
      placementAbove = false;
      nextTick(() => updateDropdownPosition());
      window.addEventListener('scroll', updateDropdownPosition, true);
      window.addEventListener('resize', updateDropdownPosition);
      if (constrainedPanel.value) {
        window.visualViewport?.addEventListener('resize', updateDropdownPosition);
        window.visualViewport?.addEventListener('scroll', updateDropdownPosition);
        document.addEventListener('transitionend', handleAnchorTransitionEnd, true);
      }
    } else {
      stopTrackingDropdownPosition();
      if (props.searchInDropdown) searchText.value = '';
    }
  });

  const { density, dimension } = useUiDensity();
  watch(density, () => {
    if (isOpen.value) nextTick(updateDropdownPosition);
  });
  watch(
    activeOptionDomId,
    (id) => {
      if (constrainedPanel.value && id) document.getElementById(id)?.scrollIntoView?.({ block: 'nearest' });
    },
    { flush: 'post' },
  );

  watch(filteredOptions, (options) => {
    if (!isOpen.value) return;
    if (constrainedPanel.value) {
      if (props.searchInDropdown && searchText.value) activeOptionIndex.value = firstEnabledIndex();
      void nextTick(updateDropdownPosition);
    }
    if (
      activeOptionIndex.value >= 0 &&
      (!options[activeOptionIndex.value] || options[activeOptionIndex.value]?.disabled)
    ) {
      activeOptionIndex.value = firstEnabledIndex();
    }
  });
</script>

<style lang="less" scoped>
  @import (reference) './dropdownSurface.less';

  .b-select {
    position: relative;
    display: inline-block;
    vertical-align: middle;

    &.is-multiple {
      .select-trigger {
        height: auto;
        min-height: var(--ui-control-32, 32px);
        flex-wrap: wrap;
        gap: var(--ui-space-4, 4px);
        padding: var(--ui-space-2, 2px) var(--ui-space-30, 30px) var(--ui-space-2, 2px) var(--ui-space-4, 4px);
      }
    }

    &.is-open {
      .select-trigger {
        border-color: var(--primary-color);
      }
      .select-arrow {
        transform: rotate(180deg);
      }
    }

    &.is-disabled {
      opacity: 1;

      .select-trigger {
        cursor: not-allowed;
        background: var(--bl-input-disabled-bg-color);
        border-color: var(--bl-input-border-color);
        color: var(--desc-color);
      }

      .select-text,
      .select-search-inline,
      .select-search-inline::placeholder,
      .select-tag {
        color: var(--desc-color);
      }
    }

    &.is-input-invalid {
      .select-trigger {
        border-color: var(--error-color);
        box-shadow: 0 0 0 1px var(--error-color);
      }
    }
  }

  .b-select.is-multiple.is-tag-tone .select-trigger {
    min-height: var(--ui-control-40, 40px);
    padding: var(--ui-space-6, 6px) var(--ui-space-32, 32px) var(--ui-space-6, 6px) var(--ui-space-11, 11px);
    border-radius: 8px;
    font-weight: 400;
  }

  .select-trigger {
    display: flex;
    align-items: center;
    height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-30, 30px) 0 var(--ui-space-11, 11px);
    border: 1px solid var(--bl-input-border-color);
    border-radius: 6px;
    cursor: pointer;
    background: var(--bl-input-bg-color);
    transition:
      border-color 0.2s,
      box-shadow 0.2s;
    box-sizing: border-box;
    user-select: none;
    position: relative;

    &:hover {
      border-color: var(--bl-input-hover-border-color);
    }

    &:focus-visible {
      border-color: var(--primary-color);
      outline: 2px solid color-mix(in srgb, var(--primary-color) 24%, transparent);
      outline-offset: 1px;
    }
  }

  .select-search-inline {
    flex: 1;
    min-width: var(--ui-layout-30, 30px);
    border: none;
    outline: none;
    background: transparent;
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    padding: 0;
    margin: 0;

    &::placeholder {
      color: var(--desc-color, #999);
    }

    &.has-selected-value::placeholder {
      color: var(--text-color);
      opacity: 1;
    }

    &.is-select-on-focus::selection {
      color: #fff;
      background: var(--primary-color);
    }
  }

  .select-text {
    flex: 1;
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    &.is-placeholder {
      color: var(--desc-color, #999);
    }
  }

  .select-prefix {
    display: inline-flex;
    flex: none;
    align-items: center;
    margin-inline-end: var(--ui-space-6, 6px);
    color: var(--desc-color);
  }

  .select-tag {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    height: var(--ui-layout-24, 24px);
    padding: 0 var(--ui-space-6, 6px);
    border-radius: 4px;
    font-size: var(--ui-font-12, 12px);
    color: var(--text-color);
    background: color-mix(in srgb, var(--primary-color) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--primary-color) 20%, transparent);
    max-width: var(--ui-layout-160, 160px);
    cursor: default;

    &.is-overflow {
      background: transparent;
      border-color: transparent;
      color: var(--desc-color, #999);
      font-weight: 500;
    }
  }

  &.is-tag-tone .select-tag:not(.is-overflow) {
    border-color: var(--chip-tag-border);
    color: var(--chip-tag-fg);
    background: var(--chip-tag-bg);
  }

  &.is-tag-tone .select-tag.is-overflow {
    border-color: var(--chip-neutral-border);
    color: var(--chip-neutral-fg);
    background: var(--chip-neutral-bg);
  }

  &.is-tag-tone .select-tag-remove {
    color: var(--chip-tag-fg);

    &:hover {
      color: var(--chip-tag-hover-fg);
    }
  }

  .select-tag-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .select-tag-remove {
    font-size: var(--ui-font-14, 14px);
    line-height: 1;
    cursor: pointer;
    color: var(--desc-color);
    display: flex;
    align-items: center;
    flex-shrink: 0;

    &:hover {
      color: var(--text-color);
    }
  }

  .select-suffix {
    position: absolute;
    right: var(--ui-space-10, 10px);
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    flex-shrink: 0;
    width: var(--ui-layout-16, 16px);
    justify-content: center;
  }

  .select-clear {
    font-size: var(--ui-font-16, 16px);
    color: var(--desc-color, #999);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 1;

    &:hover {
      color: var(--text-color);
    }
  }

  .select-loading {
    width: var(--ui-layout-14, 14px);
    height: var(--ui-layout-14, 14px);
    box-sizing: border-box;
    border: 2px solid var(--card-border-color, #d9d9d9);
    border-top-color: var(--primary-color);
    border-radius: 50%;
    animation: b-select-spin 0.75s linear infinite;
  }

  @keyframes b-select-spin {
    to {
      transform: rotate(360deg);
    }
  }

  :global(.disable-animations .select-loading) {
    animation: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .select-loading {
      animation: none;
    }
  }

  .select-arrow {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
    flex-shrink: 0;
    color: var(--desc-color, #999);
    transition: transform 0.2s;
    line-height: 1;
  }

  .select-dropdown {
    position: fixed;
    z-index: 500;
    box-sizing: border-box;
    padding: var(--ui-space-4, 4px);
    border-radius: 6px;
    background: var(--ant-select-dropdown-bg-color, #fff);
    border: 1px solid var(--surface-border-color, #e6e9f2);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    max-height: var(--ui-layout-240, 240px);
    overflow-y: auto;
  }

  .select-options {
    display: contents;
  }

  .select-dropdown.has-dropdown-search {
    display: flex;
    flex-direction: column;
    overflow: hidden;

    .select-options {
      display: block;
      min-height: 0;
      overflow: auto;
    }
    .select-search-bar,
    .select-dropdown-footer {
      position: static;
      flex-shrink: 0;
    }
  }

  .select-search-bar {
    padding: var(--ui-space-4, 4px) var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    border-bottom: 1px solid var(--card-border-color, #eee);
    margin-bottom: var(--ui-space-4, 4px);
  }

  .select-search-input {
    width: 100%;
    height: var(--ui-control-30, 30px);
    padding: 0 var(--ui-space-8, 8px);
    border: 1px solid var(--card-border-color, #d9d9d9);
    border-radius: 4px;
    font-size: var(--ui-font-13, 13px);
    color: var(--text-color);
    background: var(--background-color);
    outline: none;
    box-sizing: border-box;

    &:focus {
      border-color: var(--primary-color);
    }

    &::placeholder {
      color: var(--desc-color, #999);
    }
  }

  .select-option {
    height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-12, 12px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    border-radius: 4px;
    cursor: pointer;
    transition: background 0.15s;

    &:hover,
    &.is-active {
      background: color-mix(in srgb, var(--primary-color) 12%, transparent);
    }

    &.is-selected {
      background: color-mix(in srgb, var(--primary-color) 20%, transparent);
      color: var(--primary-color);
      font-weight: 500;
    }

    &.is-disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
  }

  /* 选项之间留出细小的背景缝隙,避免 hover/选中态连成一整块 */
  .select-option + .select-option {
    margin-top: var(--ui-space-2, 2px);
  }

  .select-option-check {
    width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
    border-radius: 3px;
    border: 1.5px solid var(--card-border-color, #d9d9d9);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all 0.15s;

    .is-selected & {
      border-color: var(--primary-color);
      background: var(--primary-color);
    }
  }

  .check-icon {
    font-size: var(--ui-font-11, 11px);
    color: #fff;
    line-height: 1;
  }

  .select-option-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .select-no-data {
    height: var(--ui-control-40, 40px);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color, #999);
  }

  /* 有底部插槽时去掉下拉的下内边距,让 footer 贴合底边(否则会留一条缝) */
  .select-dropdown.has-footer {
    padding-bottom: 0;
  }

  /* 下拉底部插槽:粘在底部,与选项列表用分隔线隔开(如"新增标签"入口) */
  .select-dropdown-footer {
    position: sticky;
    bottom: 0;
    margin: var(--ui-space-4, 4px) calc(-1 * var(--ui-space-4, 4px)) 0;
    padding: var(--ui-space-4, 4px);
    border-top: 1px solid var(--card-border-color, #eee);
    background: var(--ant-select-dropdown-bg-color, #fff);
  }

  [data-theme='night'] {
    .select-option {
      &:hover {
        background: color-mix(in srgb, var(--primary-color) 18%, transparent);
      }
      &.is-selected {
        background: color-mix(in srgb, var(--primary-color) 28%, transparent);
      }
    }

    .select-tag {
      background: color-mix(in srgb, var(--primary-color) 20%, transparent);
      border-color: color-mix(in srgb, var(--primary-color) 26%, transparent);
    }
  }
  .select-dropdown.is-tag-tone,
  .select-dropdown[data-variant] {
    padding: var(--ui-space-6, 6px);
    .dropdown-surface();
    scrollbar-width: thin;

    &.has-footer {
      padding-bottom: 0;
    }

    .select-search-bar {
      position: sticky;
      top: calc(-1 * var(--ui-space-6, 6px));
      z-index: 1;
      margin: calc(-1 * var(--ui-space-6, 6px)) calc(-1 * var(--ui-space-6, 6px)) var(--ui-space-6, 6px);
      padding: var(--ui-space-12, 12px);
      border-bottom: 1px solid var(--surface-divider-color);
      background: var(--card-background);
    }
    .select-search-input {
      height: var(--ui-control-36, 36px);
      padding: 0 var(--ui-space-11, 11px);
      border: 1px solid transparent;
      border-radius: 8px;
      background: var(--workspace-panel-bg-color);
      font-weight: 400;
    }
    .select-search-input:focus {
      border-color: var(--primary-color);
      background: var(--card-background);
    }
    .select-option {
      height: var(--ui-control-36, 36px);
      padding: 0 var(--ui-space-10, 10px);
      gap: var(--ui-space-10, 10px);
      border-radius: 7px;
      font-size: var(--ui-font-13, 13px);
      font-weight: 400;
    }
    .select-option.is-selected {
      color: var(--primary-color);
      background: var(--workspace-panel-bg-color);
      font-weight: 500;
    }
    .select-option-check {
      box-sizing: border-box;
      width: var(--ui-layout-16, 16px);
      height: var(--ui-layout-16, 16px);
      border-radius: 5px;
    }
    .select-dropdown-footer {
      margin: var(--ui-space-6, 6px) calc(-1 * var(--ui-space-6, 6px)) 0;
      padding: var(--ui-space-6, 6px);
      border-top: 1px solid var(--surface-divider-color);
      background: var(--card-background);
    }
    .select-dropdown-footer :deep(.b_btn) {
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: var(--ui-space-8, 8px);
      width: 100%;
      min-height: var(--ui-control-36, 36px);
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
      border-radius: 6px;
      background: transparent;
      color: var(--primary-color);
      font-size: var(--ui-font-13, 13px);
      // 焦点和悬停的细轮廓立即生效，避免从浏览器默认宽度过渡。
      transition-property: background-color, color;
    }
    .select-dropdown-footer :deep(.b_btn:hover),
    .select-dropdown-footer :deep(.b_btn:focus-visible) {
      background: var(--workspace-panel-bg-color);
      outline: 1px solid var(--primary-color);
      outline-offset: -1px;
    }
    .select-no-data {
      min-height: var(--ui-control-64, 64px);
    }
  }

  .b-select[data-variant] {
    min-width: 0;

    .select-trigger {
      border-radius: 9px;
    }
    &:not(.is-disabled).is-open .select-trigger,
    .select-trigger:focus-visible {
      border-color: var(--batch-toggle-accent);
      box-shadow: var(--bl-input-focus-shadow);
      .select-arrow {
        color: var(--workspace-purple-text);
      }
    }
  }

  .b-select[data-variant='default'] .select-trigger {
    min-height: var(--ui-control-40, 40px);
  }

  .b-select[data-variant='row'],
  .b-select[data-variant='compact'] {
    .select-trigger {
      font-size: var(--ui-font-13, 13px);
    }
    &:where(:not(.is-disabled)) .select-trigger {
      background: var(--surface-panel-bg);
      border-color: transparent;
    }
    .select-text {
      font-size: inherit;
      font-weight: 500;
    }
    &:not(.is-disabled) {
      &.is-open .select-trigger,
      &.is-highlighted .select-trigger {
        background: var(--workspace-purple-selected);
        .select-text,
        .select-prefix,
        .select-arrow {
          color: var(--workspace-purple-text);
        }
      }
    }
  }

  .b-select[data-variant='row'] {
    width: 100%;
    .select-trigger {
      min-height: var(--ui-control-44, 44px);
      height: auto;
      padding-block: var(--ui-space-7, 7px);
      border-radius: 10px;
    }
    .select-row-label {
      flex: none;
      max-width: 52%;
      margin-inline-end: var(--ui-space-10, 10px);
      color: var(--desc-color);
      font-weight: 400;
      overflow-wrap: anywhere;
    }
    .select-text {
      text-align: end;
      &.truncate-start {
        direction: rtl;
        text-align: right;
      }
    }
    &:not(.is-disabled) {
      @media (hover: hover) and (pointer: fine) {
        .select-trigger:where(:hover) {
          background: var(--workspace-hover);
          border-color: var(--bl-input-hover-border-color);
        }
      }
      .select-text:not(.is-placeholder),
      .select-arrow {
        color: var(--workspace-purple-text);
      }
    }
  }

  .b-select[data-variant='compact'] {
    .select-trigger {
      border-radius: 10px;
      padding-inline: var(--b-select-compact-padding, var(--ui-space-9, 9px) var(--ui-space-26, 26px));
    }
    @media (hover: hover) and (pointer: fine) {
      &:not(.is-disabled) .select-trigger:where(:hover) {
        background: var(--workspace-hover);
        .select-text,
        .select-prefix,
        .select-arrow {
          color: var(--workspace-purple-text);
        }
      }
    }
    .select-suffix {
      right: var(--ui-space-6, 6px);
    }
  }

  .select-dropdown[data-variant] {
    .select-search-bar {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: center;
      padding: var(--ui-space-10, 10px);
      color: var(--desc-color);
      &:focus-within {
        color: var(--workspace-purple-text);
      }
    }
    .select-search-icon {
      grid-area: 1 / 1;
      z-index: 1;
      margin-inline-start: var(--ui-space-11, 11px);
      pointer-events: none;
    }
    .select-search-input {
      grid-area: 1 / 1;
      min-width: 0;
      padding-inline-start: var(--ui-space-34, 34px);
      &:focus {
        border-color: var(--bl-input-focus-border-color);
        box-shadow: var(--bl-input-focus-shadow);
      }
    }
    .select-option:not(.is-selected) .select-option-check {
      border-color: var(--bl-input-hover-border-color);
    }
    .select-option {
      min-height: var(--ui-control-36, 36px);
      height: auto;
      padding-block: var(--ui-space-6, 6px);
      line-height: 1.5;
      box-sizing: border-box;
      &:hover {
        background: transparent;
      }
      @media (hover: hover) and (pointer: fine) {
        &:not(.is-disabled):hover {
          background: var(--workspace-hover);
        }
      }
      &.is-active {
        outline: 2px solid var(--batch-toggle-accent);
        outline-offset: -2px;
      }
      &.is-selected,
      &.is-selected:hover {
        background: var(--workspace-purple-selected);
        color: var(--workspace-purple-text);
        font-weight: 600;
      }
    }
    .select-option-label {
      flex: 1;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .select-tick {
      flex: none;
    }
  }

  :global(html.light-note-mobile-rendering .select-dropdown[data-variant] .select-option),
  :global(html.light-note-mobile-rendering .b-select[data-variant='default'] .select-trigger),
  :global(html.light-note-mobile-rendering .b-select[data-variant='default'].is-multiple.is-tag-tone .select-trigger) {
    min-height: var(--ui-control-44, 44px);
  }
</style>
