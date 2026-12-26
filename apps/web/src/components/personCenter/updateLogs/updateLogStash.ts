export interface UpdateLogForm {
  title: string;
  productVersion: string;
  publishDate: string;
  summary: string;
  contentMarkdown: string;
}

export interface UpdateLogStash {
  form: UpdateLogForm;
  /** 已上传但还没随正文保存的图片，放弃改动时要清理。 */
  pendingImageKeys: string[];
  /** 开始修改时已保存的内容，用来发现这篇日志后来在别处又保存过。 */
  basedOn: string;
}

// 按账号和日志分开；还没建记录的新日志共用一份。
const stashKey = (userId: string, logId: string) => `update-log-stash:${userId}:${logId || 'new'}`;
const FORM_FIELDS = ['title', 'productVersion', 'publishDate', 'summary', 'contentMarkdown'] as const;

export function readUpdateLogStash(userId: string, logId: string): UpdateLogStash | null {
  try {
    const stash = JSON.parse(localStorage.getItem(stashKey(userId, logId)) || 'null');
    if (!FORM_FIELDS.every((field) => typeof stash?.form?.[field] === 'string')) return null;
    return {
      form: stash.form,
      pendingImageKeys: Array.isArray(stash.pendingImageKeys) ? stash.pendingImageKeys.map(String) : [],
      basedOn: String(stash.basedOn || ''),
    };
  } catch {
    return null;
  }
}

/** 返回是否真的写入；空间不足或浏览器禁用存储时，页面要如实提示并在离开前拦一下。 */
export function writeUpdateLogStash(userId: string, logId: string, stash: UpdateLogStash): boolean {
  try {
    localStorage.setItem(stashKey(userId, logId), JSON.stringify(stash));
    return true;
  } catch {
    return false;
  }
}

export function removeUpdateLogStash(userId: string, logId: string): void {
  try {
    localStorage.removeItem(stashKey(userId, logId));
  } catch {
    // 存储不可用时本来就没有暂存。
  }
}
