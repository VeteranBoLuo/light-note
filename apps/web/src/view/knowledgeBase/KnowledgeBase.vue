<template>
  <div v-if="root" class="knowledge-base" :class="{ compact: mobile }">
    <MobilePageHeader v-if="mobile" :title="label('kb')" @back="back" />
    <div v-else class="kb-header">
      <div
        ><h2 class="kb-title">{{ label('kb') }}</h2
        ><small>{{ label('kbIntro') }}</small></div
      >
      <BButton type="text" trailing-chevron @click="exit">{{ label('home') }}</BButton>
      <BButton :leading-icon="icon.infrastructure.refresh" :loading="listing" :disabled="saving" @click="refresh">{{
        label('refresh')
      }}</BButton>
    </div>
    <BTabs v-model:active-tab="tab" class="kb-tabs" :options="tabs" />
    <KnowledgeEffects v-if="tab !== 'list'" ref="effects" :tab="tab" :initial="effectVersion" @open="viewArticle" />
    <div v-show="tab === 'list'" class="kb-body" :class="{ searching: resultsVisible }">
      <div v-show="!mobile || !currentItem || resultsVisible" class="kb-left">
        <div class="kb-left-top">
          <BInput
            v-model:value="searchKeyword"
            clearable
            :placeholder="t('knowledgeBase.searchPlaceholder')"
            class="kb-search-input"
            @input="onSearchInput"
          >
            <template #prefix>
              <svg-icon :src="icon.navigation.search" size="16" />
            </template>
          </BInput>
          <BButton type="primary" @click="startCreate">
            <SvgIcon :src="icon.common.plus" size="15" aria-hidden="true" />
            新建
          </BButton>
        </div>

        <div class="kb-filters">
          <BSelect
            v-model:value="filterCategory"
            :options="categoryFilterOptions"
            placeholder="全部分类"
            @change="filterList"
            class="kb-filter-select"
          />
          <BSelect
            v-model:value="filterStatus"
            :options="statusFilterOptions"
            placeholder="全部状态"
            @change="filterList"
            class="kb-filter-select"
          />
        </div>

        <div v-if="!isSearchMode" class="kb-count"
          ><small>{{ label('articles') }} · {{ total }}</small>
          <BButton
            v-if="listItems.length"
            size="small"
            type="text"
            :title="label('selectPage')"
            @click="selectedIds = selectedIds.length ? [] : listItems.map((i) => i.id)"
            >{{ label(selectedIds.length ? 'unselect' : 'batch') }}</BButton
          >
        </div>
        <div v-show="!mobile || !resultsVisible" class="kb-list">
          <div v-if="isSearchMode" class="kb-search-hint">搜索中，请在右侧结果中选择</div>
          <template v-else>
            <div
              v-for="item in listItems"
              :key="item.id"
              class="kb-list-item"
              :class="{ active: currentId === item.id }"
            >
              <div class="kb-list-item-left">
                <BCheckbox
                  :aria-label="item.title"
                  :checked="selectedIds.includes(item.id)"
                  @click.stop
                  @change="toggleSelect(item.id)"
                  class="kb-checkbox"
                />
                <BButton type="text" class="kb-list-item-info" @click="selectItem(item)">
                  <span class="kb-name">
                    <span class="kb-list-item-title">{{ item.title }}</span>
                    <small
                      >{{ item.category
                      }}{{ item.category === '帮助中心' && item.helpSection ? ' · ' + item.helpSection : '' }}</small
                    >
                  </span>
                  <BChip :tone="item.status === 'public' ? 'success' : 'neutral'">{{
                    item.status === 'public' ? '公开' : '内部'
                  }}</BChip>
                </BButton>
              </div>
            </div>
            <BButton v-if="!listing && !listError && listItems.length < total" type="text" @click="loadList(true)">{{
              label('more')
            }}</BButton>
          </template>
          <p v-if="listing" role="status">{{ label('loading') }}</p>
          <p v-else-if="listError" role="alert"
            >{{ label('error') }}<BButton @click="loadList(listItems.length > 0)">{{ label('again') }}</BButton></p
          >
          <div v-else-if="!isSearchMode && listItems.length === 0" class="kb-empty">暂无条目</div>
        </div>

        <!-- Batch action bar -->
        <div v-if="selectedIds.length > 0" class="kb-batch-bar">
          <span class="kb-batch-count">已选 {{ selectedIds.length }} 项</span>
          <BButton size="small" class="kb-batch-btn" @click="batchSetStatus('public')">公开</BButton>
          <BButton size="small" class="kb-batch-btn" @click="batchSetStatus('internal')">内部</BButton>
          <BButton size="small" class="kb-batch-btn" @click="showBatchCategory = true">改分类</BButton>
          <BButton size="small" class="kb-batch-btn kb-batch-btn--danger" @click="batchDelete">归档</BButton>
        </div>
      </div>

      <!-- Right panel: 搜索时显示结果卡片，否则显示编辑器 -->
      <div v-show="!mobile || !!currentItem || resultsVisible" class="kb-right">
        <!-- 搜索结果 -->
        <template v-if="resultsVisible">
          <div class="kb-search-results">
            <div class="kb-search-results-header">
              <span class="kb-search-results-count">{{
                t('knowledgeBase.searchResults', { count: searchResults.length })
              }}</span>
              <BButton size="small" class="kb-search-clear" @click="clearSearch">
                <SvgIcon :src="icon.navigation.close" size="14" aria-hidden="true" />
                {{ t('knowledgeBase.clearSearch') }}
              </BButton>
            </div>
            <div v-if="searchError" role="alert"
              >{{ label('error') }} <BButton @click="doSearch">{{ label('again') }}</BButton></div
            >
            <div v-else-if="searching" role="status">{{ label('loading') }}</div>
            <div v-else-if="searchResults.length === 0" class="kb-search-empty">{{
              t('knowledgeBase.searchEmpty')
            }}</div>
            <BButton
              type="text"
              v-for="item in searchResults"
              :key="item.id"
              class="kb-search-card"
              @click="selectSearchResult(item)"
            >
              <div class="kb-search-card-icon"><SvgIcon :src="icon.help_document" size="20" aria-hidden="true" /></div>
              <div class="kb-search-card-body">
                <div class="kb-search-card-title" v-html="highlightText(item.title, searchKeyword)"></div>
                <div class="kb-search-card-meta">
                  <span class="kb-badge" :class="'kb-badge--' + item.status">{{
                    item.status === 'public' ? '公开' : '内部'
                  }}</span>
                  <span class="kb-category-label">{{ item.category }}</span>
                  <span v-if="item.category === '帮助中心' && item.helpSection" class="kb-help-section-label">{{
                    item.helpSection
                  }}</span>
                </div>
                <div class="kb-search-card-snippet" v-html="getSearchSnippet(item, searchKeyword)"></div>
              </div>
            </BButton>
          </div>
        </template>
        <!-- 编辑器 -->
        <template v-else>
          <div v-if="mobile && !returnToSearch && currentItem" class="kb-return-bar"
            ><BButton size="small" type="text" :leading-icon="icon.arrow_left" @click="back">{{
              label('articleList')
            }}</BButton></div
          >
          <div v-if="returnToSearch" class="kb-return-bar">
            <BButton size="small" class="kb-return-btn" @click="goBackToSearch">
              <SvgIcon :src="icon.arrow_left" size="14" aria-hidden="true" />
              {{ t('knowledgeBase.backToResults') }}
            </BButton>
          </div>
          <div v-if="currentItem" class="kb-editor">
            <div class="kb-editor-top">
              <div class="kb-count">
                <BChip :tone="editStatus === 'public' ? 'success' : 'neutral'">{{
                  editStatus === 'public' ? '公开' : '内部'
                }}</BChip>
                <small :title="currentItem.version">{{
                  currentItem.version ? label('version') + ' ' + currentItem.version.slice(0, 8) : label('new')
                }}</small>
                <BButton v-if="currentItem.version" type="text" size="small" trailing-chevron @click="inspect">{{
                  label('inspect')
                }}</BButton>
              </div>
              <BInput v-model:value="editTitle" placeholder="标题" class="kb-title-input" />
              <div class="kb-editor-meta">
                <label class="kb-meta-label"
                  >分类：<BInput v-model:value="editCategory" placeholder="输入分类名称" class="kb-category-input"
                /></label>
                <label v-if="isHelpCenterArticle" class="kb-meta-label"
                  >帮助栏目：<BInput
                    v-model:value="editHelpSection"
                    maxlength="50"
                    placeholder="例如：笔记与编辑"
                    class="kb-help-section-input"
                /></label>
                <label class="kb-meta-label"
                  >状态：<BSelect v-model:value="editStatus" :options="statusOptions" class="kb-meta-select"
                /></label>
                <label class="kb-meta-label"
                  >类型：<BSelect v-model:value="editType" :options="typeOptions" class="kb-meta-select"
                /></label>
              </div>
              <small :aria-label="label('range')">{{
                label(
                  editStatus !== 'public'
                    ? 'private'
                    : !isHelpCenterArticle
                      ? 'other'
                      : dirty || !currentId
                        ? 'willPublish'
                        : 'published',
                )
              }}</small>
            </div>
            <Editor :key="currentId" v-model:content="editContent" v-model:type="editType" class="kb-editor-area" />
            <div class="kb-editor-actions">
              <BButton v-if="currentId" type="ghost" tone="danger" :disabled="saving" @click="deleteItem">归档</BButton>
              <small class="kb-editor-time">{{
                dirty
                  ? label('dirty')
                  : currentId
                    ? label('saved') + ' · ' + String(currentItem.updatedAt || '').slice(0, 10)
                    : label('new')
              }}</small>
              <BButton type="primary" @click="saveItem" :loading="saving">保存</BButton>
            </div>
          </div>
          <div v-else class="kb-editor-empty">
            <p>{{ t('knowledgeBase.selectHint') }}</p>
          </div>
        </template>
      </div>
    </div>

    <BModal
      v-model:visible="showBatchCategory"
      title="修改分类"
      width="var(--ui-layout-360, 360px)"
      @ok="confirmBatchCategory"
    >
      <BSelect v-model:value="batchCategoryValue" :options="categoryOptions" class="kb-batch-category-select" />
    </BModal>
    <AdminRiskActionModal
      v-model:visible="riskVisible"
      :title="riskConfig.title"
      :impact="riskConfig.impact"
      :confirm-phrase="riskConfig.phrase"
      :confirm-label="riskConfig.label"
      :loading="saving"
      @confirm="confirmRiskAction"
    />
  </div>
  <p v-else role="alert">{{ label('denied') }}</p>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
