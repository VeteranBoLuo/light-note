<template>
  <aside class="settings-directory" :class="mobile ? 'settings-index' : 'settings-desktop-sidebar'">
    <div class="directory-sheet">
      <div class="directory-content auto-scrollbar" v-auto-scrollbar>
        <header v-if="!mobile">
          <BButton type="text" class="settings-back" :aria-label="t('common.back')" @click="emit('back')">
            <SvgIcon :src="icon.arrow_left" size="18" aria-hidden="true" />
          </BButton>
          <h1>{{ t('settings.title') }}</h1>
        </header>
        <label class="directory-search" ref="searchBox">
          <span class="search-label">{{ t('settingsRefine.search') }}</span>
          <BInput
            v-model:value="query"
            clearable
            :placeholder="t('settingsRefine.search')"
            autocomplete="off"
            :height="mobile ? '44px' : '38px'"
            @enter="selectFirst"
            @keydown="onKey"
          >
            <template #prefix><SvgIcon :src="icon.navigation.phone_search" size="16" aria-hidden="true" /></template>
          </BInput>
        </label>
        <nav :aria-label="t('settings.title')" @keydown="onKey" ref="list">
          <template v-if="keyword">
            <p v-if="!results.length" role="status">{{ t('settingsRefine.noResults') }}</p>
            <BButton
              v-for="item in results"
              :key="[item.section, item.focus, item.panel, item.key].join('-')"
              type="text"
              class="directory-item result"
              @click="select(item)"
            >
              <span>{{ item.label }}</span
              ><small>{{ item.category }}</small>
            </BButton>
          </template>
          <template v-else>
            <section v-for="group in groups" :key="group.group">
              <h2>{{ t(groupTitle[group.group]) }}</h2>
              <BButton
                v-for="row in group.items"
                :key="row.id"
                type="text"
                class="directory-item"
                :class="[mobile ? 'settings-index-row' : 'settings-desktop-nav__item', { active: active === row.id }]"
                :aria-current="active === row.id ? 'page' : undefined"
                :aria-description="row.summary"
                @click="select({ section: row.id })"
              >
                <SvgIcon :src="row.icon" size="18" aria-hidden="true" />
                <span>{{ row.title }}</span>
                <SvgIcon v-if="mobile" class="next" :src="icon.arrow_right" size="14" aria-hidden="true" />
              </BButton>
            </section>
          </template>
        </nav>
      </div>
      <div v-if="!keyword" class="vista" aria-hidden="true">
        <div class="flight"></div><div class="origami"><em /></div><div class="sun"></div> <div class="ridge r1"></div
        ><div class="ridge r2"></div><div class="water"></div><div class="ridge r3"></div><div class="ridge r4"></div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { groupSettingsSections, type SettingsIndexSectionId, type SettingsSectionGroup } from './settingsRegistry';
  import type { SettingsEntry, SettingsTarget } from './settingsSearch';

  export type SettingsIndexRow = {
    id: SettingsIndexSectionId;
    group: SettingsSectionGroup;
    title: string;
    summary?: string;
    icon: string;
  };

  const props = defineProps<{
    sections: SettingsIndexRow[];
    entries: SettingsEntry[];
    active?: SettingsIndexSectionId;
    mobile: boolean;
  }>();
  const emit = defineEmits<{ select: [SettingsTarget]; back: [] }>();
  const { t } = useI18n();
  const groups = computed(() => groupSettingsSections(props.sections));
  const groupTitle: Record<SettingsSectionGroup, string> = {
    preferences: 'settings.mobileIndex.groupPreferences',
    account: 'settings.mobileIndex.groupAccount',
    rules: 'settings.mobileIndex.groupRules',
  };
  const searchBox = ref<HTMLLabelElement>();
  const query = ref('');
  function normalize(text: string) {
    return text.toLowerCase().replace(/[\s·]+/g, '');
  }
  const keyword = computed(() => normalize(query.value));
  const list = ref<HTMLElement>();
  type SearchResult = SettingsEntry & { label: string; category: string; alias: string };
  const results = computed<SearchResult[]>(() =>
    props.sections.flatMap((row) => {
      const fields = props.entries
        .filter((e) => e.section === row.id)
        .map((e) => {
          const group = e.group ? t(e.group) : '';
          const label = [group, t(e.key)].filter(Boolean).join(' · ');
          return { ...e, label, category: row.title, alias: e.alias ? group + t(e.alias) : '' };
        });
      // 手机目录可能直接使用字段名，合并同名项时保留它的搜索别名。
      const alias = fields.find((entry) => entry.label === row.title)?.alias ?? '';
      const section = { section: row.id, key: row.id, label: row.title, category: '', alias };
      const matches = (entry: { label: string; alias: string }) =>
        normalize(entry.label).includes(keyword.value) || normalize(entry.alias).includes(keyword.value);
      const hits = fields.filter((entry) => entry.label !== row.title && matches(entry));
      if (!matches(section)) return hits;
      return normalize(row.title) === keyword.value ? [section, ...hits] : [...hits, section];
    }),
  );
  function select({ section, panel, focus }: SettingsTarget) {
    query.value = '';
    emit('select', { section, panel, focus });
  }
  function selectFirst() {
    if (keyword.value && results.value[0]) select(results.value[0]);
  }
  function onKey(event: KeyboardEvent) {
    if (!keyword.value || event.isComposing) return;
    if (event.key === 'Escape') {
      query.value = '';
      searchBox.value?.querySelector('input')?.focus();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(list.value?.querySelectorAll<HTMLElement>('.result') || []);
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(event.target as HTMLElement);
    const next = event.key === 'ArrowDown' ? current + 1 : current <= 0 ? items.length - 1 : current - 1;
    items[next % items.length]?.focus();
  }
</script>

<style scoped lang="less">
  .settings-directory {
    display: flex;
    flex-direction: column;
    min-width: 0;
    position: relative;
    background: linear-gradient(
      145deg,
      var(--settings-rail),
      color-mix(in srgb, var(--settings-rail) 77%, var(--workspace-purple-selected))
    );
    border-radius: 20px 0 0 20px;
    .directory-sheet {
      display: flex;
      flex-direction: column;
      min-height: 0;
      flex: 1;
    }
    .directory-content {
      padding: var(--ui-space-28, 28px) var(--ui-space-18, 18px) var(--ui-space-10, 10px);
      z-index: 1;
    }
    header {
      display: flex;
      align-items: center;
      gap: var(--ui-space-9, 9px);
      margin: 0 var(--ui-space-5, 5px) var(--ui-space-21, 21px);
    }
    h1 {
      font-size: var(--ui-font-23, 23px);
      line-height: 1.4;
      font-weight: 650;
      margin: 0;
    }
    .settings-back.b_btn {
      color: var(--desc-color);
      width: var(--ui-control-32, 32px);
      height: var(--ui-control-32, 32px);
      padding: 0;
    }
    .directory-search {
      display: block;
      margin-inline: var(--ui-space-4, 4px);
    }
    .search-label {
      position: absolute;
      clip-path: inset(50%);
    }
    :deep(.b-input) {
      background: var(--card-background);
      border-color: var(--surface-divider-color);
      border-radius: 10px;
      font-size: var(--ui-font-13, 13px);
    }
    :deep(.b-input:focus) {
      border-color: var(--primary-color);
    }
    :deep(.prefix-icon) {
      color: var(--desc-color);
    }
    h2,
    p {
      margin: var(--ui-space-21, 21px) var(--ui-space-15, 15px) var(--ui-space-6, 6px);
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      font-weight: 400;
      letter-spacing: 0.05em;
    }
    .directory-item.b_btn {
      display: flex;
      justify-content: flex-start;
      text-align: left;
      gap: var(--ui-space-13, 13px);
      min-height: var(--ui-control-43, 43px);
      height: auto;
      width: 100%;
      margin: var(--ui-space-2, 2px) 0;
      padding: var(--ui-space-8, 8px) var(--ui-space-15, 15px);
      border-radius: 11px;
      color: var(--text-color);
      font-weight: 500;
      white-space: normal;
      overflow-wrap: anywhere;
      font-size: var(--ui-font-14, 14px);
      line-height: 1.45;
      > span {
        min-width: 0;
      }
      &:hover {
        background: var(--hover-background);
        color: var(--workspace-purple-text);
      }
      &.active {
        background: var(--card-background);
        box-shadow:
          0 3px 10px #3732830a,
          0 1px 2px #3732830a;
        color: var(--workspace-purple-text);
        font-weight: 600;
        &::after {
          content: '';
          flex: none;
          margin-left: auto;
          border-radius: 50%;
          width: var(--ui-layout-6, 6px);
          height: var(--ui-layout-6, 6px);
          background: var(--primary-color);
        }
      }
      &.result {
        font-size: var(--ui-font-13, 13px);
        flex-wrap: wrap;
        gap: var(--ui-space-4, 4px);
        justify-content: space-between;
      }
      small,
      .next {
        color: var(--desc-color);
        margin-left: auto;
      }
    }
    .result:first-child {
      margin-top: var(--ui-space-12, 12px);
    }
  }
  .settings-desktop-sidebar {
    min-height: 0;
    .directory-content {
      flex: none;
      max-height: 100%;
      box-sizing: border-box;
      overflow-y: auto;
      scrollbar-gutter: auto;
    }
    .vista {
      flex-shrink: 1;
    }
  }
  .settings-index {
    border-radius: 0;
    .vista {
      border-radius: 0;
    }
    .directory-sheet {
      flex: auto;
    }
    .directory-content {
      padding-top: var(--ui-space-12, 12px);
    }
    .directory-item.b_btn {
      font-size: var(--ui-font-15, 15px);
      min-height: var(--ui-control-47, 47px);
    }
    :deep(.b-input) {
      font-size: var(--ui-font-16, 16px);
    }
  }
  .vista {
    height: clamp(var(--ui-layout-130, 130px), 10vw, var(--ui-layout-180, 180px));
    position: relative;
    margin-top: auto;
    flex: none;
    border-radius: 0 0 0 20px;
    overflow: hidden;
    pointer-events: none;
    background:
      radial-gradient(ellipse 70% 47% at 69% 64%, #ffd8b96e, transparent),
      linear-gradient(transparent 5%, #bbaafc27 46%, #9ea5ff60 100%);

    > * {
      position: absolute;
    }
    .sun {
      bottom: 32%;
      left: 61%;
      width: var(--ui-layout-32, 32px);
      height: var(--ui-layout-32, 32px);
      border-radius: 50%;
      background: linear-gradient(#fffdf4, #ffebd4);
      box-shadow: 0 0 22px #ffecc6;
    }
    .ridge {
      bottom: 0;
      left: 0;
      width: 100%;
      height: 67%;
      clip-path: polygon(
        0 33%,
        9% 37%,
        17% 45%,
        25% 38%,
        35% 43%,
        47% 57%,
        55% 54%,
        63% 59%,
        76% 42%,
        86% 37%,
        100% 18%,
        100% 100%,
        0 100%
      );
    }
    .r1 {
      background: linear-gradient(120deg, #b6bdeb, #c8c6f9 50%, #eee4ff);
      opacity: 0.87;
    }
    .r2 {
      background: linear-gradient(80deg, #adb0f7, #e1d5ff);
      height: 52%;
      transform: scaleX(-1);
    }
    .water {
      bottom: 0;
      height: 27%;
      width: 100%;
      background:
        repeating-linear-gradient(#ffffff17 0 1px, transparent 1px 5px),
        linear-gradient(110deg, #b3bdff, #f5eeff 57%, #c5c9fa);
    }
    .r3 {
      height: 51%;
      clip-path: polygon(0 14%, 14% 26%, 24% 45%, 37% 59%, 49% 73%, 29% 78%, 20% 100%, 0 100%);
      background: linear-gradient(145deg, #8d90ea, #bbbafa 55%);
    }
    .r4 {
      height: 48%;
      clip-path: polygon(0 80%, 16% 88%, 23% 96%, 66% 100%, 78% 79%, 89% 64%, 100% 35%, 100% 100%, 0 100%);
      background: linear-gradient(160deg, #7873da, #9e9cee);
    }
    .flight {
      top: 17%;
      left: -10%;
      width: 51%;
      height: 24%;
      border: 1.3px dashed #9290e2;
      border-left: 0;
      border-top: 0;
      border-radius: 0 0 80% 20%;
      transform: rotate(-9deg);
    }
    .origami {
      top: 8%;
      left: 39%;
      width: var(--ui-layout-45, 45px);
      height: var(--ui-layout-30, 30px);
      clip-path: polygon(0 10%, 100% 0, 62% 100%, 41% 64%, 28% 77%, 24% 47%);
      background: linear-gradient(140deg, #b6a7ff, #6356dd);
      transform: rotate(-14deg);
    }
    .origami:before,
    .origami em {
      content: '';
      position: absolute;
      inset: 0;
      background: #594dbe;
      clip-path: polygon(24% 47%, 100% 0, 27% 85%);
    }
    .origami em {
      background: #9990f5;
      clip-path: polygon(31% 54%, 100% 0, 62% 100%);
    }
  }

  :global(html[data-theme='night'] .settings-directory .vista) {
    filter: brightness(0.7) saturate(0.85);
  }
  @media (max-height: 840px) {
    .settings-desktop-sidebar {
      .directory-content {
        padding-top: var(--ui-space-16, 16px);
      }
      header {
        margin-bottom: var(--ui-space-12, 12px);
      }
      h2 {
        margin-top: var(--ui-space-10, 10px);
      }
      .directory-item.b_btn {
        min-height: var(--ui-control-36, 36px);
        padding-block: var(--ui-space-6, 6px);
      }
      .vista {
        height: var(--ui-layout-110, 110px);
      }
    }
  }
  @media (max-height: 660px) {
    .settings-desktop-sidebar .vista {
      display: none;
    }
  }
</style>
