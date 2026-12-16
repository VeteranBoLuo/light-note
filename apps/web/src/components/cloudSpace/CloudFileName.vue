<template>
  <span ref="label" class="cloud-file-name" :title="fileName"
    ><span v-for="(line, index) in lines" :key="index" class="cloud-file-name__stem">{{ line }}</span
    ><span v-if="nameParts.extension" class="cloud-file-name__extension">{{ nameParts.extension }}</span></span
  >
</template>

<script lang="ts">
  let textMeasure: CanvasRenderingContext2D | null;
</script>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { getFilePreviewExtension } from '@lightnote/shared';

  const props = defineProps<{ fileName: string; multiline?: boolean }>();
  const nameParts = computed(() => {
    const fileName = props.fileName ?? '';
    const extension = getFilePreviewExtension(fileName);
    const separator = extension.includes('.')
      ? fileName.trimEnd().length - extension.length - 1
      : fileName.lastIndexOf('.');
    if (!extension || separator <= 0) return { stem: fileName, extension: '' };
    return { stem: fileName.slice(0, separator), extension: fileName.slice(separator) };
  });

  const label = ref<HTMLElement>();
  const { density } = useUiDensity();
  const visibleStem = ref(nameParts.value.stem);
  const lines = computed(() => visibleStem.value.split('\n'));
  let observer: ResizeObserver | undefined;
  // 只按实际可用宽度折行，不解析文件名里的日期或版本。列表与卡片共用首尾省略规则。
  function fitName() {
    const { stem, extension } = nameParts.value;
    const node = label.value;
    const width = (node?.clientWidth || 0) - 2;
    if (!node || width <= 0) {
      visibleStem.value = stem;
      return;
    }
    const ctx = (textMeasure ??= document.createElement('canvas').getContext('2d'));
    if (!ctx) return;
    const style = getComputedStyle(node);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const measure = (value: string) => ctx.measureText(value).width;
    if (measure(stem + extension) <= width) {
      visibleStem.value = stem;
      return;
    }
    const chars = Array.from(stem);
    const tailWidth = width - measure(extension);
    let left = '',
      right = '';
    if (props.multiline) {
      let split = 0,
        best = Infinity;
      for (let i = 1; i <= chars.length; i++) {
        const head = chars.slice(0, i).join('');
        const used = measure(head);
        if (used > width) break;
        const rest = measure(chars.slice(i).join(''));
        if (rest > tailWidth) continue;
        const score = Math.abs(used - rest - measure(extension)) + (/[-_\s]$/.test(head) ? 0 : width * 0.25);
        if (score < best) {
          best = score;
          split = i;
        }
      }
      if (split) {
        visibleStem.value = chars.slice(0, split).join('') + '\n' + chars.slice(split).join('');
        return;
      }
    }
    const available = tailWidth - measure('…');
    const headWidth = props.multiline ? width : available * 0.55;
    for (const c of chars) {
      if (measure(left + c) > headWidth) break;
      left += c;
    }
    const endWidth = available - (props.multiline ? 0 : measure(left));
    for (const c of chars.reverse()) {
      if (measure(c + right) > endWidth) break;
      right = c + right;
    }
    visibleStem.value = left + (props.multiline ? '\n' : '') + '…' + right;
  }
  watch([nameParts, density, () => props.multiline], fitName, { flush: 'post' });
  onMounted(() => {
    if (!label.value || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(fitName);
    observer.observe(label.value);
  });
  onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped>
  .cloud-file-name {
    display: block;
    width: 100%;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: pre;
    font-variant-numeric: normal;
    letter-spacing: normal;
  }
  .cloud-file-name__stem:first-child + .cloud-file-name__stem::before {
    content: '\A';
    white-space: pre;
  }
</style>
