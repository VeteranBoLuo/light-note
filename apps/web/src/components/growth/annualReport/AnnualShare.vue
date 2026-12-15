<template>
  <div class="ar-share">
    <h3 v-if="!mobile">{{ t('annualReport.share.share') }}</h3>
    <p>{{ label('privacy') }}</p>
    <template v-if="!channel">
      <BButton
        v-for="item in channels"
        :key="item.key"
        type="secondary"
        class="destination"
        block
        :disabled="busy || exporting"
        :leading-icon="item.icon"
        trailing-chevron
        @click="channel = item.key"
        >{{ label(item.key) }}</BButton
      >
      <BButton
        type="secondary"
        class="destination"
        block
        :disabled="busy || exporting"
        :leading-icon="icon.cloudSpace.share"
        @click="emit('system')"
        >{{ label('system') }}</BButton
      >
    </template>
    <template v-else>
      <strong>{{ channel === 'feed' ? label('feedHint') : label('confirm') }}</strong>
      <p v-if="channel === 'room'">{{ label('public') }}</p>
      <BButton type="primary" block :loading="busy" @click="confirm">{{
        label(channel === 'feed' ? 'post' : 'send')
      }}</BButton>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
    <BButton type="text" block :disabled="busy || exporting" @click="back">{{ label('back') }}</BButton>
  </div>
</template>
<script setup lang="ts">
  import { ref, onBeforeUnmount } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import icon from '@/config/icon';
  import {
    getCommunityChatRooms,
    uploadCommunityChatImage,
    discardCommunityChatImage,
    createCommunityChatClientRequestId,
    sendCommunityChatMessage,
    type CommunityChatRoomDirectory,
  } from '@/api/communityChatApi';
  import { feedGet } from '@/api/communityFeedApi';

  export interface PostMaterials {
    file: File;
    topics: { label: string; value: string }[];
    profileEnabled: boolean;
    resourcesEnabled: boolean;
    inlineImagesEnabled: boolean;
  }
  const props = defineProps<{ posterFile: () => Promise<File>; exporting: boolean; mobile?: boolean }>();
  const emit = defineEmits<{ close: []; system: []; post: [PostMaterials] }>();
  const busy = defineModel<boolean>('busy', { required: true });
  const { t, locale } = useI18n();
  const label = (key: string) => t('annualReport.archive.' + key);
  const channels = [
    { key: 'room', icon: icon.ai.conversations },
    { key: 'feed', icon: icon.communityChat.profileEdit },
  ] as const;
  const channel = ref<(typeof channels)[number]['key']>();
  const error = ref('');
  let closed = false;
  let dispatching = false;
  let upload: { id: string; requestId: string } | undefined;
  const controller = new AbortController();
  function release() {
    if (!upload) return;
    void discardCommunityChatImage(upload.id).catch(() => {});
    upload = undefined;
  }
  onBeforeUnmount(() => {
    closed = true;
    controller.abort();
    if (!dispatching) release();
  });
  function back() {
    if (busy.value) return;
    release();
    error.value = '';
    if (!channel.value) return emit('close');
    channel.value = undefined;
  }
  async function confirm() {
    const kind = channel.value;
    if (!kind || busy.value || props.exporting) return;
    busy.value = true;
    error.value = '';
    let failureHint = kind === 'feed' ? 'unavailable' : 'roomUnavailable';
    try {
      if (kind === 'feed') {
        const caps = await feedGet('feed/capabilities');
        if (closed) return;
        if (!caps?.feedEnabled || !caps.writesEnabled || !caps.imagesEnabled) throw new Error();
        const [file, topics, me] = await Promise.all([
          props.posterFile(),
          feedGet<{ slug: string; nameEn: string; nameZh: string }[]>('topics'),
          feedGet('profiles/options/me').catch(() => null),
        ]);
        if (!closed)
          emit('post', {
            file,
            topics: topics.map((row) => ({
              value: row.slug,
              label: locale.value === 'en-US' ? row.nameEn : row.nameZh,
            })),
            profileEnabled: !!me?.enabled,
            inlineImagesEnabled: !!caps.inlineImagesEnabled,
            resourcesEnabled: !!caps.resourcesEnabled,
          });
        return;
      }
      if (!upload) {
        const result = await getCommunityChatRooms();
        if (closed) return;
        const directory = result.data as CommunityChatRoomDirectory;
        if (
          result.status !== 200 ||
          !directory?.messagingEnabled ||
          !directory.access?.canPost ||
          !directory.items?.some((r) => r.slug === 'general' && r.type === 'text')
        )
          throw new Error();
        const file = await props.posterFile();
        if (closed) return;
        failureHint = 'uploadFailed';
        const response = await uploadCommunityChatImage('general', file, { signal: controller.signal });
        const id = response.data?.publicId;
        if (response.status !== 200 || !id) throw new Error();
        upload = { id, requestId: createCommunityChatClientRequestId() };
        if (closed) {
          release();
          return;
        }
      }
      // 保留已上传附件和发送请求号，网络结果不确定时重试同一条消息。
      dispatching = true;
      const response = await sendCommunityChatMessage('general', {
        content: '',
        clientRequestId: upload.requestId,
        imagePublicIds: [upload.id],
      });
      const data = response.data;
      if (response.status !== 200 || !(data?.messages?.[0]?.publicId || data?.message?.publicId)) throw new Error();
      upload = undefined;
      if (!closed) {
        message.success(label('sent'));
        emit('close');
      }
    } catch {
      if (!closed) error.value = label(dispatching ? 'sendUnconfirmed' : failureHint);
    } finally {
      dispatching = false;
      if (closed) release();
      else busy.value = false;
    }
  }
</script>
<style scoped lang="less">
  .ar-share {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
  }
  .ar-share h3,
  .ar-share p {
    margin: 0;
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  .ar-share p {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .ar-share strong {
    overflow-wrap: anywhere;
  }
  .ar-share .b_btn {
    min-height: var(--ui-control-44, 44px);
  }
  .destination :deep(.btn-chevron) {
    margin-inline-start: auto;
  }
  .ar-share .destination {
    width: 100%;
    justify-content: flex-start;
  }
</style>
