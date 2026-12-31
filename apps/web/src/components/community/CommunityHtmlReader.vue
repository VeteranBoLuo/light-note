<template>
  <FilePreview
    visible
    :file-info="{ id: fileId, fileName: title + '.html', fileType: 'text/html' }"
    :preview-access="{ kind: 'community_post_html', load }"
    @close="emit('close')"
  />
</template>

<script setup lang="ts">
  import { watch } from 'vue';
  import { useUserStore } from '@/store';
  import FilePreview from '@/components/FilePreview.vue';
  import { getFeedHtml, type FeedPost } from '@/api/communityFeedApi';
  import { buildCommunityHtmlDocument } from '@/utils/htmlPreview';

  const props = defineProps<{ title: string; post?: FeedPost; file?: File }>();
  const emit = defineEmits<{ close: [] }>();
  const user = useUserStore();
  const fileId = props.post ? 'post-' + props.post.publicId + '-' + props.post.htmlRevision : 'draft-html';
  watch(
    () => [user.id, user.role, user.adminContext?.id, props.post?.publicId, props.post?.htmlRevision],
    () => emit('close'),
  );

  async function load(signal: AbortSignal) {
    if (props.file) return buildCommunityHtmlDocument(await props.file.text());
    const { document, images } = await getFeedHtml(props.post!, signal, true);
    try {
      return buildCommunityHtmlDocument(document, images);
    } catch (error) {
      if (!images?.length || signal.aborted) throw error;
      return buildCommunityHtmlDocument((await getFeedHtml(props.post!, signal)).document);
    }
  }
</script>