import { useMobileTopBar } from '@/composables/useMobileTopBar';
import { useMobileLayout } from '@/composables/useMobileLayout';
import { createPageReturn } from '@/utils/pageReturn';
import { useAssistantRoot } from '../admin/components/aiOperations/assistantRoot';
import { useReportLabels } from '../admin/components/aiOperations/useReport';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import BChip from '@/components/base/BasicComponents/BChip.vue';
import BTabs from '@/components/base/BasicComponents/BTabs.vue';
import KnowledgeEffects from './KnowledgeEffects.vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter, useRoute } from 'vue-router';
import icon from '@/config/icon';
import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
import BInput from '@/components/base/BasicComponents/BInput.vue';
import BSelect from '@/components/base/BasicComponents/BSelect.vue';
import BButton from '@/components/base/BasicComponents/BButton.vue';
import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
import AdminRiskActionModal from '@/components/admin/AdminRiskActionModal.vue';
import Editor from '@/components/noteLibrary/detail/Editor.vue';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import { apiBasePost } from '@/http/request';

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const mobile = useMobileLayout(),
  root = useAssistantRoot(),
  { label } = useReportLabels();
const exit = createPageReturn(router, '/admin');
const tab = ref('list'),
  effectVersion = ref<{ id: string; version: string } | null>(null),
  effects = ref<InstanceType<typeof KnowledgeEffects>>();
