<template>
  <BCard class="editor" padding="0">
    <div class="bar">
      <div class="row"
        ><h2>{{ rule.id ? l('editRule') : l('addCustomRule') }}</h2>
        <BButton
          v-if="rule.id"
          type="text"
          :disabled="busy"
          :aria-label="l('deleteRule')"
          :leading-icon="icon.noteDetail.deleteLine"
          @click="remove"
      /></div>
      <div class="row"
        ><small>{{ l('enabled') }}</small
        ><BSwitch :disabled="busy" v-model:checked="rule.on" :aria-label="l('enableRule')"
      /></div>
    </div>
    <div class="body" :inert="busy">
      <BButton
        v-if="settings.enabled"
        type="text"
        class="tip"
        :leading-icon="icon.organize.spark"
        @click="emit('help')"
        >{{ rule.on ? l('aiStillHandlesAllOtherLinks') : l('smartRecognitionStaysOn') }}</BButton
      >
      <p v-else class="warning">{{ l('automaticTagsAreOffEnableThemAfter') }}</p>
      <label class="field"
        ><b>{{ l('name') }}</b
        ><BInput v-model:value="rule.name" :maxlength="32" :placeholder="l('eGGithubProjects')"
      /></label>
      <div class="field">
        <div class="spread"
          ><b>{{ l('whenNewBookmarksMatch') }}</b>
          <div class="modes"
            ><BButton
              v-for="key in ['all', 'any'] as const"
              :key="key"
              type="text"
              :aria-pressed="rule.mode === key"
              @click="rule.mode = key"
              >{{ key === 'all' ? l('all') : l('any') }}</BButton
            ></div
          >
        </div>
        <BButton v-if="!recent" type="text" class="left" :loading="loading" @click="loadRecent">{{
          l('addSiteFromRecentBookmarks')
        }}</BButton>
        <BSelect
          v-else-if="recent.length"
          :options="recent"
          show-search
          :placeholder="l('pickRecentBookmark')"
          @update:value="fromBookmark"
        />
        <small v-else>{{ l('noRecentBookmarks') }}</small>
        <section v-for="(c, i) in rule.conditions" :key="i" class="condition">
          <div class="inputs" :class="{ site: c.field === 'host' }">
            <BSelect :value="c.field" :options="fields" :aria-label="l('field')" @update:value="field(i, $event)" />
            <BSelect v-if="c.field !== 'host'" v-model:value="c.op" :options="operators" :aria-label="l('operator')" />
            <BInput
              v-model:value="c.value"
              :maxlength="2048"
              :placeholder="c.field === 'host' ? l('domainOrFullUrl') : l('matchText')"
            />
            <BButton
              type="text"
              :disabled="rule.conditions.length === 1"
              :aria-label="l('removeCondition')"
              @click="rule.conditions.splice(i, 1)"
              >×</BButton
            ></div
          >
          <template v-if="c.field === 'host'">
            <small v-if="c.value && !site(c.value)" class="warning">{{ l('checkTheAddressEGGithubCom') }}</small>
            <template v-else>
              <div v-if="site(c.value) && c.value.trim() !== host(c)" class="spread extract"
                ><span
                  >{{ l('website') }} <b>{{ host(c) }}</b></span
                ><BButton type="text" @click="onlyPage(i)">{{ l('onlyThisPage') }}</BButton></div
              >
              <small
                >{{ l('noFullAddressNeeded') }}<b>{{ host(c) }}</b
                >{{ l('matchesAllPagesOnThisHost') }}</small
              >
              <div class="row samples"
                ><span
                  ><b>✓ {{ l('matches') }}</b> {{ host(c) }}/{{
                    host(c) === 'github.com' ? 'vuejs/core' : 'read/1'
                  }}</span
                >
                <span
                  ><b :class="{ warning: c.op !== 'sub' }">{{ c.op === 'sub' ? l('matchesLabel') : l('excluded') }}</b>
                  docs.{{ host(c) }}/guide</span
                ></div
              >
            </template>
            <BCheckbox controlled :checked="c.op === 'sub'" @change="c.op = $event ? 'sub' : 'equal'">{{
              l('includeSubdomains')
            }}</BCheckbox>
          </template>
          <small v-else-if="c.field === 'url' && c.op === 'equal'">{{ l('onlyThisUrlIncludingItsPathAnd') }}</small>
        </section>
        <BButton
          class="left"
          type="text"
          :leading-icon="icon.common.plus"
          :disabled="rule.conditions.length >= limits.conditions"
          @click="rule.conditions.push({ field: 'title', op: 'contains', value: '' })"
          >{{ l('addCondition') }}</BButton
        >
      </div>
      <div class="field">
        <div class="spread"
          ><b>{{ l('addTags') }}</b
          ><small>{{ l('keepExistingTags') }} · {{ rule.tags.length }} / {{ limits.tags }}</small></div
        >
        <BSelect
          v-model:value="rule.tags"
          mode="multiple"
          show-search
          chip-tone="tag"
          :options="options"
          :placeholder="l('chooseTags')"
          :aria-label="l('tags')"
        />
        <div class="row"
          ><BInput
            v-model:value="newName"
            :maxlength="80"
            :placeholder="l('newTopLevelTagOptional')"
            @enter="newTag"
          /><BButton type="text" :disabled="!newName.trim() || rule.tags.length >= limits.tags" @click="newTag">{{
            l('addTag')
          }}</BButton></div
        >
      </div>
      <div v-if="missing.length || showError" class="warning" role="alert"
        >{{ missing.length ? l('missingTagsRemoveOrReplaceThemBefore') : problem }}
        <BButton
          v-if="missing.length"
          type="text"
          @click="rule.tags = rule.tags.filter((id) => !missing.includes(id))"
          >{{ l('removeUnavailable') }}</BButton
        >
        <BButton v-else-if="check.error === 'conflict'" type="text" @click="rule.mode = 'any'">{{
          l('switchToAny')
        }}</BButton>
        <BButton v-else-if="related" type="text" @click="emit('switch', related)"
          >{{ l('viewRule') }} · {{ related.name }}</BButton
        ></div
      >
      <div v-else-if="related" class="notice"
        >{{ l('sameConditionsDifferentTagsDuplicatesAreSkipped') }} {{ related.name }} · {{ names(related.tags) }}
        <BButton v-if="mergeable" type="text" @click="save(true)">{{ l('merge') }}</BButton></div
      >
      <div class="preview" aria-live="polite">
        <div class="spread"
          ><b>{{ l('preview') }} {{ result?.total ?? '' }}</b
          ><BButton v-if="result?.total" type="text" @click="openDetails(false)">{{ l('details') }} ›</BButton></div
        >
        <p v-if="failed"
          >{{ l('previewUnavailableSettingsMayHaveChanged') }}
          <BButton type="text" @click="refresh++">{{ l('retry') }}</BButton></p
        >
        <small v-else-if="!result">{{ valid ? l('matching') : l('fillInTheRuleToPreviewExisting') }}</small>
        <template v-else>
          <small
            >{{ l('bookmarksToTag') }} {{ result.changed }} · {{ l('skip') }} {{ result.total - result.changed }}</small
          >
          <BButton v-if="result.overlap" type="text" class="overlap" @click="openDetails(true)"
            >{{ result.overlap }} {{ l('alsoMatchOtherRulesTagsAreDeduplicated') }} ›</BButton
          >
          <div class="match" v-for="item in result.items.slice(0, 2)" :key="item.id"
            ><div
              ><b>{{ item.title }}</b
              ><small>{{ item.url }}</small></div
            ><span>{{ names(item.add) || l('noAdditions') }}</span></div
          >
        </template>
      </div>
    </div>
    <div class="bar bottom"
      ><small>{{ dirty ? l('unsavedChanges') : l('historyRequiresConfirmation') }}</small
      ><div class="row"
        ><BButton :disabled="busy" @click="emit('cancel')">{{ l('cancel') }}</BButton
        ><BButton type="primary" :disabled="!valid" :loading="busy" @click="save(false)">{{
          related && !check.error ? l('saveSeparately') : l('saveRule')
        }}</BButton></div
      ></div
    >
  </BCard>
  <BModal
    v-model:visible="details"
    :title="l('matchingBookmarks')"
    :show-footer="false"
    width="var(--ui-layout-840,840px)"
  >
    <div class="details">
      <p>{{ l('historyUsesOnlyThisRuleOtherAdditions') }}</p>
      <div class="spread"
        ><b>{{ overlap ? result?.overlap : result?.total }} {{ l('matchCount') }}</b
        ><BButton type="text" @click="openDetails(!overlap)">{{
          overlap ? l('showAll') : l('overlapOnly')
        }}</BButton></div
      >
      <p v-if="!page">{{ l('loadingLabel') }}</p>
      <div v-for="item in page?.items" :key="item.id" class="diff">
        <div
          ><b>{{ item.title }}</b
          ><small>{{ item.url }}</small></div
        >
        <div
          ><small>{{ l('existing') }}</small
          >{{ names(item.tags) || '—' }}</div
        >
        <div
          ><small>{{ l('thisRule') }}</small
          >{{ names(item.add) || '—' }}</div
        >
        <div
          ><small>{{ l('otherRules') }}</small
          >{{ names(item.extra) || '—'
          }}<small>{{ item.others.map((id) => settings.rules.find((x) => x.id === id)?.name).join('、') }}</small></div
        >
      </div>
      <div v-if="page" class="spread"
        ><div
          ><BButton v-if="offset" @click="openDetails(overlap, offset - 20)">{{ l('previous') }}</BButton
          ><BButton
            v-if="offset + 20 < (overlap ? page.overlap : page.total)"
            @click="openDetails(overlap, offset + 20)"
            >{{ l('next') }}</BButton
          ></div
        >
        <BButton
          v-if="!overlap && rule.id && !dirty && rule.on && settings.enabled && page.changed"
          :loading="busy"
          type="primary"
          @click="apply"
          >{{ l('applyToHistory') }} · {{ page.changed }}</BButton
        >
        <small v-else-if="!overlap && page.changed">{{ l('saveAndEnableTheRuleFirst') }}</small></div
      >
    </div></BModal
  >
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
  import type { Condition, TagRule } from '@lightnote/shared/auto-tags';
  import { site, checkRule, limits } from '@lightnote/shared/auto-tags';
  import type { Settings, Preview } from '@/api/memberServices';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  const props = defineProps<{ settings: Settings; busy: boolean; dirty: boolean; refreshKey: number }>();
  const rule = defineModel<TagRule>({ required: true });
  const emit = defineEmits<{
    cancel: [];
    help: [];
    switch: [r: TagRule];
    run: [action: string, params: Record<string, unknown>];
  }>();
  const { l, confirm } = useServiceText();
  const fields = computed(() =>
    [l('websiteLabel'), l('title'), l('url'), l('description')].map((label, i) => ({
      label,
      value: ['host', 'title', 'url', 'description'][i],
    })),
  );
  const operators = computed(() => [
    { label: l('contains'), value: 'contains' },
    { label: l('equals'), value: 'equal' },
  ]);
  const field = (i: number, f: Condition['field']) =>
    (rule.value.conditions[i] = { field: f, op: f === 'host' ? 'equal' : 'contains', value: '' });
  const host = (c: Condition) => site(c.value)?.host || 'github.com';
  function onlyPage(i: number) {
    const url = site(rule.value.conditions[i].value);
    if (url) rule.value.conditions[i] = { field: 'url', op: 'equal', value: url.url };
  }
  const loading = ref(false),
    recent = ref<{ label: string; value: string }[]>();
  async function loadRecent() {
    loading.value = true;
    try {
      const rows = await api<{ url: string; title: string }[]>('recent');
      recent.value = rows
        .filter((b) => site(b.url))
        .map((b) => ({ value: b.url, label: b.title + ' · ' + site(b.url)?.host }));
    } catch {
      message.error(l('couldNotLoad'));
    } finally {
      loading.value = false;
    }
  }
  function fromBookmark(url: string) {
    const list = rule.value.conditions;
    const empty = list.findIndex((c) => !c.value.trim());
    if (empty === -1 && list.length >= limits.conditions) {
      message.error(l('limitOfConditions'));
      return;
    }
    list[empty === -1 ? list.length : empty] = { field: 'host', op: 'equal', value: url };
    recent.value = undefined;
  }
  const newName = ref('');
  const label = (t: string) =>
    t.startsWith('new:') ? t.slice(4) + l('new') : props.settings.tags.find((x) => x.id === t)?.path || l('deletedTag');
  const names = (ts: string[]) => ts.map(label).join('、');
  const missing = computed(() =>
    rule.value.tags.filter((t) => !t.startsWith('new:') && !props.settings.tags.some((tag) => tag.id === t)),
  );
  const options = computed(() =>
    [...new Set([...props.settings.tags.map((t) => t.id), ...rule.value.tags])].map((value) => ({
      label: label(value),
      value,
      disabled: rule.value.tags.length >= limits.tags && !rule.value.tags.includes(value),
    })),
  );
  function newTag() {
    const name = newName.value.trim();
    if (!name || rule.value.tags.length >= limits.tags) return;
    const id = props.settings.tags.find((t) => t.path === name)?.id || 'new:' + name;
    if (!rule.value.tags.includes(id)) rule.value.tags.push(id);
    newName.value = '';
  }
  const check = computed(() => checkRule(rule.value, props.settings.rules));
  const related = computed(() => props.settings.rules.find((r) => r.id === check.value.related));
  const mergeable = computed(
    () =>
      !rule.value.id &&
      related.value &&
      !related.value.broken &&
      new Set([...related.value.tags, ...rule.value.tags]).size <= limits.tags,
  );
  const valid = computed(() => !!check.value.rule && !missing.value.length);
  const showError = computed(
    () => check.value.error && (props.dirty || !['name', 'value', 'tags'].includes(check.value.error)),
  );
  const problem = computed(() => {
    const problems: Record<string, string> = {
      duplicate: l('identicalRuleAlreadyExists'),
      conflict: l('conflictingConditions'),
      repeat: l('removeRepeatedConditions'),
      name: l('enterAName'),
      taken: l('nameAlreadyTaken'),
      tags: l('chooseTagsLabel'),
      limit: l('limitOfRules'),
    };
    return problems[check.value.error || ''] || l('checkConditionValues');
  });
  const result = ref<Preview>(),
    page = ref<Preview>(),
    details = ref(false),
    failed = ref(false),
    overlap = ref(false),
    offset = ref(0),
    refresh = ref(0);
  let seq = 0,
    live = true;
  const fetchPage = (filter = false, start = 0) =>
    api<Preview>('preview', { revision: props.settings.revision, rule: rule.value, overlap: filter, offset: start });
  watch(
    [() => JSON.stringify(rule.value), () => props.settings.revision, () => props.refreshKey, refresh],
    (_, __, cleanup) => {
      const n = ++seq;
      result.value = page.value = undefined;
      details.value = failed.value = false;
      if (!valid.value) return;
      const timer = setTimeout(async () => {
        try {
          const res = await fetchPage();
          if (n === seq) result.value = res;
        } catch {
          if (n === seq) failed.value = true;
        }
      }, 400);
      cleanup(() => clearTimeout(timer));
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    live = false;
    seq++;
  });
  async function openDetails(filter: boolean, start = 0) {
    const n = ++seq;
    offset.value = start;
    overlap.value = filter;
    page.value = undefined;
    details.value = true;
    try {
      const data = await fetchPage(filter, start);
      if (n !== seq) return;
      if (data.fingerprint !== result.value?.fingerprint) {
        details.value = false;
        refresh.value++;
        message.error(l('bookmarksChangedPreviewAgain'));
        return;
      }
      page.value = data;
    } catch {
      if (n === seq) {
        details.value = false;
        failed.value = true;
      }
    }
  }
  function apply() {
    const fingerprint = page.value?.fingerprint,
      n = seq;
    confirm(l('tagExistingBookmarks'), l('onlyThisRuleWillBeAppliedYou'), l('apply'), () => {
      if (n !== seq || !details.value) return;
      details.value = false;
      emit('run', 'apply', { id: rule.value.id, fingerprint });
    });
  }
  function remove() {
    confirm(l('deleteThisRule'), l('existingTagsRemainAiCanStillProcess'), l('delete'), () => {
      if (live) emit('run', 'remove', { id: rule.value.id });
    });
  }
  function save(merge: boolean) {
    if (!valid.value) return;
    const draft =
      merge && related.value
        ? { ...related.value, tags: [...new Set([...related.value.tags, ...rule.value.tags])] }
        : rule.value;
    const fresh = draft.tags.filter((t) => t.startsWith('new:'));
    const run = () => {
      if (live) emit('run', 'save', { rule: draft, id: draft.id, confirmCreate: !!fresh.length });
    };
    if (merge || fresh.length)
      confirm(
        merge ? l('mergeRules') : l('createTopLevelTags'),
        (merge ? draft.name + ' · ' + names(draft.tags) + l('keepsExistingStatus') : '') +
          (fresh.length ? l('newTopLevelTags') + names(fresh) : ''),
        l('save'),
        run,
      );
    else run();
  }
