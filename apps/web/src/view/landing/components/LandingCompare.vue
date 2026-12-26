<template>
  <section id="compare" class="landing-block" tabindex="-1">
    <div class="landing-wrap">
      <h2>{{ t('landing.compare.title') }}</h2>
      <div class="landing-compare__top">
        <p class="landing-lead landing-phrases">{{ t('landing.compare.lead') }}</p>
        <BTabs
          v-model:active-tab="group"
          class="landing-tabs landing-compare__groups"
          variant="solid"
          :options="groups"
          :aria-label="t('landing.compare.groupLabel')"
        />
      </div>
      <div class="landing-compare__box">
        <table :key="group">
          <colgroup>
            <col class="is-topic" />
            <col class="is-us" />
            <col v-for="product in products" :key="product" />
          </colgroup>
          <thead>
            <tr>
              <td></td>
              <th scope="col" class="is-us">
                <span class="landing-compare__who"><img src="/favicon.svg" alt="" /></span
                >{{ t('landing.compare.products.us') }}
              </th>
              <th v-for="product in products" :key="product" scope="col">
                <span class="landing-compare__who" aria-hidden="true">
                  <SvgIcon v-if="TOOL_ICONS[product]" :src="TOOL_ICONS[product]" size="20" />
                  <template v-else>{{ initialOf(product) }}</template>
                </span>
                <span class="landing-compare__name"
                  >{{ nameOf(product)
                  }}<span v-if="product === 'raindrop'" class="landing-only-desktop">.io</span></span
                >
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, index) in rows"
              :key="row.key"
              :class="{ 'is-current': row.key === currentRow.key }"
              :style="{ '--landing-row': index }"
              @click="picked = row.key"
            >
              <th scope="row">
                <BButton
                  class="landing-compare__pick landing-only-mobile"
                  :aria-pressed="row.key === currentRow.key"
                  aria-controls="landing-compare-detail"
                  :aria-label="`${t('landing.compare.detail')}: ${plain(cell(row.key, 'title'))}`"
                />
                <SvgIcon class="landing-compare__icon" :src="row.icon" size="38" aria-hidden="true" />
                <b>{{ cell(row.key, 'title') }}</b>
                <small>{{ cell(row.key, 'desc') }}</small>
              </th>
              <td v-for="product in ['us', ...products]" :key="product" :class="{ 'is-us': product === 'us' }">
                <LandingVerdict
                  :yes="has(row, product)"
                  :label="t(`landing.compare.${has(row, product) ? 'yes' : 'no'}`)"
                />
                <div>
                  {{ cell(row.key, product) }}
                  <small v-if="product === 'us'">{{ cell(row.key, 'usNote') }}</small>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 手机上几家同屏只看勾叉，点哪一行，下面就写哪一行的说明。 -->
      <div id="landing-compare-detail" class="landing-compare__detail landing-only-mobile" aria-live="polite">
        <h3>
          {{ cell(currentRow.key, 'title') }}<small>{{ t('landing.compare.peekHint') }}</small>
        </h3>
        <dl>
          <div v-for="product in ['us', ...products]" :key="product" :class="{ 'is-us': product === 'us' }">
            <dt>{{ nameOf(product) }}{{ product === 'raindrop' ? '.io' : '' }}</dt>
            <dd>
              {{ cell(currentRow.key, product) }}
              <small v-if="product === 'us'">{{ cell(currentRow.key, 'usNote') }}</small>
            </dd>
          </div>
        </dl>
      </div>

      <template v-if="group === 'peer'">
        <div class="landing-compare__same">
          <LandingVerdict yes />
          <p>{{ t('landing.compare.peerSame') }}</p>
        </div>
        <p class="landing-compare__source">{{ t('landing.compare.peerSource') }}</p>
      </template>
      <p v-else class="landing-compare__source">{{ t('landing.compare.toolSource') }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import LandingVerdict from './LandingVerdict.vue';

  type CompareGroup = 'peer' | 'tool';
  interface CompareRow {
    key: string;
    icon: string;
    /** 除轻笺外，也做得到这一项的产品；其余为「没有」。 */
    also: string[];
    /** 只在某一组里出现：另一组的产品全都支持，没有可比性。 */
    only?: CompareGroup;
  }

  const { t } = useI18n();
  const PRODUCTS: Record<CompareGroup, string[]> = {
    peer: ['notion', 'yinxiang', 'cubox', 'raindrop'],
    tool: ['browser', 'noteApp', 'drive', 'todoApp'],
  };
  const TOOL_ICONS: Record<string, string> = {
    browser: icon.resource.bookmark,
    noteApp: icon.resource.note,
    drive: icon.resource.cloud,
    todoApp: icon.todoWorkspace.checkSquare,
  };
  const ROWS: CompareRow[] = [
    { key: 'tags', icon: icon.resource.tagEmblem, also: [] },
    { key: 'files', icon: icon.resource.cloudEmblem, also: ['raindrop', 'drive'] },
    { key: 'todos', icon: icon.todoWorkspace.emblem, also: ['notion', 'yinxiang', 'todoApp'] },
    { key: 'notes', icon: icon.noteTree.libraryEmblem, also: ['notion', 'yinxiang', 'noteApp'] },
    { key: 'pages', icon: icon.resource.bookmarkEmblem, also: ['noteApp'], only: 'tool' },
  ];

  const group = ref<CompareGroup>('peer');
  const picked = ref(ROWS[0].key);
  const groups = computed(() =>
    (['peer', 'tool'] as const).map((key) => ({ key, label: t(`landing.compare.${key}`) })),
  );
  const products = computed(() => PRODUCTS[group.value]);
  const rows = computed(() => ROWS.filter((row) => !row.only || row.only === group.value));
  const currentRow = computed(() => rows.value.find((row) => row.key === picked.value) ?? rows.value[0]);

  const has = (row: CompareRow, product: string) => product === 'us' || row.also.includes(product);
  const cell = (row: string, column: string) => t(`landing.compare.${row}.${column}`);
  const nameOf = (product: string) => t(`landing.compare.products.${product}`);
  const initialOf = (product: string) =>
    product === 'yinxiang' ? t('landing.compare.products.yinxiangMark') : nameOf(product).charAt(0);
  const plain = (value: string) => value.replaceAll('\u200B', '');
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-compare__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(20px) [] .ui-space(40px) [];
    margin-top: .ui-space(14px) [];

    .landing-lead {
      margin: 0;
    }
  }

  .landing-compare__groups.landing-tabs {
    flex: none;
    width: auto;

    :deep(.tab) {
      padding: 0 .ui-space(24px) [];
      white-space: nowrap;
    }
  }

  /* 轻笺一列是贯穿面板的品牌立柱。 */
  .landing-compare__box {
    --landing-topic-width: 23%;
    --landing-us-width: 23%;

    position: relative;
    isolation: isolate;
    margin-top: .ui-space(24px) [];
    padding: .ui-space(16px) [] 0;

    &::before,
    &::after {
      content: '';
      position: absolute;
      z-index: -1;
    }

    &::before {
      inset: 16px 0;
      border-radius: 28px;
      background: linear-gradient(150deg, var(--landing-sky), var(--landing-canvas));
    }

    &::after {
      inset-block: 0;
      left: var(--landing-topic-width);
      width: var(--landing-us-width);
      border-radius: 26px;
      background:
        radial-gradient(130% 190px at 50% 0, rgba(255, 255, 255, 0.2), transparent),
        linear-gradient(180deg, #6157ea, #453cb8);
      box-shadow: 0 34px 60px -30px rgba(66, 56, 180, 0.8);
    }
  }

  table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    table-layout: fixed;
    font-size: .ui-font(14px) [];
    line-height: 1.5;
    text-align: center;
  }

  col.is-topic {
    width: var(--landing-topic-width);
  }

  col.is-us {
    width: var(--landing-us-width);
  }

  th,
  td {
    padding: .ui-space(14px) [] .ui-space(10px) [] .ui-space(13px) [];
    border-top: 1px solid var(--landing-line);
    color: var(--landing-muted);
    font-weight: 400;
    vertical-align: top;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }

  th {
    color: var(--landing-ink);
  }

  thead th,
  thead td {
    padding-block: .ui-space(16px) [] .ui-space(14px) [];
    border-top: 0;
    font-size: .ui-font(15px) [];
    font-weight: 700;
    vertical-align: bottom;
  }

  .landing-compare__who {
    display: grid;
    place-items: center;
    width: .ui-layout(40px) [];
    height: .ui-control(40px) [];
    margin: 0 auto .ui-space(9px) [];
    border-radius: 12px;
    background: var(--landing-tab);
    box-shadow: var(--landing-lift);
    color: var(--landing-muted);
    font-size: .ui-font(17px) [];
    font-weight: 700;
  }

  tbody th {
    position: relative;
    padding-left: .ui-space(82px) [];
    text-align: left;
    vertical-align: middle;

    b,
    small {
      display: block;
    }

    b {
      font-size: .ui-font(16px) [];
      line-height: 1.45;
    }

    small {
      color: var(--landing-muted);
      font-size: .ui-font(13.5px) [];
    }
  }

  .landing-compare__icon {
    position: absolute;
    top: 50%;
    left: 28px;
    transform: translateY(-50%);
  }

  .is-us {
    padding-inline: .ui-space(16px) [];
    border-color: rgba(255, 255, 255, 0.18);
    color: #fff;

    > div {
      font-size: .ui-font(16px) [];
      font-weight: 700;
    }

    small {
      display: block;
      margin-top: .ui-space(2px) [];
      color: #e4e2ff;
      font-size: .ui-font(13.5px) [];
      font-weight: 400;
      line-height: 1.5;
    }

    .landing-verdict {
      background: #fff;
      color: #5046cf;
    }
  }

  thead .is-us {
    padding-top: .ui-space(10px) [];
    font-size: .ui-font(20px) [];

    .landing-compare__who {
      width: .ui-layout(48px) [];
      height: .ui-control(48px) [];
      border-radius: 14px;
      background: #fff;
      box-shadow: 0 8px 20px -8px rgba(20, 14, 90, 0.5);
    }

    img {
      width: .ui-layout(32px) [];
      height: .ui-control(32px) [];
    }
  }

  tbody .landing-verdict {
    margin: 0 auto .ui-space(5px) [];
    animation: landing-verdict-in 0.26s cubic-bezier(0.2, 1.4, 0.5, 1) backwards;
    animation-delay: calc(var(--landing-row) * 35ms);
  }

  @keyframes landing-verdict-in {
    from {
      opacity: 0;
      transform: scale(0.5);
    }
  }

  .landing-compare__same {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(20px) [];
    font-size: .ui-font(15px) [];
    line-height: 1.73;
  }

  .landing-compare__source {
    margin-top: .ui-space(16px) [];
    color: var(--landing-muted);
    font-size: .ui-font(14px) [];

    .landing-compare__same + & {
      margin-top: .ui-space(8px) [];
    }
  }

  @media (max-width: 1180px) {
    .landing-compare__box {
      --landing-topic-width: 21%;
    }

    th,
    td {
      padding-inline: .ui-space(7px) [];
    }

    tbody th {
      padding-left: .ui-space(62px) [];

      b {
        font-size: .ui-font(15px) [];
      }
    }

    .landing-compare__icon {
      left: 16px;
      width: .ui-layout(34px) [] !important;
      height: .ui-control(34px) [] !important;
    }

    .is-us {
      padding-inline: .ui-space(10px) [];
    }
  }

  @media (max-width: 900px) {
    .landing-compare__box {
      --landing-topic-width: 19%;
      --landing-us-width: 25%;
    }

    th,
    td {
      padding-inline: .ui-space(4px) [];
    }

    thead th {
      font-size: .ui-font(14px) [];
    }

    tbody th {
      padding: .ui-space(16px) [] .ui-space(6px) [] .ui-space(16px) [] .ui-space(14px) [];

      small {
        display: none;
      }
    }

    .landing-compare__icon {
      position: static;
      margin-bottom: .ui-space(8px) [];
      transform: none;
    }
  }

  @media (max-width: 767px) {
    .landing-compare__top {
      flex-direction: column;
      align-items: stretch;
    }

    .landing-compare__groups.landing-tabs {
      width: 100%;

      :deep(.tab) {
        padding: 0 .ui-space(8px) [];
      }
    }

    .landing-compare__box {
      --landing-topic-width: 22%;
      --landing-us-width: 17%;

      margin-top: .ui-space(18px) [];
      padding: .ui-space(12px) [] 0;

      &::before {
        inset: 12px 0;
        border-radius: 22px;
      }

      &::after {
        border-radius: 20px;
      }
    }

    th,
    td {
      padding: 0 .ui-space(2px) [];
      vertical-align: middle;
    }

    td > div {
      display: none;
    }

    thead th,
    thead td {
      padding-block: .ui-space(14px) [] .ui-space(12px) [];
      font-size: .ui-font(11px) [];
      line-height: 1.35;
      vertical-align: top;
    }

    thead .is-us {
      padding-top: .ui-space(10px) [];
      font-size: .ui-font(14px) [];

      &:lang(en) {
        font-size: .ui-font(11px) [];
      }

      .landing-compare__who {
        width: .ui-layout(38px) [];
        height: .ui-control(38px) [];
        margin-bottom: .ui-space(6px) [];
        border-radius: 11px;
      }

      img {
        width: .ui-layout(26px) [];
        height: .ui-control(26px) [];
      }
    }

    .landing-compare__who {
      width: .ui-layout(34px) [];
      height: .ui-control(34px) [];
      margin-bottom: .ui-space(7px) [];
      border-radius: 10px;
      font-size: .ui-font(15px) [];
    }

    .landing-compare__name {
      display: block;
      margin-inline: calc(-1 * var(--ui-space-6, 6px));
      letter-spacing: -0.02em;
      overflow-wrap: normal;
    }

    tbody {
      tr {
        cursor: pointer;
      }

      th {
        height: .ui-control(76px) [];
        padding: .ui-space(9px) [] 0 .ui-space(9px) [] .ui-space(11px) [];

        b {
          font-size: .ui-font(13.5px) [];
          line-height: 1.35;
        }
      }

      .landing-verdict {
        width: .ui-layout(28px) [];
        height: .ui-control(28px) [];
        margin: auto;
      }
    }

    .landing-compare__icon {
      width: .ui-layout(24px) [] !important;
      height: .ui-control(24px) [] !important;
      margin-bottom: .ui-space(3px) [];
    }

    .landing-compare__pick.b_btn {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      padding: 0;
      border: 0;
      border-radius: 12px;
      background: transparent;
    }

    .is-current {
      th,
      td {
        background: rgba(91, 84, 229, 0.11);
      }

      .is-us {
        background: rgba(255, 255, 255, 0.14);
      }

      b {
        color: var(--landing-accent);
      }
    }

    .landing-compare__detail {
      margin-top: .ui-space(14px) [];
      padding: .ui-space(15px) [] .ui-space(16px) [] .ui-space(16px) [];
      border: 1px solid var(--landing-line);
      border-radius: 18px;
      background: var(--landing-card);
      box-shadow: var(--landing-lift);

      h3 {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: .ui-space(10px) [];
        font-size: .ui-font(15px) [];
      }

      h3 small {
        color: var(--landing-muted);
        font-size: .ui-font(13px) [];
        font-weight: 400;
      }

      dl > div {
        display: grid;
        grid-template-columns: .ui-layout(86px) [] minmax(0, 1fr);
        gap: .ui-space(10px) [];
        margin-top: .ui-space(9px) [];
        font-size: .ui-font(14px) [];
        line-height: 1.5;
      }

      dt {
        color: var(--landing-muted);
      }

      dd {
        word-break: keep-all;
        overflow-wrap: anywhere;
      }

      .is-us {
        padding: 0;

        dt,
        dd {
          color: var(--landing-accent);
          font-weight: 700;
        }

        small {
          margin: 0;
          color: var(--landing-muted);
          font-size: .ui-font(13px) [];
        }
      }
    }
  }

  @media (max-width: 345px) {
    tbody th b {
      font-size: .ui-font(12.5px) [];
    }

    .landing-compare__name {
      font-size: .ui-font(10px) [];
    }
  }
</style>