const tabs = computed(() =>
  (mobile.value ? ['list', 'effects', 'probe'] : ['list', 'effects']).map((key) => ({ key, label: label(key) })),
);
const listing = ref(false),
  listError = ref(false),
  total = ref(0);
const resultsVisible = computed(() => isSearchMode.value && !returnToSearch.value);
const dirty = computed(() => {
  const row = currentItem.value;
  return (
    !!row &&
    (editTitle.value !== (row.title || '') ||
      editContent.value !== (row.content || '') ||
      editCategory.value !== row.category ||
      (isHelpCenterArticle.value && editHelpSection.value !== (row.helpSection || '其他帮助')) ||
      editStatus.value !== row.status ||
      editType.value !== row.type)
  );
});
function discard() {
  if (saving.value) return false;
  if (!dirty.value) return true;
  return new Promise<boolean>((resolve) =>
    Alert.alert({
      title: label('dirty'),
      content: label('leave'),
      okText: label('discard'),
      cancelText: label('keep'),
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    }),
  );
}
onBeforeRouteLeave(discard);
onBeforeRouteUpdate((to) => String(to.query.article || '') === currentId.value || discard());
function inspect() {
  effectVersion.value = { id: currentId.value, version: currentItem.value.version };
  tab.value = 'effects';
}
async function viewArticle(id: string) {
  if (currentId.value !== id && !(await discard())) return;
  if (currentId.value === id || (await loadItem(id))) {
    resetSearch();
    tab.value = 'list';
    syncArticleRoute(id);
  }
}
function resetSearch() {
  clearTimeout(searchTimer);
  searchSeq++;
  searchKeyword.value = '';
  searchResults.value = [];
  searchError.value = false;
  searching.value = false;
  isSearchMode.value = false;
  returnToSearch.value = false;
}
async function back() {
  if (tab.value !== 'list') {
    tab.value = 'list';
    return;
  }
  if (returnToSearch.value) {
    await goBackToSearch();
    return;
  }
  if (resultsVisible.value) {
    clearSearch();
    return;
  }
  if (currentItem.value && mobile.value) {
    if (!(await discard())) return;
    clearArticle();
    syncArticleRoute('', true);
  } else exit();
}
useMobileTopBar(['knowledgeBase'], { ownTopBar: true, onBack: back });
watch(tab, (v) => {
  if (v === 'list') effectVersion.value = null;
});
watch(mobile, (v) => {
  if (!v && tab.value === 'probe') tab.value = 'effects';
});
function refresh() {
  if (effects.value) return effects.value.refresh();
  if (resultsVisible.value) return void doSearch();
  if (dirty.value) return message.warning(label('refreshed'));
  void loadList();
  void loadCategories();
  if (currentId.value && !dirty.value) void loadItem(currentId.value);
}

// Data
const listItems = ref<any[]>([]);
const currentItem = ref<any>(null);
const currentId = ref('');
const editTitle = ref('');
const editContent = ref('');
const editCategory = ref('帮助中心');
const editHelpSection = ref('其他帮助');
const editStatus = ref('internal');
const editType = ref<'html' | 'markdown'>('html');
const selectedIds = ref<string[]>([]);
const filterCategory = ref('');
const filterStatus = ref('');
const searchKeyword = ref('');
const searchResults = ref<any[]>([]);
const isSearchMode = ref(false);
const searchError = ref(false),
  searching = ref(false);
const returnToSearch = ref(false);
const savedSearchKeyword = ref('');
const showBatchCategory = ref(false);
const batchCategoryValue = ref('帮助中心');
const saving = ref(false);
type KnowledgeRiskKind = 'save' | 'archive' | 'batchStatus' | 'batchCategory' | 'batchArchive';
type RiskPayload = { reason: string; confirmed: true; confirmText: string };
const riskVisible = ref(false);
const riskKind = ref<KnowledgeRiskKind>('save');
const pendingBatchStatus = ref<'public' | 'internal'>('internal');

const categories = ref<string[]>(['帮助中心']);
let unavailableArticleId = '';
const isHelpCenterArticle = computed(() => editCategory.value.trim() === '帮助中心');

function routeArticleId() {
  const value = route.query.article;
  return Array.isArray(value) ? String(value[0] || '') : String(value || '');
}

function articleQuery(articleId = '') {
  const query = { ...route.query };
  if (articleId) query.article = articleId;
  else delete query.article;
  return query;
}

