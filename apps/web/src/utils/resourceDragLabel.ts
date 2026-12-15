import '@/assets/css/resource-drag-label.less';

export function setResourceDragLabel(
  dataTransfer: DataTransfer | null,
  label: string,
  resource: 'note' | 'file' | 'bookmark' | 'todo',
  hint?: string,
) {
  if (!dataTransfer) return;

  const preview = document.createElement('div');
  preview.className = 'resource-drag-label';
  preview.dataset.resource = resource;
  if (hint) {
    const title = document.createElement('div');
    title.className = 'resource-drag-label__title';
    title.textContent = label.trim();
    const subtitle = document.createElement('div');
    subtitle.className = 'resource-drag-label__hint';
    subtitle.textContent = hint;
    preview.append(title, subtitle);
  } else {
    preview.textContent = label.trim();
  }
  document.body.appendChild(preview);
  // Keep the element attached until the browser captures the drag image.
  window.setTimeout(() => preview.remove(), 0);
  dataTransfer.setDragImage(preview, 18, 16);
}
