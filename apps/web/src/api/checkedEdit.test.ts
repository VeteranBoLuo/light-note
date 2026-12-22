import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { AxiosError, type AxiosResponse } from 'axios';
import request, { postCheckedEdit } from '@/http/request';
import { organizeTodos, updateTodo, updateTodoPlanV2 } from './todoApi';

const original = request.defaults.adapter;
beforeEach(() => setActivePinia(createPinia()));
afterEach(() => { request.defaults.adapter = original; });

it('回退服务未提供编辑路由时要求刷新，不能重投普通写接口', async () => {
  const calls: string[] = [];
  request.defaults.adapter = async (config) => {
    calls.push(config.url!);
    throw new AxiosError('Not found', 'ERR_BAD_REQUEST', config, null, { status: 404 } as AxiosResponse);
  };
  const options = { silent: true };
  const responses = [
    await postCheckedEdit('/api/bookmark/edit', { id: 'b', editBase: {} }, options),
    await updateTodoPlanV2('t', 'current', {
      title: '修改', editVersion: 'v1', timing: { timezone: 'Asia/Shanghai' }, plan: { type: 'once' },
      reminder: { mode: 'none', channels: [] }, previewHash: 'preview', idempotencyKey: 'original',
    }, options),
    await updateTodo('t', { checklist: [], editVersion: 'v1' }, options),
    await organizeTodos({ ids: ['t'], listId: null, editVersion: undefined }, options),
  ];
  for (const response of responses) {
    expect(response).toMatchObject({ status: 409, data: { errorCode: 'CLIENT_REFRESH_REQUIRED' } });
  }
  expect(calls).toEqual(['/api/bookmark/edit', '/api/todo/v2/edit', '/api/todo/checklist', '/api/todo/organization/edit']);
});

it('已有业务错误原样展示，单独关联和批量整理沿用原接口', async () => {
  const calls: string[] = [];
  const missing = { status: 404, data: { errorCode: 'TODO_NOT_FOUND' }, msg: '待办已删除' };
  request.defaults.adapter = vi.fn(async (config) => {
    calls.push(config.url);
    return { config, data: missing, status: 200, statusText: 'OK', headers: {} };
  });
  expect(await updateTodo('t', { checklist: [], editVersion: 'v1' }, { silent: true })).toEqual(missing);
  await organizeTodos({ ids: ['t'], scope: 'current', listId: null }, { silent: true });
  await organizeTodos({ ids: ['a', 'b'], tagIds: [], tagMode: 'remove' }, { silent: true });
  expect(calls).toEqual(['/api/todo/checklist', '/api/todo/organization', '/api/todo/organization']);
});
