import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';
import { createI18n } from 'vue-i18n';
import { agentIntegrationEn, agentIntegrationZh } from '@/i18n/locales/agentIntegration';
import SettingsAgentIntegration from './SettingsAgentIntegration.vue';

const listAgentTools = vi.hoisted(() => vi.fn());
vi.mock('@/api/agentIntegrationApi', () => ({ listAgentTools }));
vi.mock('@/store', () => ({ useUserStore: () => ({ id: '' }), bookmarkStore: () => ({}) }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { section: 'agent' } }), useRouter: () => ({}) }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => null } }));

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['zh-CN', agentIntegrationZh, '查询、新建'],
  ['en-US', agentIntegrationEn, 'Read, Create'],
] as const)(
  'renders capabilities after the catalog loads without Intl.ListFormat (%s)',
  async (locale, messages, actions) => {
    vi.stubGlobal('Intl', Object.create(Intl, { ListFormat: { value: undefined } }));
    listAgentTools.mockResolvedValue({
      items: [
        { group: 'todo', action: 'read' },
        { group: 'todo', action: 'create' },
      ],
    });

    const host = document.createElement('div');
    const app = createApp({ render: () => h(SettingsAgentIntegration, { isGuest: true, isRoot: false }) });
    app.use(
      createI18n({
        legacy: false,
        locale,
        messages: { [locale]: { agentIntegration: messages, auth: { login: 'Login' } } },
      }),
    );
    app.mount(host);
    try {
      expect(host.textContent).not.toContain(messages.loading);
      await vi.waitFor(() => {
        expect(host.textContent).toContain(messages.allowedActions.replace('{actions}', actions));
        expect(host.textContent).not.toContain(messages.loading);
      });
    } finally {
      app.unmount();
    }
  },
);
