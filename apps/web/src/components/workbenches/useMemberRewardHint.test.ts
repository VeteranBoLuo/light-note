import { computed, effectScope, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { manorModel } from '@lightnote/shared/manor';
import { dailySupplies, memberSupplies } from '@/view/membership/memberSupplies';
import { useMemberRewardHint } from './useMemberRewardHint';

const api = vi.hoisted(() => ({ center: vi.fn(), manor: vi.fn() }));
vi.mock('@/api/membershipApi', () => ({ getMembershipCenter: api.center }));
vi.mock('@/api/manorApi', () => ({ getManor: api.manor }));

describe('工作台会员福利提醒', () => {
  let scope = effectScope();
  afterEach(() => {
    scope.stop();
    scope = effectScope();
    vi.resetAllMocks();
  });

  it('无会员身份不读取福利，切换账号后丢弃旧请求', async () => {
    const id = ref<string | null>(null);
    const pending = scope.run(() => useMemberRewardHint(computed(() => id.value)))!;
    expect(api.center).not.toHaveBeenCalled();
    let finish!: (data: unknown) => void;
    api.center.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    id.value = 'first';
    await nextTick();
    id.value = null;
    await nextTick();
    finish({ active: true, aiClaimed: false });
    await nextTick();
    expect(pending.value).toBe(false);
    expect(api.manor).not.toHaveBeenCalled();
  });

  it('有 AI 额度可领时不读取庄园，重新可见后按实际补给更新', async () => {
    api.center.mockResolvedValueOnce({ active: true, aiClaimed: false })
      .mockResolvedValue({ active: true, aiClaimed: true });
    const pending = scope.run(() => useMemberRewardHint(computed(() => 'member')))!;
    await nextTick();
    expect(pending.value).toBe(true);
    expect(api.manor).not.toHaveBeenCalled();
    api.manor.mockResolvedValueOnce({ state: { adopted: true, water: 0, memberSupply: dailySupplies } });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(pending.value).toBe(false));
    api.manor.mockResolvedValueOnce({ state: { adopted: true, water: 0, memberSupply: { ...dailySupplies, seed: 0 } } });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(pending.value).toBe(true));
  });

  it('未领养和只剩水但水桶满时不提示，空出容量或有肥料可领时恢复提示', () => {
    const full = { adopted: true, water: manorModel.RULES.waterCap, memberSupply: { ...dailySupplies, water: 0 } };
    expect(memberSupplies({ adopted: false, water: 0 }).collectible).toBe(false);
    expect(memberSupplies(full)).toMatchObject({ full: true, remaining: true, collectible: false });
    expect(memberSupplies({ ...full, water: full.water - 1 }).collectible).toBe(true);
    expect(memberSupplies({ ...full, memberSupply: { ...full.memberSupply, fertilizer: 0 } }).collectible).toBe(true);
  });
});
