import '@/assets/css/resource-drag-label.less';

export function setResourceDragLabel(dataTransfer: DataTransfer | null, label: string, resource: 'note' | 'file' | 'bookmark') {
  if (!dataTransfer) return;

  const preview = document.createElement('div');
  preview.className = 'resource-drag-label';
  preview.dataset.resource = resource;
  preview.textContent = label.trim();
  document.body.appendChild(preview);
  // Keep the element attached until the browser captures the drag image.
  window.setTimeout(() => preview.remove(), 0);
  dataTransfer.setDragImage(preview, 18, 16);
}
