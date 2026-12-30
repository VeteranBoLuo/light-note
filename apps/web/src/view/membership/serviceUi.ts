import type { autoServicesZh } from '@/i18n/locales/autoServices';
import { useI18n } from 'vue-i18n';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import type { Service } from '@/api/memberServices';
export function useServiceText() {
  const { t } = useI18n();
  const l = (key: keyof typeof autoServicesZh, params: Record<string, unknown> = {}) =>
    t('autoServices.' + key, params);
  const label = (service: Service) =>
    ({ health: l('linkChecksLabel'), archive: l('pageArchiving'), tags: l('automaticTagsLabel') })[service];
  const confirm = (title: string, content: string, okText: string, onOk: () => void) =>
    Alert.alert({ title, content, okText, onOk });
  return { l, label, confirm };
}
