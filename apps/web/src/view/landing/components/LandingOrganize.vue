<template>
  <div class="story">
    <h3>{{ s('title') }}</h3>
    <p>{{ t('landing.demo.' + kind + '.body', { key: term }) }}</p>
    <BButton
      v-if="photo"
      type="text"
      trailing-chevron
      @click="
        picture = 1 - picture;
        applied = false;
      "
    >
      {{ s('swap') }}
    </BButton>
    <div v-else class="origin">
      <h4>
        <SvgIcon :src="demoIcons.bookmark" size="22" />
        {{ s('before') }}
      </h4>
      <p>{{ url }}</p>
    </div>
  </div>
  <div class="panel organize">
    <h4 v-if="photo && applied">
      <SvgIcon :src="demoIcons.file" size="22" />
      {{ s('files') }}
      <small>{{ s('after') }}</small>
    </h4>
    <h4 v-if="!photo && !applied">
      <SvgIcon :src="demoIcons.ai" size="22" />
      {{ s('proposed') }}
      <small>{{ d('sample') }}</small>
    </h4>
    <label v-if="applied" class="lookup">
      <span class="landing-visually-hidden">{{ d('search') }}</span>
      <BInput v-model:value="query" :placeholder="d('search')" autocomplete="off" clearable>
        <template #prefix><SvgIcon :src="icon.navigation.search" size="18" /></template>
      </BInput>
      <small role="status">{{ t('landing.demo.found', { count: field ? 1 : 0 }) }}</small>
    </label>
    <template v-if="!applied || field">
      <template v-if="photo">
        <figure>
          <img loading="lazy" :src="picture ? lake : '/brand-scenes/autumn-vista.webp'" alt="" />
          <span v-if="!applied">IMG_{{ picture ? '8527' : '8516' }}.jpg</span>
        </figure>
        <div class="actions">
          <div>
            <b v-if="!applied">
              <SvgIcon :src="demoIcons.ai" size="17" />
              {{ s('proposed') }}
            </b>
            <h5><LandingMatch :text="title" :word="word" /></h5>
          </div>
          <BButton type="primary" v-if="!applied" @click="apply">{{ s('apply') }}</BButton>
        </div>
      </template>
      <template v-else>
        <div class="map"><LandingLakeMap /></div>
        <h5><LandingMatch :text="title" :word="word" /></h5>
        <p><LandingMatch :text="s('desc')" :word="word" /></p>
        <div class="tags">
          <span v-for="tag in tags" :key="tag"><LandingMatch :text="tag" :word="word" /></span>
          <small><LandingMatch :text="url" :word="word" /></small>
        </div>
        <div v-if="!applied" class="actions">
          <BButton type="primary" trailing-chevron @click="apply">{{ s('apply') }}</BButton>
        </div>
      </template>
    </template>
    <p class="none" v-else>{{ d('empty') }}</p>
    <div class="actions" v-if="applied">
      <BButton v-if="!field" type="text" @click="query = term">{{ d('reset') }}</BButton>
      <span v-else-if="word" role="status" class="success">
        <SvgIcon :src="icon.pwa.check" size="16" />
        {{ t('landing.demo.match', { field: t('landing.' + field) }) }}
      </span>
      <BButton type="text" @click="applied = false">{{ photo ? s('undo') : d('restore') }}</BButton>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { demoIcons } from '../landingDemo';
  import icon from '@/config/icon';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import lake from '@/assets/img/browser-extension/demo/lake.webp';
  import LandingLakeMap from './LandingLakeMap.vue';
  import LandingMatch from './LandingMatch.vue';
  const props = defineProps<{ kind: 'file' | 'bookmark' }>();
  const { t } = useI18n();
  const d = (key: string) => t('landing.demo.' + key);
  const s = (key: string) => d(props.kind + '.' + key);
  const photo = computed(() => props.kind === 'file');
  const picture = ref(0),
    applied = ref(false),
    query = ref('');
  const term = computed(() => s(photo.value ? 'key' + picture.value : 'key'));
  const title = computed(() => s(photo.value ? 'title' + picture.value : 'route'));
  const url = 'walk.example.com/p/8362';
  const tags = computed(() => [s('tag'), t('landing.search.weekend')]);
  const word = computed(() => (applied.value ? query.value.trim().toLowerCase() : ''));
  const field = computed(() => {
    const fields = photo.value
      ? [['search.filename', title.value]]
      : [
          ['search.title', title.value],
          ['search.description', s('desc')],
          ...tags.value.map((tag) => ['search.tag', tag]),
          ['demo.bookmark.url', url],
        ];
    return fields.find(([, v]) => v.toLowerCase().includes(word.value))?.[0];
  });
  function apply() {
    query.value = term.value;
    applied.value = true;
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .organize figure {
    position: relative;
  }
  figure img,
  .map {
    display: block;
    width: 100%;
    aspect-ratio: 2.15;
    object-fit: cover;
    border-radius: 12px;
    overflow: hidden;
  }
  figure span {
    position: absolute;
    bottom: .ui-space(12px) [];
    left: .ui-space(12px) [];
    padding: .ui-space(5px) [] .ui-space(10px) [];
    border-radius: 6px;
    color: white;
    background: rgba(16, 18, 44, 0.8);
    font-size: .ui-font(14px) [];
  }
  .map {
    aspect-ratio: 3.05;
    margin: .ui-space(14px) [] 0 .ui-space(10px) [];
  }
  h5 {
    margin: 0;
    font-size: .ui-font(19px) [];
    line-height: 1.5;
  }
  .actions b,
  .success,
  .tags,
  .lookup {
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
  }
  .actions b {
    color: var(--landing-accent);
    margin-bottom: .ui-space(4px) [];
  }
  .actions .b_btn:last-child {
    margin-left: auto;
  }
  .actions {
    flex-wrap: wrap;
  }
  .success {
    color: var(--landing-yes);
  }
  .tags {
    flex-wrap: wrap;
  }
  .tags span {
    font-size: .ui-font(13px) [];
    color: var(--landing-folder-ink);
    background: var(--landing-folder);
    border-radius: 6px;
    padding: .ui-space(3px) [] .ui-space(8px) [];
  }
  .tags small,
  .lookup small {
    font-size: .ui-font(13px) [];
    color: var(--landing-muted);
  }
  .lookup {
    margin-bottom: .ui-space(14px) [];
    gap: .ui-space(10px) [];
  }
  .lookup :deep(.input-container) {
    flex: 1;
    min-width: 0;
  }
  .lookup :deep(.b-input) {
    background: var(--landing-mist);
    font-size: .ui-font(16px) [];
  }
  h4 + .lookup {
    margin-top: .ui-space(14px) [];
  }
  .lookup + figure img {
    aspect-ratio: 3.2;
  }
  .organize p {
    font-size: .ui-font(14px) [];
    color: var(--landing-muted);
    line-height: 1.65;
    margin: .ui-space(6px) [] 0 .ui-space(10px) [];
  }
  .organize p.none {
    padding: .ui-space(64px) [] 0;
    text-align: center;
  }
  @media (max-width: 980px) {
    h5 {
      font-size: .ui-font(16px) [];
    }
    .actions b {
      font-size: .ui-font(13px) [];
    }
    .map {
      aspect-ratio: 2.6;
    }
    figure img {
      aspect-ratio: 1.85;
    }
  }
</style>
