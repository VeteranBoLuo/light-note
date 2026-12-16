<template>
  <div :class="{ 'common-container--embedded-mobile': embeddedMobile && bookmark.isMobile }">
    <div
      class="phone-container no-scrollbar"
      :class="{ 'phone-container--embedded': embeddedMobile, 'phone-container--cover': headerInContent }"
      v-if="bookmark.isMobile"
    >
      <template v-if="!headerInContent">
        <slot v-if="$slots.navigation" name="navigation" />
        <MobilePageHeader v-else :title="title" :show-back="showBack" @back="backClick">
          <slot name="actions" />
        </MobilePageHeader>
      </template>
      <div class="phone-body">
        <slot name="default" />
      </div>
    </div>
    <slot name="default" v-else />
  </div>
</template>

<script lang="ts" setup>
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { bookmarkStore } from '@/store';
  import { getCurrentInstance, onMounted, onBeforeUnmount, onActivated, onDeactivated } from 'vue';
  import { useRoute } from 'vue-router';
  import { backRouterPage } from '@/utils/common';
  const bookmark = bookmarkStore();
  const props = defineProps({
    title: {
      type: String,
      default: '',
    },
    showBack: {
      type: Boolean,
      default: true,
    },
    // 封面自行渲染导航栏，容器不再添加页边距，仍响应系统返回。
    headerInContent: {
      type: Boolean,
      default: false,
    },
    embeddedMobile: {
      type: Boolean,
      default: false,
    },
  });
  const route = useRoute();
  const routeName = route.name;
  let active = true;
  function onSystemBack(event: Event) {
    if (event.defaultPrevented || !active || route.name !== routeName || !bookmark.isMobile || !props.showBack) return;
    event.preventDefault();
    backClick();
  }
  onMounted(() => window.addEventListener('light-note-system-back', onSystemBack));
  onBeforeUnmount(() => window.removeEventListener('light-note-system-back', onSystemBack));
  onActivated(() => {
    active = true;
  });
  onDeactivated(() => {
    active = false;
  });
  const emit = defineEmits(['backClick']);
  const instance = getCurrentInstance();
  const hasParentHandler = () => {
    // 检查父组件是否提供了 backClick 处理函数
    return !!instance?.vnode?.props?.onBackClick;
  };
  function backClick() {
    // 如果父组件提供了处理函数，则发出事件
    if (hasParentHandler()) {
      emit('backClick');
    } else {
      // 否则执行默认行为
      backRouterPage();
    }
  }
</script>

<style lang="less" scoped>
  .phone-container {
    position: fixed !important;
    top: 0 !important;
    padding-bottom: var(--ui-space-20, 20px);
    box-sizing: border-box;
    width: 100%;
    height: 100% !important;
    display: flex;
    flex-direction: column;
  }

  .phone-body {
    min-height: 0;
    flex: 1 1 auto;
    margin-inline: var(--phone-gutter, var(--ui-space-20, 20px));
    padding-top: var(--ui-space-20, 20px);
    box-sizing: border-box;
    overflow: auto;
  }

  .phone-container--cover {
    padding: 0;
    .phone-body {
      margin: 0;
      padding: 0;
    }
  }

  .common-container--embedded-mobile {
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  .phone-container--embedded {
    position: relative !important;
    top: auto !important;
    height: 100% !important;
    min-height: 0;
  }
</style>
