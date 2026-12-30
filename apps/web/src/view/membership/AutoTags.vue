<template>
  <CommercePageShell class="tags-page" :title="title" :page-icon="icon.resource.tag">
    <template #actions
      ><BButton type="text" :leading-icon="icon.arrow_left" @click="back">{{ l('membership') }}</BButton>
      <BButton v-if="settings" type="primary" :disabled="busy" :leading-icon="icon.common.plus" @click="edit()">{{
        l('addCustomRule')
      }}</BButton></template
    >
    <BLoading v-if="!settings && !error" delayed inline loading :title="l('loading')" />
    <div v-if="error" class="error" role="alert"
      >{{ error }} <BButton @click="reload">{{ l('reload') }}</BButton
      ><BButton type="text" @click="back">{{ l('membership') }}</BButton></div
    >
    <template v-if="settings">
      <div class="tabs" v-if="!mobileEdit">
        <BButton type="text" :aria-pressed="!browse" @click="tab(false)">{{ l('myRules') }}</BButton>
        <BButton type="text" :aria-pressed="browse" @click="tab(true)"
          >{{ l('suggestions') }} {{ suggestions.length || '' }}</BButton
        >
        <div class="row master"
          ><span>{{ title }}</span
          ><BSwitch controlled :aria-label="title" :disabled="busy" :checked="settings.enabled" @change="toggle"
        /></div>
      </div>
      <section v-if="!browse && !editing" class="hero">
        <div>
          <div class="row"
            ><SvgIcon :src="icon.organize.spark" color="var(--workspace-purple-text)" :size="24" /><h2>{{ smart }}</h2
            ><small><SvgIcon :src="icon.growth.lock" :size="13" /> {{ l('defaultReadOnly') }}</small
            ><span class="status" :class="{ on: settings.enabled }">{{ status }}</span></div
          >
          <h2 class="promise">{{
            settings.enabled ? l('newBookmarksAreTaggedAutomatically') : l('enableAutomaticTagsWithoutAnyRules')
          }}</h2>
          <p>{{ l('aiUsesTitlesAndPageContentKeeps') }}</p>
          <p v-if="!settings.tags.length && !settings.create && settings.enabled">{{ l('emptyTagLibrary') }}</p>
          <p class="assure">{{ l('smartRecognitionStillHandlesAllOtherBookmarks') }}</p>
          <div class="row"
            ><BButton v-if="!settings.enabled" type="primary" @click="toggle(true)">{{
              l('enableAutomaticTags')
            }}</BButton>
            <BButton v-else type="text" @click="consent = true">{{ l('smartSettings') }}</BButton>
            <BButton type="text" @click="guide = true">{{ how }} ›</BButton
            ><BButton type="text" @click="events = true">{{ log }}</BButton></div
          >
        </div>
        <img src="@/assets/tagSpace/directory.webp" alt="" />
        <BCard class="example"
          ><div class="spread"
            ><b>{{ l('example') }}</b
            ><BButton type="text" @click="example = (example + 1) % examples.length">{{
              l('nextExample')
            }}</BButton></div
          >
          <strong>{{ sample.name }}</strong
          ><small>{{ sample.url }}</small>
          <div class="row"
            ><small>{{ smart }}</small
            ><small v-if="!sample.tags.length">{{ l('noConfidentTag') }}</small
            ><span v-for="tag in sample.tags" :key="tag" class="chip">{{ tag }}</span></div
          >
        </BCard></section
      >
      <div v-if="!browse && editing" class="split">
        <BCard v-if="!mobileEdit" class="list">
          <BButton type="text" class="pinned" @click="guide = true"
            ><div>
              <div class="row"
                ><SvgIcon :src="icon.organize.spark" :size="20" /><b>{{ smart }}</b
                ><small>{{ l('default') }}</small
                ><span class="status" :class="{ on: settings.enabled }">{{ status }}</span></div
              >
              <small>{{
                settings.enabled ? l('otherBookmarksStillUseSmartRecognition') : l('allRulesPausedByMasterSwitch')
              }}</small>
            </div></BButton
          >
          <BButton v-if="settings.enabled" type="text" @click="consent = true">{{ l('smartSettings') }}</BButton>
          <div class="spread"
            ><h2
              >{{ custom }} <small>{{ settings.rules.length }}</small></h2
            ><BButton type="text" @click="tab(true)">{{ l('templates') }} ›</BButton></div
          >
          <BInput v-model:value="query" allow-clear :placeholder="l('findRulesSitesOrTags')" />
          <div class="items"
            ><BButton
              v-for="r in filtered"
              :key="r.id"
              type="text"
              class="item"
              :aria-pressed="!device.isMobile && draft?.id === r.id"
              @click="edit(r)"
            >
              <div class="spread"
                ><b>{{ r.name }}</b
                ><span class="status" :class="{ on: r.on && settings.enabled }">{{
                  r.broken ? l('deletedTag') : r.on && settings.enabled ? l('active') : l('paused')
                }}</span></div
              >
              <small>{{ r.conditions[0].value }} · {{ r.tags.map(tagName).join('、') }}</small>
            </BButton>
            <small v-if="!filtered.length">{{ query ? l('noMatches') : l('noCustomRules') }}</small></div
          >
          <div class="spread"
            ><small>{{ settings.enabled ? active : 0 }} {{ l('activeLabel') }}</small
            ><BButton type="text" @click="events = true">{{ log }} ›</BButton></div
          >
        </BCard>
        <TagEditor
          v-if="draft && (!device.isMobile || mobileEdit)"
          :key="epoch"
          v-model="draft"
          :settings="settings"
          :busy="busy"
          :dirty="dirty"
          :refresh-key="refreshKey"
          @help="guide = true"
          @switch="edit"
          @cancel="cancel"
          @run="run"
        />
      </div>
      <template v-else>
        <div class="heading spread"
          ><h2
            >{{ browse ? l('forYou') : custom }} <small v-if="!browse">{{ l('optional') }}</small></h2
          ><BButton type="text" @click="tab(!browse)"
            >{{ browse ? l('myRulesLabel') : l('allSuggestionsAndTemplates') }} ›</BButton
          ></div
        >
        <BButton v-if="browse" type="text" :leading-icon="icon.organize.spark" @click="guide = true"
          >{{ how }} ›</BButton
        ><p>{{ l('matchesUseYourTagsOtherBookmarksStill') }}</p>
        <BButton v-if="browse && settings.ignored.length" type="text" :disabled="busy" @click="run('restore', {})">{{
          l('restoreHiddenSuggestions')
        }}</BButton>
        <BButton v-if="suggestError" type="text" @click="recommend">{{ l('retrySuggestions') }}</BButton>
        <p v-if="browse && !suggestions.length && !suggestError">{{ l('noSuggestionsYetTryATemplateBelow') }}</p>
        <div v-for="(group, i) in groups" :key="i"
          ><h2 v-if="i" class="heading">{{ l('templatesLabel') }}</h2>
          <div class="cards" :class="{ pair: group.length === 2 }"
            ><BCard v-for="card in group" :key="card.key" class="choice">
              <div class="spread"
                ><h3>{{ card.rule.name }}</h3
                ><BButton
                  v-if="card.suggestion"
                  type="text"
                  :disabled="busy"
                  @click="run('ignore', { key: card.key })"
                  >{{ l('hide') }}</BButton
                ></div
              >
              <small>{{ card.rule.conditions.map((c) => c.value).join(' / ') }}</small>
              <p v-if="card.suggestion"
                >{{ l('tagUseOnThisSite') }} {{ card.suggestion.hits }} / {{ card.suggestion.count }}</p
              >
              <div class="spread"
                ><span class="chip"
                  >{{ card.rule.tags.length ? tagName(card.rule.tags[0]) : l('chooseMatchingTag')
                  }}{{ card.rule.tags[0]?.startsWith('new:') ? l('new') : '' }}</span
                ><BButton type="text" :disabled="busy" @click="edit(card.rule)">{{ l('addThisRule') }} ›</BButton></div
              >
            </BCard></div
          ></div
        >
      </template>
      <ServiceConsent
        v-model:visible="consent"
        service="tags"
        :active="settings.enabled"
        :saving="busy"
        :allow-create="settings.create"
        @save="run('configure', $event)"
      />
      <BModal v-model:visible="events" :title="l('tagHistory')" :show-footer="false" width="var(--ui-layout-620,620px)">
        <ServiceEvents v-if="events" service="tags" @changed="refreshKey++"/>
      </BModal>
      <RuleGuide v-model:visible="guide" /> </template
  ></CommercePageShell>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { membershipService as api } from '@/api/memberServices';
  import { useServiceText } from './serviceUi';
  import { useRouter, onBeforeRouteLeave } from 'vue-router';
  import { bookmarkStore, useUserStore } from '@/store';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import CommercePageShell from '@/components/support/CommercePageShell.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import type { TagRule, Condition } from '@lightnote/shared/auto-tags';
  import type { Settings, Suggestion, Preview } from '@/api/memberServices';
  import ServiceConsent from './ServiceConsent.vue';
  import ServiceEvents from './ServiceEvents.vue';
  import TagEditor from './TagEditor.vue';
  import RuleGuide from './RuleGuide.vue';
  const { l, confirm } = useServiceText();
  const user = useUserStore(),
    device = bookmarkStore(),
    router = useRouter();
  const title = computed(() => l('automaticTags')),
    smart = computed(() => l('smartRecognition')),
    custom = computed(() => l('customRules')),
    log = computed(() => l('tagHistory')),
    how = computed(() => l('howRulesWork'));
  const settings = ref<Settings>(),
    suggestions = ref<Suggestion[]>([]),
    draft = ref<TagRule>(),
    saved = ref(''),
    busy = ref(false),
    query = ref(''),
    error = ref(''),
    suggestError = ref(false);
  const browse = ref(false),
    opened = ref(false),
    example = ref(0),
    guide = ref(false),
    events = ref(false),
    consent = ref(false),
    epoch = ref(0),
    refreshKey = ref(0);
  const dirty = computed(() => !!draft.value && JSON.stringify(draft.value) !== saved.value);
  const editing = computed(() => !!settings.value?.rules.length || !!draft.value);
  const mobileEdit = computed(() => device.isMobile && opened.value && !browse.value && !!draft.value);
  const active = computed(() => settings.value?.rules.filter((r) => r.on).length || 0);
  const status = computed(() => (settings.value?.enabled ? l('smartActive') : l('off')));
  const examples = computed(() => [
    { name: 'Vue.js · ' + l('javascriptFramework'), url: 'github.com/vuejs/core', tags: ['Vue', l('frontend')] },
    { name: l('designSystems'), url: 'figma.com/community', tags: ['Figma', l('design')] },
    { name: l('sampleUntitled'), url: 'example.com', tags: [] },
    { name: l('pythonTutorial'), url: 'docs.python.org/3/tutorial', tags: ['Python', l('tutorial')] },
  ]);
  const sample = computed(() => examples.value[example.value]);
  function tagName(id: string) {
    return id.startsWith('new:') ? id.slice(4) : settings.value?.tags.find((t) => t.id === id)?.path || l('deletedTag');
  }
  const filtered = computed(
    () =>
      settings.value?.rules.filter((r) =>
        [r.name, ...r.conditions.map((c) => c.value), ...r.tags.map(tagName)]
          .join(' ')
          .toLowerCase()
          .includes(query.value.trim().toLowerCase()),
      ) || [],
  );
  function rule(name = '', tag = '', values = [''], field: Condition['field'] = 'host'): TagRule {
    return {
      id: '',
      name,
      on: true,
      tags: tag ? [tag] : [],
      mode: values.length > 1 ? 'any' : 'all',
      conditions: values.map((value) => ({ field, value, op: field === 'host' ? 'equal' : 'contains' })),
    };
  }
  function template(name: string, tag: string, values: string[], field?: Condition['field']) {
    const matches = settings.value?.tags.filter((t) => t.name === tag) || [];
    const id = matches.length > 1 ? '' : matches[0]?.id || 'new:' + tag;
    return { rule: rule(name, id, values, field), key: name, suggestion: undefined };
  }
  const groups = computed(() => {
    const personal = suggestions.value.map((s) => ({
      key: s.host + '|' + s.tag,
      suggestion: s,
      rule: rule((s.host + ' · ' + tagName(s.tag)).slice(0, 32), s.tag, [s.host]),
    }));
    const popular = [
      template(l('githubProjects'), l('openSource'), ['github.com']),
      template(l('bilibiliCourses'), l('study'), ['bilibili.com', 'www.bilibili.com']),
      template(l('juejinArticles'), l('frontend'), ['juejin.cn']),
      template(l('zhihuArticles'), l('articles'), ['www.zhihu.com', 'zhuanlan.zhihu.com']),
      template(l('designIdeas'), l('design'), ['www.figma.com', 'dribbble.com']),
      template(l('developerDocs'), l('docs'), ['/docs/'], 'url'),
      template(l('tutorials'), l('study'), [l('tutorial'), l('gettingStarted')], 'title'),
      template(l('wechatArticles'), l('articles'), ['mp.weixin.qq.com']),
      template(l('artificialIntelligence'), 'AI', ['ChatGPT', l('artificialIntelligence')], 'title'),
    ];
    return browse.value ? [personal, popular] : [personal.length ? personal.slice(0, 3) : popular.slice(0, 3)];
  });
  function select(next?: TagRule, open = false) {
    browse.value = false;
    opened.value = open;
    epoch.value++;
    draft.value = next ? JSON.parse(JSON.stringify(next)) : undefined;
    saved.value = JSON.stringify(draft.value) || '';
  }
  let generation = 0,
    requestId = 0;
  function allowDiscard() {
    const n = generation;
    if (busy.value) return Promise.resolve(false);
    if (!dirty.value) return Promise.resolve(true);
    return new Promise<boolean>((resolve) =>
      Alert.alert({
        title: l('discardUnsavedChanges'),
        content: l('yourEditsWillBeLost'),
        okText: l('discard'),
        onOk: () => resolve(n === generation),
        onCancel: () => resolve(false),
      }),
    );
  }
  onBeforeRouteLeave(() => allowDiscard());
  async function edit(r?: TagRule) {
    if (await allowDiscard()) select(r || rule(), true);
  }
  async function cancel() {
    if (await allowDiscard())
      select(settings.value?.rules.find((r) => r.id === draft.value?.id) || settings.value?.rules[0]);
  }
  async function tab(value: boolean) {
    if (value === browse.value || !(await allowDiscard())) return;
    select(settings.value?.rules[0]);
    browse.value = value;
  }
  function back() {
    if (mobileEdit.value) cancel();
    else if (browse.value) tab(false);
    else if (router.currentRoute.value.query.from === 'settings') {
      if (router.options.history.state.back?.toString().startsWith('/membership?')) router.back();
      else router.replace({ name:'membership', query:{tab:'settings',type:'bookmark'} });
    } else router.push({ name: 'membership' });
  }
  useMobileTopBar(['membershipAutoTags'], {
    title: () => (mobileEdit.value ? custom.value : title.value),
    onBack: back,
    onAdd: () => edit(),
    showAdd: () => !!settings.value && !mobileEdit.value,
  });
  async function recommend() {
    const id = ++requestId;
    suggestError.value = false;
    try {
      const data = await api<Suggestion[]>('recommend');
      if (id === requestId) suggestions.value = data;
    } catch {
      if (id === requestId) suggestError.value = true;
    }
  }
  async function init() {
    const id = ++generation;
    requestId++;
    select();
    settings.value = undefined;
    error.value = query.value = '';
    suggestions.value = [];
    guide.value = consent.value = events.value = busy.value = false;
    if (!user.id || user.adminContext || user.role === 'visitor') {
      error.value = l('signInWithYourOwnAccount');
      return;
    }
    try {
      const data = await api<Settings>('read');
      if (id !== generation) return;
      settings.value = data;
      select(data.rules[0]);
      recommend();
    } catch (e) {
      if (id === generation)
        error.value =
          e instanceof Error && e.message === 'MEMBERSHIP_REQUIRED'
            ? l('membershipRequired')
            : l('failedToLoadTryAgain');
    }
  }
  async function reload() {
    if (await allowDiscard()) init();
  }
  watch(() => [user.id, user.role, user.adminContext], init, { immediate: true });
  onBeforeUnmount(() => {
    generation++;
    requestId++;
  });
  function toggle(on: boolean) {
    const id = generation;
    if (on) consent.value = true;
    else
      confirm(l('turnOffAutomaticTags'), l('pausesSmartRecognitionAndAllRulesExisting'), l('turnOff'), () => {
        if (id === generation) run('configure', { service: 'tags', enabled: false });
      });
  }
  async function run(action: string, payload: Record<string, unknown>) {
    if (!settings.value || busy.value) return;
    busy.value = true;
    error.value = '';
    const n = generation,
      revision = settings.value.revision;
    try {
      if (action === 'apply') {
        const data = await api<Preview>(action, { ...payload, revision });
        if (n !== generation) return;
        message.success(l('updatedUndoInHistory') + ' · ' + data.changed);
        refreshKey.value++;
        recommend();
        return;
      }
      if (action === 'configure') {
        await api(action, { ...payload, revision });
        if (n !== generation) return;
        consent.value = false;
      }
      const data = await api<Settings>(action === 'configure' ? 'read' : action, { ...payload, revision });
      if (n !== generation) return;
      settings.value = data;
      if (action === 'save' || action === 'remove') {
        const next = data.rules.find((r) => r.id === payload.id) || data.rules[data.rules.length - 1];
        query.value = '';
        select(next);
        message.success(
          action === 'remove'
            ? l('ruleDeletedTagsKept')
            : !data.enabled
              ? l('savedTurnOnAutomaticTagsToActivate')
              : next?.on
                ? l('savedAiStillHandlesOtherLinks')
                : l('savedAsPaused'),
        );
      }
      if (action !== 'configure') recommend();
    } catch {
      if (n === generation) {
        error.value = l('actionFailedCheckYourRulesAndTags');
        message.error(error.value);
        refreshKey.value++;
      }
    } finally {
      if (n === generation) busy.value = false;
    }
  }
