import { apiBasePost, type ApiResponse } from '@/http/request';

export type CloudTextEditSource = {
  content: string;
  bom: boolean;
  newline: '\n' | '\r\n' | '\r';
  version: string;
  fileName: string;
  fileType: string;
  folderId: string | null;
};

export type ReplacedCloudTextFile = {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  folderId: string | null;
  fileUrl: string;
};

export type CloudTextEditResult =
  { kind: 'overwrite'; file: ReplacedCloudTextFile } | { kind: 'copy'; fileName: string };

export class CloudTextEditError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function unwrap<T>(response: ApiResponse): T {
  if (response.status !== 200 || !response.data) {
    throw new CloudTextEditError(response.data?.code || '', response.msg || '');
  }
  return response.data;
}

export function encodeCloudTextEdit(source: CloudTextEditSource, draft: string) {
  return new Blob([source.bom ? '\uFEFF' : '', draft.replace(/\n/gu, source.newline)]);
}

export async function openCloudTextEdit(id: string, signal: AbortSignal) {
  return unwrap<CloudTextEditSource>(await apiBasePost('/api/file/text-edit/open', { id }, { signal, silent: true }));
}

export async function overwriteCloudTextFile(
  id: string,
  version: string,
  requestId: string,
  content: Blob,
  signal: AbortSignal,
) {
  return unwrap<ReplacedCloudTextFile>(
    await apiBasePost('/api/file/text-edit/overwrite', content, {
      params: { id },
      headers: {
        'Content-Type': 'application/octet-stream',
        'If-Match': `"${version}"`,
        'X-Request-Id': requestId,
      },
      signal,
      silent: true,
    }),
  );
}
