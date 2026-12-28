import { shallowRef } from 'vue';

/** 设置页把选好的备份交给全站唯一的恢复窗口；读包和对比的代码到这时才加载。 */
export const restoreRequest = shallowRef<File | null>(null);
export const BACKUP_ACCEPT = '.zip,application/zip,application/x-zip-compressed';
