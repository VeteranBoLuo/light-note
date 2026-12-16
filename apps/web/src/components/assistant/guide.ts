import { inject, provide, shallowRef, type ComputedRef, type InjectionKey, type ShallowRef } from 'vue';
import { type GuideKey } from '@/api/assistantStatus';

type GuideBridge = {
  owner: ComputedRef<string>;
  launch: ShallowRef<((key: GuideKey) => boolean) | null>;
};
const key: InjectionKey<GuideBridge> = Symbol('assistant-guide');
export function provideAssistantGuide(owner: ComputedRef<string>) {
  provide(key, { owner, launch: shallowRef(null) });
}
export const useGuideBridge = () => inject(key, null);