</script>
<style scoped>
  .editor,
  .body,
  .field,
  .condition,
  .preview,
  .details {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .editor {
    align-self: start;
    overflow: visible;
  }
  .bar,
  .row,
  .spread,
  .match,
  .modes {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .bar,
  .spread,
  .match {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .bar {
    padding: var(--ui-space-18, 18px) var(--ui-space-24, 24px);
    border-bottom: 1px solid var(--workspace-border);
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-18, 18px);
  }
  .body,
  .field,
  .condition,
  .preview,
  .details {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-10, 10px);
  }
  .body {
    padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px);
    gap: var(--ui-space-22, 22px);
  }
  .bottom {
    position: sticky;
    bottom: 0;
    z-index: 3;
    border: 0;
    border-top: 1px solid var(--workspace-border);
    background: var(--surface-panel-bg);
    border-radius: 0 0 var(--ui-space-14, 14px) var(--ui-space-14, 14px);
  }
  small,
  .samples,
  .details p,
  .details .diff {
    font-size: var(--ui-font-13, 13px);
    color: var(--sub-text-color);
    line-height: 1.6;
    display: block;
  }
  .samples {
    display: flex;
    flex-wrap: wrap;
  }
  .samples b {
    color: var(--success-color);
  }
  .warning,
  .samples b.warning {
    color: var(--error-color);
  }
  .notice,
  .tip,
  .overlap,
  .match span,
  .diff b {
    color: var(--workspace-purple-text);
  }
  .inputs {
    display: grid;
    grid-template-columns: 1.2fr 1fr 2fr auto;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .inputs.site {
    grid-template-columns: 1.2fr 3fr auto;
  }
  .inputs > *,
  .row > * {
    min-width: 0;
  }
  .left,
  .tip,
  .overlap {
    justify-self: start;
    padding-inline: 0;
    white-space: normal;
    height: auto;
    text-align: left;
  }
  .modes,
  .preview {
    padding: var(--ui-space-3, 3px);
    border-radius: var(--ui-space-10, 10px);
    background: var(--workspace-content-bg, var(--tint));
  }
  .modes {
    gap: 0;
  }
  .modes [aria-pressed='true'] {
    color: var(--workspace-purple-text);
    background: var(--surface-panel-bg);
  }
  .preview {
    padding: var(--ui-space-16, 16px);
  }
  .match,
  .details .diff {
    padding: var(--ui-space-12, 12px) 0;
    border-top: 1px solid var(--workspace-border);
  }
  .match div {
    min-width: 0;
    flex: 1;
  }
  .match span {
    max-width: 42%;
  }
  .match b,
  .match small {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .details .diff {
    display: grid;
    gap: var(--ui-space-12, 12px);
    grid-template-columns: 2fr 1fr 1fr 1fr;
    color: var(--text-color);
  }
  @media (max-width: 820px) {
    .bar,
    .body {
      padding: var(--ui-space-14, 14px);
    }
    .details .diff {
      grid-template-columns: 1fr 1fr;
    }
    .inputs {
      grid-template-columns: 1fr 1fr auto;
    }
    .inputs:not(.site) > :nth-child(3) {
      grid-area: 2/1/3/4;
    }
    .inputs.site {
      grid-template-columns: 1fr 1.5fr auto;
    }
    .bottom {
      padding-bottom: calc(var(--ui-space-14, 14px) + env(safe-area-inset-bottom));
    }
    .bar {
      gap: var(--ui-space-6, 6px);
    }
    .row {
      gap: var(--ui-space-5, 5px);
    }
  }
</style>
