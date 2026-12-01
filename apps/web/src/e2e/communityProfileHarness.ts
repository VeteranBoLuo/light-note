import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useUserStore } from '@/store';
import { applyUiDensity } from '@/composables/useUiDensity';
import request from '@/http/request';
import zhCN from '@/i18n/locales/zh-CN';
import enUS from '@/i18n/locales/en-US';
import '@/assets/css/index.less';
import Harness from './CommunityProfileHarness.vue';

const params = new URLSearchParams(location.search);
const mobile = params.get('renderProfile') === 'mobile';
document.documentElement.dataset.theme = params.get('theme') === 'night' ? 'night' : 'day';
document.documentElement.classList.toggle('light-note-mobile-rendering', mobile);
applyUiDensity(params.get('density'), mobile);
let ownBio = '';
let profileRevision = 0;
request.defaults.adapter = async (config) => {
  if (config.url?.includes('/relations')) {
    if (params.get('state') === 'follow-busy') {
      await new Promise<void>((resolve) =>
        window.addEventListener('lightnote-fixture-finish-follow', () => resolve(), { once: true }),
      );
    }
    if (params.get('state') === 'follow-error') throw new Error('Fixture relation failure');
  }
  let data = {};
  if (config.url === '/api/community-chat/profile/me') {
    if (config.method === 'put') {
      ownBio = JSON.parse(config.data).bio;
      profileRevision += 1;
    }
    data = {
      bio: ownBio,
      revision: profileRevision,
      availableAchievements: [],
      featuredAchievementKeys: [],
      publicPreview: { name: '菠萝', bio: ownBio, achievements: [], achievementCount: 0 },
    };
  } else if (config.params?.view === 'preview-posts' && params.get('previewPosts') === 'true') {
    data = { previewPosts: [{ publicId: 'profile-fixture-post', title: '精选公开帖子', excerpt: '这是一篇公开帖子的摘要。' }] };
  }
  return { config, status: 200, statusText: 'OK', headers: {}, data: { status: 200, data } };
};
const pinia = createPinia();
const user = useUserStore(pinia);
user.id = params.get('state') === 'visitor' ? '' : 'community-profile-fixture';
user.role = params.get('state') === 'visitor' ? 'visitor' : 'user';
user.alias = '菠萝';
createApp(Harness)
  .use(pinia)
  .use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: Harness }] }))
  .use(
    createI18n({
      legacy: false,
      locale: params.get('locale') || 'zh-CN',
      fallbackLocale: 'zh-CN',
      messages: { 'zh-CN': zhCN, 'en-US': enUS },
    }),
  )
  .directive('auto-scrollbar', {})
  .mount('#app');
