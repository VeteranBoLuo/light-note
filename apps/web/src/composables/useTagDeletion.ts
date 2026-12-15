import { onBeforeUnmount, onDeactivated, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MAX_EXPLICIT_RESOURCE_SELECTION } from '@lightnote/shared/resource-selection';
import { deleteTags, previewTagDeletion, type TagDeletionImpact, type TagDeletionPreview } from '@/api/tagSpace';
import { recordOperation } from '@/api/commonApi';
import { useUserStore } from '@/store';
import { blockGuestWrite } from '@/composables/useGuestGuard';
import { buildResourceReadScope } from '@/utils/resourceReadScope';
import { escapeHtml } from '@/utils/globalSearchHighlight';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import '@/components/tagSpace/tagDeletion.less';

interface DeleteRequest {
  ids: string[];
  isCurrent: () => boolean;
  onDeleted: (ids: string[]) => void | Promise<void>;
  onChanged?: () => void;
  matches?: (impact: TagDeletionPreview) => boolean;
}

export function useTagDeletion(busy: Ref<boolean>) {
  const { t } = useI18n();
  const user = useUserStore();
  let generation = 0;
  function invalidate() {
    generation++;
    busy.value = false;
  }
  onDeactivated(invalidate);
  onBeforeUnmount(invalidate);

  function impactContent(impact: TagDeletionImpact, preserved = 0) {
    const names = impact.tags.map(tag => '<div>' + escapeHtml(tag.name) + '</div>').join('');
    const metrics = Object.entries(impact.counts).map(([kind, count]) => {
      const key = ['bookmark', 'note', 'file', 'todo', 'series', 'form'].includes(kind) ? kind : 'other';
      return '<span class="kind-' + key + '">' + t('tagSpace.' + key) + ' <b>' + Number(count) + '</b></span>';
    }).join('');
    const toRoot = impact.moves.length === preserved &&
      impact.moves.every(move => !move.parentId && !move.renamed);
    const moves = impact.moves.map(move => {
      if (toRoot) return '<div>' + escapeHtml(move.name) + '</div>';
      const root = move.parentId ? '' : t('bookmarkHierarchy.root') + ' / ';
      const note = move.renamed ? '<small>' + t('tagSpace.renameOnMove') + '</small>' : '';
      return '<div>' + escapeHtml(move.from) + ' → <span>' + root + escapeHtml(move.to) + '</span>' + note + '</div>';
    }).join('');
    const changes = moves ? '<div class="tag-promotions"><b>' +
      t(toRoot ? 'tagSpace.moveToRoot' : 'tagSpace.keepChildren', { count: preserved }) + '</b>' + moves + '</div>' : '';
    const limit = impact.tags.length + preserved > MAX_EXPLICIT_RESOURCE_SELECTION
      ? '<small>' + t('tagSpace.childLimit', { count: MAX_EXPLICIT_RESOURCE_SELECTION }) + '</small>' : '';
    return '<div class="b-alert-rich-content tag-batch-impact"><div class="tag-batch-targets">' + names + '</div>' +
      changes + limit +
      (metrics ? '<div class="tag-batch-metrics">' + metrics + '</div><p>' + t('tagSpace.deleteKeep') +
        '</p><small>' + t('tagSpace.deleteIncludesTrash') + '</small>' : '<p>' + t('tagSpace.deleteEmpty') + '</p>') +
      '<strong>' + t('tagSpace.irreversible') + '</strong></div>';
  }

  async function requestDeletion({ ids, isCurrent, matches, onDeleted, onChanged }: DeleteRequest) {
    if (busy.value || !ids.length || user.adminContext?.mode === 'readonly' || blockGuestWrite('delete-tag')) return;
    const scope = buildResourceReadScope(user);
    const request = ++generation;
    const current = () => generation === request && scope === buildResourceReadScope(user) && isCurrent();
    const failed = (error: unknown) => {
      if (!current()) return;
      if ((error as { status?: number })?.status === 409) {
        message.warning(t('tagSpace.deleteChanged'));
        onChanged?.();
      } else message.error(t('tagSpace.deleteFailed'));
    };

    busy.value = true;
    let impact: TagDeletionPreview;
    try {
      impact = await previewTagDeletion(ids);
    } catch (error) {
      failed(error);
      return;
    } finally {
      if (request === generation) busy.value = false;
    }
    if (!current()) return;
    const requested = new Set(ids);
    if (impact.tags.length !== ids.length || impact.tags.some(tag => !requested.has(tag.id)) ||
      (matches && !matches(impact))) {
      failed({ status: 409 });
      return;
    }
    const cascade = impact.withDescendants;
    const title = (plan: TagDeletionImpact) => t('tagSpace.deleteTitle', { count: plan.tags.length });
    Alert.alert({
      title: title(impact),
      content: impactContent(impact, impact.descendantCount),
      checkbox: cascade ? {
        label: t('tagSpace.includeChildren'),
        value: 'descendants',
        title: title(cascade),
        content: impactContent(cascade),
      } : undefined,
      okType: 'danger',
      okText: t('tagSpace.deleteConfirm'),
      cancelText: t('common.cancel'),
      keyboard: true,
      async onOk(choice?: string) {
        if (!current() || busy.value) return;
        const plan = choice === 'descendants' ? cascade : impact;
        if (!plan) return;
        const confirmed = plan.tags.map(tag => tag.id);
        busy.value = true;
        try {
          const { affectedRows } = await deleteTags(confirmed, plan.fingerprint);
          if (!current()) return;
          recordOperation({ module: '标签', operation: `删除标签成功【${affectedRows} 个】` });
          message.success(t('tagSpace.deleted', { count: affectedRows }));
        } catch (error) {
          failed(error);
          return;
        } finally {
          if (request === generation) busy.value = false;
        }
        await onDeleted(confirmed);
      },
    });
  }
  return requestDeletion;
}
