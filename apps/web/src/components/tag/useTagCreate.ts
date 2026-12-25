import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { apiBasePost } from '@/http/request';

/** 在当前流程里新建一个顶层标签。失败时已提示原因；返回 duplicate 表示本地标签库已过期，需要刷新。 */
export function useTagCreate() {
  const { t } = useI18n();
  const creating = ref(false);

  async function createTag(name: string): Promise<{ id: string; name: string } | 'duplicate' | null> {
    creating.value = true;
    try {
      const res = await apiBasePost('/api/bookmark/addTag', { name }, { silent: true });
      if (res.status === 200 && res.data?.id) return { id: String(res.data.id), name };
      // 并发创建或本地列表过期时仍会重名；后端把错误码拼进了 msg，只能包含匹配。
      if (String(res.msg || '').includes('TAG_DUPLICATE')) {
        message.warning(t('tagInlineCreate.duplicate'));
        return 'duplicate';
      }
      message.error(t('tagInlineCreate.failed'));
    } catch (error) {
      console.error('创建标签失败:', error);
      message.error(t('tagInlineCreate.failed'));
    } finally {
      creating.value = false;
    }
    return null;
  }

  return { creating, createTag };
}
