<template>
  <section class="quote">
    <div class="product">
      <img v-if="art" :src="art" alt="" />
      <div>
        <strong>{{ name }}</strong>
        <p>{{ description }}</p>
      </div>
    </div>
    <div class="quote-row"><span>{{ costLabel }}</span><strong>{{ cost }}</strong></div>
    <div class="quote-row">
      <span>{{ balanceLabel }}</span>
      <span>{{ balance }} → <strong>{{ remaining }}</strong></span>
    </div>
    <p class="quote-note">{{ notice }}</p>
  </section>
</template>

<script setup lang="ts">
  // 在打开确认框时固定商品和余额，与提交给服务端的报价保持一致。
  defineProps<{
    art?: string;
    name: string;
    description: string;
    costLabel: string;
    cost: string;
    balanceLabel: string;
    balance: string;
    remaining: string;
    notice: string;
  }>();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .quote {
    display: grid;
    gap: .ui-space(12px)[];
    text-align: start;
    color: var(--desc-color);
    font-size: .ui-font(14px)[];
    font-variant-numeric: tabular-nums;
    strong { font-weight: 600; color: var(--text-color); }
    p { margin: 0; font-size: .ui-font(13px)[]; }
  }
  .product {
    display: flex;
    align-items: center;
    gap: .ui-space(12px)[];
    padding: .ui-space(14px)[];
    margin-bottom: .ui-space(6px)[];
    background: var(--surface-panel-bg);
    border-radius: 12px;
    img { width: .ui-layout(44px)[]; }
    strong { font-size: .ui-font(16px)[]; }
    p { margin-top: .ui-space(4px)[]; }
  }
  .quote-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: .ui-space(4px)[] .ui-space(10px)[];
    > :last-child { margin-inline-start: auto; }
  }
  .quote-note {
    padding-top: .ui-space(12px)[];
    border-top: 1px solid var(--surface-divider-color);
  }
</style>
