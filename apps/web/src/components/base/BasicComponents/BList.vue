<template>
  <div class="list-container">
    <slot name="input">
      <b-input v-model:value="searchValue" :placeholder="placeholder || $t('common.pleaseInput')" v-if="searchFilter" />
    </slot>
    <div
      class="category-body"
      v-auto-scrollbar
      :style="{
        height: bookmark.isDesktop ? 'calc(100% - var(--ui-control-32, 32px) - var(--ui-space-8, 8px))' : 'calc(100% - 50px)',
      }"
    >
      <VueDraggable
        :disabled="!draggable"
        :animation="200"
        ref="el"
        v-model="dragList"
        @start="onStart"
        @end="onEnd"
        :handle="handle"
        :scroll-sensitivity="scrollSensitivity"
        :forceFallback="forceFallback"
        :delay="delay"
        v-bind="options"
      >
        <slot name="items">
          <div :key="item[nodeType.id]" v-for="item in listOptions" @click="nodeClick(item)">
            <slot name="item" :item="item">
              <div
                class="category-item"
                :title="item[nodeType.title]"
                :style="{
                  backgroundColor:
                    String(nodeCheckId) === String(item[nodeType.id]) ? 'var(--category-item-ba-color)' : '',
                }"
              >
                <slot name="icon" :item="item"> </slot>
                <span class="text-hidden" style="width: 100%">
                  <slot name="title" :item="item">
                    {{ item[nodeType.title] }}
                  </slot>
                </span>
              </div>
            </slot>
          </div>
        </slot>
        <div v-if="listOptions && listOptions.length === 0" class="empty-state">
          <slot name="empty"> </slot>
        </div>
      </VueDraggable>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import { VueDraggable } from 'vue-draggable-plus';
  import { computed, ref, watch, useSlots } from 'vue';
  import { bookmarkStore } from '@/store';

  /**
   写dragList和listOptions两个列表，是因为如果VueDraggable绑定的可拖拽列表是通过computed生成的，拖拽传递的参数就不会发生变化，
   即dragList必须绑定用于computed计算的原始list，listOptions用于绑定页面实际可以看到的list（computed生成的）
   * */
  const dragList = defineModel<any[]>('dragList');
  if (!dragList.value || !Array.isArray(dragList.value)) {
    dragList.value = [];
  }

  const props = withDefaults(
    defineProps<{
      nodeType?: {
        id: string | number;
        title: string;
      };
      checkId?: string | number;
      placeholder?: string;
      searchFilter?: boolean; // 启动自带input过滤功能
      draggable?: boolean;
      handle?: string;
      scrollSensitivity?: number;
      forceFallback?: boolean;
      delay?: number;
      options?: Record<string, any>;
    }>(),
    {
      nodeType: () => ({
        id: 'id',
        title: 'title',
      }),
      placeholder: '',
      checkId: '',
      searchFilter: false,
      draggable: false,
      forceFallback: false,
      delay: 0,
      options: () => ({}),
    },
  );
  const bookmark = bookmarkStore();

  async function onEnd(e: any) {
    emit('onEnd', e);
  }
  function onStart(e: any) {
    emit('start', e);
  }
  const searchValue = ref('');
  const listOptions = defineModel<any[]>('listOptions', { default: () => [] });
  const emit = defineEmits(['node-click', 'start', 'onEnd']);
  const nodeCheckId = ref(props.checkId);
  function nodeClick(item) {
    nodeCheckId.value = item[props.nodeType.id];
    emit('node-click', item);
  }

  watch(
    () => props.checkId,
    (val) => {
      nodeCheckId.value = val;
    },
  );
</script>

<style lang="less" scoped>
  .list-container {
    height: 100%;
    width: 100%;
  }
  // 滚动条走 v-auto-scrollbar(滚动才显示、停手淡出)。
  // 原来是 hover 时把宽度从 0 改成 3px,显隐会挤压内容宽度,列表项右侧内容跟着抖。
  .category-body {
    width: 100%;
    overflow-y: auto;
  }
  .category-item {
    margin: var(--ui-space-5, 5px) 0;
    padding: var(--ui-space-5, 5px) var(--ui-space-10, 10px);
    border-radius: 8px;
    cursor: pointer;
    display: flex;
    align-items: center;
    width: 100%;
    box-sizing: border-box;
    gap: var(--ui-space-10, 10px);
    font-size: var(--ui-font-14, 14px);
    &:hover {
      background-color: var(--category-item-ba-color);
    }
  }

  .empty-state {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
    color: #999;
    font-size: var(--ui-font-14, 14px);
  }

  .empty-content {
    text-align: center;
  }
</style>
