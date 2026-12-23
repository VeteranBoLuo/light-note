import { computed, onScopeDispose, ref, watch } from 'vue';

/** 每秒至少写这么多字，跟得上陆续到达的内容。 */
const MIN_SPEED = 120;
/** 再长的内容也在几秒内写完，不让人等。 */
const MAX_SECONDS = 4;

const INLINE = '!?\\[[^[\\]\\n]*\\](?:\\([^()\\n]*\\)|(?=[^(]))|\\*\\*[^*\\n]+\\*\\*|`[^`\\n]+`';
const LINE = '^ *(?:`{3}|~{3}).*\\n?|^ *\\|.*\\n *\\|[ :|-]+(?:\\n|$)|^ *\\|.*\\n?';
const UNFINISHED = '(?:!?\\[[^[\\]\\n]*(?:\\](?:\\([^()\\n]*)?)?|\\*\\*[^*\\n]*\\*?|\\*|`[^`\\n]*)(?![^])';
/** 链接、来源编号、加粗、行内代码、表格行和列表符号整体出现，不露出写了一半的符号。 */
const UNITS = new RegExp(
  `${LINE}|^ *(?:[-*+>]|#{1,6}|\\d{1,3}[.)]) +(?:${INLINE}|[^*[\`\\n])|${INLINE}|(${UNFINISHED})`,
  'gm',
);

function settle(text: string, at: number, arriving: boolean) {
  for (const unit of text.matchAll(UNITS)) {
    if (unit.index >= at) break;
    if (unit[1] && arriving) return unit.index;
    if (unit.index + unit[0].length > at) return unit.index + unit[0].length;
  }
  return at;
}

/**
 * 回答常常隔几秒成批到达，这里按平稳的速度逐步写出，不让整段文字突然出现。
 * 系统要求减少动画时直接显示全部。
 */
export function useTypedText(source: () => string, arriving: () => boolean) {
  const position = ref(0);
  let frame = 0;
  let previous = 0;
  let speed = MIN_SPEED;

  function write(now: number) {
    const text = source();
    const next = position.value + (Math.max(0, now - previous) / 1000) * speed;
    position.value = settle(text, Math.min(text.length, next), arriving());
    previous = now;
    frame = position.value < text.length ? requestAnimationFrame(write) : 0;
  }

  watch(
    source,
    ({ length }) => {
      const animated = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
      position.value = animated ? Math.min(position.value, length) : length;
      speed = Math.max(MIN_SPEED, (length - position.value) / MAX_SECONDS);
      if (frame || position.value === length) return;
      previous = performance.now();
      frame = requestAnimationFrame(write);
    },
    { flush: 'sync' },
  );
  onScopeDispose(() => cancelAnimationFrame(frame));

  return {
    /** 末尾的半个表情符号等下一次一起写。 */
    text: computed(() => source().slice(0, position.value).replace(/[\uD800-\uDBFF]$/, '')),
    typing: computed(() => position.value < source().length),
  };
}
