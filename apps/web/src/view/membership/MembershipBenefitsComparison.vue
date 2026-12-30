<template>
  <BCard as="section" class="benefits-table" padding="0" radius="var(--ui-space-18, 18px)">
    <div class="member-panel" aria-hidden="true"></div>
    <table ref="table" tabindex="-1" aria-labelledby="membership-comparison">
      <colgroup>
        <col />
        <col class="standard-col" />
        <col class="member-col" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col"
            ><h2 id="membership-comparison">{{ t('membership.comparison') }}</h2></th
          >
          <th scope="col" class="standard">{{ t('membership.standard') }}</th>
          <th scope="col" class="member">
            <div>
              <SvgIcon :src="icon.growth.crown" :size="device.isMobile ? 17 : 20" aria-hidden="true" />
              <span>{{ t('membership.lifetimeLabel') }}</span>
            </div>
          </th>
        </tr>
      </thead>
      <tbody v-for="group in groups" :key="group.title">
        <tr class="group">
          <th scope="rowgroup" :colspan="device.isMobile ? 2 : 1">
            <div>
              <span><SvgIcon :src="group.icon" size="18" aria-hidden="true" />{{ group.title }}</span>
              <RouterLink v-if="group.guide && guide" class="guide" :to="guide">
                {{ t('aiGuide.heading') }}<SvgIcon :src="icon.arrow_right" size="13" aria-hidden="true" />
              </RouterLink>
            </div>
          </th>
          <td v-if="!device.isMobile" class="standard"></td>
          <td class="member"></td>
        </tr>
        <tr v-for="row in group.rows" :key="row.name">
          <th scope="row">
            <div
              ><span>{{ row.name }}</span
              ><small>{{ row.hint }}</small></div
            >
          </th>
          <td class="standard">
            <template v-if="row.standard">{{ row.standard }}</template>
            <span v-else class="none" role="img" :aria-label="t('membership.notIncluded')">—</span>
          </td>
          <td class="member">
            <i18n-t v-if="row.n" tag="span" class="value" :keypath="`membership.${row.member}`" scope="global">
              <template #n
                ><b>{{ row.n }}</b></template
              >
            </i18n-t>
            <span v-else class="value is-included">
              <SvgIcon :src="icon.organize.check" :size="device.isMobile ? 14 : 16" aria-hidden="true" />{{
                t(`membership.${row.member}`)
              }}
            </span>
          </td>
        </tr>
      </tbody>
      <tbody class="more">
        <tr>
          <th scope="row">
            <div>
              <span
                ><SvgIcon :src="icon.organize.spark" size="18" aria-hidden="true" />{{
                  t('membership.morePerks')
                }}</span
              ><small>{{ t('membership.morePerksHint') }}</small>
            </div>
          </th>
          <td class="standard">
            <span class="none" role="img" :aria-label="t('membership.notIncluded')">—</span>
          </td>
          <td class="member">
            <span class="value">{{ t('membership.morePerksReady') }}</span>
          </td>
        </tr>
      </tbody>
      <tfoot v-if="$slots.action">
        <tr>
          <td colspan="2"></td>
          <td class="member"><slot name="action" /></td>
        </tr>
      </tfoot>
    </table>
  </BCard>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { RouteLocationRaw } from 'vue-router';
  import { MAKEUP_WINDOW_DAYS } from '@lightnote/shared';
  import { manorModel } from '@lightnote/shared/manor';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { bookmarkStore } from '@/store';
  import icon from '@/config/icon';
  import { memberDailyTokens, memberStorage, memberToolLimits } from './membershipBenefits';
  import { dailySupplies } from './memberSupplies';

  defineProps<{ guide?: RouteLocationRaw | null }>();

  // member 是会员权益的文案 key，其中的数字单独加粗；没有数字的前面带对勾。standard 留空表示普通账号没有。
  type Benefit = { name: string; hint: string; standard?: string; member: string; n?: number | string };

  const { t, n } = useI18n();
  const device = bookmarkStore();
  const table = ref<HTMLTableElement>();
  function showBenefits() {
    table.value?.focus({ preventScroll: true });
    table.value?.scrollIntoView({
      block: 'start',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  defineExpose({ showBenefits });

  const groups = computed<{ title: string; icon: string; guide?: boolean; rows: Benefit[] }[]>(() => [
    {
      title: t('membership.groupWork'),
      icon: icon.ai.organize,
      guide: true,
      rows: [
        {
          name: t('membership.dailyAi'),
          hint: t(device.isMobile ? 'membership.dailyAiHintShort' : 'membership.dailyAiHint'),
          member: 'aiPerDay',
          n: n(memberDailyTokens),
        },
        {
          name: t('membership.autoCheck'),
          hint: t(device.isMobile ? 'membership.autoCheckHintShort' : 'membership.autoCheckHint'),
          standard: t('membership.manualCheck'),
          member: 'weeklyCheck',
        },
        {
          name: t('bookmarkMg.snapshot'),
          hint: t(device.isMobile ? 'membership.archiveHintShort' : 'membership.archiveHint'),
          standard: t('membership.archiveStandard'),
          member: 'archiveFilled',
        },
        {name:t('membership.tagBenefit'),hint:t('membership.tagHint'),standard:t('membership.manualTags'),member:'autoTagsBenefit'},
        ...(['bookmark', 'resource', 'workshop'] as const).map((tool) => ({
          name: t(`membership.${tool}`),
          hint: t(tool === 'bookmark' && !device.isMobile ? 'membership.bookmarkRuleLong' : `membership.${tool}Rule`),
          standard: t('membership.usesAiTokens'),
          member: 'freePerDay',
          n: memberToolLimits[tool],
        })),
      ],
    },
    {
      title: t('membership.groupSpace'),
      icon: icon.growth.storage,
      rows: [
        {
          name: t('membership.storage'),
          hint: t(device.isMobile ? 'membership.storageHintShort' : 'membership.storageHint'),
          standard: t('membership.expand'),
          member: 'storageAdded',
          n: memberStorage,
        },
        {
          name: t('membership.trash'),
          hint: t('membership.trashHint'),
          standard: t('membership.trashFrom', { n: 30 }),
          member: 'trashDays',
          n: 180,
        },
        {
          name: t('membership.noteHistory'),
          hint: t(device.isMobile ? 'membership.noteHistoryHintShort' : 'membership.noteHistoryHint'),
          standard: t('membership.noteVersions', { n: 20 }),
          member: 'noteVersions',
          n: 100,
        },
      ],
    },
    {
      title: t('membership.groupManor'),
      icon: icon.growth.tenure,
      rows: [
        {
          name: t('membership.appearance'),
          hint: t('membership.appearanceHint'),
          member: 'included',
        },
        {
          name: t('membership.manorSupply'),
          hint: t('membership.supplyHint', dailySupplies),
          standard: t('membership.manorSupplyStandard'),
          member: 'supplyPerDay',
          n: 1,
        },
        {
          name: t('membership.freeFishing'),
          hint: t('membership.freeFishingHint'),
          standard: t('membership.perDay', { n: manorModel.RULES.dailyFree }),
          member: 'perDay',
          n: manorModel.dailyCastLimit({ memberActive: true }),
        },
        {
          name: t('growth.dailySurprise'),
          hint: t('membership.surpriseHint'),
          standard: t('membership.surpriseStandard'),
          member: 'surprisePerDay',
          n: 1,
        },
        {
          name: t('membership.card'),
          hint: t('membership.cardHint', { days: MAKEUP_WINDOW_DAYS }),
          standard: t('membership.redeem'),
          member: 'cardPerMonth',
          n: 1,
        },
      ],
    },
  ]);
</script>

<style scoped lang="less">
  // 会员列是一整块凸出表格的深色底板，列宽只在这里定，底板、表头和单元格共用。
  .benefits-table {
    --member-width: 31.25%;
    --member-edge: var(--ui-space-20, 20px);
    --member-pad: var(--ui-space-28, 28px);
    --member-head: var(--ui-layout-58, 58px);
    --guide-border: #cbc8f4;
    position: relative;
    margin-block: var(--ui-space-12, 12px) var(--ui-space-18, 18px);
  }
  html[data-theme='night'] .benefits-table {
    --guide-border: #535678;
  }
  .member-panel {
    position: absolute;
    z-index: 1;
    inset-block: calc(-1 * var(--ui-space-14, 14px));
    right: var(--member-edge);
    box-sizing: border-box;
    width: calc(var(--member-width) - var(--member-edge));
    border: 1px solid var(--vip-edge);
    border-radius: var(--ui-space-18, 18px);
    background: linear-gradient(180deg, var(--vip-top), var(--vip-bottom));
    box-shadow: var(--vip-shadow);
  }
  table {
    position: relative;
    z-index: 2;
    width: 100%;
    border-spacing: 0;
    table-layout: fixed;
    scroll-margin-top: var(--ui-space-16, 16px);
  }
  .standard-col {
    width: 23.6%;
  }
  .member-col {
    width: var(--member-width);
  }
  th,
  td {
    box-sizing: border-box;
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    text-align: start;
    vertical-align: middle;
    font-size: var(--ui-font-14, 14px);
    font-weight: 400;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  th:first-child {
    padding-inline-start: var(--ui-space-30, 30px);
  }
  .standard {
    text-align: center;
    color: var(--text-color);
    border-inline-start: 1px solid var(--surface-divider-color);
    text-wrap: balance;
  }
  th.standard {
    font-weight: 650;
    font-size: var(--ui-font-16, 16px);
  }
  .none {
    color: var(--sub-text-color);
    opacity: 0.75;
  }
  .member {
    text-align: center;
    padding-inline: var(--member-pad) calc(var(--member-edge) + var(--member-pad));
    color: var(--vip-text);
  }
  .value {
    display: inline-flex;
    align-items: baseline;
    gap: var(--ui-space-5, 5px);

    b {
      color: var(--vip-number);
      font-size: var(--ui-font-21, 21px);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
    }
    > :first-child:not(b) {
      flex: none;
      align-self: center;
      color: var(--vip-number);
    }
  }

  // 表头吸在滚动容器顶部；会员列的表头自带底色，滚动时不透出下面的行。
  thead th {
    position: sticky;
    z-index: 3;
    top: 0;
    height: var(--member-head);
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--card-background);

    &:first-child {
      border-start-start-radius: var(--ui-space-18, 18px);
    }
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-20, 20px);
    line-height: 1.4;
  }
  thead .member {
    padding: 0;
    border-bottom: 0;
    background: none;

    > div {
      display: flex;
      align-items: center;
      gap: var(--ui-space-9, 9px);
      box-sizing: border-box;
      margin-right: var(--member-edge);
      justify-content: center;
      min-height: var(--member-head);
      border-bottom: 1px solid var(--vip-line);
      background: var(--vip-top);
      // 两侧补上底板描边，吸顶时边线不断开。
      box-shadow:
        inset 1px 0 var(--vip-edge),
        inset -1px 0 var(--vip-edge);
      color: var(--vip-number);
      font-size: var(--ui-font-17, 17px);
      font-weight: 700;
      letter-spacing: 0.02em;
    }
  }

  tbody tr:not(.group) > * {
    height: var(--ui-layout-50, 50px);
  }
  tbody tr:not(.group) + tr > *,
  .more tr > * {
    border-top: 1px solid var(--surface-divider-color);
  }
  // 会员列的分隔线只画在文字宽度内，不碰底板描边。
  tbody tr:not(.group) + tr > .member,
  .more .member,
  tfoot .member {
    border-top: 1px solid transparent;
    background: linear-gradient(var(--vip-line), var(--vip-line)) var(--member-pad) 0 /
      calc(100% - var(--member-edge) - 2 * var(--member-pad)) 1px no-repeat;
  }
  tbody + tbody .group > :not(.member) {
    border-top: 1px solid var(--surface-divider-color);
  }
  .group td {
    padding: 0;
  }
  .group th {
    padding-block: var(--ui-space-17, 17px) var(--ui-space-5, 5px);

    > div {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ui-space-6, 6px) var(--ui-space-14, 14px);
    }
    span {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      color: var(--workspace-purple-text);
      font-weight: 700;
    }
  }
  .guide {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
    box-sizing: border-box;
    min-height: var(--ui-layout-26, 26px);
    padding: 0 var(--ui-space-7, 7px) 0 var(--ui-space-11, 11px);
    border: 1px solid var(--guide-border);
    border-radius: 99px;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;

    // 胶囊本身不高，点击范围向外扩到便于点按的高度。
    &::after {
      position: absolute;
      inset: calc(-1 * var(--ui-space-9, 9px)) calc(-1 * var(--ui-space-4, 4px));
      content: '';
    }
    &:focus-visible {
      outline: 2px solid var(--workspace-purple-text);
      outline-offset: 2px;
    }
    @media (hover: hover) {
      &:hover {
        border-color: var(--workspace-purple-text);
        background: var(--workspace-purple-selected);
      }
    }
  }
  th[scope='row'] {
    > div {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--ui-space-2, 2px);
    }
    span {
      display: inline-flex;
      align-items: center;
      gap: var(--ui-space-6, 6px);
      font-size: var(--ui-font-15, 15px);
      font-weight: 650;
      line-height: 1.4;
    }
    small {
      color: var(--sub-text-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.45;
      text-wrap: pretty;
    }
  }
  .more {
    tr > * {
      height: var(--member-head);
    }
    th span > :first-child {
      color: var(--pass-gold);
    }
    .value {
      color: var(--vip-number);
    }
  }
  tfoot .member {
    padding-block: var(--ui-space-18, 18px) var(--ui-space-16, 16px);
  }

  .is-mobile .benefits-table {
    --member-width: calc(32.6vw + var(--member-edge));
    --member-edge: var(--ui-space-7, 7px);
    --member-pad: var(--ui-space-7, 7px);
    --member-head: var(--ui-layout-50, 50px);
    margin-block: var(--ui-space-8, 8px);

    .member-panel {
      inset-block: calc(-1 * var(--ui-space-8, 8px));
      border-radius: var(--ui-space-15, 15px);
    }
    .standard-col {
      width: 22vw;
    }
    th,
    td {
      padding: var(--ui-space-9, 9px) var(--ui-space-4, 4px);
      font-size: var(--ui-font-13, 13px);
    }
    th:first-child {
      padding-inline-start: var(--ui-space-14, 14px);
    }
    table {
      scroll-margin-top: var(--ui-space-10, 10px);
    }
    .standard {
      padding-inline: var(--ui-space-5, 5px);
      font-size: var(--ui-font-12, 12px);
    }
    th.standard {
      font-size: var(--ui-font-13, 13px);
    }
    td.member {
      padding-inline: var(--member-pad) calc(var(--member-edge) + var(--member-pad));
    }
    .group td {
      padding: 0;
    }
    th[scope='row'] {
      padding-right: var(--ui-space-8, 8px);
      small {
        font-size: var(--ui-font-12, 12px);
      }
    }
    .value {
      justify-content: center;
      flex-wrap: wrap;
      gap: 0 var(--ui-space-4, 4px);

      // 长文案自己换行，对勾留在同一行。
      &.is-included {
        flex-wrap: nowrap;
      }
      b {
        font-size: var(--ui-font-18, 18px);
      }
    }
    h2 {
      font-size: var(--ui-font-17, 17px);
    }
    thead .member {
      padding: 0;

      > div {
        gap: var(--ui-space-5, 5px);
        padding-inline-end: var(--ui-space-4, 4px);
        font-size: var(--ui-font-14, 14px);
        letter-spacing: 0;
      }
    }
    .group th {
      padding-block: var(--ui-space-16, 16px) var(--ui-space-5, 5px);
      > div {
        gap: var(--ui-space-6, 6px) var(--ui-space-9, 9px);
      }
    }
    th[scope='row'] span {
      font-size: var(--ui-font-14, 14px);
    }
  }
  @media (max-width: 350px) {
    .is-mobile .benefits-table {
      --member-pad: var(--ui-space-4, 4px);
      --member-width: calc(33.5vw + var(--member-edge));
      th[scope='row'] {
        padding-inline: var(--ui-space-10, 10px) var(--ui-space-5, 5px);
      }

      td.member {
        font-size: var(--ui-font-12, 12px);
      }
      .value b {
        font-size: var(--ui-font-16, 16px);
      }
      .standard {
        padding-inline: var(--ui-space-4, 4px);
      }
      .more th span > :first-child {
        display: none;
      }
      thead .member > div {
        padding-inline-end: var(--ui-space-2, 2px);
        font-size: var(--ui-font-13, 13px);
      }
    }
  }
</style>
