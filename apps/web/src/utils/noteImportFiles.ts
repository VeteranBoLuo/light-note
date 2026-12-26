import {
  NOTE_IMPORT_EXTENSIONS,
  NOTE_IMPORT_LIMITS,
  NOTE_IMPORT_SELECTION_NAME,
} from '@lightnote/shared/note-transfer';

/** 选中的一个文件；从文件夹里来的带上相对路径，用来还原层级。 */
export interface PickedImportFile {
  file: File;
  path: string;
}
export type NoteImportSelectionCode = 'unsupported' | 'empty' | 'documents' | 'bytes' | 'entries';
export class NoteImportSelectionError extends Error {
  constructor(
    readonly code: NoteImportSelectionCode,
    readonly params: { name?: string; extension?: string; count?: number; size?: number } = {},
  ) {
    super(code);
  }
}
export interface NoteImportPlan {
  /** 原样上传的文件；另外要打包的放在 archive。 */
  files: File[];
  archive: { name: string; entries: PickedImportFile[]; placeholders: string[] } | null;
  /** 给用户看的名字：文件夹名、压缩包名，或第一个文件名。 */
  name: string;
  count: number;
}

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic|tiff?)$/i;
const DOCUMENTS = new Set(NOTE_IMPORT_EXTENSIONS.filter((extension) => extension !== '.zip'));
/** 浏览器一次提交很多零散文件不稳定，超过这个数量就先打成一个包。 */
const DIRECT_FILES = 40;
/** 不能导入的文件只留名字，让核对页能列出来，不上传内容。 */
const PLACEHOLDERS = 200;

const extensionOf = (name: string) => name.match(/\.[^./]+$/)?.[0].toLowerCase() || '';
const isSystemPath = (path: string) =>
  path.split('/').some((part) => part.startsWith('.') || part === '__MACOSX') ||
  /(^|\/)(thumbs\.db|desktop\.ini|icon\r)$/i.test(path);

export function pickedFromInput(files: readonly File[]): PickedImportFile[] {
  return files.map((file) => ({ file, path: file.webkitRelativePath || file.name }));
}

/** 拖入的文件夹要逐层读取。目录句柄只在事件当时有效，所以先同步取出再异步展开。 */
export function pickedFromDrop(transfer: DataTransfer | null): Promise<PickedImportFile[]> {
  const entries = Array.from(transfer?.items || [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry?.() ?? null);
  const files = Array.from(transfer?.files || []);
  if (!entries.some((entry) => entry?.isDirectory)) return Promise.resolve(pickedFromInput(files));
  const picked: PickedImportFile[] = [];
  const readFile = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject));
  const readFolder = async (reader: FileSystemDirectoryReader) => {
    const children: FileSystemEntry[] = [];
    // 每次最多返回一部分，读到空为止。
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length) return children;
      children.push(...batch);
    }
  };
  const walk = async (entry: FileSystemEntry | null): Promise<void> => {
    if (!entry) return;
    const path = entry.fullPath.replace(/^\/+/, '');
    if (entry.isFile) picked.push({ file: await readFile(entry as FileSystemFileEntry), path });
    else if (path.endsWith('/.obsidian') || path === '.obsidian')
      picked.push({ file: new File([], 'app.json'), path: `${path}/app.json` });
    else if (!isSystemPath(path))
      for (const child of await readFolder((entry as FileSystemDirectoryEntry).createReader())) await walk(child);
  };
  return (async () => {
    for (const entry of entries) await walk(entry);
    return picked;
  })();
}

/** 建任务之前先看清选了什么：格式不对、太多、太大都在本地直接说明，不占用导入名额。 */
export function planNoteImport(picked: readonly PickedImportFile[]): NoteImportPlan {
  const documents: PickedImportFile[] = [];
  const archives: PickedImportFile[] = [];
  const images: PickedImportFile[] = [];
  const others: PickedImportFile[] = [];
  const markers = new Set<string>();
  const seen = new Set<string>();
  for (const item of picked) {
    const vault = item.path.match(/^(?:.*\/)?\.obsidian(?=\/)/);
    if (vault) markers.add(`${vault[0]}/app.json`);
    if (isSystemPath(item.path) || seen.has(item.path)) continue;
    seen.add(item.path);
    const extension = extensionOf(item.path);
    if (DOCUMENTS.has(extension)) documents.push(item);
    // 文件夹深处的压缩包多半是附件，不展开。
    else if (extension === '.zip' && !item.path.includes('/')) archives.push(item);
    else if (IMAGE.test(item.path)) images.push(item);
    else others.push(item);
  }
  if (!documents.length && !archives.length) {
    const first = others[0] || images[0];
    if (!first) throw new NoteImportSelectionError('empty');
    if (picked.length > 1 && first.path.includes('/')) throw new NoteImportSelectionError('empty');
    throw new NoteImportSelectionError('unsupported', {
      name: first.file.name,
      extension: images[0] === first ? 'image' : extensionOf(first.path).slice(1),
    });
  }
  if (documents.length > NOTE_IMPORT_LIMITS.documents)
    throw new NoteImportSelectionError('documents', { count: documents.length });
  const kept = [...documents, ...archives, ...images];
  const size = kept.reduce((sum, item) => sum + item.file.size, 0);
  if (size > NOTE_IMPORT_LIMITS.uploadBytes) throw new NoteImportSelectionError('bytes', { size });
  if (!size) throw new NoteImportSelectionError('empty');
  const roots = new Set(kept.map((item) => item.path.split('/')[0]));
  const folder = roots.size === 1 && kept.every((item) => item.path.includes('/')) ? [...roots][0] : '';
  const name = folder || (archives[0] || documents[0]).file.name;
  const nested = kept.some((item) => item.path.includes('/'));
  // 有不能导入的文件也打包：只有包里能带上它们的名字，核对页才列得出来。
  if (!nested && !images.length && !others.length && kept.length <= DIRECT_FILES)
    return { files: kept.map((item) => item.file), archive: null, name, count: kept.length };
  const placeholders = [...markers, ...others.slice(0, PLACEHOLDERS).map((item) => item.path)];
  if (kept.length + placeholders.length > NOTE_IMPORT_LIMITS.entries)
    throw new NoteImportSelectionError('entries', { count: kept.length });
  return {
    // 压缩包自己单独上传，再套一层就读不到它里面的压缩包，也认不出来源。
    files: archives.map((item) => item.file),
    archive: {
      name: `${folder || NOTE_IMPORT_SELECTION_NAME}.zip`,
      entries: [...documents, ...images],
      placeholders,
    },
    name,
    count: kept.length,
  };
}

/** 文件夹按原来的层级打成一个包；内容本身多半已压缩，这里只打包不再压缩，速度快得多。 */
export async function packNoteImport(
  plan: NoteImportPlan,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<File[]> {
  if (!plan.archive) return plan.files;
  const { default: JSZip } = await import('jszip');
  const archive = new JSZip();
  for (const path of plan.archive.placeholders) archive.file(path, '', { createFolders: false });
  for (const { path, file } of plan.archive.entries) archive.file(path, file, { createFolders: false });
  const blob = await archive.generateAsync({ type: 'blob', compression: 'STORE' }, ({ percent }) => {
    onProgress(Math.round(percent));
  });
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const size = plan.files.reduce((sum, file) => sum + file.size, blob.size);
  if (size > NOTE_IMPORT_LIMITS.uploadBytes) throw new NoteImportSelectionError('bytes', { size });
  return [...plan.files, new File([blob], plan.archive.name, { type: 'application/zip' })];
}
