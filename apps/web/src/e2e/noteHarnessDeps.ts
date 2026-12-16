// 浏览器夹具由 Playwright 直接返回 HTML，依赖交给当前 Vite 服务解析。
export { createApp, h, ref, nextTick } from 'vue';
export { createPinia, setActivePinia } from 'pinia';
export { createRouter, createMemoryHistory } from 'vue-router';
export { EditorView } from '@codemirror/view';