function syncArticleRoute(articleId: string, replace = false) {
  if (routeArticleId() === articleId) return;
  const navigation = { name: 'knowledgeBase', query: articleQuery(articleId) };
  void (replace ? router.replace(navigation) : router.push(navigation));
}

const categoryOptions = computed(() => categories.value.map((c) => ({ value: c, label: c })));

async function loadCategories() {
  const owner = root.value;
  const res = await apiBasePost('/api/knowledgeBase/categories').catch(() => null);
  if (!res || owner !== root.value) return;
  if (res.status === 200 && Array.isArray(res.data)) {
    categories.value = res.data;
  }
}
const statusOptions = computed(() => [
  { value: 'public', label: '公开' },
  { value: 'internal', label: '内部' },
]);
const typeOptions = computed(() => [
  { value: 'html', label: 'HTML' },
  { value: 'markdown', label: 'Markdown' },
]);
const categoryFilterOptions = computed(() => [{ value: '', label: '全部分类' }, ...categoryOptions.value]);
const statusFilterOptions = computed(() => [{ value: '', label: '全部状态' }, ...statusOptions.value]);
const riskConfig = computed(() => {
  if (riskKind.value === 'archive') {
    return {
      title: '归档知识条目',
      impact: `将“${editTitle.value || currentId.value}”转为内部状态并从知识库工作台归档。内容与审计证据会保留。`,
      phrase: '确认归档知识',
      label: '确认归档',
    };
  }
  if (riskKind.value === 'batchArchive') {
    return {
      title: '批量归档知识',
      impact: `将 ${selectedIds.value.length} 条知识转为内部状态并归档，内容与审计证据会保留。`,
      phrase: '确认归档知识',
      label: '确认归档',
    };
  }
  if (riskKind.value === 'batchStatus') {
    const publishing = pendingBatchStatus.value === 'public';
    return {
      title: publishing ? '批量发布知识' : '批量转为内部知识',
      impact: `将 ${selectedIds.value.length} 条知识调整为“${publishing ? '公开' : '内部'}”。只有公开且未归档的帮助中心文章可供帮助问答检索。`,
      phrase: publishing ? '确认发布知识' : '',
      label: publishing ? '确认发布' : '确认调整',
    };
  }
  if (riskKind.value === 'batchCategory') {
    return {
      title: '批量修改知识分类',
      impact: `将 ${selectedIds.value.length} 条知识移动到“${batchCategoryValue.value}”分类。移入帮助中心的公开文章可供帮助问答检索。`,
      phrase: batchCategoryValue.value.trim() === '帮助中心' ? '确认发布知识' : '',
      label: '确认修改',
    };
  }
  const publishing =
    editStatus.value === 'public' &&
    (!currentId.value ||
      currentItem.value?.status !== 'public' ||
      (isHelpCenterArticle.value && currentItem.value?.category !== '帮助中心'));
  return {
    title: publishing ? '发布知识条目' : currentId.value ? '保存知识条目' : '创建知识条目',
    impact: publishing
      ? `“${editTitle.value}”将设为公开。仅帮助中心文章供帮助问答检索，请确认不含内部信息。`
      : `将保存“${editTitle.value}”的内容、分类、状态与类型变更。`,
    phrase: publishing ? '确认发布知识' : '',
    label: publishing ? '确认发布' : '确认保存',
  };
});

let listSeq = 0,
  itemSeq = 0,
  searchSeq = 0,
  page = 1;
function filterList() {
  clearTimeout(searchTimer);
  selectedIds.value = [];
  if (searchKeyword.value.trim()) void doSearch();
  else resetSearch();
  void loadList();
}
async function loadList(more = false) {
  const seq = ++listSeq,
    currentPage = more ? page + 1 : 1;
  listing.value = true;
  listError.value = false;
  if (!more) {
    listItems.value = [];
    total.value = 0;
    selectedIds.value = [];
  }
  try {
    const res = await apiBasePost('/api/knowledgeBase/list', {
      filters: { category: filterCategory.value || undefined, status: filterStatus.value || undefined },
      pageSize: 100,
      currentPage,
    });
    if (seq !== listSeq) return;
    if (res.status !== 200 || !res.data) throw Error('UNAVAILABLE');
    page = currentPage;
    total.value = res.data.total;
    listItems.value = more ? [...listItems.value, ...res.data.items] : res.data.items;
    if (!more && !currentItem.value && !isSearchMode.value) {
      if (routeArticleId()) await openArticleFromRoute();
      else if (!mobile.value && listItems.value.length) await loadItem(String(listItems.value[0].id));
    }
  } catch {
    if (seq === listSeq) listError.value = true;
  } finally {
    if (seq === listSeq) listing.value = false;
  }
}

function clearArticle() {
  itemSeq++;
  currentId.value = '';
  currentItem.value = null;
}
async function selectItem(item: any, syncRoute = true) {
  if (currentId.value === String(item.id)) return;
  if (!(await discard())) return;
  resetSearch();
  if ((await loadItem(String(item.id))) && syncRoute) syncArticleRoute(String(item.id));
}

