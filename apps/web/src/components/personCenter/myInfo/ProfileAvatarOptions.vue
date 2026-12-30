<template>
  <div class="avatar-options" role="group" :aria-label="t('profileAppearance.tab.avatar')">
    <BUpload
      accept="image/*"
      :multiple="false"
      :max-total-size="5000 * 1024"
      raw-file
      :disabled="disabled"
      @change="upload"
    >
      <BButton
        class="avatar-option avatar-option--upload"
        icon-only
        :aria-label="t('profileAppearance.uploadAvatar')"
        :disabled="disabled"
        :loading="uploading"
      >
        <SvgIcon :src="icon.file_upload" size="22" aria-hidden="true" />
        <span>{{ t('profileAppearance.upload') }}</span>
      </BButton>
    </BUpload>
    <BButton
      v-for="option in options"
      :key="option.key"
      class="avatar-option"
      :class="{ 'is-selected': option.selected }"
      :title="option.hint ?? option.name"
      :aria-label="option.name"
      :aria-pressed="option.selected"
      :disabled="disabled"
      @click="option.select"
    >
      <span v-if="option.art" class="avatar-option__art" :style="option.art" aria-hidden="true" />
      <SvgIcon v-else class="avatar-option__art" :src="option.src!" aria-hidden="true" />
      <span v-if="option.selected" class="avatar-option__check" aria-hidden="true">
        <SvgIcon :src="icon.filterPanel.check" size="14" />
      </span>
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { BUILTIN_AVATARS, builtinAvatarPreviewStyle, type BuiltinAvatarId } from '@/config/builtinAvatars';
  import icon from '@/config/icon';

  const props = defineProps<{
    source: string;
    selectedId: BuiltinAvatarId | null;
    /** 打开时正在用的头像，以及这次上传过的图片，方便试过别的之后再选回来。 */
    images: string[];
    disabled: boolean;
    uploading: boolean;
  }>();
  const emit = defineEmits<{ select: [id: BuiltinAvatarId]; pick: [source: string]; upload: [file: File] }>();
  const { t } = useI18n();

  const options = computed(() => [
    {
      key: 'default',
      name: t('myInfo.defaultAvatar'),
      hint: undefined,
      art: null,
      src: icon.communityChat.defaultAvatar,
      selected: !props.selectedId && !props.source,
      select: () => emit('pick', ''),
    },
    ...props.images.map((src) => ({
      key: src,
      name: t('profileAppearance.myAvatar'),
      hint: undefined,
      art: null,
      src,
      selected: !props.selectedId && props.source === src,
      select: () => emit('pick', src),
    })),
    ...BUILTIN_AVATARS.map((avatar) => ({
      key: avatar.id,
      name: t(avatar.nameKey),
      hint: `${t(avatar.nameKey)} · ${t(avatar.descriptionKey)}`,
      art: builtinAvatarPreviewStyle(avatar),
      src: null,
      selected: props.selectedId === avatar.id,
      select: () => emit('select', avatar.id),
    })),
  ]);

  function upload(files: File[]) {
    if (files[0]) emit('upload', files[0]);
  }
</script>

<style scoped lang="less">
  .avatar-options {
    --avatar-option-size: var(--ui-layout-76, 76px);
    display: grid;
    grid-template-columns: repeat(7, var(--avatar-option-size));
    justify-content: space-between;
    gap: var(--ui-space-20, 20px) 0;
    padding-top: var(--ui-space-6, 6px);
  }
  .avatar-options .avatar-option.b_btn {
    position: relative;
    display: block;
    width: var(--avatar-option-size);
    height: var(--avatar-option-size);
    padding: 0;
    border-radius: 50%;
    background: none;
    line-height: 1;
  }
  .avatar-option__art {
    display: block;
    width: 100% !important;
    height: 100% !important;
    border-radius: 50%;
    background-color: var(--surface-panel-bg);
    transition:
      transform 0.2s cubic-bezier(0.2, 1.3, 0.4, 1),
      box-shadow 0.2s ease;
  }
  html[data-theme='night'] .avatar-option__art {
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14);
  }
  .avatar-options .is-selected .avatar-option__art {
    box-shadow:
      0 0 0 3px var(--background-color),
      0 0 0 6px var(--primary-color);
  }
  .avatar-option__check {
    position: absolute;
    right: calc(-1 * var(--ui-space-4, 4px));
    bottom: calc(-1 * var(--ui-space-4, 4px));
    display: grid;
    place-items: center;
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    border-radius: 50%;
    color: #fff;
    background: var(--primary-color);
    box-shadow: 0 0 0 3px var(--background-color);
  }
  .avatar-options .avatar-option--upload.b_btn {
    display: grid;
    place-content: center;
    color: var(--workspace-purple-text);
    background: var(--surface-panel-bg);
    :deep(.btn-icon-content) {
      display: grid;
      justify-items: center;
      gap: var(--ui-space-3, 3px);
      font-size: var(--ui-font-12, 12px);
      font-weight: 600;
    }
    &:enabled:hover {
      background: var(--workspace-purple-selected);
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .avatar-option.b_btn:enabled:hover .avatar-option__art {
      transform: scale(1.06);
    }
  }
  @media (max-width: 767px) {
    .avatar-options {
      --avatar-option-size: var(--ui-layout-74, 74px);
      gap: var(--ui-space-18, 18px) 0;
      padding-inline: var(--ui-space-4, 4px);
    }
  }
  @media (max-width: 599px) {
    .avatar-options {
      grid-template-columns: repeat(4, var(--avatar-option-size));
    }
  }
  @media (max-width: 350px) {
    .avatar-options {
      --avatar-option-size: var(--ui-layout-62, 62px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .avatar-option__art {
      transition: none;
    }
  }
</style>
