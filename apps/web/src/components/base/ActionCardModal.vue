<template>
  <BModalSheet
    v-model:visible="visible"
    :title="title"
    width="min(var(--ui-layout-600, 600px), 92vw)"
    mobile-height="auto"
  >
    <section v-for="section in sections" :key="section.key" class="action-cards">
      <h3 v-if="section.title">{{ section.title }}</h3>
      <div class="action-cards__grid">
        <BButton
          v-for="action in section.actions"
          :key="action.key"
          type="secondary"
          class="action-cards__item"
          @click="action.onClick()"
        >
          <span>
            <strong>{{ action.label }}</strong>
            <small>{{ action.description }}</small>
          </span>
        </BButton>
      </div>
    </section>
    <p v-if="note" class="action-cards__note">{{ note }}</p>
  </BModalSheet>
</template>

<script setup lang="ts">
  /** 点一张卡片就执行一个操作的弹窗，如书签导入导出、应用更新。 */
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';

  defineProps<{
    title: string;
    sections: {
      key: string;
      title?: string;
      actions: { key: string; label: string; description: string; onClick: () => unknown }[];
    }[];
    note?: string;
  }>();
  const visible = defineModel<boolean>('visible');
</script>

<style scoped lang="less">
  .action-cards {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-8, 8px);

    h3 {
      margin: 0;
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }
  }

  .action-cards__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
  }

  .action-cards__item.b_btn {
    align-items: flex-start;
    justify-content: flex-start;
    width: 100%;
    height: auto;
    padding: var(--ui-space-14, 14px);
    border-radius: 12px;
    text-align: start;
    white-space: normal;

    span {
      display: grid;
      gap: var(--ui-space-4, 4px);
      min-width: 0;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    strong {
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
    }

    small {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      font-weight: 400;
    }
  }

  .action-cards__note {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }

  @media (max-width: 767px) {
    .action-cards__grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