async function loadItem(id: string) {
  const seq = ++itemSeq;
  const source = [editTitle, editContent, editCategory, editHelpSection, editStatus, editType];
  const before = source.map((field) => field.value);
  const res = await apiBasePost('/api/knowledgeBase/get', { id }).catch(() => null);
  if (seq !== itemSeq || source.some((field, i) => field.value !== before[i])) return;
  if (res?.status === 404) return false;
  if (!res || res.status !== 200 || !res.data) {
    message.warning(label('error'));
    return;
  }
  currentId.value = String(res.data.id || id);
  currentItem.value = res.data;
  editTitle.value = res.data.title || '';
  editContent.value = res.data.content || '';
  editCategory.value = res.data.category || '帮助中心';
  editHelpSection.value = res.data.helpSection || '其他帮助';
  editStatus.value = res.data.status || 'internal';
  editType.value = res.data.type || 'html';
  return true;
}

async function openArticleFromRoute() {
  const articleId = routeArticleId();
  if (!articleId) {
    unavailableArticleId = '';
    if (isSearchMode.value || (!currentId.value && currentItem.value)) return;
    clearArticle();
    if (!mobile.value && listItems.value.length) await selectItem(listItems.value[0], false);
    return;
  }
  if (currentId.value === articleId && currentItem.value) return;
  resetSearch();
  const loaded = await loadItem(articleId);
  if (loaded === undefined || routeArticleId() !== articleId) return;
  if (loaded) {
    unavailableArticleId = '';
    return;
  }
  clearArticle();
  syncArticleRoute('', true);
  if (unavailableArticleId !== articleId) {
    unavailableArticleId = articleId;
    message.warning('该知识条目不存在或已被删除');
  }
  if (!mobile.value && listItems.value.length) await selectItem(listItems.value[0], false);
}

// Create new
async function startCreate() {
  if (!(await discard())) return;
  resetSearch();
  clearArticle();
  currentItem.value = {
    title: '',
    content: '',
    category: '帮助中心',
    helpSection: '其他帮助',
    status: 'internal',
    type: 'html',
  };
  editTitle.value = '';
  editContent.value = '';
  editCategory.value = '帮助中心';
  editHelpSection.value = '其他帮助';
  editStatus.value = 'internal';
  editType.value = 'html';
  syncArticleRoute('', true);
}

// Save
function saveItem() {
  if (!editTitle.value?.trim()) {
    message.warning('标题不能为空');
    return;
  }
  riskKind.value = 'save';
  riskVisible.value = true;
}

async function executeSave(action: RiskPayload) {
  const id = currentId.value;
  const owner = root.value;
  const res = await apiBasePost(id ? '/api/knowledgeBase/update' : '/api/knowledgeBase/create', {
    ...(id ? { id, snapshot: currentItem.value.snapshot } : {}),
    title: editTitle.value.trim(),
    content: editContent.value,
    category: editCategory.value,
    helpSection: isHelpCenterArticle.value ? editHelpSection.value.trim() || '其他帮助' : null,
    status: editStatus.value,
    type: editType.value,
    ...action,
  });
  if (owner !== root.value) return;
  if (res.status !== 200) {
    if (res.status === 409) riskVisible.value = false;
    return;
  }
  if (!res.data?.auditId || (!id && !res.data.id)) throw Error('MISSING_RECEIPT');
  if (!id) {
    currentId.value = res.data.id;
    syncArticleRoute(currentId.value, true);
  }
  message.success((id ? '保存成功' : '创建成功') + ' · 审计 ' + String(res.data.auditId).slice(0, 8));
  riskVisible.value = false;
  await loadItem(currentId.value);
  if (owner === root.value) await Promise.all([loadList(), loadCategories()]);
}

// Delete
function deleteItem() {
  if (!currentId.value) return;
  riskKind.value = 'archive';
  riskVisible.value = true;
}

// Search
let searchTimer: any = null;
function onSearchInput() {
  searchSeq++;
  searchResults.value = [];
  searchError.value = false;
  searching.value = true;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    doSearch();
  }, 300);
}

async function doSearch() {
  const seq = ++searchSeq;
  const kw = searchKeyword.value.trim();
  if (!kw) {
    resetSearch();
    return;
  }
  selectedIds.value = [];
  returnToSearch.value = false;
  searchError.value = false;
  searching.value = true;
  searchResults.value = [];
  isSearchMode.value = true;
  const res = await apiBasePost('/api/knowledgeBase/search', {
    keyword: kw,
    category: filterCategory.value || undefined,
    status: filterStatus.value || undefined,
  }).catch(() => null);
  if (seq !== searchSeq) return;
  searching.value = false;
  if (!res || res.status !== 200 || !res.data) {
    searchError.value = true;
    return;
  }
  searchResults.value = res.data.items || [];
  savedSearchKeyword.value = kw;
}

function clearSearch() {
  resetSearch();
}

function getSearchSnippet(item: any, keyword: string): string {
  const text = item.contentPreview || item.content_preview || '';
  if (!keyword?.trim() || !text) return '';
  return highlightText(text, keyword);
}

/** 点击搜索结果 → 加载文章，保留搜索状态以便返回 */
async function selectSearchResult(result: any) {
  if (currentId.value !== String(result.id) && !(await discard())) return;
  savedSearchKeyword.value = searchKeyword.value;
  returnToSearch.value = true;
  // 直接加载，不经过 selectItem（selectItem 会清空搜索）
  if (currentId.value === String(result.id) || (await loadItem(String(result.id)))) syncArticleRoute(String(result.id));
  else returnToSearch.value = false;
}

async function goBackToSearch() {
  if (!(await discard())) return;
  clearArticle();
  searchKeyword.value = savedSearchKeyword.value;
  isSearchMode.value = true;
  returnToSearch.value = false;
  syncArticleRoute('', true);
  doSearch();
}

