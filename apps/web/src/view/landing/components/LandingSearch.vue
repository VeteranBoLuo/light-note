<template>
  <div class="showcase">
    <div ref="finder" class="finder">
      <BButton type="text" class="search-demo" @click="nextSample">
        <SvgIcon :src="icon.navigation.search" size="22" aria-hidden="true" />
        <b class="term" :class="{ typing: playing && typing }">{{ query }}</b>
        <span v-if="phonetic && !typing" class="meaning">→ {{ s('place') }}</span>
        <span class="next">
          <SvgIcon :src="icon.toolbox.swap" size="17" aria-hidden="true" />
          <span class="next-full">{{ s('next') }}</span>
          <span class="next-short">{{ s('nextShort') }}</span>
        </span>
      </BButton>
      <div class="try" role="group" :aria-label="s('trySearch')">
        <span class="prompt">{{ s('trySearch') }}</span>
        <BButton
          v-for="(sample, label) in samples"
          :key="label"
          type="text"
          :aria-label="s(label) + ' · ' + sample.term"
          :aria-pressed="mode === label"
          @click="selectSample(label)"
        >
          {{ sample.term }}
        </BButton>
      </div>
      <div class="scope">
        <span class="count" role="status" :aria-live="autoplay ? 'off' : 'polite'">
          <span class="landing-visually-hidden">{{ query }} · </span>
          {{ t('landing.search.results', { count: hits.length }) }}
          <small>{{ s(mode) }}</small>
        </span>
        <BButton class="playback" type="text" @click="toggle">
          <SvgIcon :src="autoplay ? icon.ai.pause : icon.ai.play" size="16" aria-hidden="true" />
          {{ s(autoplay ? 'pause' : 'play') }}
        </BButton>
      </div>
      <div class="results" @focusin="pause">
        <BButton
          v-for="m in hits"
          :key="m.key"
          class="hit"
          type="text"
          :aria-pressed="active === m.key"
          @click="preview(m.key)"
        >
          <SvgIcon :src="demoIcons[m.key]" size="28" aria-hidden="true" />
          <span class="lines">
            <b><LandingMatch :text="s(m.key + '.title')" :word="matchWord" /></b>
            <small>
              <span>{{ s(m.label) }}</span>
              <LandingMatch :text="m.frag" :word="matchWord" />
            </small>
          </span>
          <span class="kind">{{ t('landing.gather.' + m.key) }}</span>
        </BButton>
        <p v-if="!typing && mode !== 'keyword'" class="hint">{{ s('tips.' + mode) }}</p>
      </div>
    </div>
    <div class="previews" :aria-live="autoplay ? 'off' : 'polite'" @focusin="pause">
      <div
        v-for="key in keys"
        :key="key"
        class="preview"
        :class="{ peek: active === key }"
        :aria-hidden="active !== key"
        :inert="active === key ? undefined : true"
      >
        <div class="caption">
          <SvgIcon :src="demoIcons[key]" size="23" aria-hidden="true" />
          {{ t('landing.gather.' + key) }}
          <span>
            <SvgIcon :src="icon.resource.tag" size="15" aria-hidden="true" />
            <b><LandingMatch :text="s(records[key].tag)" :word="word" /></b>
          </span>
        </div>
        <h3><LandingMatch :text="s(key + '.title')" :word="word" /></h3>
        <img v-if="key === 'note' || key === 'bookmark'" :src="lake" alt="" />
        <figure v-if="key === 'file'"><LandingLakeMap /></figure>
        <p><LandingMatch :text="s(key + '.body')" :word="word" /></p>
        <template v-if="key === 'todo'">
          <p class="remind">
            <SvgIcon :src="icon.common.time" size="17" />
            {{ s('reminder') }}
          </p>
          <b>{{ s('refs') }}</b>
        </template>
        <BButton
          v-for="target in records[key].links"
          :key="target"
          type="text"
          class="link"
          trailing-chevron
          @click="preview(target)"
        >
          <SvgIcon :src="demoIcons[target]" size="22" aria-hidden="true" />
          {{ s(target + '.title') }}
          <small v-if="target === 'todo'">{{ s('reminder') }}</small>
        </BButton>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useSearchDemoPlayback } from '../useSearchDemoPlayback';
  import { demoIcons } from '../landingDemo';
  import icon from '@/config/icon';
  import lake from '@/assets/img/browser-extension/demo/lake.webp';
  import LandingLakeMap from './LandingLakeMap.vue';
  import LandingMatch from './LandingMatch.vue';
  const { t } = useI18n();
  const s = (k: string) => t('landing.search.' + k);
  const records = {
    file: { tag: 'walk', links: ['note'] },
    bookmark: { tag: 'weekend', links: ['todo'] },
    note: { tag: 'weekend', links: ['todo'] },
    todo: { tag: 'walk', links: ['bookmark', 'note', 'file'] },
  } as const;
  type Key = keyof typeof records;
  const keys = Object.keys(records) as Key[];
  // 仅在四条本地示例里匹配，不请求用户数据。每个示例的首选预览在逐字输入时也能命中。
  const samples = computed(
    () =>
      ({
        keyword: { term: s('lake'), preview: 'note' },
        description: { term: s('entry'), preview: 'bookmark' },
        tag: { term: s('walk'), preview: 'todo' },
        initials: { term: 'xh', preview: 'file' },
        pinyin: { term: 'xihu', preview: 'file' },
      }) as const,
  );
  type Mode = keyof typeof samples.value;
  const modes = Object.keys(samples.value) as Mode[];
  const mode = ref<Mode>('keyword');
  const current = computed(() => samples.value[mode.value]);
  const active = ref<Key>(current.value.preview);
  const nextMode = () => modes[(modes.indexOf(mode.value) + 1) % modes.length];
  const { finder, autoplay, playing, query, typing, toggle, pause, showFull } = useSearchDemoPlayback(
    computed(() => current.value.term),
    () => setMode(nextMode()),
  );
  const phonetic = computed(() => mode.value === 'initials' || mode.value === 'pinyin');
  const matchWord = computed(() => {
    if (!phonetic.value) return query.value;
    // x、xi 对应「西」，出现第二个音节的 h 时匹配整个「西湖」。
    const lake = s('lake');
    return lake === '西湖' && !query.value.includes('h') ? lake[0] : lake;
  });
  const hits = computed(() => {
    const matches = (text: string) => text.toLowerCase().includes(matchWord.value.toLowerCase());
    return keys.flatMap((key) => {
      const tag = s(records[key].tag);
      if (key === 'file' && mode.value !== 'tag' && matches(s('file.title')))
        return [{ key, label: 'filename', frag: s('file.desc') }];
      if ((phonetic.value || mode.value === 'tag') && matches(tag)) return [{ key, label: 'tag', frag: tag }];
      if (phonetic.value) return [];
      const body = s(key + '.body');
      if (key !== 'file' && matches(body)) return [{ key, label: key === 'note' ? 'body' : 'description', frag: body }];
      if (matches(s(key + '.title'))) return [{ key, label: 'title', frag: s(key + '.desc') }];
      if (matches(tag)) return [{ key, label: 'tag', frag: tag }];
      return [];
    });
  });
  const word = computed(() => (hits.value.some((hit) => hit.key === active.value) ? matchWord.value : ''));
  function setMode(label: Mode) {
    mode.value = label;
    active.value = current.value.preview;
  }
  function selectSample(label: Mode) {
    showFull();
    setMode(label);
  }
  function nextSample() {
    selectSample(nextMode());
  }
  function preview(key: Key) {
    pause();
    active.value = key;
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .showcase {
    display: grid;
    grid-template-columns: 1fr 1.02fr;
    padding: .ui-space(8px) [];
    background: var(--landing-bezel);
    border: 1px solid var(--landing-bezel-line);
    box-shadow: var(--landing-float);
    border-radius: 24px;
  }
  .finder,
  .previews {
    min-width: 0;
    background: var(--landing-card);
    padding: .ui-space(28px) [];
    border-radius: 18px 0 0 18px;
  }
  .previews {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    border-radius: 0 18px 18px 0;
    background: var(--landing-canvas);
  }
  // 预览共用同一格，按当前语言和宽度下最高的内容占位。
  .preview {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .preview:not(.peek) {
    visibility: hidden;
  }
  .scope,
  .caption,
  .caption span,
  .remind {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
  }
  .showcase .b_btn {
    display: flex;
    text-decoration: none;
    height: auto;
    min-width: 0;
    font-size: .ui-font(15px) [];
    line-height: 1.5;
    gap: .ui-space(10px) [];
    color: var(--landing-ink);
    text-align: left;
    white-space: normal;
    box-shadow: none;
    overflow-wrap: anywhere;
  }
  .finder .search-demo {
    width: 100%;
    justify-content: flex-start;
    padding: .ui-space(6px) [] .ui-space(6px) [] .ui-space(6px) [] .ui-space(16px) [];
    gap: .ui-space(10px) [];
    background: var(--landing-card);
    border: 1px solid var(--landing-accent);
    border-radius: 14px;
    box-shadow: 0 0 0 3px var(--landing-mist);
    white-space: nowrap;
    font-size: .ui-font(18px) [];
    &:hover {
      background: var(--landing-mist);
      .next {
        background: var(--button-primary-hover);
      }
    }
  }
  .term.typing::after {
    content: '';
    margin-left: .ui-space(2px) [];
    border-right: 2px solid var(--landing-accent);
  }
  .meaning {
    color: var(--landing-accent);
    font-size: .ui-font(15px) [];
  }
  .next {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(4px) [];
    padding: 0 .ui-space(12px) [];
    min-height: .ui-control(36px) [];
    border-radius: 9px;
    font-size: .ui-font(14px) [];
    font-weight: 700;
    background: var(--button-primary-bg);
    color: #fff;
  }
  .next-short {
    display: none;
  }
  .try {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(6px) [];
    margin-top: .ui-space(14px) [];
    color: var(--landing-muted);
    font-size: .ui-font(13px) [];
  }
  .prompt {
    margin-right: .ui-space(2px) [];
  }
  .try .b_btn {
    width: auto;
    min-width: .ui-control(32px) [];
    font-size: inherit;
    font-weight: 500;
    min-height: .ui-control(32px) [];
    padding: 0 .ui-space(10px) [];
    color: var(--landing-ink);
    background: var(--landing-canvas);
    border: 1px solid var(--landing-line);
    border-radius: 20px;
    white-space: nowrap;
  }
  .showcase .try .b_btn:hover {
    border-color: var(--landing-accent);
    color: var(--landing-accent);
  }
  .showcase .try .b_btn[aria-pressed='true'] {
    background: var(--landing-mist);
    border-color: var(--landing-accent);
    color: var(--landing-accent);
  }
  .results {
    // 给四条示例保留相同空间，长文和放大字号仍可自然撑开。
    min-height: .ui-layout(300px) [];
  }
  .hint {
    border-top: 1px solid var(--landing-line);
    margin-top: .ui-space(14px) [];
    padding: .ui-space(14px) [] .ui-space(6px) [] 0;
    color: var(--landing-muted);
    font-size: .ui-font(14px) [];
    line-height: 1.65;
  }
  .scope {
    margin: .ui-space(14px) [] 0 .ui-space(4px) [];
    padding-top: .ui-space(6px) [];
    border-top: 1px solid var(--landing-line);
    justify-content: space-between;
    font-size: .ui-font(14px) [];
    font-weight: 700;
  }
  .count {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    small {
      border-left: 1px solid var(--landing-line);
      padding-left: .ui-space(8px) [];
    }
  }
  .scope .playback {
    flex-shrink: 0;
    color: var(--landing-accent);
    padding: 0 .ui-space(6px) [];
    min-height: .ui-control(32px) [];
    gap: .ui-space(4px) [];
    font-size: .ui-font(13px) [];
  }
  .hit,
  .preview.peek {
    animation: reveal-hit 160ms ease-out;
  }
  @keyframes reveal-hit {
    from {
      opacity: 0.45;
    }
    to {
      opacity: 1;
    }
  }
  small,
  .kind {
    font-weight: 400;
    color: var(--landing-muted);
    font-size: .ui-font(13px) [];
  }
  .hit.b_btn,
  .link.b_btn {
    padding: .ui-space(12px) [];
    justify-content: flex-start;
    border: 1px solid transparent;
    width: 100%;
    border-radius: 12px;
    background: var(--landing-card);
  }
  .hit + .hit {
    margin-top: .ui-space(4px) [];
  }
  .showcase .b_btn:hover {
    background: var(--landing-track);
  }
  .showcase .b_btn[aria-pressed='true'] {
    background: var(--landing-mist);
    border-color: var(--landing-tab-line);
    color: var(--landing-accent);
  }
  .lines {
    min-width: 0;
    flex: 1;
  }
  .lines small,
  .lines b {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lines small {
    margin-top: .ui-space(4px) [];
  }
  .hit:only-of-type .lines small {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    white-space: normal;
  }
  .lines small span {
    color: var(--landing-accent);
    border-right: .ui-space(1px) [] solid var(--landing-tab-line);
    margin-right: .ui-space(8px) [];
    padding-right: .ui-space(8px) [];
  }
  .caption {
    font-size: .ui-font(16px) [];
    font-weight: 700;
  }
  .caption span {
    margin-left: auto;
    background: var(--landing-folder);
    color: var(--landing-folder-ink);
    border-radius: 8px;
    padding: .ui-space(4px) [] .ui-space(10px) [];
    font-size: .ui-font(13px) [];
  }
  .preview img,
  .preview figure {
    width: 100%;
    aspect-ratio: 3.1;
    object-fit: cover;
    overflow: hidden;
    margin: .ui-space(8px) [] 0 .ui-space(12px) [];
    border-radius: 12px;
  }
  .preview h3 {
    margin: .ui-space(18px) [] 0 .ui-space(8px) [];
    font-size: .ui-font(23px) [];
  }
  .preview p {
    font-size: .ui-font(16px) [];
    line-height: 1.75;
    color: var(--landing-muted);
  }
  .preview .remind {
    margin: .ui-space(12px) [] 0;
    color: var(--landing-accent);
  }
  .link.b_btn {
    margin-top: .ui-space(12px) [];
    border-color: var(--landing-line);
  }
  .link small,
  .link :deep(.btn-chevron) {
    margin-left: auto;
  }
  .link small + :deep(.btn-chevron) {
    margin-left: 0;
  }
  @media (max-width: 1150px) {
    .finder,
    .previews {
      padding: .ui-space(16px) [];
    }
    .try .b_btn {
      padding: 0 .ui-space(6px) [];
    }
  }
  @media (max-width: 960px) {
    .try {
      gap: .ui-space(4px) [];
      font-size: .ui-font(12px) [];
    }
    .try .b_btn {
      padding: 0 .ui-space(5px) [];
    }
  }
  @media (max-width: 767px) {
    .showcase {
      display: block;
      padding: .ui-space(5px) [];
      border-radius: 20px;
    }
    .finder,
    .previews {
      border-radius: 15px;
      padding: .ui-space(12px) [];
    }
    .previews {
      margin-top: .ui-space(4px) [];
    }
    .finder .search-demo {
      padding: .ui-space(5px) [] .ui-space(5px) [] .ui-space(5px) [] .ui-space(10px) [];
      gap: .ui-space(6px) [];
      font-size: .ui-font(16px) [];
      border-radius: 12px;
    }
    .next {
      padding: 0 .ui-space(8px) [];
      min-height: .ui-control(32px) [];
      font-size: .ui-font(13px) [];
    }
    .meaning {
      font-size: .ui-font(13px) [];
    }
    .scope {
      margin: .ui-space(10px) [] 0 .ui-space(2px) [];
      padding-top: .ui-space(4px) [];
    }
    .try {
      margin-top: .ui-space(10px) [];
    }
    .results {
      min-height: .ui-layout(260px) [];
    }
    .hit.b_btn,
    .link.b_btn {
      padding: .ui-space(8px) [];
      font-size: .ui-font(14px) [];
      gap: .ui-space(7px) [];
    }
    .preview h3 {
      font-size: .ui-font(19px) [];
    }
    .preview p {
      font-size: .ui-font(14px) [];
    }
    small,
    .kind {
      font-size: .ui-font(12px) [];
    }
  }
  @media (min-width: 768px) and (max-width: 960px), (max-width: 440px) {
    .link:lang(en) small {
      display: none;
    }
  }
  @media (min-width: 768px) and (max-width: 960px), (max-width: 380px) {
    .next:lang(en) .next-full {
      display: none;
    }
    .next:lang(en) .next-short {
      display: inline;
    }
  }
  @media (max-width: 380px) {
    .try .b_btn {
      padding: 0 .ui-space(4px) [];
    }
    .count:lang(en) small,
    .prompt,
    .kind,
    .link small {
      display: none;
    }
  }
</style>
