<template>
  <svg class="restore-mode-art" viewBox="0 0 88 68" aria-hidden="true">
    <defs>
      <linearGradient id="restore-purple" x1="0" y1="0" x2=".3" y2="1">
        <stop offset="0" stop-color="#a39bfb" />
        <stop offset="1" stop-color="#6259e6" />
      </linearGradient>
      <linearGradient id="restore-paper" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff" />
        <stop offset="1" stop-color="#eeebff" />
      </linearGradient>
      <filter id="restore-shadow" x="-40%" y="-40%" width="180%" height="190%">
        <feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#352c8c" flood-opacity=".22" />
      </filter>
    </defs>
    <template v-if="mode === 'merge'">
      <g filter="url(#restore-shadow)">
        <rect x="8" y="16" width="36" height="44" rx="6" fill="url(#restore-paper)" />
      </g>
      <g fill="#cfc9fa">
        <rect x="15" y="25" width="16" height="4" rx="2" />
        <rect x="15" y="34" width="22" height="3.5" rx="1.7" />
        <rect x="15" y="42" width="19" height="3.5" rx="1.7" />
      </g>
      <g filter="url(#restore-shadow)" transform="rotate(8 58 30)">
        <rect x="40" y="7" width="36" height="44" rx="6" fill="url(#restore-purple)" />
      </g>
      <g transform="rotate(8 58 30)" fill="#fff">
        <rect x="47" y="16" width="15" height="4" rx="2" opacity=".95" />
        <rect x="47" y="25" width="22" height="3.5" rx="1.7" opacity=".6" />
      </g>
      <g filter="url(#restore-shadow)"><circle cx="66" cy="51" r="11" fill="#1fae83" /></g>
      <path d="M66 45.5v11M60.5 51h11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" />
    </template>
    <template v-else>
      <g filter="url(#restore-shadow)">
        <rect x="23" y="12" width="42" height="48" rx="7" fill="url(#restore-purple)" />
      </g>
      <g filter="url(#restore-shadow)" transform="rotate(-5 44 30)">
        <rect x="25" y="6" width="38" height="36" rx="5" fill="url(#restore-paper)" />
      </g>
      <g transform="rotate(-5 44 30)" fill="#cfc9fa">
        <rect x="32" y="13" width="16" height="4" rx="2" />
        <rect x="32" y="22" width="24" height="3.5" rx="1.7" />
        <rect x="32" y="30" width="19" height="3.5" rx="1.7" />
      </g>
      <path
        d="M20 38h48a4 4 0 0 1 4 4.5l-1.7 14a6 6 0 0 1-6 5.5H23.7a6 6 0 0 1-6-5.5L16 42.5A4 4 0 0 1 20 38Z"
        fill="url(#restore-purple)"
        stroke="#c9c4ff"
        stroke-width=".8"
      />
      <path
        d="M38.5 47.5a7 7 0 1 1-1.3 5.5M37.5 43v5.5H43"
        fill="none"
        stroke="#fff"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </template>
  </svg>
</template>

<script setup lang="ts">
  import type { RestoreMode } from '@/utils/dataRestore/plan';

  /** 两种恢复方式的插画：加回一张，或退回收纳盒里的样子。 */
  defineProps<{ mode: RestoreMode }>();
</script>
