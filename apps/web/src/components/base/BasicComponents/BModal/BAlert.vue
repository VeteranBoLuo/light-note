<template>
  <Teleport to="body" v-if="isMobileLayout">
    <div class="bAlert-bg" :class="{ 'bAlert-bg--bottom': mobilePlacement === 'bottom' }">
      <!-- 移动端弹框使用正常 flex 流；三个以上操作改为整宽纵向排列，避免窄屏下长文案被压成多行。 -->
      <div
        class="bAlert bAlert--mobile"
        :class="{ out: isExit, 'bAlert--stacked-actions': footer.length > 2, 'bAlert--choices': choices.length > 0, 'bAlert--checkbox': !!checkbox, 'bAlert--custom': !!$slots.default }"
      >
        <div class="bAlert-m-body">
          <slot name="title">
            <div class="bAlert-m-title">{{ resolvedTitle }}</div>
          </slot>
          <div v-if="choices.length" class="bAlert-m-content bAlert-choices-content">
            <p class="bAlert-choice-task">{{ content }}</p>
            <p class="bAlert-choice-label">{{ choiceLabel }}</p>
            <BRadio v-model:value="selectedChoice" vertical :options="choices" :aria-label="choiceLabel" />
            <p v-if="choiceHint" class="bAlert-choice-hint">{{ choiceHint }}</p>
          </div>
          <div v-else-if="$slots.default" class="bAlert-m-content"><slot /></div>
          <div v-else class="bAlert-m-content" v-html="safeContent" />
          <BCheckbox v-if="checkbox && !choices.length" v-model="checked" class="bAlert-checkbox">
            {{ checkbox.label }}
          </BCheckbox>
        </div>
        <div class="bAlert-m-footer">
          <slot name="footer" v-if="footer?.length > 0">
            <BButton
              v-for="btn in footer"
              :key="btn.label"
              class="btn dom-hover"
              :class="{
                'is-primary': btn.type === 'primary' || btn.type === 'function',
                'is-danger': btn.type === 'danger',
              }"
              :type="btn.type === 'dashed' ? undefined : btn.type"
              @click="btn.function ? btnFunc(btn.function) : obClose()"
              >{{ btn.label }}</BButton
            >
          </slot>
          <template v-else>
            <BButton class="btn dom-hover" @click="cancelAlert">{{ cancelText || $t('common.cancel') }}</BButton>
            <BButton
              class="btn dom-hover"
              :class="{
                'is-primary': okType === 'primary' || okType === 'function',
                'is-danger': okType === 'danger',
              }"
              :type="okType"
              @click="onOk"
              >{{ selectedConfirmText || okText || $t('common.confirm') }}</BButton
            >
          </template>
        </div>
      </div>
    </div>
  </Teleport>

  <Teleport to="body" v-else>
    <div class="bAlert-bg">
      <div
        class="bAlert"
        :class="{ out: isExit, 'bAlert--multi-action': footer.length > 2, 'bAlert--choices': choices.length > 0 }"
      >
        <slot name="title">
          <div class="bAlert-title">{{ resolvedTitle }}</div>
        </slot>
        <div v-if="choices.length" class="bAlert-content bAlert-choices-content">
          <p class="bAlert-choice-task">{{ content }}</p>
          <p class="bAlert-choice-label">{{ choiceLabel }}</p>
          <BRadio v-model:value="selectedChoice" vertical :options="choices" :aria-label="choiceLabel" />
          <p v-if="choiceHint" class="bAlert-choice-hint">{{ choiceHint }}</p>
        </div>
        <div v-else-if="$slots.default" class="bAlert-content"><slot /></div>
        <div v-else class="bAlert-content" v-html="safeContent" />
        <BCheckbox v-if="checkbox && !choices.length" v-model="checked" class="bAlert-checkbox">
          {{ checkbox.label }}
        </BCheckbox>
        <div class="bAlert-footer">
          <slot name="footer" v-if="footer?.length > 0">
            <b-space :wrap="footer.length > 2">
              <b-button
                v-for="btn in footer"
                class="btn"
                :type="btn.type === 'dashed' ? undefined : btn.type"
                @click="btn.function ? btnFunc(btn.function) : obClose()"
                >{{ btn.label }}</b-button
              >
            </b-space>
          </slot>
          <b-space v-else>
            <b-button class="btn" type="secondary" @click="cancelAlert">{{ cancelText || $t('common.cancel') }}</b-button>
            <b-button class="btn" :type="okType" @click="onOk">{{
              selectedConfirmText || okText || $t('common.confirm')
            }}</b-button>
          </b-space>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '../BCheckbox.vue';
  import bAlert, { type AlertCheckbox } from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
  import DOMPurify from 'dompurify';
  import BRadio from '../BRadio.vue';
  import BSpace from '@/components/base/BasicComponents/BSpace.vue';
  import i18n from '@/i18n';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import {
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    requestMobileOverlayHistoryClose,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  const $t = i18n.global.t;

  interface ButtonItem {
    type?: 'function' | 'primary' | 'dashed' | 'danger' | 'success';
    label: string;
    function?: () => void;
  }

  const isMobileLayout = useMobileLayout();
  const props = withDefaults(
    defineProps<{
      title: string;
      mobilePlacement?: 'center' | 'bottom';
      keyboard?: boolean;
      checkbox?: AlertCheckbox;
      okText: string;
      okType: 'primary' | 'danger' | 'success' | 'function';
      cancelText: string;
      content: string;
      footer: ButtonItem[];
      choices?: { value: string; label: string; description?: string; confirmText?: string }[];
      defaultChoice?: string;
      choiceLabel?: string;
      choiceHint?: string;
    }>(),
    {
      title: '',
      mobilePlacement: 'center',
      okText: '',
      okType: 'primary',
      cancelText: '',
      content: '',
      footer: () => [],
      choices: () => [],
      defaultChoice: '',
      choiceLabel: '',
      choiceHint: '',
    },
  );
  // 弹框内容在桌面端以 v-html 渲染;部分调用方会拼入用户可控文本(文件/书签/会话标题),必须净化防 XSS:
  // 保留 <br>/<div> 等良性格式,剥离 <script>/onerror 等脚本与事件处理器。
  const checked = ref(false);
  const checkedOption = computed(() => checked.value && !props.choices.length ? props.checkbox : undefined);
  const resolvedTitle = computed(() => checkedOption.value?.title ?? props.title);
  const safeContent = computed(() => DOMPurify.sanitize(String(checkedOption.value?.content ?? props.content ?? '')));
  const selectedChoice = ref(
    props.choices.find((choice) => choice.value === props.defaultChoice)?.value || props.choices[0]?.value || '',
  );
  const selectedConfirmText = computed(
    () => props.choices.find((choice) => choice.value === selectedChoice.value)?.confirmText,
  );
  const isExit = ref(false);
  let historyHandle: MobileOverlayHistoryHandle | null = null;
  let pendingHistoryAction: (() => void) | null = null;

  function performClose(time = 200) {
    isExit.value = true;
    const timer = setTimeout(() => {
      bAlert.destroy();
      clearTimeout(timer);
    }, time);
  }

  function closeFromMobileHistory() {
    historyHandle = null;
    const action = pendingHistoryAction;
    pendingHistoryAction = null;
    if (action) action();
    else bAlert.onCancel();
  }

  function runAfterHistory(action: () => void) {
    if (pendingHistoryAction) return;
    pendingHistoryAction = action;
    if (historyHandle && requestMobileOverlayHistoryClose(historyHandle)) return;
    historyHandle = null;
    pendingHistoryAction = null;
    action();
  }

  function obClose(time = 200) {
    runAfterHistory(() => performClose(time));
  }

  function cancelAlert() {
    runAfterHistory(() => bAlert.onCancel());
  }

  function onOk() {
    runAfterHistory(() => bAlert.onOk(props.choices.length ? selectedChoice.value : checkedOption.value?.value));
  }

  function btnFunc(func) {
    runAfterHistory(() => {
      bAlert.destroy();
      func();
    });
  }

  function handleEscape(event: KeyboardEvent) {
    // 路由返回中的确认框没有单独的历史占位，Android 返回键通过 Escape 取消本次离开。
    const directlyClosable = props.keyboard || (isMobileLayout.value && !historyHandle);
    if (!directlyClosable || event.key !== 'Escape' || isExit.value) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelAlert();
  }
  onMounted(() => {
    document.addEventListener('keydown', handleEscape, true);
    if (isMobileLayout.value) historyHandle = registerMobileOverlayHistory(closeFromMobileHistory, { confirmation: true });
  });

  onBeforeUnmount(() => {
    document.removeEventListener('keydown', handleEscape, true);
    pendingHistoryAction = null;
    if (historyHandle) releaseMobileOverlayHistory(historyHandle);
    historyHandle = null;
  });
</script>

<style scoped lang="less">
  .bAlert-bg {
    /* 遮罩固定到视口，页面滚动时仍覆盖整个可见区域。 */
    position: fixed;
    inset: 0;
    background-color: rgba(0, 0, 0, 0.8);
    z-index: 1300;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    padding: var(--ui-space-20, 20px);
  }
  .bAlert {
    position: relative;
    box-sizing: border-box;
    width: var(--ui-layout-460, 460px);
    max-width: 100%;
    max-height: 100%;
    min-height: var(--ui-layout-180, 180px);
    //box-shadow: 0px 0px 12px rgba(0, 0, 0, 0.12);
    border-radius: 16px;
    z-index: 1;
    box-shadow: 0 0 24px rgba(0, 0, 0, 0.6);
    background-color: var(--background-color);
    animation: in-animation 0.3s ease;
    padding: var(--ui-space-22, 22px);
    display: flex;
    flex-direction: column;
  }
  .bAlert--multi-action {
    /* ui-density-fixed: 40px 是左右视口安全预算，内容宽度通过密度变量调整。 */
    width: min(var(--ui-layout-680, 680px), calc(100vw - 40px));
  }
  .bAlert-checkbox {
    flex: none;
    align-self: stretch;
    min-height: var(--ui-control-36, 36px);
    box-sizing: border-box;
    padding-inline: 0;
    margin-top: var(--ui-space-6, 6px);
    &:focus-visible { outline: 2px solid var(--primary-color); }
  }
  .bAlert--mobile .bAlert-checkbox {
    min-height: var(--ui-control-44, 44px);
    margin: 0;
  }
  .bAlert-title {
    flex: 0 0 auto;
    margin-bottom: var(--ui-space-15, 15px);
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
  }
  .bAlert-content {
    flex: 1 1 auto;
    min-height: var(--ui-layout-42, 42px);
    max-height: min(45vh, var(--ui-layout-360, 360px));
    overflow: auto;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .bAlert-content :deep(.b-alert-rich-content),
  .bAlert-m-content :deep(.b-alert-rich-content) {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    text-align: left;
  }
  .bAlert-content :deep(.b-alert-rich-content p),
  .bAlert-m-content :deep(.b-alert-rich-content p) {
    margin: 0;
  }
  .bAlert-content :deep(.b-alert-rich-content__preview),
  .bAlert-m-content :deep(.b-alert-rich-content__preview) {
    display: grid;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    background: var(--surface-panel-bg);

    strong {
      color: var(--text-color);
    }

    summary {
      color: var(--workspace-purple-text);
      cursor: pointer;
    }

    details[open] > summary {
      margin-bottom: var(--ui-space-6, 6px);
    }
  }
  .bAlert-content :deep(.b-alert-rich-content__preview-url),
  .bAlert-m-content :deep(.b-alert-rich-content__preview-url) {
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    overflow-wrap: anywhere;
  }
  .bAlert-content :deep(.b-alert-rich-content__preview-text),
  .bAlert-m-content :deep(.b-alert-rich-content__preview-text) {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .bAlert-content :deep(.b-alert-rich-content__lead strong),
  .bAlert-m-content :deep(.b-alert-rich-content__lead strong),
  .bAlert-content :deep(.b-alert-rich-content__list-title),
  .bAlert-m-content :deep(.b-alert-rich-content__list-title) {
    color: var(--text-color);
    font-weight: 600;
  }
  .bAlert-content :deep(.b-alert-rich-content__list),
  .bAlert-m-content :deep(.b-alert-rich-content__list) {
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--card-border-color);
    border-radius: 10px;
    background: var(--bl-input-noBorder-bg-color);
  }
  .bAlert-content :deep(.b-alert-rich-content__list-title),
  .bAlert-m-content :deep(.b-alert-rich-content__list-title) {
    display: block;
    margin-bottom: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
  }
  .bAlert-content :deep(.b-alert-rich-content ul),
  .bAlert-m-content :deep(.b-alert-rich-content ul) {
    margin: 0;
    padding-left: var(--ui-space-18, 18px);
  }
  .bAlert-content :deep(.b-alert-rich-content li + li),
  .bAlert-m-content :deep(.b-alert-rich-content li + li) {
    margin-top: var(--ui-space-3, 3px);
  }
  // 逐项列出将受影响的内容：类型图标、名称和右侧补充信息。
  .bAlert-content :deep(.b-alert-rich-content ul.b-alert-rich-content__items),
  .bAlert-m-content :deep(.b-alert-rich-content ul.b-alert-rich-content__items) {
    padding: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    border-radius: 12px;
    background: var(--surface-panel-bg);
    list-style: none;

    li {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      min-width: 0;
      margin: 0;
      padding-block: var(--ui-space-8, 8px);
    }

    i {
      display: grid;
      flex: none;
      place-items: center;
      width: var(--ui-layout-28, 28px);
      height: var(--ui-layout-28, 28px);
      border-radius: 7px;
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      font-size: var(--ui-font-16, 16px);
    }

    i.is-note {
      color: var(--workspace-note-text);
      background: var(--workspace-note-selected);
    }

    i.is-file {
      color: var(--workspace-file-text);
      background: var(--workspace-file-selected);
    }

    i.is-todo {
      color: var(--chip-todo-fg);
      background: var(--chip-todo-bg);
    }

    i img,
    i svg {
      display: block;
      /* ui-density-fixed: 随图标块字号变化 */
      width: 1em;
      /* ui-density-fixed: 随图标块字号变化 */
      height: 1em;
    }

    span {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      color: var(--text-color);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    small {
      flex: none;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }
  .bAlert-content :deep(.b-alert-rich-content__file),
  .bAlert-m-content :deep(.b-alert-rich-content__file) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bAlert-content :deep(.b-alert-rich-content__remaining),
  .bAlert-m-content :deep(.b-alert-rich-content__remaining) {
    color: var(--desc-color);
  }
  .bAlert-footer {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;
    padding-top: var(--ui-space-18, 18px);
    box-sizing: border-box;
  }
  .bAlert-footer :deep(.space-body) {
    width: 100%;
    max-width: 100%;
    justify-content: flex-end;
  }
  .out {
    animation: out-animation 0.3s ease;
  }
  @keyframes in-animation {
    0% {
      opacity: 0;
    }
    100% {
      opacity: 1;
    }
  }
  @keyframes out-animation {
    0% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }

  /* 移动端样式绑到 .bAlert--mobile(与 HTML 分支同源 isMobileLayout),不再用 @media (max-width:767px):
     模板分支与样式使用同一个设备类型，避免断点边界分叉。
     高度自适应(不再固定 160px),标题正文正常流(不再 .row-center 绝对定位),底部按钮不撑破弹框。 */
  .bAlert.bAlert--mobile {
    width: min(78%, 320px);
    /* 桌面弹框用 min-height 承托多操作布局；移动端必须恢复内容自适应，
       否则短确认文案也会被继承的 180px 最小高度强行撑大。 */
    min-height: 0;
    height: auto;
    padding: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background-color: var(--phone-menu-item-bg-color);
  }
  .bAlert.bAlert--mobile.bAlert--custom,
  .bAlert.bAlert--mobile.bAlert--checkbox {
    width: min(100%, var(--ui-layout-360, 360px));
    .bAlert-m-body { min-height: 0; }
    .bAlert-m-content { max-height: 55vh; }
    .bAlert-m-footer { flex-shrink: 0; }
  }
  .bAlert--mobile .bAlert-m-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-22, 22px) var(--ui-space-20, 20px) var(--ui-space-16, 16px);
  }
  .bAlert--mobile .bAlert-m-title {
    font-size: 16px;
    font-weight: 600;
    text-align: center;
    line-height: 1.4;
  }
  .bAlert--mobile .bAlert-m-content {
    width: 100%;
    color: var(--desc-color);
    font-size: 14px;
    text-align: center;
    line-height: 1.55;
    max-height: 40vh;
    overflow: auto;
    word-break: break-word;
  }
  .bAlert--mobile .bAlert-m-footer {
    display: flex;
    align-items: stretch;
    min-width: 0;
    border-top: 1px solid var(--phone-menu-item-border-color);
  }
  .bAlert--mobile .btn {
    flex: 1 1 0;
    min-width: 0;
    min-height: 44px;
    height: auto;
    padding: var(--ui-space-8, 8px) var(--ui-space-6, 6px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    line-height: 1.35;
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: break-word;
    border-radius: 0;
    background: transparent;
    &:not(:last-child) {
      border-right: 1px solid var(--phone-menu-item-border-color);
    }
  }
  .bAlert--mobile .btn:hover {
    background: transparent;
  }
  // 移动确认框用文字色区分动作，按下时也要保留可读的前景色。
  .bAlert--mobile .btn:not(:disabled):active {
    background: var(--button-ghost-pressed);
  }
  .bAlert--mobile .btn.is-primary {
    color: var(--primary-color);
    font-weight: 600;
  }
  .bAlert--mobile.bAlert--custom .btn.is-primary {
    color: var(--workspace-purple-text);
  }
  .bAlert--mobile .btn.is-danger {
    color: var(--button-danger-fg);
  }
  .bAlert--mobile.bAlert--stacked-actions .bAlert-m-footer {
    flex-direction: column;
  }
  .bAlert--mobile.bAlert--stacked-actions .btn {
    width: 100%;
    flex: 0 0 48px;
    min-height: 48px;
    padding: 0 var(--ui-space-18, 18px);
    white-space: nowrap;
    overflow-wrap: normal;
    word-break: keep-all;

    &:not(:last-child) {
      border-right: 0;
    }

    & + .btn {
      border-top: 1px solid var(--phone-menu-item-border-color);
    }
  }
  .bAlert-choices-content.bAlert-content {
    max-height: 65vh;
  }
  .bAlert-choices-content p {
    margin: 0;
  }
  .bAlert-choice-task {
    color: var(--text-color);
    font-weight: 500;
  }
  .bAlert-choices-content .bAlert-choice-label {
    margin: var(--ui-space-16, 16px) 0 var(--ui-space-8, 8px);
    font-size: var(--ui-font-12, 12px);
  }
  .bAlert-choices-content .bAlert-choice-hint {
    margin-top: var(--ui-space-12, 12px);
    font-size: var(--ui-font-12, 12px);
  }
  .bAlert.bAlert--mobile.bAlert--choices {
    width: 360px;
    max-width: 100%;
  }
  .bAlert--mobile.bAlert--choices .bAlert-m-body {
    min-height: 0;
    align-items: stretch;
  }
  .bAlert--mobile.bAlert--choices .bAlert-m-title {
    text-align: left;
  }
  .bAlert--mobile.bAlert--choices .bAlert-m-content {
    text-align: left;
    max-height: 65vh;
  }

  .bAlert-bg.bAlert-bg--bottom {
    padding: 0;
    background-color: rgba(0, 0, 0, 0.4);
    align-items: flex-end;
  }
  .bAlert-bg--bottom .bAlert.bAlert--mobile {
    width: 100%;
    max-width: none;
    border-radius: var(--ui-space-16, 16px) var(--ui-space-16, 16px) 0 0;
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .bAlert-bg--bottom .bAlert-m-body {
    align-items: stretch;
    text-align: left;
    padding: var(--ui-space-24, 24px);
  }
  .bAlert-bg--bottom .bAlert-m-content {
    text-align: left;
    line-height: 1.7;
  }
</style>
