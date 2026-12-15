<template>
  <div class="annual-final" :class="{ mobile }">
    <div ref="well" class="well" @touchstart.passive="touchStart" @touchend="touchEnd">
      <div class="fit" :style="{ width: 400 * scale + 'px', height: 640 * scale + 'px' }">
        <AnnualReportPoster
          ref="poster"
          :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top left' }"
          :report="report"
          :display-name="displayName"
          :avatar-src="avatarSrc"
          :show-name="showName"
          :show-keywords="showKeywords"
        />
      </div>
    </div>
    <div class="tools">
      <template v-if="mobile || !panel">
        <div v-if="mobile" class="row">
          <BButton type="text" tone="muted" :leading-icon="icon.arrow_left" :disabled="busy" @click="emit('prev')">{{
            t('annualReport.prev')
          }}</BButton>
          <BButton type="text" trailing-chevron :disabled="busy" @click="panel = 'settings'">{{
            label('settings')
          }}</BButton>
        </div>
        <h2 v-else>{{ label('poster') }}</h2>
        <p v-if="!mobile">{{ label('privacy') }}</p>
        <AnnualPosterOptions
          v-if="!mobile"
          v-model:show-name="showName"
          v-model:show-keywords="showKeywords"
          :year="report.year"
          :light="hideTags"
          :disabled="busy"
        />
        <div class="buttons">
          <BButton
            type="secondary"
            :leading-icon="icon.cloudSpace.download"
            :loading="exporting"
            :disabled="busy && !exporting"
            @click="downloadPoster"
            >{{ t('annualReport.share.download') }}</BButton
          >
          <BButton type="secondary" :leading-icon="icon.cloudSpace.share" :disabled="busy" @click="openShare">{{
            t('annualReport.share.share')
          }}</BButton>
        </div>
        <BButton type="primary" block :loading="saving" :disabled="busy" @click="save">
          {{ t('annualReport.share.saveToCloud') }}
        </BButton>
        <p v-if="error" role="alert">{{ error }}</p>
      </template>
      <component
        v-if="mobile || panel"
        :is="mobile ? BDrawer : 'div'"
        v-bind="mobile ? drawerProps : {}"
        @close="closePanel"
      >
        <div class="workflow" :class="{ 'in-sheet': mobile }">
          <AnnualPosterOptions
            v-if="panel === 'settings'"
            v-model:show-name="showName"
            v-model:show-keywords="showKeywords"
            :year="report.year"
            :light="hideTags"
          />
          <AnnualShare
            v-else-if="panel === 'share'"
            v-model:busy="sending"
            :poster-file="posterFile"
            :mobile="mobile"
            :exporting="exportBusy"
            @system="sharePoster"
            @post="openPost"
            @close="closePanel"
          />
        </div>
      </component>
    </div>
    <CommunityPostEditor
      v-if="post"
      :initial-image="post.file"
      :topics="post.topics"
      :profile-enabled="post.profileEnabled"
      :inline-images-enabled="post.inlineImagesEnabled"
      :resources-enabled="post.resourcesEnabled"
      images-enabled
      @close="post = null"
      @saved="post = null"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, toRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import icon from '@/config/icon';
  import { archiveAnnualReport } from '@/api/growthApi';
  import { useAnnualPosterExport } from '@/composables/useAnnualReport';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import type { AnnualReport } from '@/utils/annualReport';
  import AnnualReportPoster from './AnnualReportPoster.vue';
  import AnnualPosterOptions from './AnnualPosterOptions.vue';
  import type { PostMaterials } from './AnnualShare.vue';
  const AnnualShare = defineAsyncComponent(() => import('./AnnualShare.vue'));
  const CommunityPostEditor = defineAsyncComponent(() => import('@/components/community/CommunityPostEditor.vue'));
  const props = defineProps<{
    report: AnnualReport;
    ownerKey: string;
    displayName: string;
    avatarSrc: string;
    mobile?: boolean;
  }>();
  const emit = defineEmits<{ prev: []; editing: [boolean] }>();
  const showName = defineModel<boolean>('showName', { required: true });
  const showKeywords = defineModel<boolean>('showKeywords', { required: true });
  const { t, locale } = useI18n();
  const label = (key: string) => t('annualReport.archive.' + key);
  const well = ref<HTMLElement>();
  const poster = ref<InstanceType<typeof AnnualReportPoster>>();
  const scale = ref(0.85);
  const panel = ref<'settings' | 'share' | null>(null);
  const post = shallowRef<PostMaterials | null>(null);
  const hideTags = computed(() => props.report.tier !== 'full' || !props.report.keywords?.top.length);
  const sending = ref(false);
  const saving = ref(false);
  const error = ref('');

  const optionsKey = computed(() =>
    JSON.stringify([showName.value, showKeywords.value, props.displayName, props.avatarSrc, locale.value]),
  );
  const {
    busy: exportBusy,
    exporting,
    downloadPoster,
    sharePoster,
    posterFile,
  } = useAnnualPosterExport({
    posterRoot: () => poster.value?.root,
    ownerKey: toRef(props, 'ownerKey'),
    report: toRef(props, 'report'),
  });
  const busy = computed(() => exportBusy.value || saving.value || sending.value);
  const drawerProps = computed(() => ({
    open: !!panel.value,
    placement: 'bottom',
    showHandle: true,
    closeDisabled: busy.value,
    height: 'auto',
    title: panel.value === 'settings' ? label('settings') : t('annualReport.share.share'),
  }));
  watch([panel, busy, post], () => emit('editing', Boolean(panel.value || busy.value || post.value)));
  watch(panel, () => {
    error.value = '';
  });
  let disposed = false;
  let observer: ResizeObserver | undefined;
  function resize() {
    const area = well.value;
    if (!area?.clientWidth) return;
    // 只缩放 400×640 海报画布，按当前密度和安全区留出操作空间。
    const style = getComputedStyle(area);
    const width = area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = area.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    scale.value = Math.min(width / 400, props.mobile ? Math.min(1, height / 640) : 0.875);
  }
  onMounted(() => {
    resize();
    if (typeof ResizeObserver !== 'undefined' && well.value) {
      observer = new ResizeObserver(resize);
      observer.observe(well.value);
    }
    window.addEventListener('resize', resize);
  });
  onBeforeUnmount(() => {
    disposed = true;
    observer?.disconnect();
    window.removeEventListener('resize', resize);
  });
  let start: Touch | undefined;
  function touchStart(e: TouchEvent) {
    start = e.touches[0];
  }
  function touchEnd(e: TouchEvent) {
    const end = e.changedTouches[0];
    if (
      props.mobile &&
      !panel.value &&
      !busy.value &&
      start &&
      end &&
      end.clientX - start.clientX > Math.max(50, 1.5 * Math.abs(end.clientY - start.clientY))
    )
      emit('prev');
    start = undefined;
  }
  function closePanel() {
    panel.value = null;
  }
  function openShare() {
    panel.value = 'share';
  }
  function leavePanel(next: () => void) {
    if (props.mobile)
      void closeCurrentMobileOverlayThen(closePanel, () => {
        if (!disposed) next();
      });
    else {
      closePanel();
      next();
    }
  }
  function openPost(material: PostMaterials) {
    leavePanel(() => {
      post.value = material;
    });
  }
  async function save() {
    const { year, dataEnd } = props.report;
    if (busy.value || !dataEnd) return;
    const options = optionsKey.value;
    saving.value = true;
    error.value = '';
    try {
      const file = await posterFile();
      if (disposed || options !== optionsKey.value) return;
      const result = await archiveAnnualReport(file, { year, dataEnd });
      if (disposed) return;
      if (result.status !== 200 || !result.data?.fileId) {
        error.value = result.msg || t('annualReport.share.cloudFailed');
        return;
      }
      message.success(t('annualReport.share.cloudSuccess'));
    } catch {
      if (!disposed) error.value = t('annualReport.share.cloudFailed');
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped lang="less">
  .annual-final {
    display: grid;
    grid-template-columns: minmax(0, 47fr) minmax(0, 53fr);
    background: var(--workspace-content);
    border: 1px solid var(--workspace-border);
    border-radius: 22px;
    overflow: hidden;
  }
  .well {
    display: grid;
    place-items: center;
    padding: var(--ui-space-26, 26px) var(--ui-space-20, 20px);
    background: linear-gradient(140deg, var(--workspace-purple-selected), var(--workspace-canvas));
    min-width: 0;
    align-self: stretch;
  }
  .fit {
    position: relative;
    flex: none;
  }
  .fit > * {
    position: absolute;
    left: 0;
    top: 0;
  }
  .tools,
  .workflow {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-16, 16px);
    color: var(--text-color);
  }
  .tools {
    padding: var(--ui-space-30, 30px) clamp(var(--ui-space-20, 20px), 3vw, var(--ui-space-40, 40px));
    margin-block: auto;
    max-height: var(--ui-layout-620, 620px);
    box-sizing: border-box;
    overflow: auto;
  }
  .tools h2 {
    font-size: var(--ui-font-22, 22px);
    margin: 0;
  }
  .tools p,
  .workflow p {
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    margin: 0;
    color: var(--desc-color);
  }
  .row,
  .buttons {
    display: flex;
    gap: var(--ui-space-10, 10px);
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .buttons > * {
    flex: 1;
  }
  .buttons > *,
  .tools > .b_btn,
  .workflow > .b_btn {
    min-height: var(--ui-control-40, 40px);
  }
  .tools p[role='alert'] {
    color: var(--danger-color, var(--text-color));
  }
  .annual-final.mobile {
    display: flex;
    flex-direction: column;
    flex: 1;
    border: none;
    border-radius: 0;
    overflow: auto;
    background: #0d1738;
  }
  .mobile .well {
    padding: calc(env(safe-area-inset-top, 0px) + var(--ui-space-78, 78px)) 0 var(--ui-space-20, 20px);
    background: none;
    padding-inline: var(--ui-space-16, 16px);
    box-sizing: content-box;
    min-height: var(--ui-layout-440, 440px);
    flex: 1 0 0;
  }
  .mobile .tools {
    background: var(--workspace-content);
    flex: none;
    padding: var(--ui-space-14, 14px) var(--ui-space-20, 20px)
      calc(env(safe-area-inset-bottom, 0px) + var(--ui-space-20, 20px));
    border-radius: 20px 20px 0 0;
    gap: var(--ui-space-10, 10px);
    max-height: none;
  }
  .mobile .buttons > *,
  .mobile .tools > .b_btn,
  .in-sheet > .b_btn {
    min-height: var(--ui-control-44, 44px);
  }
  .in-sheet {
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
</style>
