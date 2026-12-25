import { TREE_ROOT_ID, treePickerTrail, type TreePickerNode } from '@/components/treePicker/treePicker';
import icon from '@/config/icon';
import type { CloudFolderNode } from '@/types/cloudFolder';
import { flattenCloudFolderTree } from '@/utils/cloudFolderTree';

/** 云空间文件夹转成树形选择器节点；blockedNote 返回不可选原因，空字符串表示可选。 */
export function cloudFolderPickerNodes(
  folders: CloudFolderNode[],
  rootLabel: string,
  blockedNote: (id: string | null) => string,
): TreePickerNode[] {
  const node = (id: string | null, depth: number, label: string): TreePickerNode => {
    const note = blockedNote(id);
    return { id: id ?? TREE_ROOT_ID, depth, label, icon: icon.common.folder, note, disabled: Boolean(note) };
  };
  return [
    node(null, 1, rootLabel),
    ...flattenCloudFolderTree(folders).map((folder) => node(folder.id, folder.depth, folder.name)),
  ];
}

export function cloudFolderPath(nodes: TreePickerNode[], id: string | undefined, rootLabel: string) {
  if (!id) return '';
  return id === TREE_ROOT_ID
    ? rootLabel
    : treePickerTrail(nodes, id)
        .map((node) => node.label)
        .join(' / ');
}
