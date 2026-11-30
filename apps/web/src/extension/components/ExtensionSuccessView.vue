<template>
  <section v-if="result.type === 'todo'" class="ln-extension-view">
    <div class="ln-extension-result__summary" role="status">
      <span class="ln-extension-result__mark"><SvgIcon :src="icon.organize.check" size="19" aria-hidden="true" /></span>
      <div>
        <h1>{{ t('browserExtension.todo.created') }}</h1>
        <p>{{ result.title }}</p>
      </div>
    </div>
    <div class="ln-extension-result__actions">
      <BButton type="primary" @click="emit('continue')">{{ t('browserExtension.success.continue') }}</BButton>
      <a class="ln-extension-result__link" :href="extensionResourceUrl(result)" target="_blank" rel="noopener noreferrer">
        {{ t('browserExtension.todo.open') }}
        <SvgIcon :src="icon.noteTree.openPage" size="15" aria-hidden="true" />
      </a>
    </div>
  </section>
  <section v-else class="ln-extension-view ln-extension-centered ln-extension-success">
    <span class="ln-extension-success__icon">
      <SvgIcon :src="icon.message.success" size="38" aria-hidden="true" />
    </span>
    <span class="ln-extension-success__eyebrow">{{ t('browserExtension.success.eyebrow') }}</span>
    <h1>{{ result.title }}</h1>
    <p>{{ description }}</p>
    <div class="ln-extension-success__actions">
      <BButton type="primary" block @click="emit('continue')">{{ t('browserExtension.success.continue') }}</BButton>
      <BButton block @click="openResource">{{ t('browserExtension.success.open') }}</BButton>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { extensionResourceUrl } from '../success';
  import type { ExtensionSuccess } from '../types';

  const props = defineProps<{ result: ExtensionSuccess }>();
  const emit = defineEmits<{ continue: [] }>();
  const { t } = useI18n();
  const description = computed(() => {
    if (props.result.count && props.result.count > 1) {
      return t('browserExtension.success.filesDescription', { count: props.result.count });
    }
    if (props.result.duplicate) return t('browserExtension.success.duplicateDescription');
    return t(`browserExtension.success.${props.result.type}Description`);
  });

  function openResource() {
    window.open(extensionResourceUrl(props.result), '_blank', 'noopener,noreferrer');
  }
</script>
