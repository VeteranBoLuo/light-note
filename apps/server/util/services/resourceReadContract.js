import { z } from 'zod';
import { NOTE_CONTENT_MAX_LENGTH } from '../contentLimits.js';

// 模型只能提供业务参数。范围、账号和选材版本由各入口绑定。
export const resourceType = z.enum(['note', 'file', 'bookmark', 'todo']);
export const resourceTypes = z.array(resourceType).min(1).max(4).optional();
export const resourceKeyword = z.string().trim().max(200);
export const knowledgeQuery = z.string().trim().min(1).max(500);
export const noteReadFields = {
  id: z.string().min(1).max(128).describe('轻笺资料 ID，从查询结果获取。'),
  contentOffset: z
    .number()
    .int()
    .min(0)
    .max(NOTE_CONTENT_MAX_LENGTH)
    .optional()
    .describe('正文起始位置，默认从头读取。'),
};
