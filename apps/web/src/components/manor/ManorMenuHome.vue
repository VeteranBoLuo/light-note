<template>
  <div class="manor-home">
    <BButton class="manor-daily" data-action="daily" @click="emit('leave', 'daily')">
      <span class="manor-art receipt" aria-hidden="true"><span class="manor-art is-water"></span></span>
      <span class="daily-label">
        <strong>{{ t('manor.menu.daily') }}</strong>
        <span>{{ summary.done }} / {{ summary.total }}</span>
        <span class="meter" aria-hidden="true"
          ><i v-for="n in summary.total" :key="n" :class="{ filled: n <= summary.done }"></i
        ></span>
      </span>
      <span class="daily-action">{{ dailyAction }}</span>
    </BButton>
    <nav class="tiles">
      <BButton data-action="level" @click="emit('leave', 'level')">
        <span class="manor-art gift" aria-hidden="true"></span>
        <strong>{{ t('manor.menu.rewards') }}</strong>
        <small :class="{ ready: summary.growthReady }"
          >Lv.{{ summary.level }} {{ summary.growthReady ? t('manor.menu.ready') : '' }}</small
        >
      </BButton>
      <BButton data-action="memories" @click="emit('leave', 'memories')">
        <img src="/manor/knowledge-garden-v19/incoming/dock-r3/atlas.webp" alt="" />
        <strong>{{ t('manor.menu.diary') }}</strong>
        <small>{{ t('manor.menu.days', { n: summary.days }) }}</small>
      </BButton>
      <BButton v-if="summary.leaderboard" data-action="leaderboard" @click="emit('leave', 'leaderboard')">
        <span class="medal" aria-hidden="true"><span class="manor-art coin"></span></span>
        <strong>{{ t('manor.menu.leaderboard') }}</strong>
        <small>{{ t('manor.menu.ranking') }}</small>
      </BButton>
    </nav>
    <nav class="utilities">
      <BButton
        data-action="rules"
        :leading-icon="icon.manor.journalGuide"
        trailing-chevron
        @click="emit('leave', 'rules')"
        >{{ t('manor.menu.help') }}</BButton
      >
      <BButton
        data-action="reminder-settings"
        :leading-icon="icon.settings.notification"
        trailing-chevron
        @click="emit('settings')"
        >{{ t('manor.reminders.title') }}</BButton
      >
    </nav>
    <div class="music">
      <SvgIcon :src="icon.manor.sceneMusic" size="20" aria-hidden="true" />
      <div class="track">
        <strong>{{ t('manor.music.title') }}</strong>
        <small role="status" :class="{ error: playbackFailed }">{{
          t(playbackFailed ? 'manor.music.playbackFailed' : 'manor.music.track')
        }}</small>
      </div>
      <span :class="{ on: musicEnabled }" aria-hidden="true">{{
        t(musicEnabled ? 'settings.switchOn' : 'settings.switchOff')
      }}</span>
      <BSwitch
        data-action="music-settings"
        :aria-label="t('manor.music.title')"
        controlled
        :checked="musicEnabled"
        @change="emit('music', $event)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { ManorMenuSummary, MenuDestination } from './ManorMenuDialog.vue';

  const props = defineProps<{ summary: ManorMenuSummary; musicEnabled: boolean; playbackFailed: boolean }>();
  const emit = defineEmits<{ leave: [destination: MenuDestination]; music: [enabled: boolean]; settings: [] }>();
  const { t } = useI18n();
  const dailyAction = computed(() => {
    const { waterReady, waterPending, done, total } = props.summary;
    if (waterReady) return t('manor.menu.water');
    if (waterPending) return t('manor.menu.full');
    return t(done === total ? 'manor.menu.claimed' : 'manor.menu.view');
  });
</script>

