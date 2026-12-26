import type { EditResult } from './markdownEditing';

/**
 * 把一次区间替换写进原生多行输入框。
 * 优先走浏览器的 insertText：它会进入输入框自己的撤销记录，直接改 value 会让 Ctrl/⌘+Z 失效。
 */
export function applyTextareaEdit(textarea: HTMLTextAreaElement, edit: EditResult): void {
  textarea.focus();
  textarea.setSelectionRange(edit.rangeStart, edit.rangeEnd);
  const inserted =
    typeof document.execCommand === 'function' &&
    document.execCommand(edit.text ? 'insertText' : 'delete', false, edit.text);
  if (!inserted) {
    textarea.setRangeText(edit.text, edit.rangeStart, edit.rangeEnd, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }
  textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
}
