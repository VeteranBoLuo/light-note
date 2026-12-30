<template>
  <CommunityNavigation
    active="chat"
    :chat-only="!available"
    :block-revision="blockRevision"
    @unblocked="$emit('unblocked')"
    @peer-selected="$emit('peerSelected', $event)"
  />
</template>
<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';

  const capabilities = createRecentPageRead<{ feedEnabled: boolean }>();
</script>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useUserStore } from '@/store';
  import { feedGet } from '@/api/communityFeedApi';
  import type { DirectPeer } from '@/api/communityDirectApi';
  import CommunityNavigation from './CommunityNavigation.vue';
  import { knownCommunityLayout, rememberCommunityLayout } from '@/utils/communityLayoutAvailability';
  defineProps<{ blockRevision?: number }>();
  const emit = defineEmits<{ available: [value: boolean]; unblocked: []; peerSelected: [peer: DirectPeer] }>();
  const user = useUserStore();
  const owner = computed(() => `${user.id}|${user.role}|${user.adminContext?.id || ''}`);
  const available = ref(knownCommunityLayout(owner.value));
  watch(available, (value) => emit('available', value), { immediate: true });
  let generation = 0;
  watch(
    owner,
    async () => {
      const current = ++generation;
      const identity = owner.value;
      available.value = knownCommunityLayout(identity);
      try {
        const caps = await capabilities.read(identity, () => feedGet('feed/capabilities'));
        if (current === generation) {
          rememberCommunityLayout(identity, caps.feedEnabled);
          available.value = caps.feedEnabled;
        }
      } catch {
        if (current === generation) {
          rememberCommunityLayout(identity, false);
          available.value = false;
        }
      }
    },
    { immediate: true },
  );
  onBeforeUnmount(() => generation++);
</script>
