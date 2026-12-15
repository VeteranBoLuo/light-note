<template>
  <CloudFileScopeControl
    :kind="kind"
    :compact="compact"
    :all-files="!!allFiles"
    :include-descendants="includeDescendants"
    :counts="counts"
    :disabled="disabled || pending(preferenceKey) || Boolean(user.adminContext)"
    :local-only="isGuestUser() || Boolean(user.adminContext)"
    :error="states[preferenceKey]?.phase === 'failed' ? 'save' : ''"
    @change="setScope"
    @retry="retryScope"
  />
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import CloudFileScopeControl from '@/components/cloudSpace/CloudFileScopeControl.vue';
  import { useUserStore } from '@/store';
  import { isGuestUser, updatePreference, usePreferenceSaveState } from '@/utils/savePreference';

  const props = defineProps<{
    kind: 'tag' | 'bookmark';
    compact?: boolean;
    allFiles?: boolean;
    disabled?: boolean;
    counts: { direct: number; total: number } | null;
  }>();
  const user = useUserStore();
  const preferenceKey = computed(() => (props.kind === 'tag' ? 'tagIncludeDescendants' : 'bookmarkIncludeDescendants'));
  const { states, pending, retry } = usePreferenceSaveState();
  const includeDescendants = computed(() => user.preferences[preferenceKey.value] === true);
  function setScope(value: boolean) {
    void updatePreference({ [preferenceKey.value]: value }).catch(() => {});
  }
  function retryScope() {
    void retry(preferenceKey.value).catch(() => {});
  }
</script>
