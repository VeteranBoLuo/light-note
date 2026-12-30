<template>
  <div class="html-editor" :class="{ 'is-mobile': mobile }">
    <div v-if="!draft.file" class="empty">
      <div class="pick">
        <h2>{{ label('htmlChoose') }}</h2>
        <div class="drop" @dragover.prevent @drop.prevent="selectLocal(Array.from($event.dataTransfer?.files || []))">
          <SvgIcon :src="fileIcon" size="70" />
          <h2>{{ label('htmlDrop') }}</h2>
          <p>{{ label('htmlLimit') }}</p>
          <div class="buttons">
            <BButton type="primary" :disabled="busy" :leading-icon="icon.toolbox.upload" @click="upload?.open()">
              {{ label('htmlLocal') }}
            </BButton>
            <BButton :disabled="busy" :leading-icon="icon.resource.cloud" @click="picker = 'cloud'">
              {{ label('htmlCloud') }}
            </BButton>
          </div>
        </div>
        <p class="help"><SvgIcon :src="icon.message.info" size="15" />{{ label('htmlHint') }}</p>
        <p v-if="error" role="alert">{{ label(error) }}</p>
      </div>
    </div>
    <template v-else>
      <section v-if="!mobile" class="stage">
        <div class="stage-inner">
          <div class="row">
            <h2>{{ label('htmlFeed') }}</h2>
            <BTabs
              v-model:active-tab="device"
              variant="segment"
              :options="[
                { key: 'desktop', label: label('htmlDesktop') },
                { key: 'phone', label: label('htmlPhone') },
              ]"
            />
          </div>
          <div class="paper" :class="{ phone: device === 'phone' }">
            <CommunityPostItem :post="card" preview collapse-pinned :phone="device === 'phone'" @read="openReader" />
          </div>
          <p class="help"
            ><SvgIcon :src="icon.noteDetail.toolbar.viewPreview" size="15" />{{ label('htmlReadHint') }}</p
          >
        </div>
      </section>
      <section class="settings" :inert="busy">
        <h2 v-if="!mobile">{{ label('publishSettings') }}</h2>
        <div class="field">
          <strong>{{ label('htmlFile') }}</strong>
          <div class="file-row">
            <SvgIcon :src="fileIcon" size="32" />
            <div>
              <strong :title="draft.file.name">{{ draft.file.name }}</strong>
              <small>{{ (draft.file.size / 1048576).toFixed(2) }} MB · {{ label('htmlReady') }}</small>
            </div>
            <BButton type="text" @click="picker = 'replace'">{{ label('htmlReplace') }}</BButton>
          </div>
          <p v-if="error" role="alert">{{ label(error) }}</p>
        </div>
        <div class="field">
          <div class="row">
            <label for="html-post-title">{{ label('saveTitle') }}</label>
            <small>{{ Array.from(draft.title).length }} / {{ limits.title }}</small>
          </div>
          <BInput id="html-post-title" height="40px" v-model:value="draft.title" :maxlength="limits.title" />
        </div>
        <div class="field">
          <label for="html-post-intro">{{ label('htmlIntro') }}</label>
          <BInput
            id="html-post-intro"
            v-model:value="draft.body"
            type="textarea"
            :rows="3"
            :maxlength="limits.body"
            :placeholder="label('htmlIntroHint')"
          />
        </div>
        <div class="field">
          <div class="row">
            <strong>{{ label('htmlCover') }}</strong>
            <BUpload
              :multiple="false"
              accept="image/png,image/jpeg,image/webp"
              raw-file
              :max-total-size="limits.imageBytes"
              @change="selectCover($event[0])"
            >
              <BButton type="text">{{ label(cover ? 'htmlChangeCover' : 'htmlPickCover') }}</BButton>
            </BUpload>
          </div>
          <div v-if="cover" class="cover-row">
            <img :src="cover.url" alt="" />
            <div v-if="!mobile">
              <span>{{ label(draft.extracted ? 'htmlExtracted' : 'htmlChanged') }}</span>
              <small>{{ cover.width }} × {{ cover.height }}</small>
            </div>
          </div>
          <p v-else>{{ label('htmlNeedCover') }}</p>
          <p v-if="coverError" role="alert">{{ label('htmlCoverError') }}</p>
        </div>
        <div class="field">
          <strong>{{ label('topics') }}</strong>
          <BSelect
            v-model:value="draft.topic"
            variant="default"
            :options="topics"
            :aria-label="label('topics')"
            show-search
            search-in-dropdown
            allow-clear
            :placeholder="label('topicSearch')"
          />
        </div>
        <div class="field pin">
          <div class="row">
            <strong>{{ label('htmlPin') }}</strong>
            <BSwitch v-model:checked="draft.pinned" :aria-label="label('htmlPin')" />
          </div>
          <p class="help"><SvgIcon :src="icon.message.info" size="14" />{{ label('htmlSnapshot') }}</p>
          <p v-if="saveFailed" role="alert">{{ label('htmlSaveFailed') }}</p>
        </div>
      </section>
    </template>
    <footer v-if="mobile">
      <BButton
        :disabled="!draft.file || busy"
        :leading-icon="icon.noteDetail.toolbar.viewPreview"
        @click="sample = true"
      >
        {{ label('htmlFeed') }}
      </BButton>
      <BButton type="primary" :disabled="!valid" @click="confirm">{{ label('publishNext') }}</BButton>
    </footer>
    <BUpload
      ref="upload"
      triggerless
      :multiple="false"
      accept=".html,.htm,text/html"
      raw-file
      :max-total-size="limits.htmlBytes"
      :disabled="busy"
      @change="selectLocal"
    />
    <BModal
      v-if="picker"
      :visible="true"
      :title="label(picker === 'cloud' ? 'htmlCloud' : 'htmlChoose')"
      width="min(var(--ui-layout-640, 640px), 94vw)"
      :show-footer="false"
      :close-disabled="busy"
      @close="picker = ''"
    >
      <ResourcePickerPanel
        v-if="picker === 'cloud'"
        :allowed-types="['file']"
        :file-extensions="['html', 'htm']"
        exhaustive-single-type
        show-search
        :placeholder="label('htmlSearch')"
        :disabled="busy"
        @select="selectCloud"
      />
      <div v-else class="buttons">
        <BButton type="primary" :leading-icon="icon.toolbox.upload" :disabled="busy" @click="upload?.open()">
          {{ label('htmlLocal') }}
        </BButton>
        <BButton :leading-icon="icon.resource.cloud" :disabled="busy" @click="picker = 'cloud'">
          {{ label('htmlCloud') }}
        </BButton>
      </div>
    </BModal>
    <BDrawer
      v-if="sample"
      open
      mobile-full-screen
      mobile-page-header
      :title="label('htmlFeed')"
      @close="sample = false"
    >
      <CommunityPostItem :post="card" preview collapse-pinned phone @read="openReader" />
      <BButton block type="primary" @click="openReader">{{ label('htmlFull') }}</BButton>
    </BDrawer>
    <BModal
      v-if="confirming"
      :visible="true"
      :title="label(draft.pinned ? 'htmlConfirmPin' : 'htmlConfirm')"
      :show-footer="false"
      :close-disabled="busy"
      :mask-closable="false"
      @close="confirming = false"
    >
      <div class="confirm-copy">
        <strong>{{ draft.title }}</strong>
        <p>{{ label('htmlAudience') }}</p>
        <p v-if="publishError" role="alert">{{ label(publishError) }}</p>
        <div class="buttons">
          <BButton :disabled="busy" @click="confirming = false">{{ label('continueEditing') }}</BButton>
          <BButton type="primary" :loading="busy" :disabled="!valid" @click="publish">{{
            label('confirmPublish')
          }}</BButton>
        </div>
      </div>
    </BModal>
    <CommunityHtmlReader v-if="reading" :title="card.title" :file="draft.file" @close="reading = false" />
    <BLoading v-if="busy && !confirming" :loading="true" />
  </div>
