import { createApp } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { bookmarkStore, useUserStore } from '@/store';
import { applyUiDensity } from '@/composables/useUiDensity';
import globalDirect from '@/config/globalDirect';
import request from '@/http/request';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import MembershipCenter from '@/view/membership/MembershipCenter.vue';
import { memberToolLimits } from '@/view/membership/membershipBenefits';
import ButtonGallery from './ButtonGallery.vue';
import '@/assets/css/index.less';

const params = new URLSearchParams(location.search);
// 覆盖装扮切换和暂时没有可用支付渠道两种状态，不调用业务接口。
request.defaults.adapter = async (config) => ({
  config,
  status: 200,
  statusText: 'OK',
  headers: {},
  data: config.url?.endsWith('/api/support/membership')
    ? {
        status: 200,
        data: {
          active: !params.has('unavailable'),
          amount: 99,
          providers: [],
          frame: null,
          background: null,
          remaining: memberToolLimits,
        },
      }
    : { status: 404, data: null },
});

const app = createApp(params.has('gallery') ? ButtonGallery : MembershipCenter);
app.use(createPinia());
app.use(
  createI18n({
    legacy: false,
    locale: params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN',
    messages: { 'zh-CN': zh, 'en-US': en },
  }),
);
app.use(
  createRouter({ history: createMemoryHistory(), routes: [{ path: '/:rest(.*)*', component: MembershipCenter }] }),
);
globalDirect(app);
const device = bookmarkStore();
device.screenWidth = innerWidth;
device.screenHeight = innerHeight;
const user = useUserStore();
user.id = 'fixture-user';
user.role = 'user';
user.preferences.theme = params.get('theme') === 'night' ? 'night' : 'day';
document.documentElement.dataset.theme = user.currentTheme;
const mobile = params.get('renderProfile') === 'mobile' || innerWidth <= 720;
document.documentElement.classList.toggle('light-note-mobile-rendering', mobile);
applyUiDensity(params.get('density') ?? 'standard', mobile);
app.mount('#app');
