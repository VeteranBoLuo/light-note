<template>
  <CloudFileScopeControl
    kind="bookmark"
    :all-files="bookmark.type !== 'normal'"
    :include-descendants="includeDescendants"
    :counts="counts"
    :disabled="pending(preferenceKey) || Boolean(user.adminContext)"
    :local-only="isGuestUser() || Boolean(user.adminContext)"
    :error="states[preferenceKey]?.phase === 'failed' ? 'save' : ''"
    @change="setScope"
    @retry="retryScope"
  />
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import CloudFileScopeControl from '@/components/cloudSpace/CloudFileScopeControl.vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { isGuestUser, updatePreference, usePreferenceSaveState } from '@/utils/savePreference';
  import { bookmarkTagScopeCounts } from '@/utils/bookmarkTagTree';

  const bookmark = bookmarkStore();
  const user = useUserStore();
  const preferenceKey = 'bookmarkIncludeDescendants';
  const { states, pending, retry } = usePreferenceSaveState();
  const includeDescendants = computed(() => user.preferences[preferenceKey] === true);
  const counts = computed(() => bookmark.type === 'normal'
    ? bookmarkTagScopeCounts(bookmark.tagList, String(bookmark.tagData?.id || ''))
    : null);
  function setScope(value: boolean) {
    void updatePreference({ [preferenceKey]: value }).catch(() => {});
  }
  function retryScope() {
    void retry(preferenceKey).catch(() => {});
  }
</script>
