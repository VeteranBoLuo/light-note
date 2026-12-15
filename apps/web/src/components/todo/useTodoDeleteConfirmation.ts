import { useI18n } from 'vue-i18n';
import type { TodoItem, TodoPlanScope } from '@/api/todoApi';
import Alert from '@/components/base/BasicComponents/BModal/Alert';

export function useTodoDeleteConfirmation() {
  const { t } = useI18n();

  return (item: TodoItem, onConfirm: (scope?: TodoPlanScope) => void) => {
    const common = {
      title: t('inbox.deleteTodo'),
      okType: 'danger' as const,
      cancelText: t('common.cancel'),
    };
    if (item.planVersion === 2 && item.seriesId) {
      Alert.alert({
        ...common,
        content: item.title,
        defaultChoice: 'current',
        choiceLabel: t('inbox.todoDeleteScope'),
        choiceHint: item.status === 'completed' ? t('inbox.todoDeleteCompletedHint') : t('inbox.todoDeleteHistoryHint'),
        choices: ['current', 'future', 'series'].map((scope) => ({
          value: scope,
          label: t(`inbox.todoDeleteScope_${scope}`),
          description: t(`inbox.todoDeleteScopeHint_${scope}`),
          confirmText: t(`inbox.todoDeleteConfirm_${scope}`),
        })),
        onOk: (scope: TodoPlanScope) => onConfirm(scope),
      });
      return;
    }
    Alert.alert({
      ...common,
      content: t('inbox.deleteTodoConfirm', { name: item.title }),
      okText: t('common.delete'),
      onOk: () => onConfirm(),
    });
  };
}
