/** Activate a directory row using its state before navigation changes the selection. */
export function activateDirectoryRow(
  expandable: boolean,
  expanded: boolean,
  current: boolean,
  toggle: () => void,
  open: () => void,
) {
  if (expandable && (!expanded || current)) toggle();
  if (!expandable || !current) open();
}