</template>

<script setup lang="ts">
  import { requestUuid } from '@/utils/requestUuid';
  import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { COMMUNITY_FEED_LIMITS as limits } from '@lightnote/shared/community-feed';
  import { useUserStore } from '@/store';
  import { feedOperation, getFeedHtml, uploadFeedImage, type FeedImage, type FeedPost } from '@/api/communityFeedApi';
  import { cloudHtmlFile, htmlDraftStore, inspectHtmlFile, type HtmlDraft } from '@/utils/communityHtmlPost';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import icon from '@/config/icon';
  import { getFileIcon } from '@/utils/fileIcon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import ResourcePickerPanel from '@/components/resourcePicker/ResourcePickerPanel.vue';
  import CommunityPostItem from './CommunityPostItem.vue';

  const CommunityHtmlReader = defineAsyncComponent(() => import('./CommunityHtmlReader.vue'));
  const props = defineProps<{
    post?: FeedPost | null;
    templatePost: FeedPost;
    mobile: boolean;
    initialTopic?: string;
    topics: { value: string; label: string }[];
  }>();
  const emit = defineEmits<{ saved: [result: { status: string }] }>();
  const user = useUserStore();
  const owner = String(user.id);
  const { t } = useI18n();
  const label = (key: string) => t('community.feed.' + key);
  const fileIcon = getFileIcon({ fileName: 'guide.html' });
  const upload = ref<InstanceType<typeof BUpload>>();
  const busy = ref(true);
  const picker = ref('');
  const device = ref('desktop');
  const sample = ref(false);
  const reading = ref(false);
  const confirming = ref(false);
  const error = ref('');
  const coverError = ref(false);
  const publishError = ref('');
  const draft = reactive<HtmlDraft>({
    title: props.post?.title || '',
    body: props.post?.body || '',
    pinned: Boolean(props.post?.pinned),
    topic: props.post?.topics[0] || props.initialTopic || '',
    extracted: false,
    usePublishedCover: Boolean(props.post),
    revision: props.post?.revision,
  });
  const storageKey = JSON.stringify([owner, props.post?.publicId || 'new']);
  const cover = shallowRef<FeedImage | undefined>(props.post?.images?.[0]);
  const card = computed<FeedPost>(() => {
    const topic = props.topics.find((entry) => entry.value === draft.topic);
    return {
      ...props.templatePost,
      htmlRevision: 1,
      pinned: draft.pinned,
      title: draft.title || label('saveTitle'),
      body: draft.body || label('htmlIntroHint'),
      topics: topic ? [{ slug: topic.value, nameZh: topic.label, nameEn: topic.label }] : [],
      images: cover.value ? [cover.value] : [],
      resources: [],
    };
  });
  const active = () =>
    !controller.signal.aborted && user.role === 'root' && !user.adminContext && String(user.id) === owner;
  const controller = new AbortController();
  const valid = computed(
    () =>
      active() &&
      !busy.value &&
      !!draft.file &&
      !!cover.value &&
      !!draft.title.trim() &&
      !!draft.body.trim() &&
      Array.from(draft.title).length <= limits.title &&
      Array.from(draft.body).length <= limits.body,
  );
  const hasLocalChanges = ref(false);
  const saved = ref(false);
  const saveFailed = ref(false);
  let queued = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let version = 0;
  let dirty = false;
  let finished = false;
  function save(clear = false) {
    clearTimeout(timer);
    dirty = false;
    const current = ++version;
    const value = clear ? null : { ...draft };
    queued = queued
      .then(() => htmlDraftStore(storageKey, value))
      .then(() => {
        if (version === current) {
          saved.value = !clear;
          saveFailed.value = false;
        }
      })
      .catch(() => {
        saveFailed.value = true;
      });
    return queued;
  }
  let ready = false;
  let operation: ReturnType<typeof feedOperation> | undefined;
  watch(
    draft,
    () => {
      if (!ready || finished || !draft.file) return;
      operation = undefined;
      saved.value = false;
      dirty = true;
      hasLocalChanges.value = true;
      ++version;
      clearTimeout(timer);
      timer = setTimeout(() => save(), 250);
    },
    { flush: 'sync' },
  );

  function releaseCover() {
    if (cover.value?.url.startsWith('blob:')) URL.revokeObjectURL(cover.value.url);
  }
  async function setCover(file?: File, extracted = false) {
    coverError.value = false;
    if (!file) {
      releaseCover();
      cover.value = undefined;
      draft.cover = undefined;
      draft.usePublishedCover = false;
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      if (file.size > limits.imageBytes || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error('invalid');
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!active() || image.naturalWidth * image.naturalHeight > 20_000_000) throw Error('invalid');
      releaseCover();
      draft.cover = file;
      draft.extracted = extracted;
      cover.value = {
        publicId: requestUuid(),
        url,
        width: image.naturalWidth,
        height: image.naturalHeight,
        fileSize: file.size,
        contentType: file.type,
      };
    } catch {
      URL.revokeObjectURL(url);
      coverError.value = true;
    }
  }
  async function selectCover(file: File) {
    if (busy.value || !file) return;
    busy.value = true;
    try {
      await setCover(file);
    } finally {
      busy.value = false;
    }
  }
  async function selectFile(load: () => Promise<File>) {
    if (busy.value || !active()) return;
    busy.value = true;
    error.value = '';
    try {
      const file = await load();
      const info = await inspectHtmlFile(file);
      if (!active()) return;
      if (!draft.file && !draft.title) draft.title = info.title;
      draft.file = file;
      await setCover();
      if (info.cover) await setCover(info.cover, true);
    } catch (cause) {
      const key = (cause as Error).message;
      error.value = ['htmlExternal', 'htmlCloudError'].includes(key) ? key : 'htmlInvalid';
    } finally {
      picker.value = '';
      busy.value = false;
    }
  }
  function selectLocal(files: File[]) {
    if (files.length !== 1) {
      error.value = 'htmlInvalid';
      return;
    }
    return selectFile(async () => files[0]);
  }
  function selectCloud(item: { id: string }) {
    return selectFile(() => cloudHtmlFile(item.id, owner, controller.signal));
  }
  onMounted(async () => {
    try {
      const stored = await htmlDraftStore(storageKey).catch(() => undefined);
      if (!active()) return;
      if (stored?.file && stored.revision === draft.revision) {
        Object.assign(draft, stored);
        hasLocalChanges.value = true;
        if (stored.cover || !stored.usePublishedCover) await setCover(stored.cover, stored.extracted);
        saved.value = true;
      } else if (props.post) {
        const data = await getFeedHtml(props.post, controller.signal);
        draft.file = new File([data.document], data.fileName || 'guide.html', { type: 'text/html' });
      }
    } catch {
      error.value = 'htmlCloudError';
    } finally {
      ready = true;
      busy.value = false;
    }
  });
  onBeforeUnmount(() => {
    controller.abort();
    releaseCover();
    if (dirty && !finished) void save();
  });
  function confirm() {
    if (!valid.value) return;
    publishError.value = '';
    confirming.value = true;
  }
  async function publish() {
    if (!valid.value || !draft.file || !cover.value) return;
    busy.value = true;
    publishError.value = '';
    try {
      if (!operation) {
        const image = draft.cover ? await uploadFeedImage(draft.cover, cover.value.publicId) : cover.value;
        if (!active()) return;
        operation = feedOperation(
          'posts/html',
          {
            kind: 'share',
            title: draft.title,
            body: draft.body,
            pinned: draft.pinned,
            fileName: draft.file.name,
            topics: draft.topic ? [draft.topic] : [],
            images: [image.publicId],
            ...(props.post ? { postId: props.post.publicId, expectedRevision: props.post.revision } : {}),
          },
          'post',
          draft.file,
        );
      }
      const result = await operation();
      if (!active()) return;
      finished = true;
      await save(true);
      await closeCurrentMobileOverlayThen(
        () => {
          confirming.value = false;
        },
        () => {
          if (active()) emit('saved', result);
        },
      );
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      publishError.value =
        code === 'COMMUNITY_REVISION_CONFLICT'
          ? 'htmlConflict'
          : code === 'COMMUNITY_HTML_INVALID'
            ? 'htmlInvalid'
            : 'htmlPublishFailed';
    } finally {
      busy.value = false;
    }
  }
  function openReader() {
    if (draft.file) reading.value = true;
  }
  defineExpose({
    busy,
    valid,
    saved,
    saveFailed,
    hasLocalChanges,
    hasFile: computed(() => !!draft.file),
    confirm,
    openReader,
    exit: (clear: boolean) => save(clear),
  });
