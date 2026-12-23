<template>
  <span class="co-build-avatar" :class="{ 'is-team': team }">
    <img v-if="team" src="/favicon.svg?v=7" alt="" />
    <img v-else-if="photo" class="co-build-avatar__photo" :src="photo" alt="" @error="broken = photo" />
    <SvgIcon v-else :src="icon.navigation.user" :size="iconSize" aria-hidden="true" />
  </span>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  /** 圆形头像，尺寸由使用处的样式决定。 */
  const props = withDefaults(defineProps<{ team?: boolean; src?: string | null; iconSize?: number }>(), {
    iconSize: 17,
  });
  const broken = ref('');
  // 没设置头像的账号存的是默认图标本身。
  const photo = computed(() =>
    props.src && props.src !== icon.navigation.user && props.src !== broken.value ? props.src : '',
  );
</script>

<style scoped lang="less">
  .co-build-avatar {
    display: grid;
    flex: none;
    place-items: center;
    overflow: hidden;
    border-radius: 50%;
    color: var(--workspace-muted);
    background: var(--workspace-hover);
  }
  .co-build-avatar.is-team {
    background: var(--workspace-purple-selected);
  }
  .is-team img {
    width: 60%;
    height: 60%;
  }
  .co-build-avatar__photo {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
