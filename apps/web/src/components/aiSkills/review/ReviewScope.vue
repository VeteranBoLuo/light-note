<template>
  <header class="scope" :class="{ tagCover: tagName, resourceCover: surface === 'search' }">
    <template v-if="tagName">
      <img class="scopeArt" src="@/assets/tagSpace/landscape.webp" alt="" />
      <span class="scopeIcon"><SvgIcon :src="tagIcon || icon.resource.tag" size="26" aria-hidden="true" /></span>
    </template>
    <div class="scopeText">
      <small v-if="!tagName" class="scopeType">
        <SvgIcon
          :src="multi ? icon.ai.materials : icon.resource[items[0]?.type || 'note']"
          size="16"
        />
        {{ t(multi ? 'materialReview.selected' : 'materialReview.current') }}
      </small>
      <h2 :title="title">{{ title }}</h2>
      <div class="sourceMeta">
        <BButton
          v-if="multi && !tagName"
          class="scopeToggle"
          type="text"
          size="small"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ t(expanded ? 'materialReview.hide' : 'materialReview.view') }}
          <SvgIcon :src="icon.arrow_right" size="14" />
        </BButton>
        <span class="scopeSummary">{{
          tagName
            ? t('materialReview.tag') + ' · ' + t('materialReview.count', { count })
            : multi
              ? items.map((i) => i.title).join('、')
              : items[0] && t('resourceOutcome.type.' + items[0].type)
        }}</span>
      </div>
    </div>
  </header>
  <section v-if="expanded && multi && !tagName" class="surface sourceList">
    <div v-for="item in items" :key="item.type + item.id" class="sourceRow">
      <SvgIcon :src="icon.resource[item.type]" :class="'source-' + item.type" size="17" />
      <span>{{ item.title }}</span
      ><small>{{ t('resourceOutcome.type.' + item.type) }}</small>
    </div>
  </section>
</template>
<script setup lang="ts">
  import './review.less';
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { ResourceOutcomeResource } from '@/components/resourceActions/ResourceOutcomeDrawer.vue';
  const props = defineProps<{
    surface: string;
    items: readonly ResourceOutcomeResource[];
    tagName?: string;
    tagIcon?: string;
    count?: number;
  }>();
  const { t } = useI18n();
  const expanded = ref(false);
  const multi = computed(() => props.items.length > 1);
  const title = computed(
    () =>
      props.tagName ||
      (multi.value
        ? t('materialReview.count', { count: props.items.length })
        : props.items[0]?.title || t('inbox.untitled')),
  );
</script>
