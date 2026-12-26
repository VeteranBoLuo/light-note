<template>
  <div class="controls">
    <strong id="demo-label"><SvgIcon :src="icon.extensionDemo.pointer" size="17" />{{ label('switch') }}</strong>
    <div class="choices" role="tablist" aria-labelledby="demo-label" @keydown="navigate">
      <BButton
        v-for="(src, key) in views"
        :id="'demo-' + key"
        :key="key"
        role="tab"
        type="text"
        :class="key"
        :aria-selected="active === key"
        :tabindex="active === key ? 0 : -1"
        aria-controls="demo-panel"
        @click="select(key)"
      >
        <SvgIcon :src="src" size="18" />{{ label(key) }}
      </BButton>
    </div>
    <div class="sizes" role="group" :aria-label="label('width')">
      <BButton
        v-for="size in widths"
        :key="size"
        type="text"
        :aria-pressed="width === size"
        @click="
          width = size;
          folded = false;
        "
      >
        <SvgIcon :src="size === 587 ? icon.noteTree.sidebarOpen : icon.noteTree.sidebarClosed" size="15" />{{
          label(size === 587 ? 'wide' : 'narrow')
        }}
      </BButton>
    </div>
    <BButton
      class="zoom"
      icon-only
      :aria-label="label('zoom')"
      :title="label('zoom')"
      @click="
        folded = false;
        zoom = true;
      "
      ><SvgIcon :src="icon.extensionDemo.enlarge" size="18"
    /></BButton>
  </div>
  <div id="demo-panel" role="tabpanel" tabindex="0" :aria-labelledby="'demo-' + active">
    <div class="browser">
      <div class="tabs line" aria-hidden="true">
        <span class="dots"><i></i><i></i><i></i></span>
        <div class="line current"
          ><SvgIcon :src="icon.extensionDemo.journal" class="glyph" />{{ label('article') }} · {{ label('journal')
          }}<SvgIcon :src="icon.common.close" class="glyph"
        /></div>
        <div class="line"
          ><img src="/favicon.svg?v=7" alt="" />{{ label('workspace') }}<SvgIcon :src="icon.common.close" class="glyph"
        /></div>
        <SvgIcon :src="icon.common.plus" class="glyph" />
      </div>
      <div class="address line">
        <SvgIcon :src="icon.arrow_left" class="glyph" /><SvgIcon :src="icon.arrow_right" class="glyph" /><SvgIcon
          :src="icon.infrastructure.refresh"
          class="glyph"
        />
        <span class="url line">journal.example/reading<SvgIcon :src="icon.todoWorkspace.star" class="glyph" /></span>
        <BButton
          type="text"
          :aria-label="label(folded ? 'reopen' : 'fold')"
          :aria-expanded="!folded"
          @click="folded = !folded"
          ><img src="/favicon.svg?v=7" alt=""
        /></BButton>
        <SvgIcon :src="icon.navigation.browserExtension" class="glyph" />⋮
      </div>
      <div class="content">
        <article aria-hidden="true">
          <div class="line journal">
            <SvgIcon :src="icon.extensionDemo.journal" class="glyph" /><strong>{{ label('journal') }}</strong>
            <span>{{ label('index') }}</span
            ><span>{{ label('articles') }}</span
            ><span>{{ label('reading') }}</span
            ><SvgIcon :src="icon.navigation.search" class="glyph" />
          </div>
          <div class="paper">
            <strong>{{ label('category') }}</strong
            ><h3>{{ label('article') }}</h3>
            <img src="@/assets/img/browser-extension/demo/lake.webp" alt="" />
            <p
              ><mark>{{ label('quote') }}</mark> {{ label('essay') }}</p
            ><p>{{ label('excerpt') }}</p>
          </div>
        </article>
        <div v-if="!folded" class="side" :style="{ width: (width / 1380) * 100 + '%' }">
          <div class="line panel-head"
            ><img src="/favicon.svg?v=7" alt="" /><strong>{{ label('brand') }}</strong
            ><SvgIcon :src="icon.contextMenu.pin" class="glyph" /><BButton
              type="text"
              :aria-label="label('fold')"
              @click="folded = true"
              ><SvgIcon :src="icon.common.close" class="glyph" /></BButton
          ></div>
          <div class="shot" :style="{ aspectRatio: width + '/660' }">
            <img
              :key="source"
              :src="source"
              draggable="false"
              :alt="label(mode) + ' · ' + label(mode + 'Hint')"
              @load="
                loaded = source;
                failed = '';
              "
              @error="
                failed = source;
                loaded = '';
              "
            />
            <template v-if="loaded === source">
              <BButton
                v-for="(target, index) of targets"
                :key="index"
                type="text"
                class="target"
                :aria-label="label(target.action)"
                :style="{
                  left: (target.x / width) * 100 + '%',
                  top: (target.y / 660) * 100 + '%',
                  width: (target.w / width) * 100 + '%',
                  height: (target.h / 660) * 100 + '%',
                }"
                @touchend="checkTouchTarget"
                @click="act(target.action, $event)"
              />
            </template>
          </div>
        </div>
      </div>
    </div>
    <div class="caption" role="status">
      <span>{{ label(folded ? 'folded' : failed === source ? 'imageLoadFailed' : mode + 'Hint') }}</span>
      <BButton v-if="saved" type="text" size="inline" @click="select('home')">{{ label('retry') }}</BButton>
      <small>{{ label('desktop') }} · {{ width }} px</small>
    </div>
  </div>
  <BModal
    v-if="zoom"
    v-model:visible="zoom"
    :title="label(mode) + ' · ' + width + ' px'"
    :show-footer="false"
    width="min(94vw, 42rem)"
  >
    <img class="detail" :src="source" :alt="label(mode + 'Hint')" :width="width" />
  </BModal>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import positions from '@/assets/img/browser-extension/demo/targets.json';

  const props = defineProps<{ night: boolean }>();
  const emit = defineEmits<{ toggleTheme: [] }>();
  const { t, locale } = useI18n();
  const label = (key: string) => t('browserExtensionLanding.' + key);
  const images = import.meta.glob<string>('../../assets/img/browser-extension/demo/*.webp', {
    eager: true,
    query: '?url',
    import: 'default',
  });
  const views = {
    home: icon.extensionDemo.panel,
    bookmark: icon.resource.bookmark,
    batch: icon.common.batchSelect,
    note: icon.resource.note,
    todo: icon.todoWorkspace.checkSquare,
    file: icon.resource.file,
  };
  type View = keyof typeof views;
  const widths = [587, 360] as const;
  const width = ref<(typeof widths)[number]>(587);
  const mode = ref<View | 'done'>('home');
  const folded = ref(false);
  const zoom = ref(false);
  const failed = ref('');
  const loaded = ref('');
  const active = computed(() => (mode.value === 'done' ? 'home' : mode.value));
  const saved = computed(() => mode.value === 'done' && !folded.value);
  const lang = computed(() => (locale.value.startsWith('zh') ? 'zh' : 'en'));
  const source = computed(
    () =>
      images[
        '../../assets/img/browser-extension/demo/' +
          [lang.value, props.night ? 'night' : 'day', width.value, mode.value].join('-') +
          '.webp'
      ],
  );
  // Button coordinates come from the same packaged sidebar as the screenshots.
  const targets = computed(() => {
    const screen = mode.value === 'home' || mode.value === 'done' ? mode.value : 'editor';
    return positions[`${lang.value}-${width.value}-${screen}`];
  });
  // 浏览器会把窄侧栏空白处的轻触吸附到附近按钮。只接受实际落在按钮内的触点。
  function checkTouchTarget(event: TouchEvent) {
    const touch = event.changedTouches[0];
    if (!touch || !event.cancelable || !(event.currentTarget instanceof HTMLElement)) return;
    const hit = document.elementFromPoint(touch.clientX, touch.clientY);
    if (!event.currentTarget.contains(hit)) event.preventDefault();
  }
  function act(action: string, event: MouseEvent) {
    if (action === 'theme') emit('toggleTheme');
    else if (action === 'record') message.info(label('sampleRecord'));
    else if (action === 'done' || Object.hasOwn(views, action)) select(action as View | 'done');
    if (event.detail === 0 && action !== 'record') {
      document.getElementById('demo-' + active.value)?.focus({ preventScroll: true });
    }
  }
  function select(view: View | 'done') {
    mode.value = view;
    folded.value = false;
  }
  function navigate(event: KeyboardEvent) {
    const keys = Object.keys(views) as View[];
    const index = keys.indexOf(active.value);
    const next = {
      ArrowLeft: (index + keys.length - 1) % keys.length,
      ArrowRight: (index + 1) % keys.length,
      Home: 0,
      End: keys.length - 1,
    };
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    const key = keys[next[event.key as keyof typeof next]];
    select(key);
    document.getElementById('demo-' + key)?.focus();
  }
  defineExpose({
    saved,
    tryCapture() {
      select(saved.value ? 'home' : 'done');
    },
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .controls,
  .controls strong,
  .sizes,
  .line,
  .caption {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
  }
  .controls {
    margin-bottom: .ui-space(18px) [];
  }
  .controls strong {
    font-size: .ui-font(14px) [];
    color: var(--accent);
    gap: .ui-space(6px) [];
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    flex: 1;
    gap: .ui-space(8px) [];
  }
  .choices .b_btn {
    width: 100%;
    gap: .ui-space(6px) [];
  }
  .choices .b_btn,
  .zoom.b_btn {
    border: 1px solid var(--edge);
    background: var(--surface);
    color: inherit;
    border-radius: 11px;
    box-shadow: var(--lift);
    height: .ui-control(46px) [];
    font-size: .ui-font(14px) [];
    font-weight: 600;
    padding: 0;
  }
  .choices .b_btn:hover,
  .zoom.b_btn:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .choices .b_btn[aria-selected='true'] {
    background: var(--button-primary-bg);
    color: white;
    box-shadow: 0 0.25rem 0.9rem var(--workbench-summary-shadow-color);
    border-color: transparent;
  }
  .choices .b_btn[aria-selected='false'] {
    & > :first-child {
      color: var(--accent);
    }
    &.note > :first-child {
      color: var(--resource-note-color);
    }
    &.todo > :first-child {
      color: var(--todo-module-color);
    }
    &.file > :first-child {
      color: var(--resource-file-color);
    }
  }
  .sizes {
    background: var(--workspace-hover);
    border-radius: 11px;
    padding: .ui-space(4px) [];
    gap: 0;
  }
  .sizes .b_btn {
    padding: 0 .ui-space(10px) [];
    color: var(--muted);
    font-size: .ui-font(13px) [];
    height: .ui-control(36px) [];
  }
  .sizes .b_btn[aria-pressed='true'] {
    background: var(--surface);
    box-shadow: var(--lift);
    color: var(--accent);
    font-weight: 600;
  }
  .zoom.b_btn {
    width: .ui-control(44px) [];
  }
  // All browser chrome and article dimensions scale with the simulated desktop viewport.
  .browser {
    display: grid;
    grid-template-rows: 5.45% 5.45% 89.1%;
    aspect-ratio: 1380/788;
    --demo-unit: min(0.94vw, var(--ui-font-13, 13px));
    font-size: var(--demo-unit);
    line-height: 1.4;
    overflow: hidden;
    background: var(--surface);
    border-radius: 1.4em;
    box-shadow:
      0 1.5em 4em color-mix(in srgb, var(--accent) 13%, transparent),
      0 0 0 1px var(--edge);
  }
  .line {
    gap: var(--demo-unit);
    padding: 0 calc(var(--demo-unit) * 1.25);
  }
  .line .glyph {
    width: calc(var(--demo-unit) * 1.2) !important;
    height: calc(var(--demo-unit) * 1.2) !important;
    flex-shrink: 0;
  }
  .line img {
    width: calc(var(--demo-unit) * 1.25);
  }
  .tabs {
    background: color-mix(in srgb, var(--workspace-border) 75%, var(--workspace-hover));
    align-items: end;
    gap: calc(var(--demo-unit) * 0.45);
    color: var(--muted);
  }
  .tabs > div {
    height: 83%;
    border-radius: calc(var(--demo-unit) * 0.85) calc(var(--demo-unit) * 0.85) 0 0;
    width: 21%;
    white-space: nowrap;
    overflow: hidden;
  }
  .tabs > div > :last-child,
  .url > :last-child {
    margin-left: auto;
  }
  .tabs > .current {
    background: var(--surface);
    color: var(--text-color);
    width: 30%;
  }
  .tabs > :last-child,
  .dots {
    align-self: center;
  }
  .dots {
    display: flex;
    gap: calc(var(--demo-unit) * 0.6);
    margin-right: calc(var(--demo-unit) * 1.5);
  }
  .dots i {
    width: calc(var(--demo-unit) * 0.83);
    height: calc(var(--demo-unit) * 0.83);
    border-radius: 50%;
    background: #ff786e;
  }
  .dots i:nth-child(2) {
    background: #fac351;
  }
  .dots i:last-child {
    background: #53c792;
  }
  .address,
  .journal,
  .panel-head {
    border-bottom: 1px solid var(--edge);
  }
  .address {
    color: var(--muted);
  }
  .url {
    background: var(--workspace-hover);
    border-radius: calc(var(--demo-unit) * 2);
    height: 74%;
    flex: 1;
  }
  .line .b_btn {
    font-size: inherit;
    min-width: 0;
    width: calc(var(--demo-unit) * 2.3);
    height: calc(var(--demo-unit) * 2.3);
    padding: 0;
    border-radius: calc(var(--demo-unit) * 0.5);
  }
  .address .b_btn[aria-expanded='true'] {
    background: var(--workspace-purple-selected);
  }
  .content {
    display: flex;
    min-height: 0;
    overflow: hidden;
  }
  article {
    flex: 1;
    min-width: 0;
  }
  .journal {
    height: 9.5%;
    padding: 0 calc(var(--demo-unit) * 3.8);
    font-size: calc(var(--demo-unit) * 1.1);
    gap: calc(var(--demo-unit) * 2.2);
    color: var(--muted);
  }
  .journal > .glyph:first-child {
    color: var(--accent);
    width: calc(var(--demo-unit) * 2) !important;
    height: calc(var(--demo-unit) * 2) !important;
    margin-right: calc(var(--demo-unit) * -1.4);
  }
  .journal strong {
    margin-right: auto;
    color: var(--text-color);
    font-size: calc(var(--demo-unit) * 1.5);
  }
  .paper {
    width: 82%;
    max-width: calc(var(--demo-unit) * 62);
    margin: calc(var(--demo-unit) * 2.7) auto;
  }
  .paper strong {
    color: var(--accent);
  }
  h3 {
    margin: calc(var(--demo-unit) * 1.1) 0 calc(var(--demo-unit) * 1.9);
    font-size: calc(var(--demo-unit) * 2.75);
    line-height: 1.25;
  }
  .paper img {
    border-radius: var(--demo-unit);
    width: 100%;
    display: block;
    aspect-ratio: 2.5;
    object-fit: cover;
  }
  .paper p {
    margin: calc(var(--demo-unit) * 1.3) 0;
    line-height: 1.9;
    font-size: calc(var(--demo-unit) * 1.3);
  }
  mark {
    background: var(--search-hit-bg);
    color: var(--search-hit-text);
  }
  .side {
    box-shadow:
      -1px 0 var(--edge),
      calc(var(--demo-unit) * -1) 0 calc(var(--demo-unit) * 2) color-mix(in srgb, var(--muted) 5%, transparent);
  }
  .panel-head {
    height: 6.05%;
    gap: calc(var(--demo-unit) * 0.7);
  }
  .panel-head strong {
    margin-right: auto;
  }
  .shot {
    position: relative;
  }
  .shot img {
    display: block;
    width: 100%;
    cursor: default;
  }
  .target.b_btn {
    position: absolute;
    min-width: 0;
    min-height: 0;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: 0.6em;
  }
  .target.b_btn:hover,
  .target.b_btn:focus-visible {
    outline: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .caption {
    justify-content: space-between;
    color: var(--muted);
    margin-top: .ui-space(18px) [];
    font-size: .ui-font(14px) [];
    line-height: 1.65;
  }
  .caption small {
    white-space: nowrap;
    margin-left: auto;
  }
  .caption .b_btn {
    flex-shrink: 0;
  }
  .detail {
    max-width: 100%;
    display: block;
    margin: auto;
  }
  @media (max-width: 1150px) {
    .controls {
      flex-wrap: wrap;
    }
    .choices {
      order: 1;
      flex-basis: 100%;
    }
    .controls strong {
      margin-right: auto;
    }
    .controls {
      gap: .ui-space(8px) [];
    }
  }
  @media (max-width: 740px) {
    .choices {
      grid-template-columns: repeat(3, 1fr);
    }
    .choices .b_btn {
      font-size: .ui-font(13px) [];
      height: .ui-control(40px) [];
    }
    .sizes .b_btn {
      padding: 0 .ui-space(6px) [];
      font-size: .ui-font(12px) [];
    }
    .controls strong {
      font-size: .ui-font(12px) [];
    }
    .caption small {
      display: none;
    }
    .zoom.b_btn {
      width: .ui-control(38px) [];
      height: .ui-control(38px) [];
    }
  }
</style>
