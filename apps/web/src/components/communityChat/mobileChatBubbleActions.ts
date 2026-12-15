// 气泡内的链接、选文和附件各自处理交互，只有正文负责打开消息菜单。
export function mobileChatBubbleActions(open: () => void) {
  return {
    tabindex: 0,
    'aria-haspopup': 'menu' as const,
    onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (
        event.target instanceof Element &&
        event.target.closest('a, button, input, textarea, [role="button"], [role="menuitem"]')
      )
        return;
      if (window.getSelection()?.isCollapsed === false) return;
      open();
    },
    onKeydown(event: KeyboardEvent) {
      if (event.target !== event.currentTarget || event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      open();
    },
  };
}
