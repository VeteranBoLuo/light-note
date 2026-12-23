<template>
  <article class="opinion-thread">
    <header class="opinion-thread__head">
      <span class="opinion-kind-icon" :class="`is-${kind.key}`"><SvgIcon :src="kind.icon" size="21" /></span>
      <div class="opinion-thread__title">
        <h2>{{ kind.label }}</h2>
        <time :title="item.createTime">{{
          t('personCenter.opinions.submittedAt', { time: formatOpinionTime(item.createTime, locale, false) })
        }}</time>
      </div>
      <OpinionStatus class="opinion-thread__status" :class="`is-${status}`" :status="status" />
    </header>

    <section class="opinion-message">
      <img v-if="avatar" class="opinion-message__avatar" :src="avatar" alt="" />
      <span v-else class="opinion-message__avatar"><SvgIcon :src="icon.navigation.user" size="20" /></span>
      <div class="opinion-message__body">
        <div class="opinion-message__meta">
          <strong>{{ t('personCenter.opinions.me') }}</strong>
          <time :title="item.createTime">{{ formatOpinionTime(item.createTime, locale) }}</time>
        </div>
        <p>{{ item.content }}</p>
        <div v-if="images.length" class="opinion-message__images">
          <BButton
            v-for="(src, index) in images"
            :key="index"
            class="opinion-message__image"
            :aria-label="`${t('common.preview')} ${index + 1}`"
            @click="bookmark.refreshViewer(src)"
          >
            <img :src="src" alt="" />
          </BButton>
        </div>
      </div>
    </section>

    <section v-if="item.replyContent" class="opinion-message">
      <span class="opinion-message__avatar is-developer"><img src="/favicon.svg?v=7" alt="" /></span>
      <div class="opinion-message__body">
        <div class="opinion-message__meta">
          <strong>{{ t('personCenter.opinions.developer') }}</strong>
          <time v-if="item.replyTime" :title="item.replyTime">{{ formatOpinionTime(item.replyTime, locale) }}</time>
        </div>
        <p class="opinion-message__reply">{{ item.replyContent }}</p>
      </div>
    </section>
    <p v-else class="opinion-thread__waiting">{{ t('personCenter.opinions.waitingReply') }}</p>

    <footer v-if="item.replyContent && canContact" class="opinion-thread__next">
      <div>
        <strong>{{ t('personCenter.opinions.notSolved') }}</strong>
        <span>{{ t('personCenter.opinions.notSolvedDesc') }}</span>
      </div>
      <BButton type="primary" :loading="contactBusy" @click="contactDeveloper">
        <SvgIcon v-if="!contactBusy" :src="icon.ai.conversations" size="17" />{{
          t('personCenter.opinions.continueChat')
        }}
      </BButton>
    </footer>
  </article>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useContactDeveloper } from '@/composables/useContactDeveloper';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import OpinionStatus from './OpinionStatus.vue';
  import { formatOpinionTime } from './opinionTime';
  import { describeOpinionType, opinionStatus, parseOpinionImages, type OpinionRecord } from './opinionTypes';

  const props = defineProps<{ item: OpinionRecord }>();
  const { t, locale } = useI18n();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const { canContact, contactBusy, contactDeveloper } = useContactDeveloper({ authSource: 'opinions' });
  const kind = computed(() => describeOpinionType(props.item.type, t));
  const status = computed(() => opinionStatus(props.item));
  const images = computed(() => parseOpinionImages(props.item.imgArray));
  const avatar = computed(() => (user.headPicture === icon.navigation.user ? '' : user.headPicture));
</script>

<style scoped lang="less">
  @import (reference) './opinionShared.less';

  .opinion-thread {
    .opinion-kind-icons();
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    gap: var(--ui-space-24, 24px);
    min-width: 0;
    padding-bottom: var(--ui-space-24, 24px);
  }
  .opinion-thread__head {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding-bottom: var(--ui-space-18, 18px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .opinion-thread__title {
    min-width: 0;
  }
  .opinion-thread__title h2 {
    margin: 0;
    font-size: var(--ui-font-17, 17px);
    font-weight: var(--scene-strong);
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .opinion-thread__title time,
  .opinion-message__meta time {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .opinion-thread__status {
    margin-left: auto;
    padding: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    border-radius: 99px;
    background: var(--workspace-canvas);
  }
  .opinion-thread__status.is-new {
    background: var(--workspace-purple-selected);
  }
  .opinion-message {
    display: flex;
    gap: var(--ui-space-14, 14px);
  }
  .opinion-message__avatar {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--ui-layout-38, 38px);
    height: var(--ui-layout-38, 38px);
    border-radius: 50%;
    object-fit: cover;
    color: var(--workspace-muted);
    background: var(--workspace-hover);
  }
  .opinion-message__avatar.is-developer {
    background: var(--workspace-purple-selected);
  }
  .is-developer img {
    width: 60%;
    height: 60%;
  }
  .opinion-message__body {
    flex: 1;
    min-width: 0;
  }
  .opinion-message__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--ui-space-9, 9px);
    margin-bottom: var(--ui-space-5, 5px);
  }
  .opinion-message__meta strong {
    font-weight: var(--scene-strong);
  }
  .opinion-message__body p {
    margin: 0;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.75;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .opinion-message__reply {
    width: fit-content;
    max-width: 100%;
    box-sizing: border-box;
    padding: var(--ui-space-14, 14px) var(--ui-space-18, 18px);
    border-radius: 4px 16px 16px;
    background: var(--workspace-purple-selected);
  }
  .opinion-message__images {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-12, 12px);
  }
  .opinion-message__image.b_btn {
    .opinion-thumbnail();
  }
  .opinion-message__image img {
    .opinion-thumbnail-image();
  }
  .opinion-thread__waiting {
    margin: 0 0 0 calc(var(--ui-layout-38, 38px) + var(--ui-space-14, 14px));
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .opinion-thread__next {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin-top: auto;
    padding: var(--ui-space-14, 14px) var(--ui-space-14, 14px) var(--ui-space-14, 14px) var(--ui-space-18, 18px);
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    background: var(--workspace-canvas);
  }
  .opinion-thread__next > div {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.6;
  }
  .opinion-thread__next strong {
    font-weight: var(--scene-strong);
  }
  .opinion-thread__next span {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .opinion-thread__next .b_btn {
    flex: none;
    gap: var(--ui-space-6, 6px);
    height: var(--ui-control-38, 38px);
    border-radius: 10px;
    font-weight: var(--scene-strong);
  }
</style>
