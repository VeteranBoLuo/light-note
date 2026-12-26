<template>
  <section id="gather" class="landing-block landing-gather" tabindex="-1">
    <div class="landing-wrap">
      <h2>{{ t('landing.gather.title') }}</h2>
      <p class="landing-lead">{{ t('landing.gather.lead') }}</p>
      <BTabs
        v-model:active-tab="active"
        class="landing-gather__index"
        variant="solid"
        :options="tags"
        :aria-label="t('landing.gather.tabsLabel')"
        @select="switched = true"
      >
        <template #label="{ tab }">
          <SvgIcon class="landing-gather__tag" :src="icon.resource.tag" size="17" aria-hidden="true" />{{ tab.label }}
        </template>
      </BTabs>
      <div :key="active" :class="['landing-gather__folder', { 'is-swapped': switched }]" role="tabpanel">
        <div class="landing-sheet landing-gather__note">
          <h3 class="landing-sheet__kind">
            <SvgIcon :src="icon.noteTree.libraryEmblem" size="22" aria-hidden="true" />{{ t('landing.gather.note') }}
          </h3>
          <figure>
            <LandingLakeMap v-if="active === 'lake'" />
            <ul v-else-if="active === 'travel'" class="landing-gather__pack">
              <li v-for="[key, packed] in PACK" :key="key" :class="{ 'is-packed': packed }">
                <span><SvgIcon v-if="packed" :src="icon.pwa.check" size="15" aria-hidden="true" /></span>
                {{ t(`landing.gather.travel.pack.${key}`) }}
              </li>
            </ul>
            <img v-else src="/brand-scenes/autumn-vista.webp" alt="" loading="lazy" draggable="false" />
          </figure>
          <b>{{ text('noteTitle') }}</b>
          <p>{{ text('noteText') }}</p>
        </div>
        <div class="landing-sheet">
          <h3 class="landing-sheet__kind">
            <SvgIcon :src="icon.resource.bookmarkEmblem" size="22" aria-hidden="true" />{{
              t('landing.gather.bookmark')
            }}
          </h3>
          <ul class="landing-gather__sites">
            <li v-for="(site, index) in sample.sites" :key="site.host">
              <span :style="{ background: site.color }" aria-hidden="true">{{ text(`site${index + 1}.mark`) }}</span>
              <b>{{ text(`site${index + 1}.title`) }}</b>
              <small>{{ site.host }}</small>
            </li>
          </ul>
        </div>
        <div class="landing-gather__pair">
          <div class="landing-sheet">
            <h3 class="landing-sheet__kind">
              <SvgIcon :src="icon.resource.cloudEmblem" size="22" aria-hidden="true" />{{ t('landing.gather.file') }}
            </h3>
            <ul class="landing-rows">
              <li v-for="(size, index) in sample.fileSizes" :key="size">
                <SvgIcon
                  :src="getFileFormatIcon({ fileName: text(`file${index + 1}`) })"
                  size="34"
                  aria-hidden="true"
                />
                <div>
                  <b>{{ text(`file${index + 1}`) }}</b>
                  <small>{{ size }}</small>
                </div>
              </li>
            </ul>
          </div>
          <div class="landing-sheet">
            <h3 class="landing-sheet__kind">
              <SvgIcon :src="icon.todoWorkspace.emblem" size="22" aria-hidden="true" />{{ t('landing.gather.todo') }}
            </h3>
            <ul class="landing-rows">
              <li v-for="index in 2" :key="index">
                <span class="landing-rows__ring" aria-hidden="true"></span>
                <div>
                  <b>{{ text(`todo${index}.title`) }}</b>
                  <small>{{ text(`todo${index}.time`) }}</small>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { getFileFormatIcon } from '@/utils/fileIcon.ts';
  import LandingLakeMap from './LandingLakeMap.vue';

  const { t } = useI18n();

  /** 与首屏截图同一组示例；这里只放不随语言变化的部分，文字在语言包 landing.gather 下。 */
  const SAMPLES: Record<string, { sites: { host: string; color: string }[]; fileSizes: string[] }> = {
    lake: {
      sites: [
        { host: 'openstreetmap.org', color: '#2f9e6e' },
        { host: 'zhejiangmuseum.com', color: '#b4552d' },
        { host: 'weather.com.cn', color: '#2f7fd6' },
      ],
      fileSizes: ['396 KB', '720 B'],
    },
    travel: {
      sites: [
        { host: 'hzmetro.com', color: '#c2410c' },
        { host: 'weather.com.cn', color: '#2f7fd6' },
        { host: 'openstreetmap.org', color: '#2f9e6e' },
      ],
      fileSizes: ['14 KB', '128 KB'],
    },
    photo: {
      sites: [
        { host: 'unsplash.com', color: '#4b5563' },
        { host: 'pexels.com', color: '#0f8f7e' },
        { host: 'colorbrewer2.org', color: '#8b5cf6' },
      ],
      fileSizes: ['690 B', '2.4 MB'],
    },
  };
  const PACK: [string, boolean][] = [
    ['jacket', true],
    ['power', false],
    ['water', true],
    ['map', false],
    ['umbrella', true],
    ['card', false],
  ];

  const active = ref('lake');
  const switched = ref(false);
  const sample = computed(() => SAMPLES[active.value]);
  const tags = computed(() => Object.keys(SAMPLES).map((key) => ({ key, label: t(`landing.gather.${key}.name`) })));
  const text = (key: string) => t(`landing.gather.${active.value}.${key}`);
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-gather {
    --landing-block-top: clamp(var(--ui-space-48, 48px), 5vw, var(--ui-space-72, 72px));
  }

  /* 标签是卡夹上的索引签，签下是这件事的全部资料。 */
  .landing-gather__index.tab-container {
    display: flex;
    align-items: flex-end;
    gap: .ui-space(6px) [];
    width: auto;
    margin-top: .ui-space(34px) [];
    padding: 0 0 0 .ui-space(26px) [];
    overflow: visible;
    border: 0;
    border-radius: 0;
    background: transparent;

    :deep(.tab) {
      position: relative;
      min-width: 0;
      min-height: .ui-control(46px) [];
      padding: 0 .ui-space(22px) [];
      border: 0;
      border-radius: 14px 14px 0 0;
      background: var(--landing-folder-idle);
      color: var(--landing-muted);
      box-shadow: none;
      font-size: .ui-font(16px) [];
      font-weight: 700;

      > span {
        display: inline-flex;
        align-items: center;
        gap: .ui-space(8px) [];
        white-space: nowrap;
      }

      &:hover {
        color: var(--landing-folder-ink);
      }

      &.is-active {
        min-height: .ui-control(56px) [];
        background: var(--landing-folder);
        color: var(--landing-folder-ink);
        font-size: .ui-font(18px) [];

        &::before,
        &::after {
          content: '';
          position: absolute;
          bottom: 0;
          width: .ui-layout(14px) [];
          height: .ui-layout(14px) [];
          background: radial-gradient(circle at 0 0, transparent 13.5px, var(--landing-folder) 14px);
        }

        &::before {
          right: 100%;
        }

        &::after {
          left: 100%;
          transform: scaleX(-1);
        }
      }
    }
  }

  .landing-gather__folder {
    display: grid;
    grid-template: auto 1fr / minmax(0, 5fr) minmax(0, 7fr);
    gap: .ui-space(16px) [];
    padding: .ui-space(20px) [];
    border-radius: 24px;
    background: var(--landing-folder);

    &.is-swapped .landing-sheet {
      animation: landing-sheet-in 0.24s ease-out;
    }
  }

  @keyframes landing-sheet-in {
    from {
      opacity: 0.25;
      transform: translateY(6px);
    }
  }

  .landing-gather__note {
    display: flex;
    flex-direction: column;
    grid-row: 1 / 3;

    figure {
      height: .ui-layout(196px) [];
      overflow: hidden;
      border-radius: 10px;
      background: var(--landing-canvas);
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    > b {
      margin-top: .ui-space(18px) [];
      font-size: .ui-font(20px) [];
      line-height: 1.5;
    }

    > p {
      margin-top: .ui-space(6px) [];
      color: var(--landing-muted);
    }
  }

  .landing-gather__pack {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: center;
    gap: .ui-space(16px) [] .ui-space(12px) [];
    height: 100%;
    padding: 0 .ui-space(26px) [];

    li {
      display: flex;
      align-items: center;
      gap: .ui-space(10px) [];
    }

    span {
      display: grid;
      flex: none;
      place-items: center;
      width: .ui-layout(18px) [];
      height: .ui-layout(18px) [];
      border: 1.5px solid var(--landing-muted);
      border-radius: 5px;
      color: #fff;
    }

    .is-packed {
      color: var(--landing-muted);

      span {
        border-color: var(--button-primary-bg);
        background: var(--button-primary-bg);
      }
    }
  }

  .landing-gather__sites {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: .ui-space(12px) [];

    li {
      min-width: 0;
      padding: .ui-space(14px) [];
      border-radius: 10px;
      background: var(--landing-canvas);
    }

    span {
      display: grid;
      place-items: center;
      width: .ui-layout(32px) [];
      height: .ui-control(32px) [];
      margin-bottom: .ui-space(12px) [];
      border-radius: 9px;
      color: #fff;
      font-size: .ui-font(15px) [];
      font-weight: 700;
    }

    b,
    small {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 1.5;
    }

    b {
      font-size: .ui-font(15px) [];
    }

    small {
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
    }
  }

  .landing-gather__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: .ui-space(16px) [];
  }

  @media (max-width: 900px) {
    .landing-gather__folder {
      grid-template: none / minmax(0, 1fr);
    }

    .landing-gather__note {
      grid-row: auto;
    }
  }

  @media (max-width: 767px) {
    .landing-gather {
      --landing-block-top: .ui-space(76px) [];
    }

    .landing-gather__index.tab-container {
      justify-content: center;
      gap: .ui-space(4px) [];
      margin-top: .ui-space(26px) [];
      padding: 0;

      :deep(.tab) {
        padding: 0 .ui-space(13px) [];
        font-size: .ui-font(15px) [];

        &.is-active {
          min-height: .ui-control(52px) [];
          font-size: .ui-font(16px) [];
        }

        .landing-gather__tag {
          display: none;
        }
      }
    }

    .landing-gather__folder {
      gap: .ui-space(12px) [];
      padding: .ui-space(12px) [];
      border-radius: 20px;
    }

    .landing-gather__note {
      figure {
        height: .ui-layout(160px) [];
      }

      > b {
        margin-top: .ui-space(14px) [];
        font-size: .ui-font(18px) [];
      }
    }

    .landing-gather__sites {
      grid-template-columns: minmax(0, 1fr);

      li {
        display: grid;
        grid-template-columns: .ui-layout(34px) [] minmax(0, 1fr);
        gap: 0 .ui-space(12px) [];
        padding: 0;
        background: none;
      }

      li:nth-child(3) {
        display: none;
      }

      span {
        grid-row: 1 / 3;
        align-self: center;
        margin: 0;
      }
    }

    .landing-gather__pair {
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(12px) [];
    }
  }
</style>