<style scoped lang="less">
  .manor-home {
    display: grid;
    height: 100%;
    grid-template-rows: minmax(var(--ui-layout-70, 70px), 1fr) minmax(var(--ui-layout-100, 100px), 1.23fr) var(
        --ui-layout-49,
        49px
      ) var(--ui-layout-50, 50px);
    gap: var(--ui-space-11, 11px);
    .b_btn {
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      height: auto;
      width: 100%;
      min-width: 0;
      padding: 0;
      color: var(--text-color);
      font-size: var(--ui-font-16, 16px);
      font-weight: 750;
      line-height: 1.35;
      border: 1px solid #dcb06d;
      border-radius: var(--ui-space-13, 13px);
      background: linear-gradient(#fffefa, #fff7df 75%, #ffebbe);
      box-shadow:
        inset 0 0 0 2px #fffdf1,
        0 3px #cc9b59;
      @media (hover: hover) {
        &:hover {
          filter: brightness(1.04);
          border-color: #c28128;
        }
      }
      &:active {
        translate: 0 var(--ui-space-2, 2px);
        box-shadow:
          inset 0 0 0 2px #fffdf1,
          0 1px #cc9b59;
      }
    }
    small {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      font-weight: 600;
    }
    strong {
      font-weight: 850;
    }
    nav {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: var(--ui-space-10, 10px);
    }
    .manor-daily {
      padding: 0 var(--ui-space-14, 14px) 0 var(--ui-space-10, 10px);
      gap: var(--ui-space-12, 12px);
      background:
        linear-gradient(95deg, #fffae8, #fff5d8 29%, #fff5d8e6 39%, #ffebbd22 74%),
        url('/manor/knowledge-garden-v19/farm/facility-garden-r1.webp') 65% 48% / cover;
      border-color: #ca944f;
    }
    .receipt {
      position: relative;
      width: var(--ui-layout-64, 64px);
      background-size: 635.84% 317.92%;
      background-position: 40.47% 12%;
      filter: drop-shadow(0 3px 2px #7f400333);
      .is-water {
        position: absolute;
        bottom: 2%;
        right: 0;
        width: 39%;
      }
    }
    .daily-label {
      display: grid;
      grid-template-columns: auto auto;
      align-items: baseline;
      font-size: var(--ui-font-14, 14px);
      gap: var(--ui-space-8, 8px);
      font-variant-numeric: tabular-nums;
      strong {
        font-size: var(--ui-font-19, 19px);
      }
    }
    .meter {
      display: flex;
      grid-column: 1/-1;
      gap: var(--ui-space-4, 4px);
      height: var(--ui-layout-8, 8px);
    }
    .meter i {
      flex: 1;
      border-radius: var(--ui-space-8, 8px);
      background: #ebd6a7;
      box-shadow: inset 0 1px 2px #74370a35;
    }
    .meter .filled {
      background: linear-gradient(#bbde4d, #6eab27);
    }
    .daily-action {
      margin-left: auto;
      padding: var(--ui-space-8, 8px) var(--ui-space-14, 14px);
      border-radius: var(--ui-space-13, 13px);
      border: 2px solid #567d23;
      background: linear-gradient(#bade60, #90c744 48%, #79b032 51%, #659e29);
      box-shadow:
        0 3px #486d1d,
        inset 0 0 0 1px #d8f796,
        0 5px 7px #83491947;
      color: #fffef1;
      font-weight: 850;
      text-shadow: 0 2px 2px #345312;
    }
    .tiles .b_btn {
      flex-direction: column;
      gap: var(--ui-space-4, 4px);
    }
    .gift,
    .tiles img,
    .medal {
      width: var(--ui-layout-54, 54px);
      height: 46%;
      max-height: var(--ui-layout-54, 54px);
      object-fit: contain;
      filter: drop-shadow(0 3px 2px #6e390337);
    }
    .gift {
      width: auto;
      background-size: 638.13% 319.06%;
      background-position: 1.27% 11.33%;
    }
    .medal {
      position: relative;
      display: grid;
      place-items: start center;
    }
    .medal::before {
      content: '';
      position: absolute;
      bottom: 0;
      width: 79%;
      height: 60%;
      background: linear-gradient(100deg, #c52b12, #ff7832 28%, #ac170d 42%, #df541c 68%, #f58143 79%, #a82013);
      clip-path: polygon(22% 0, 78% 0, 100% 98%, 76% 83%, 63% 100%, 50% 49%, 37% 100%, 24% 83%, 0 98%);
    }
    .coin {
      height: 86%;
      z-index: 1;
      background-size: 647.45% 323.72%;
      background-position: 40.4% 56.77%;
    }
    .ready,
    .on {
      color: #537920;
    }
    .ready::before {
      position: absolute;
      content: '';
      top: var(--ui-space-8, 8px);
      right: var(--ui-space-9, 9px);
      background: linear-gradient(#ff9258, #e83618);
      width: var(--ui-layout-9, 9px);
      height: var(--ui-layout-9, 9px);
      border-radius: 50%;
      border: 2px solid #fffce7;
      box-shadow: 0 1px 3px #9d351573;
    }
    .utilities .b_btn {
      background: linear-gradient(#fff5d2, #ffe9b3 52%, #ffdf9d);
      color: #724116;
      font-size: var(--ui-font-15, 15px);
      gap: var(--ui-space-8, 8px);
    }
    .music {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      padding-inline: var(--ui-space-8, 8px);
      border-top: 1px dashed #e1bf85;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 750;
      strong {
        font-size: var(--ui-font-15, 15px);
        color: var(--text-color);
        margin-right: var(--ui-space-6, 6px);
      }
      .track {
        margin-right: auto;
      }
      > span {
        flex: none;
      }
      .error {
        color: var(--error-color);
      }
    }
    @media (max-width: 540px) {
      grid-template-rows: 1fr 1.35fr var(--ui-layout-54, 54px) var(--ui-layout-60, 60px);
      nav {
        gap: var(--ui-space-6, 6px);
      }
      .b_btn,
      .utilities .b_btn {
        font-size: var(--ui-font-14, 14px);
        gap: var(--ui-space-5, 5px);
      }
      .manor-daily {
        padding-inline: var(--ui-space-6, 6px);
      }
      .receipt {
        width: var(--ui-layout-44, 44px);
      }
      .daily-label {
        font-size: var(--ui-font-12, 12px);
        gap: var(--ui-space-4, 4px);
      }
      .daily-label strong {
        font-size: var(--ui-font-15, 15px);
      }
      .daily-action {
        padding-inline: var(--ui-space-8, 8px);
      }
      .music {
        gap: var(--ui-space-5, 5px);
        padding-inline: var(--ui-space-4, 4px);
      }
      .music small {
        display: block;
      }
      .tiles small {
        font-size: var(--ui-font-11, 11px);
      }
    }
    @media (max-width: 360px) {
      .daily-label {
        grid-template-columns: auto;
        text-align: left;
      }
      .b_btn,
      .utilities .b_btn {
        font-size: var(--ui-font-13, 13px);
        gap: var(--ui-space-3, 3px);
      }
    }
    @media (max-height: 480px) {
      grid-template-rows: minmax(var(--ui-layout-52, 52px), 1fr) minmax(var(--ui-layout-70, 70px), 1.35fr) var(
          --ui-layout-44,
          44px
        ) var(--ui-layout-44, 44px);
      gap: var(--ui-space-7, 7px);
      .receipt {
        width: var(--ui-layout-44, 44px);
      }
      .tiles .b_btn {
        gap: 0;
        font-size: var(--ui-font-14, 14px);
      }
      .gift,
      .tiles img,
      .medal {
        max-height: var(--ui-layout-36, 36px);
      }
    }
  }
</style>