// Toggle select
function toggleSelect(id: string) {
  const idx = selectedIds.value.indexOf(id);
  if (idx >= 0) selectedIds.value.splice(idx, 1);
  else selectedIds.value.push(id);
}

// Batch operations
function batchSetStatus(status: string) {
  pendingBatchStatus.value = status === 'public' ? 'public' : 'internal';
  riskKind.value = 'batchStatus';
  riskVisible.value = true;
}

function confirmBatchCategory() {
  showBatchCategory.value = false;
  riskKind.value = 'batchCategory';
  riskVisible.value = true;
}

async function batchDelete() {
  riskKind.value = 'batchArchive';
  riskVisible.value = true;
}

async function confirmRiskAction(action: RiskPayload) {
  if (saving.value || !root.value) return;
  if (riskKind.value.startsWith('batch') && selectedIds.value.includes(currentId.value) && dirty.value) {
    riskVisible.value = false;
    message.warning(label('refreshed'));
    return;
  }
  saving.value = true;
  const owner = root.value;
  try {
    if (riskKind.value === 'save') return await executeSave(action);
    if (riskKind.value === 'archive') {
      const archivedId = currentId.value;
      const res = await apiBasePost('/api/knowledgeBase/delete', { id: archivedId, ...action });
      if (owner !== root.value || res.status !== 200 || !res.data?.auditId) return;
      message.success(`已归档 · 审计 ${String(res.data?.auditId || '').slice(0, 8)}`);
      listItems.value = listItems.value.filter((item) => String(item.id) !== archivedId);
      clearArticle();
      syncArticleRoute('', true);
    } else if (riskKind.value === 'batchStatus') {
      const count = selectedIds.value.length;
      const res = await apiBasePost('/api/knowledgeBase/batchUpdateStatus', {
        ids: [...selectedIds.value],
        status: pendingBatchStatus.value,
        ...action,
      });
      if (owner !== root.value || res.status !== 200 || !res.data?.auditId) return;
      message.success(`已更新 ${count} 条状态 · 审计 ${String(res.data?.auditId || '').slice(0, 8)}`);
      selectedIds.value = [];
    } else if (riskKind.value === 'batchCategory') {
      const count = selectedIds.value.length;
      const res = await apiBasePost('/api/knowledgeBase/batchUpdateCategory', {
        ids: [...selectedIds.value],
        category: batchCategoryValue.value,
        ...action,
      });
      if (owner !== root.value || res.status !== 200 || !res.data?.auditId) return;
      message.success(`已更新 ${count} 条分类 · 审计 ${String(res.data?.auditId || '').slice(0, 8)}`);
      selectedIds.value = [];
    } else {
      const archivedIds = [...selectedIds.value];
      const res = await apiBasePost('/api/knowledgeBase/batchDelete', { ids: archivedIds, ...action });
      if (owner !== root.value || res.status !== 200 || !res.data?.auditId) return;
      message.success(`已归档 ${archivedIds.length} 条 · 审计 ${String(res.data?.auditId || '').slice(0, 8)}`);
      listItems.value = listItems.value.filter((item) => !archivedIds.includes(String(item.id)));
      if (archivedIds.includes(currentId.value)) {
        clearArticle();
        syncArticleRoute('', true);
      }
      selectedIds.value = [];
    }
    riskVisible.value = false;
    if (currentId.value && !dirty.value) await loadItem(currentId.value);
    if (owner === root.value) await loadList();
  } catch {
    message.error(label('writeError'));
  } finally {
    saving.value = false;
  }
}

// Highlight
function highlightText(text: string, keyword: string): string {
  const escapedText = String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  if (!keyword?.trim() || !escapedText) return escapedText;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  return escapedText.replace(regex, '<mark class="kb-highlight">$1</mark>');
}

function invalidate() {
  listSeq++;
  unavailableArticleId = '';
  resetSearch();
  clearArticle();
  selectedIds.value = [];
  filterCategory.value = '';
  filterStatus.value = '';
  savedSearchKeyword.value = '';
  categories.value = ['帮助中心'];
  listItems.value = [];
  total.value = 0;
  riskVisible.value = false;
  showBatchCategory.value = false;
  tab.value = 'list';
}
watch(
  root,
  (owner) => {
    invalidate();
    if (owner) {
      void loadList();
      void loadCategories();
    }
  },
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(invalidate);
watch(
  () => route.query.article,
  () => {
    if (root.value) void openArticleFromRoute();
  },
);
</script>

<style lang="less" scoped>
.knowledge-base {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: var(--ui-space-20, 20px);
  box-sizing: border-box;
}
.kb-header {
  flex-shrink: 0;
  margin-bottom: var(--ui-space-16, 16px);
}
.kb-title {
  font-size: var(--ui-font-20, 20px);
  font-weight: 700;
  margin: 0;
  color: var(--text-color);
}

.kb-body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: var(--ui-space-16, 16px);
}