</script>

<style lang="less" scoped>
  .html-editor {
    flex: 1;
    position: relative;
    display: flex;
    min-height: 0;
    background: var(--workspace-open-canvas);
    font-size: var(--ui-font-14, 14px);
    h2 {
      font-size: var(--ui-font-16, 16px);
      margin: 0;
    }
    small,
    p {
      color: var(--desc-color);
      margin: 0;
      line-height: 1.7;
      font-size: var(--ui-font-13, 13px);
    }
    small {
      font-size: var(--ui-font-12, 12px);
    }
    strong,
    label {
      font-weight: 600;
    }
    footer {
      display: flex;
      padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px)
        max(var(--ui-space-12, 12px), env(safe-area-inset-bottom));
      gap: var(--ui-space-12, 12px);
      border-top: 1px solid var(--workspace-divider);
      .b_btn {
        flex: 1;
        height: var(--ui-control-44, 44px);
      }
    }
  }
  .empty,
  .stage {
    box-sizing: border-box;
    flex: 1;
    min-width: 0;
    overflow: auto;
    background: var(--workspace-canvas);
    padding: var(--ui-space-32, 32px) 5%;
  }
  .empty {
    display: flex;
  }
  .pick {
    margin: auto;
    width: min(100%, var(--ui-layout-640, 640px));
  }
  .drop {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    justify-content: center;
    gap: var(--ui-space-12, 12px);
    margin: var(--ui-space-20, 20px) 0;
    padding: var(--ui-space-32, 32px) var(--ui-space-16, 16px);
    min-height: var(--ui-layout-340, 340px);
    border-radius: var(--ui-space-16, 16px);
    border: 1px dashed var(--primary-color);
    background: var(--workspace-open-canvas);
  }
  .buttons,
  .row,
  .help,
  .file-row,
  .cover-row {
    display: flex;
    gap: var(--ui-space-12, 12px);
    align-items: center;
  }
  .buttons :deep(.b_btn) {
    height: var(--ui-control-40, 40px);
  }
  .buttons {
    flex-wrap: wrap;
    justify-content: center;
    margin-top: var(--ui-space-12, 12px);
  }
  .help {
    gap: var(--ui-space-6, 6px);
    justify-content: center;
  }
  .help > :first-child {
    flex: none;
  }
  .row {
    justify-content: space-between;
  }
  .stage-inner :deep(.tab-container) {
    padding: var(--ui-space-4, 4px);
    border-radius: var(--ui-space-10, 10px);
    background: var(--workspace-hover);
    border: 0;
    .tab {
      min-width: var(--ui-layout-60, 60px);
      box-sizing: border-box;
      border: 0;
      border-radius: var(--ui-space-6, 6px);
      &.is-active {
        background: var(--workspace-open-canvas);
        color: var(--workspace-purple-text);
        box-shadow: none;
      }
    }
  }
  .stage-inner {
    max-width: var(--ui-layout-920, 920px);
    margin: 0 auto;
  }
  .paper {
    box-sizing: border-box;
    margin: var(--ui-space-20, 20px) auto;
    padding: var(--ui-space-6, 6px) var(--ui-space-28, 28px);
    border: 1px solid var(--workspace-border);
    border-radius: var(--ui-space-16, 16px);
    background: var(--workspace-open-canvas);
    &.phone {
      max-width: var(--ui-layout-390, 390px);
      padding: 0 var(--ui-space-16, 16px);
    }
  }
  .settings {
    width: clamp(var(--ui-layout-340, 340px), 31%, var(--ui-layout-440, 440px));
    box-sizing: border-box;
    padding: var(--ui-space-32, 32px);
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-24, 24px);
    border-left: 1px solid var(--workspace-divider);
    .b_btn {
      padding: 0;
      height: auto;
      font-size: var(--ui-font-13, 13px);
    }
    :deep(.input-container),
    :deep(.b-select) {
      width: 100%;
    }
    :deep(.select-trigger) {
      height: var(--ui-control-40, 40px);
    }
    :deep(.b-textarea) {
      line-height: 1.7;
    }
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    flex: none;
    &.pin {
      padding-top: var(--ui-space-20, 20px);
      border-top: 1px solid var(--workspace-divider);
      .help {
        margin-top: var(--ui-space-6, 6px);
        justify-content: start;
        font-size: var(--ui-font-12, 12px);
      }
    }
  }
  .file-row {
    padding: var(--ui-space-14, 14px);
    border: 1px solid var(--workspace-border);
    border-radius: var(--ui-space-10, 10px);
    background: var(--workspace-canvas);
    > div {
      flex: 1;
      min-width: 0;
    }
    strong {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--ui-font-13, 13px);
    }
    > :first-child,
    .b_btn {
      flex: none;
    }
  }
  .cover-row {
    img {
      width: 38%;
      aspect-ratio: 3;
      object-fit: cover;
      border-radius: var(--ui-space-8, 8px);
    }
    small {
      display: block;
    }
  }
  .confirm-copy {
    overflow-wrap: anywhere;
  }
  p[role='alert'] {
    color: var(--error-color, #cc3f42);
  }
  .is-mobile {
    flex-direction: column;
    .empty,
    .settings {
      flex: 1;
      width: 100%;
      padding: var(--ui-space-18, 18px) var(--ui-space-16, 16px);
      border: 0;
    }
    .empty {
      background: var(--workspace-open-canvas);
    }
    .pick {
      margin: var(--ui-space-12, 12px) auto auto;
    }
    .drop {
      background: var(--workspace-canvas);
      padding-inline: var(--ui-space-8, 8px);
    }
    .settings {
      gap: var(--ui-space-16, 16px);
    }
    .field {
      gap: var(--ui-space-8, 8px);
    }
    .cover-row img {
      width: 100%;
    }
    .help {
      align-items: baseline;
    }
    .buttons {
      gap: var(--ui-space-8, 8px);
    }
  }
</style>
