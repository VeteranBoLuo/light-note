<template>
  <main>
    <header>
      <h1>按钮状态</h1>
      <BButton type="ghost" :aria-pressed="busy" @click="busy = !busy">模拟加载</BButton>
    </header>
    <section v-for="item in examples" :key="item.label">
      <strong>{{ item.label }}</strong>
      <div class="samples">
        <BButton v-bind="item.props" :size="size" :loading="busy">{{ item.action }}</BButton>
        <BButton v-bind="item.props" :size="size" :loading="busy" :leading-icon="item.icon">{{ item.action }}</BButton>
        <BButton v-bind="item.props" :size="size" :loading="busy" trailing-chevron>{{ item.action }}</BButton>
        <BButton v-bind="item.props" :size="size" :loading="busy" icon-only :aria-label="item.action">
          <SvgIcon :src="item.icon" size="16" aria-hidden="true" />
        </BButton>
        <BButton v-bind="item.props" :size="size" :leading-icon="item.icon" disabled>{{ item.action }}</BButton>
      </div>
    </section>
    <section>
      <strong>批量操作</strong>
      <BBatchToggle :active="batch" :loading="busy" @click="batch = !batch" />
    </section>
    <ResourceBatchActionBar
      :open="batch"
      :mobile="device.isMobile"
      :above-navigation="false"
      :summary="$t('resourceOutcome.batch.selectResources')"
      :clear-label="$t('common.cancel')"
      :more-label="$t('common.cancel')"
      :primary-label="device.isMobile ? $t('common.save') : $t('resourceOutcome.primaryAction')"
      primary-disabled
      @clear="batch = false"
      @more="batch = false"
    >
      <template #actions>
        <BButton disabled>{{ $t('resourceCenter.batch.manageTags') }}</BButton>
        <BButton disabled>{{ $t('bookmarkMg.aiOrganizeBtn') }}</BButton>
        <BButton class="batch-action-delete" disabled>{{ $t('bookmarkMg.batchDelete') }}</BButton>
      </template>
      <template #mobile-actions>
        <BButton class="batch-action-delete" disabled>{{ $t('common.delete') }}</BButton>
      </template>
    </ResourceBatchActionBar>
  </main>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';

  const device = bookmarkStore();
  const requested = new URLSearchParams(location.search).get('size');
  const size = requested === 'inline' || requested === 'large' || requested === 'small' ? requested : 'default';
  const busy = ref(false);
  const batch = ref(false);
  const examples = [
    { label: '主操作', action: '新建笔记', icon: icon.common.add, props: { type: 'primary' } },
    { label: '轻强调', action: '保存为笔记', icon: icon.resource.note, props: { type: 'soft' } },
    { label: '次操作', action: '提取关键词', icon: icon.resource.tag, props: { type: 'secondary' } },
    { label: '工具操作', action: '复制', icon: icon.toolbox.copy, props: { type: 'ghost' } },
    { label: '文字操作', action: '重新加载', icon: icon.infrastructure.refresh, props: { type: 'text' } },
    { label: '辅助文字', action: '查看全部', icon: icon.noteTree.openPage, props: { type: 'text', tone: 'muted' } },
    { label: '删除入口', action: '删除笔记', icon: icon.table_delete, props: { type: 'ghost', tone: 'danger' } },
    { label: '危险确认', action: '永久删除', icon: icon.table_delete, props: { type: 'danger' } },
  ] as const;
</script>

<style scoped lang="less">
  main {
    padding: var(--ui-space-20, 20px);
    background: var(--workspace-content);
    color: var(--text-color);
  }
  h1 {
    font-size: var(--ui-font-18, 18px);
    margin: 0;
  }
  header,
  section,
  .samples {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
  }
  header,
  section {
    padding-block: var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--surface-border-color);
  }
  strong {
    width: 6em;
    font-size: var(--ui-font-14, 14px);
    color: var(--desc-color);
  }
</style>