/* Left panel */
.kb-left {
  width: var(--ui-layout-320, 320px);
  min-width: var(--ui-layout-320, 320px);
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-8, 8px);
  border: 1px solid var(--card-border-color);
  border-radius: 8px;
  padding: var(--ui-space-12, 12px);
  box-sizing: border-box;
}
.kb-left-top {
  display: flex;
  gap: var(--ui-space-8, 8px);
  align-items: center;
}
.kb-search-input {
  flex: 1;
}
.kb-filters {
  display: flex;
  gap: var(--ui-space-8, 8px);
}
.kb-filter-select {
  flex: 1;
  min-width: 0;
}
.kb-list {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}
.kb-list-item {
  display: flex;
  align-items: flex-start;
  padding: var(--ui-space-8, 8px) var(--ui-space-6, 6px);
  border-radius: 6px;
  cursor: pointer;
  gap: var(--ui-space-8, 8px);
  transition: background 0.15s;
}
.kb-list-item:hover,
.kb-list-item.active {
  background: var(--bl-input-noBorder-bg-color);
}
.kb-list-item-left {
  display: flex;
  gap: var(--ui-space-8, 8px);
  align-items: flex-start;
  width: 100%;
  cursor: pointer;
}
.kb-checkbox {
  margin-top: var(--ui-space-3, 3px);
  cursor: pointer;
}
.kb-list-item-info {
  flex: 1;
  min-width: 0;
  cursor: pointer;
}
.kb-list-item-title {
  font-size: var(--ui-font-13, 13px);
  font-weight: 600;
  color: var(--text-color);
  margin-bottom: var(--ui-space-3, 3px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kb-list-item-meta {
  display: flex;
  gap: var(--ui-space-6, 6px);
  align-items: center;
  font-size: var(--ui-font-11, 11px);
}

/* Badge */
.kb-badge {
  font-size: var(--ui-font-11, 11px);
  padding: var(--ui-space-1, 1px) var(--ui-space-5, 5px);
  border-radius: 3px;
}
.kb-badge--public {
  color: var(--resource-note-color, #00a884);
}
.kb-badge--internal {
  color: var(--desc-color);
}
.kb-category-label {
  color: var(--desc-color);
  font-size: var(--ui-font-11, 11px);
}
.kb-help-section-label {
  color: var(--resource-bookmark-color);
  font-size: var(--ui-font-11, 11px);
}

/* Batch */
.kb-batch-bar {
  flex-shrink: 0;
  display: flex;
  gap: var(--ui-space-6, 6px);
  align-items: center;
  padding: var(--ui-space-8, 8px) 0 0;
  border-top: 1px solid var(--card-border-color);
  flex-wrap: wrap;
}
.kb-batch-count {
  font-size: var(--ui-font-12, 12px);
  color: var(--desc-color);
  margin-right: var(--ui-space-4, 4px);
}
.kb-batch-btn {
  border: 1px solid var(--card-border-color);
  background: transparent;
  color: var(--text-color);
  font-size: var(--ui-font-12, 12px);
  padding: var(--ui-space-3, 3px) var(--ui-space-10, 10px);
  border-radius: 4px;
  cursor: pointer;
}
.kb-batch-btn:hover {
  border-color: var(--primary-color);
  color: var(--primary-color);
}
.kb-batch-btn--danger:hover {
  border-color: #ff4d4f;
  color: #ff4d4f;
}

/* Right panel */
.kb-right {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--card-border-color);
  border-radius: 8px;
  overflow: hidden;
}
.kb-return-bar {
  flex-shrink: 0;
  padding: var(--ui-space-8, 8px) var(--ui-space-16, 16px);
  border-bottom: 1px solid var(--card-border-color);
  background: var(--bl-input-noBorder-bg-color);
}
.kb-return-btn {
  border: none;
  background: transparent;
  color: var(--primary-color);
  font-size: var(--ui-font-13, 13px);
  cursor: pointer;
  padding: 0;
}
.kb-return-btn:hover {
  color: var(--workspace-purple-text);
}
.kb-editor {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: var(--ui-space-16, 16px);
  overflow: hidden;
}
.kb-editor-top {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-10, 10px);
  margin-bottom: var(--ui-space-12, 12px);
}
.kb-title-input {
  width: 100% !important;
}
.kb-editor-meta {
  display: flex;
  gap: var(--ui-space-16, 16px);
  font-size: var(--ui-font-13, 13px);
  color: var(--text-color);
  align-items: center;
  flex-wrap: wrap;
}
.kb-meta-label {
  display: inline-flex;
  align-items: center;
  gap: var(--ui-space-4, 4px);
  white-space: nowrap;
}
/* 去掉 BSelect 的外边框 */
:deep(.kb-meta-select .select-trigger) {
  border: none;
  background: var(--bl-input-noBorder-bg-color);
  border-radius: 6px;
  height: var(--ui-control-28, 28px);
}
/* 分类输入框 */
.kb-category-input {
  width: var(--ui-layout-120, 120px) !important;
}
.kb-help-section-input {
  width: var(--ui-layout-150, 150px) !important;
}
.kb-category-input .input-container {
  height: var(--ui-control-28, 28px) !important;
  min-width: 0 !important;
}
.kb-help-section-input .input-container {
  height: var(--ui-control-28, 28px) !important;
  min-width: 0 !important;
}
:deep(.kb-filter-select .select-trigger) {
  border: none;
  background: var(--bl-input-noBorder-bg-color);
  border-radius: 6px;
  height: var(--ui-control-32, 32px);
}
.kb-meta-select {
  min-width: var(--ui-layout-110, 110px);
  vertical-align: middle;
}
.kb-filter-select {
  flex: 1;
  min-width: 0;
}
.kb-editor-area {
  flex: 1;
  min-height: 0;
}
.kb-editor-actions {
  flex-shrink: 0;
  display: flex;
  gap: var(--ui-space-8, 8px);
  align-items: center;
  padding-top: var(--ui-space-12, 12px);
}
.kb-editor-time {
  font-size: var(--ui-font-12, 12px);
  color: var(--desc-color);
  margin-left: auto;
}
.kb-editor-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--desc-color);
}

