// 一次性入口标记让同页再次点击也能清除筛选，角标只负责提示数量。
export function todoNavigationTarget() {
  return { path: '/inbox', query: { tab: 'todo', todoEntry: 'pending' } };
}