</script>
<style scoped>
  .tags-page {
    --tint: color-mix(in srgb, var(--primary-color) 9%, var(--surface-panel-bg));
    --accent: var(--workspace-purple-text);
  }
  .row,
  .tabs,
  .spread {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
  }
  .spread {
    justify-content: space-between;
  }
  .tabs {
    border-bottom: 1px solid var(--workspace-border);
    margin-bottom: var(--ui-space-18, 18px);
  }
  .tabs > button {
    color: var(--sub-text-color);
    border-radius: 0;
    border-bottom: var(--ui-space-3, 3px) solid transparent;
    height: var(--ui-control-46, 46px);
  }
  .tabs > button[aria-pressed='true'] {
    color: var(--accent);
    border-color: currentColor;
    font-weight: 600;
  }
  .master {
    margin-left: auto;
  }
  h2,
  h3,
  p {
    margin: 0;
    line-height: 1.6;
  }
  h2 {
    font-size: var(--ui-font-18, 18px);
  }
  h3 {
    font-size: var(--ui-font-16, 16px);
  }
  p,
  small,
  .status,
  .example b {
    color: var(--sub-text-color);
    font-weight: 400;
    overflow-wrap: anywhere;
  }
  small,
  .status {
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .status:before {
    content: '● ';
    font-size: var(--ui-font-10, 10px);
  }
  .on,
  .assure {
    color: var(--success-color);
  }
  .error {
    color: var(--error-color);
  }
  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 0.76fr) minmax(0, 1.3fr);
    align-items: center;
    padding: var(--ui-space-28, 28px);
    gap: var(--ui-space-14, 14px);
    background: linear-gradient(110deg, var(--surface-panel-bg), var(--tint), var(--surface-panel-bg));
    border: 1px solid var(--workspace-border);
    border-radius: var(--ui-space-16, 16px);
  }
  .hero img {
    width: 100%;
  }
  .promise {
    font-size: var(--ui-font-20, 20px);
    margin: var(--ui-space-14, 14px) 0 var(--ui-space-6, 6px);
  }
  .assure,
  .hero .row:last-child {
    margin-top: var(--ui-space-10, 10px);
  }
  .example strong,
  .example small,
  .choice small,
  .item small,
  .pinned small {
    display: block;
    margin-top: var(--ui-space-6, 6px);
  }
  .example,
  .choice,
  .list,
  .split > *,
  .hero > * {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .chip {
    padding: var(--ui-space-4, 4px) var(--ui-space-9, 9px);
    color: var(--accent);
    background: var(--tint);
    border-radius: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
    overflow-wrap: anywhere;
  }
  .example .chip:last-child {
    color: var(--success-color);
    background: color-mix(in srgb, currentColor 10%, transparent);
  }
  .heading {
    margin: var(--ui-space-22, 22px) 0 var(--ui-space-10, 10px);
  }
  .cards,
  .split {
    display: grid;
    gap: var(--ui-space-16, 16px);
  }
  .cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin-top: var(--ui-space-16, 16px);
  }
  .choice p,
  .choice .spread:last-child {
    margin-top: var(--ui-space-14, 14px);
  }
  .split {
    grid-template-columns: var(--ui-layout-310, 310px) minmax(0, 1fr);
    align-items: start;
  }
  .pinned,
  .item {
    height: auto;
    display: block;
    white-space: normal;
    text-align: left;
    width: 100%;
    padding: var(--ui-space-12, 12px);
    border-radius: var(--ui-space-12, 12px);
    border: 1px solid transparent;
    color: var(--text-color);
  }
  .pinned,
  .item[aria-pressed='true'] {
    background: var(--tint);
    color: var(--accent);
  }
  .item[aria-pressed='true'] {
    border-color: var(--accent);
  }
  .item small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .list .spread {
    margin: var(--ui-space-10, 10px) 0;
  }
  .item .spread {
    margin: 0;
  }
  .items {
    max-height: 58vh;
    overflow: auto;
    margin: var(--ui-space-12, 12px) 0;
    padding-bottom: var(--ui-space-10, 10px);
    border-bottom: 1px solid var(--workspace-border);
  }
  .pinned .row {
    gap: var(--ui-space-6, 6px);
  }
  @media (min-width: 1051px) {
    .cards.pair {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 1050px) {
    .hero {
      grid-template-columns: 1.35fr 1fr;
    }
    .hero img {
      display: none;
    }
    .split {
      grid-template-columns: var(--ui-layout-260, 260px) minmax(0, 1fr);
    }
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 767px) {
    .hero,
    .cards,
    .split,
    .is-mobile .split {
      grid-template-columns: minmax(0, 1fr);
    }
    .hero {
      padding: var(--ui-space-16, 16px);
    }
    .tabs,
    .row {
      gap: var(--ui-space-6, 6px);
    }
    .tabs > button {
      padding-inline: var(--ui-space-4, 4px);
    }
    .master {
      font-size: var(--ui-font-13, 13px);
    }
    .items {
      max-height: none;
    }
    .promise {
      font-size: var(--ui-font-17, 17px);
    }
    .hero .row:last-child button {
      padding-inline: var(--ui-space-6, 6px);
    }
  }
  .is-mobile .split {
    grid-template-columns: minmax(0, 1fr);
  }
</style>
