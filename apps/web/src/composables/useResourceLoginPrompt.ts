import { inject, type InjectionKey } from 'vue';

type PrivateResourceRoute = 'cloudSpace' | 'inbox' | 'tagDetail' | 'toolboxTask';

export const RESOURCE_LOGIN_REPORTER: InjectionKey<(routeName: PrivateResourceRoute, path: string) => boolean> =
  Symbol('resourceLoginReporter');

export function useResourceLoginPrompt() {
  return inject(RESOURCE_LOGIN_REPORTER, () => false);
}

export function isResourceAccessFailure(status: unknown): boolean {
  return [401, 403, 404].includes(Number(status));
}
