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
          <BButton type="text" :leading-icon="icon.settings.general" :disabled="busy" @click="panel = 'settings'">{{
            label('settings')
          }}</BButton>
        </div>
        <h2 v-else>{{ label('settings') }}</h2>
        <AnnualPosterOptions
          v-if="!mobile"
          v-model:show-name="showName"
          v-model:show-keywords="showKeywords"
          :year="report.year"
          :has-keywords="hasKeywords"
          :disabled="busy"
        />
        <p v-if="!mobile" class="privacy"><SvgIcon :src="icon.growth.lock" size="14" />{{ label('privacy') }}</p>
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
        <BButton
          type="primary"
          block
          :leading-icon="icon.resource.cloud"
          :loading="saving"
          :disabled="busy"
          @click="save"
        >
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
            :has-keywords="hasKeywords"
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
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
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
  const hasKeywords = computed(() => Boolean(props.report.keywords?.top.length));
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
    scale.value = Math.max(0, Math.min(1, width / 400, height / 640));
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
  .annual-final:not(.mobile) {
    /* 海报与设置沿用故事和明细的两条网格轨道，翻页时中心线不动。 */
    display: contents;
    .tools {
      grid-column: -2/-1;
      grid-row: -3/-2;
      border-radius: 16px;
      border: 1px solid var(--workspace-border);
      background: var(--workspace-content);
    }
    .well {
      grid-column: -3/-2;
      grid-row: -3/-2;
      padding-inline: var(--report-inset);
      height: 100%;
      min-height: 0;
    }
    .fit {
      box-shadow: 0 14px 30px -12px #0c153b55;
      border-radius: 20px;
    }
  }
  .well {
    display: grid;
    place-items: center;
    min-width: 0;
    box-sizing: border-box;
  }
  .privacy {
    display: flex;
    gap: var(--ui-space-8, 8px);
    align-items: flex-start;
    > :first-child {
      flex: none;
      margin-top: var(--ui-space-3, 3px);
    }
  }
  .fit {
    overflow: hidden;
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
    padding: var(--ui-space-22, 22px);
    align-self: start;
    max-height: var(--report-height);
    box-sizing: border-box;
    overflow: auto;
  }
  .tools h2 {
    font-size: var(--ui-font-17, 17px);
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
    background: radial-gradient(ellipse at center, #222745, #080e27 75%);
  }
  .mobile .well {
    padding: calc(env(safe-area-inset-top, 0px) + var(--ui-space-78, 78px)) 0 var(--ui-space-20, 20px);
    background: none;
    padding-inline: var(--ui-space-19, 19px);
    box-sizing: content-box;
    min-height: var(--ui-layout-280, 280px);
    flex: 1 0 0;
  }
  .mobile .tools {
    width: 100%;
    color: white;
    flex: none;
    .row .b_btn {
      color: #d4ddf6;
    }
    .buttons .b_btn {
      background: #ffffff0d;
      border-color: #ffffff42;
      color: white;
    }
    .buttons .b_btn:hover {
      background: #ffffff1c;
    }
    .b_btn {
      border-radius: 12px;
    }
    [role='alert'] {
      color: #ffb6bc;
    }
    padding: var(--ui-space-14, 14px) var(--ui-space-20, 20px)
      calc(env(safe-area-inset-bottom, 0px) + var(--ui-space-20, 20px));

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
