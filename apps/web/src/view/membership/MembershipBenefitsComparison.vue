<template>
  <section
    class="membership-benefits"
    :class="{ 'membership-benefits--wide': device.isDesktop }"
    aria-labelledby="member-benefits-title"
  >
    <h2 id="member-benefits-title">{{ t('membership.comparison') }}</h2>
    <BCard as="section" class="daily-benefits" padding="0" aria-labelledby="member-benefits-daily">
      <header class="benefit-heading daily-heading">
        <span class="heading-icon"><SvgIcon :src="icon.todoWorkspace.calendar" size="18" aria-hidden="true" /></span>
        <h3 id="member-benefits-daily">{{ t('membership.daily') }}</h3>
        <slot name="guide" />
      </header>
      <div class="daily-groups">
        <div v-for="group in dailyGroups" :key="group.id" class="daily-group">
          <table :aria-labelledby="group.id">
            <colgroup>
              <col class="benefit-label-col" />
              <col class="benefit-standard-col" />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th :id="group.id" scope="col">{{ group.title }}</th>
                <th scope="col">{{ t('membership.standard') }}</th>
                <th scope="col" class="member-column">{{ t('membership.lifetimeLabel') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in group.rows" :key="row.label">
                <th scope="row">{{ row.label }}</th>
                <td>{{ row.standard }}</td>
                <td>
                  <div class="member-value">
                    <div class="value-line">
                      <strong v-if="row.amount !== undefined">{{ row.amount }}</strong
                      ><span v-if="row.suffix">{{ row.suffix }}</span>
                    </div>
                    <small v-if="row.note">{{ row.note }}</small>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="group.id === 'member-benefits-work'" class="benefit-note">{{ t('membership.resourceFallback') }}</p>
          <p v-if="group.note" class="benefit-note">
            <SvgIcon :src="icon.manor.water" size="14" aria-hidden="true" />
            <span>{{ group.note }}</span>
          </p>
        </div>
      </div>
    </BCard>

    <div class="other-benefits">
      <BCard
        v-for="group in otherGroups"
        :key="group.id"
        as="section"
        class="benefit-card"
        padding="var(--ui-space-14, 14px)"
        :aria-labelledby="group.id"
      >
        <header class="benefit-heading">
          <span class="heading-icon"><SvgIcon :src="group.icon" size="16" aria-hidden="true" /></span>
          <h3 :id="group.id">{{ group.title }}</h3>
        </header>
        <div v-for="row in group.rows" :key="row.label" class="paired-benefit">
          <h4>
            {{ row.label }}
            <span v-if="row.appearance" class="appearance-thumbnail" aria-hidden="true"></span>
          </h4>
          <dl class="benefit-pair">
            <div class="standard-value">
              <dt>{{ t('membership.standard') }}</dt>
              <dd>{{ row.standard }}</dd>
            </div>
            <div class="member-value">
              <dt>{{ t('membership.lifetimeLabel') }}</dt>
              <dd>
                <div class="value-line">
                  <strong v-if="row.amount !== undefined">{{ row.amount }}</strong
                  ><span v-if="row.suffix">{{ row.suffix }}</span>
                </div>
                <small v-if="row.note">{{ row.note }}</small>
              </dd>
            </div>
          </dl>
        </div>
        <div v-if="group.note" class="paired-benefit benefit-guide">
          <h4>{{ t('membership.makeupGuide') }}</h4>
          <p>{{ group.note }}</p>
        </div>
      </BCard>
    </div>
    <p class="benefit-note">{{ t('membership.coming') }}</p>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { MAKEUP_WINDOW_DAYS } from '@lightnote/shared';
  import { manorModel } from '@lightnote/shared/manor';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import { memberDailyTokens, memberStorage, memberToolLimits } from './membershipBenefits';

  type Benefit = {
    label: string;
    standard: string;
    amount?: number | string;
    suffix?: string;
    note?: string;
    appearance?: boolean;
  };
  type BenefitGroup = { id: string; title: string; rows: Benefit[]; note?: string };

  const { t, n } = useI18n();
  const device = bookmarkStore();

  const dailyGroups = computed<BenefitGroup[]>(() => [
    {
      id: 'member-benefits-work',
      title: t('membership.workBenefits'),
      rows: [
        {
          label: t('membership.dailyAi'),
          standard: t('membership.notIncluded'),
          amount: '+' + n(memberDailyTokens),
          note: t('membership.permanentAi'),
        },
        ...Object.entries(memberToolLimits).map(([tool, limit]) => ({
          label: t(tool === 'workshop' ? 'membership.workshopBenefit' : 'membership.' + tool),
          standard: t('membership.regularPricing'),
          amount: limit,
          suffix: t('membership.freeUseUnit'),
          note: t(`membership.${tool}Rule`),
        })),
      ],
    },
    {
      id: 'member-benefits-manor',
      title: t('membership.manorBenefits'),
      rows: [
        {
          label: t('membership.manorSupply'),
          standard: t('membership.manorSupplyStandard'),
          suffix: t('membership.manorSupplyMember', { water: manorModel.RULES.memberWater }),
        },
        {
          label: t('membership.freeFishing'),
          standard: t('membership.uses', { count: manorModel.RULES.dailyFree }),
          amount: manorModel.dailyCastLimit({ memberActive: true }),
          suffix: t('membership.useUnit'),
        },
        {
          label: t('growth.dailySurprise'),
          standard: t('membership.surpriseStandard'),
          amount: '+1',
          suffix: t('membership.oneUseUnit'),
        },
      ],
      note: t('membership.supplyRemainderNote'),
    },
  ]);

  const otherGroups = computed<(BenefitGroup & { icon: string })[]>(() => [
    {
      id: 'member-benefits-monthly',
      title: t('membership.monthly'),
      icon: icon.growth.checkin,
      rows: [
        {
          label: t('membership.card'),
          standard: t('membership.redeem'),
          amount: 1,
          suffix: t('membership.cardUnit'),
          note: t('membership.cardFirstDelivery'),
        },
      ],
      note: t('growth.inventoryMakeupHint', { n: MAKEUP_WINDOW_DAYS }),
    },
    {
      id: 'member-benefits-activation',
      title: t('membership.atActivation'),
      icon: icon.growth.reward,
      rows: [
        {
          label: t('membership.storage'),
          standard: t('membership.expand'),
          amount: memberStorage,
          suffix: 'MB',
          note: t('membership.storageActivationNote'),
        },
        {
          label: t('membership.appearance'),
          standard: t('membership.availableAppearance'),
          suffix: t('membership.exclusiveAppearance'),
          appearance: true,
        },
      ],
    },
    {
      id: 'member-benefits-ongoing',
      title: t('membership.longTerm'),
      icon: icon.contextMenu.archive,
      rows: [
        {
          label: t('membership.trash'),
          standard: t('membership.byLevel'),
          amount: 180,
          suffix: t('membership.dayUnit'),
          note: t('membership.trashRetentionNote'),
        },
        {
          label: t('membership.noteHistory'),
          standard: t('membership.historyStandard'),
          amount: 100,
          suffix: t('membership.versionUnit'),
          note: t('membership.perNote'),
        },
      ],
    },
  ]);
</script>

<style scoped lang="less">
  .membership-benefits {
    --benefit-member-bg: #fbf3e5;
    --benefit-member-text: #714527;
    min-width: 0;
  }
  html[data-theme='night'] .membership-benefits {
    --benefit-member-bg: #48382f;
    --benefit-member-text: #f1d0a0;
  }
  .membership-benefits h2 {
    margin: 0 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-22, 22px);
    line-height: 1.35;
  }
  .daily-benefits {
    overflow: hidden;
  }
  .benefit-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-10, 10px);
  }
  .benefit-heading h3 {
    margin: 0;
    font-size: var(--ui-font-17, 17px);
    font-weight: 650;
    line-height: 1.35;
  }
  .daily-heading {
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    margin: 0;
    background: linear-gradient(100deg, var(--workspace-purple-selected), var(--card-background) 82%);
    border-bottom: 1px solid var(--surface-border-color);
  }
  .daily-heading h3 {
    font-size: var(--ui-font-18, 18px);
  }
  .heading-icon {
    display: grid;
    place-items: center;
    flex: none;
    inline-size: var(--ui-layout-32, 32px);
    block-size: var(--ui-layout-32, 32px);
    border-radius: var(--ui-space-8, 8px);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .daily-groups,
  .other-benefits {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .membership-benefits--wide .daily-groups {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .daily-group {
    min-width: 0;
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
  }
  .daily-group + .daily-group {
    border-top: 1px solid var(--surface-divider-color);
  }
  .membership-benefits--wide .daily-group + .daily-group {
    border-top: 0;
    border-inline-start: 1px solid var(--surface-divider-color);
  }
  .daily-group table {
    width: 100%;
    table-layout: fixed;
    border-spacing: 0;
  }
  .benefit-label-col {
    width: 36%;
  }
  .benefit-standard-col {
    width: 26%;
  }
  .daily-group th,
  .daily-group td {
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px) var(--ui-space-6, 6px) 0;
    text-align: start;
    vertical-align: middle;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .daily-group tr > :last-child {
    padding-inline-end: 0;
  }
  .daily-group tr > :first-child {
    padding-inline-start: var(--ui-space-8, 8px);
  }
  .daily-group thead th {
    padding-block: var(--ui-space-8, 8px);
    border-block: 1px solid var(--surface-border-color);
    background: var(--workspace-purple-selected);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
  }
  .daily-group thead th:first-child {
    border-inline-start: 1px solid var(--surface-border-color);
    border-start-start-radius: var(--ui-space-8, 8px);
    border-end-start-radius: var(--ui-space-8, 8px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
  }
  .daily-group thead .member-column {
    border-inline-end: 1px solid var(--surface-border-color);
    border-start-end-radius: var(--ui-space-8, 8px);
    border-end-end-radius: var(--ui-space-8, 8px);
    color: var(--benefit-member-text);
    padding-inline: var(--ui-space-8, 8px);
  }
  .daily-group tbody tr:first-child > * {
    padding-block-start: var(--ui-space-8, 8px);
  }
  .daily-group tbody tr + tr > * {
    border-top: 1px solid var(--surface-divider-color);
  }
  .daily-group tbody th {
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .daily-group tbody td:first-of-type {
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
  }
  .member-value {
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    border-radius: var(--ui-space-8, 8px);
    background: var(--benefit-member-bg);
    color: var(--benefit-member-text);
    overflow-wrap: anywhere;
  }
  .value-line {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--ui-space-4, 4px);
    align-items: baseline;
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .value-line strong {
    font-size: var(--ui-font-18, 18px);
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }
  .member-value small {
    display: block;
    margin-top: var(--ui-space-2, 2px);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
  }
  .other-benefits {
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-12, 12px);
  }
  .membership-benefits--wide .other-benefits {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .benefit-card,
  .benefit-guide {
    display: flex;
    flex-direction: column;
  }
  .benefit-guide,
  .benefit-guide p {
    flex: 1;
  }
  .benefit-guide p {
    display: flex;
    align-items: center;
    margin: 0;
    padding: var(--ui-space-8, 8px);
    border-radius: var(--ui-space-8, 8px);
    background: var(--surface-panel-bg);
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .paired-benefit + .paired-benefit {
    border-top: 1px solid var(--surface-divider-color);
    padding-top: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-8, 8px);
  }
  .paired-benefit h4 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0 0 var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    line-height: 1.45;
  }
  .appearance-thumbnail {
    display: inline-block;
    flex: none;
    inline-size: var(--ui-layout-56, 56px);
    block-size: var(--ui-layout-18, 18px);
    border-radius: var(--ui-space-4, 4px);
    background: #321b34 url('@/assets/profile-backgrounds/member-sail-scene-v2.webp') 76% center / cover;
  }
  .benefit-pair {
    display: grid;
    grid-template-columns: minmax(0, 0.88fr) minmax(0, 1.12fr);
    gap: var(--ui-space-8, 8px);
    margin: 0;
  }
  .standard-value {
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    border-radius: var(--ui-space-8, 8px);
    background: var(--surface-panel-bg);
    overflow-wrap: anywhere;
  }
  .benefit-pair dt,
  .benefit-note {
    font-size: var(--ui-font-12, 12px);
    color: var(--sub-text-color);
  }
  .benefit-pair .member-value dt {
    color: var(--benefit-member-text);
  }
  .benefit-pair dd {
    margin: var(--ui-space-4, 4px) 0 0;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.45;
  }
  .benefit-pair .member-value small {
    color: var(--sub-text-color);
  }
  .benefit-note {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-6, 6px);
    margin: var(--ui-space-10, 10px) 0 0;
    line-height: 1.5;
  }
  .benefit-note > :first-child:not(span) {
    flex: none;
    color: var(--workspace-purple-text);
  }
  html.light-note-mobile-rendering .daily-group {
    padding-inline: var(--ui-space-10, 10px);
  }
  html.light-note-mobile-rendering .daily-group :is(th, td):not(:last-child) {
    padding-inline-end: var(--ui-space-6, 6px);
  }
</style>
