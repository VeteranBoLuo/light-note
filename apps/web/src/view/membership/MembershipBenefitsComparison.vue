<template>
  <BCard as="section" class="benefits-table" padding="0" radius="var(--ui-space-18, 18px)">
    <table>
      <colgroup>
        <col />
        <col class="standard-col" />
        <col class="member-col" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col"
            ><h2>{{ t('membership.comparison') }}</h2></th
          >
          <th scope="col">{{ t('membership.standard') }}</th>
          <th scope="col" class="member"
            ><SvgIcon :src="icon.growth.crown" size="18" aria-hidden="true" />{{ t('membership.lifetimeLabel') }}</th
          >
        </tr>
      </thead>
      <tbody v-for="group in groups" :key="group.title">
        <tr class="group">
          <th scope="rowgroup" colspan="2"
            ><span><SvgIcon :src="group.icon" size="18" aria-hidden="true" />{{ group.title }}</span></th
          >
          <td class="member"></td>
        </tr>
        <tr v-for="row in group.rows" :key="row.name">
          <th scope="row">
            <div
              ><span>{{ row.name }}</span
              ><small v-if="row.hint">{{ row.hint }}</small></div
            >
          </th>
          <td>{{ row.standard }}</td>
          <td class="member">
            <i18n-t :keypath="`membership.${row.member}`" scope="global">
              <template #n
                ><b>{{ row.n }}</b></template
              >
            </i18n-t>
          </td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td :colspan="$slots.action ? 2 : 3">{{ t('membership.resourceFallback') }}<slot name="guide" /></td>
          <td v-if="$slots.action" class="member"><slot name="action" /></td>
        </tr>
      </tfoot>
    </table>
  </BCard>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { MAKEUP_WINDOW_DAYS } from '@lightnote/shared';
  import { manorModel } from '@lightnote/shared/manor';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { memberDailyTokens, memberStorage, memberToolLimits } from './membershipBenefits';
  import { dailySupplies } from './memberSupplies';

  // member 是会员权益的文案 key，其中的数字单独加粗。
  type Benefit = { name: string; hint?: string; standard: string; member: string; n?: number | string };

  const { t, n } = useI18n();
  const groups = computed<{ title: string; icon: string; rows: Benefit[] }[]>(() => [
    {
      title: t('membership.groupWork'),
      icon: icon.ai.organize,
      rows: [
        {
          name: t('membership.dailyAi'),
          hint: t('membership.dailyAiHint'),
          standard: t('membership.notIncluded'),
          member: 'aiPerDay',
          n: n(memberDailyTokens),
        },
        {
          name: t('membership.autoCheck'),
          hint: t('membership.autoCheckHint'),
          standard: t('membership.manualCheck'),
          member: 'weeklyCheck',
        },
        ...(['bookmark', 'resource', 'workshop'] as const).map((tool) => ({
          name: t(`membership.${tool}`),
          hint: t(`membership.${tool}Rule`),
          standard: t('membership.regularPricing'),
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
          hint: t('membership.storageHint'),
          standard: t('membership.expand'),
          member: 'storageAdded',
          n: memberStorage,
        },
        {
          name: t('membership.trash'),
          hint: t('membership.trashHint'),
          standard: t('membership.byLevel'),
          member: 'trashDays',
          n: 180,
        },
        {
          name: t('membership.noteHistory'),
          hint: t('membership.noteHistoryHint'),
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
          standard: t('membership.notIncluded'),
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
          standard: t('membership.perDay', { n: manorModel.RULES.dailyFree }),
          member: 'perDay',
          n: manorModel.dailyCastLimit({ memberActive: true }),
        },
        {
          name: t('growth.dailySurprise'),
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
  .benefits-table {
    --member-bg: #fdf7ec;
    --member-line: #f2e5ce;
    --member-text: #6d4224;
    // 表头要吸在滚动容器顶部，clip 只裁圆角、不另建滚动层；旧浏览器退回普通表头。
    overflow: hidden;
    overflow: clip;
  }
  html[data-theme='night'] .benefits-table {
    --member-bg: #3c3130;
    --member-line: #51423d;
    --member-text: #f1d0a0;
  }
  table {
    width: 100%;
    border-spacing: 0;
    table-layout: fixed;
  }
  .standard-col {
    width: 21%;
  }
  .member-col {
    width: 34%;
  }
  th,
  td {
    padding: var(--ui-space-10, 10px) var(--ui-space-28, 28px);
    text-align: start;
    vertical-align: middle;
    font-size: var(--ui-font-14, 14px);
    font-weight: 400;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  td {
    color: var(--sub-text-color);
  }
  .member {
    background: var(--member-bg);
    color: var(--member-text);
    font-weight: 500;
  }
  .member b {
    font-size: var(--ui-font-18, 18px);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  thead th {
    position: sticky;
    z-index: 2;
    top: 0;
    height: var(--ui-control-40, 40px);
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--card-background);
    color: var(--sub-text-color);
  }
  h2 {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-20, 20px);
    line-height: 1.4;
  }
  thead .member {
    border-bottom-color: transparent;
    background: linear-gradient(100deg, #2b1933, #472c45);
    color: #ffe5b5;
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
    letter-spacing: 0.02em;

    > :first-child {
      display: inline-block;
      margin-inline-end: var(--ui-space-8, 8px);
      vertical-align: -3px;
    }
  }
  tbody tr:not(.group) > * {
    box-sizing: border-box;
    height: var(--ui-control-48, 48px);
  }
  tbody tr + tr > * {
    border-top: 1px solid var(--surface-divider-color);
  }
  tbody tr + tr > .member {
    border-top-color: var(--member-line);
  }
  tbody .group + tr > * {
    border-top: 0;
  }
  .group th {
    padding-block: var(--ui-space-22, 22px) var(--ui-space-8, 8px);

    > span {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      color: var(--workspace-purple-text);
      font-weight: 600;
    }
  }
  th[scope='row'] {
    color: var(--text-color);
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;

    small {
      display: block;
      margin-top: var(--ui-space-1, 1px);
      color: var(--sub-text-color);
      font-size: var(--ui-font-12, 12px);
      font-weight: 400;
    }
  }
  tfoot td {
    padding-block: var(--ui-space-20, 20px);
    border-top: 1px solid var(--surface-divider-color);
    font-size: var(--ui-font-12, 12px);

    &.member {
      border-top-color: var(--member-line);
    }
    :slotted(.member-link) {
      margin-inline-start: var(--ui-space-12, 12px);
      font-size: var(--ui-font-12, 12px);
    }
  }
  @media (min-width: 1100px) {
    th[scope='row'] {
      > div {
        display: grid;
        grid-template-columns: var(--ui-layout-148, 148px) minmax(0, 1fr);
        align-items: baseline;
        gap: var(--ui-space-12, 12px);
      }
      small {
        margin: 0;
        font-size: var(--ui-font-13, 13px);
      }
    }
  }
  .is-mobile .benefits-table {
    .standard-col {
      width: 25%;
    }
    .member-col {
      width: 35%;
    }
    th,
    td {
      padding: var(--ui-space-10, 10px) var(--ui-space-6, 6px) var(--ui-space-10, 10px) var(--ui-space-12, 12px);
      font-size: var(--ui-font-13, 13px);
    }
    tbody td:not(.member),
    thead th:nth-child(2) {
      padding-inline: var(--ui-space-4, 4px);
      font-size: var(--ui-font-12, 12px);
    }
    h2 {
      font-size: var(--ui-font-17, 17px);
    }
    .member b {
      font-size: var(--ui-font-16, 16px);
    }
    th[scope='row'] {
      font-size: var(--ui-font-14, 14px);
    }
    .group th {
      padding-block: var(--ui-space-18, 18px) var(--ui-space-8, 8px);
    }
    tfoot td {
      padding: var(--ui-space-14, 14px) var(--ui-space-12, 12px);
    }
    tfoot :slotted(.member-link) {
      display: flex;
      width: fit-content;
      min-height: var(--ui-control-40, 40px);
      margin: 0 0 calc(-1 * var(--ui-space-10, 10px));
    }
  }
  @media (max-width: 340px) {
    .is-mobile .benefits-table {
      .member-col {
        width: 36%;
      }
      tbody .member {
        padding-inline: var(--ui-space-10, 10px) var(--ui-space-2, 2px);
        font-size: var(--ui-font-12, 12px);
      }
      .member b {
        font-size: var(--ui-font-14, 14px);
      }
    }
  }
</style>