/* Search results */
/* Search results (inside right panel) */
.kb-search-results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--ui-space-16, 16px);
}
.kb-search-results-header {
  display: flex;
  align-items: center;
  gap: var(--ui-space-12, 12px);
  padding-bottom: var(--ui-space-12, 12px);
  border-bottom: 1px solid var(--card-border-color);
  margin-bottom: var(--ui-space-12, 12px);
}
.kb-search-results-count {
  font-size: var(--ui-font-14, 14px);
  color: var(--desc-color);
}
.kb-search-clear {
  margin-left: auto;
  border: none;
  background: transparent;
  color: var(--primary-color);
  font-size: var(--ui-font-13, 13px);
  cursor: pointer;
}
.kb-search-empty {
  text-align: center;
  padding: var(--ui-space-40, 40px);
  color: var(--desc-color);
}
.kb-search-card {
  display: flex;
  gap: var(--ui-space-10, 10px);
  padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
  border-radius: 6px;
  border: 1px solid var(--card-border-color);
  margin-bottom: var(--ui-space-6, 6px);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}
.kb-search-card:hover {
  border-color: var(--primary-color);
  background: var(--bl-input-noBorder-bg-color);
}
.kb-search-card-icon {
  font-size: var(--ui-font-20, 20px);
  flex-shrink: 0;
  line-height: 1.4;
}
.kb-search-card-body {
  flex: 1;
  min-width: 0;
}
.kb-search-card-title {
  font-size: var(--ui-font-14, 14px);
  font-weight: 600;
  color: var(--text-color);
  margin-bottom: var(--ui-space-2, 2px);
}
.kb-search-card-meta {
  display: flex;
  gap: var(--ui-space-6, 6px);
  margin-bottom: var(--ui-space-4, 4px);
}
.kb-search-card-snippet {
  font-size: var(--ui-font-12, 12px);
  color: var(--desc-color);
  line-height: 1.6;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
mark.kb-highlight {
  background: color-mix(in srgb, #facc15 72%, transparent);
  color: #171717;
  padding: var(--ui-space-1, 1px) var(--ui-space-2, 2px);
  border-radius: 2px;
}

.kb-batch-category-select {
  width: 100%;
}

.kb-empty {
  text-align: center;
  padding: var(--ui-space-20, 20px);
  color: var(--desc-color);
  font-size: var(--ui-font-13, 13px);
}
.kb-search-hint {
  text-align: center;
  padding: var(--ui-space-30, 30px) var(--ui-space-10, 10px);
  color: var(--desc-color);
  font-size: var(--ui-font-13, 13px);
  line-height: 1.6;
}
@import (reference) '@/assets/css/ui-density.less';
.knowledge-base {
  background: var(--surface-panel-bg);
  color: var(--text-color);
  min-height: 0;
  small {
    font-size: .ui-font(13px) [];
    color: var(--desc-color);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
}
.kb-header,
.kb-count {
  display: flex;
  align-items: center;
  gap: .ui-space(10px) [];
  flex-wrap: wrap;
  > :last-child {
    margin-left: auto;
  }
}
.kb-header > div {
  flex: 1;
}
.kb-title {
  font-size: .ui-font(24px) [];
  margin-bottom: .ui-space(6px) [];
}
.kb-tabs {
  flex-shrink: 0;
  margin-bottom: .ui-space(14px) [];
}
.kb-left,
.kb-right {
  background: var(--surface-card-bg);
  border-color: var(--surface-border-color);
  border-radius: 14px;
}
.kb-list-item {
  border: 1px solid transparent;
  &.active {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
}
.kb-name {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: .ui-space(4px) [];
  overflow-wrap: anywhere;
}
.kb-list-item-info.b_btn,
.kb-search-card.b_btn {
  display: flex;
  align-items: start;
  text-align: left;
  width: 100%;
  height: auto;
  white-space: normal;
  color: var(--text-color);
  line-height: 1.5;
  gap: .ui-space(8px) [];
}
.kb-list-item-info.b_btn {
  padding: 0;
  justify-content: space-between;
}
.kb-list-item-title {
  display: block;
}
.kb-editor {
  overflow: auto;
}
.kb-editor-area {
  min-height: var(--ui-layout-240, 240px);
}
.kb-editor-meta {
  gap: .ui-space(10px) [];
}
.kb-search-card.b_btn {
  justify-content: start;
}
.knowledge-base.compact {
  padding: 0 .ui-space(14px) [] .ui-space(12px) [];
  .kb-body {
    flex-direction: column;
    gap: .ui-space(8px) [];
  }
  .kb-left {
    width: 100%;
    min-width: 0;
    flex: 1;
    min-height: 0;
  }
  .searching .kb-left {
    flex: none;
  }
  .kb-right {
    min-height: 0;
  }
  .kb-editor {
    padding: .ui-space(12px) [];
  }
  .kb-editor-meta {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    font-size: .ui-font(12px) [];
  }
  .kb-meta-label {
    min-width: 0;
    display: grid;
  }
  .kb-category-input,
  .kb-help-section-input,
  .kb-meta-select {
    width: 100% !important;
    min-width: 0;
    font-size: .ui-font(13px) [];
  }
  .kb-editor-top {
    gap: .ui-space(6px) [];
  }
  .kb-list-item-title {
    overflow-wrap: anywhere;
    white-space: normal;
  }
}
</style>
