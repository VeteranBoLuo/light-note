import { beforeEach, describe, expect, it, vi } from 'vitest';
const {query} = vi.hoisted(()=>({query:vi.fn()}));
vi.mock('../db/index.js',()=>({default:{query}}));
vi.mock('../util/common.js',()=>({resultData:(data=null,status=200,msg='')=>({data,status,msg}),snakeCaseKeys:value=>value||{}}));
vi.mock('../util/knowledgeService.js',()=>({invalidateKnowledgeCache:vi.fn(),helpVersion:'version'}));
const {listKnowledgeBase,knowledgeEffects,probeKnowledge,updateKnowledgeBase,getKnowledgeBaseItem,deleteKnowledgeBase,batchUpdateKnowledgeCategory,batchUpdateKnowledgeStatus,batchDeleteKnowledgeBase,searchKnowledgeBase} = await import('./knowledgeBaseHandle.js');
const req=()=>({user:{id:'root',role:'root'},body:{pageSize:5,currentPage:2,filters:{category:'fixture',status:'public'}}});
const res=()=>({send:vi.fn()});
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
describe('知识库列表权限与并发读取',()=>{
 beforeEach(()=>{query.mockReset();});
 it('先核验数据库权限，再同时读取；完整结果就绪才返回',async()=>{
  const auth=deferred(),list=deferred(),count=deferred();query.mockReturnValueOnce(auth.promise).mockReturnValueOnce(list.promise).mockReturnValueOnce(count.promise);
  const response=res();const done=listKnowledgeBase(req(),response);
  expect(query).toHaveBeenCalledTimes(1);auth.resolve([[{role:'root'}]]);
  await vi.waitFor(()=>expect(query).toHaveBeenCalledTimes(3));
  expect(query.mock.calls[1][1]).toEqual(['fixture','public',5,5]);expect(query.mock.calls[2][1]).toEqual(['fixture','public']);
  count.resolve([[{total:9}]]);await Promise.resolve();expect(response.send).not.toHaveBeenCalled();
  list.resolve([[{id:'item'}]]);await done;expect(response.send).toHaveBeenCalledWith({status:200,msg:'',data:{items:[{id:'item'}],total:9}});
 });
 it('数据库权限被收回时不查询知识库',async()=>{
  query.mockResolvedValueOnce([[{role:'user'}]]);const response=res();await listKnowledgeBase(req(),response);
  expect(query).toHaveBeenCalledTimes(1);expect(response.send.mock.calls[0][0].status).toBe(403);
 });
 it('多个读取失败保留列表错误优先级',async()=>{
  query.mockResolvedValueOnce([[{role:'root'}]]).mockRejectedValueOnce(new Error('list failed')).mockRejectedValueOnce(new Error('count failed'));
  const response=res();await listKnowledgeBase(req(),response);expect(response.send).toHaveBeenCalledWith({status:500,data:null,msg:'服务器内部错误: list failed'});
 });
 it('空列表和零总量保持响应形状',async()=>{
  query.mockResolvedValueOnce([[{role:'root'}]]).mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{total:0}]]);
  const response=res();await listKnowledgeBase(req(),response);expect(response.send.mock.calls[0][0].data).toEqual({items:[],total:0});
 });
});

it.each([knowledgeEffects, probeKnowledge])('拒绝代管、降权、注销或无效统计条件', async (read) => {
  for (const user of [null, { role: 'user' }, { role: 'root', del_flag: '1' }, { role: 'root' }]) {
    const response = { ...res(), set: vi.fn() };
    query.mockReset();
    if (user) query.mockResolvedValueOnce([[user]]);
    await read(
      { ...req(), adminContext: user ? undefined : { mode: 'preview' }, body: { question: '禁止自由输入' } },
      response,
    );
    expect(response.set).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(query).toHaveBeenCalledTimes(user ? 1 : 0);
    expect(response.send.mock.calls[0][0].status).toBe(user?.role === 'root' && !user.del_flag ? 400 : 403);
  }
});

describe('知识发布边界', () => {
  const article = { id: 'item', title: '旧文', content: '正文', category: 'FAQ', status: 'public', type: 'html' };
  const request = (data) => ({ ...req(), body: { reason: '调整公开文章分类', confirmed: true, ...data } });
  beforeEach(() => {
    query.mockReset().mockResolvedValueOnce([[{ role: 'root' }]]);
  });
  it.each([deleteKnowledgeBase, batchUpdateKnowledgeStatus, batchUpdateKnowledgeCategory, batchDeleteKnowledgeBase])(
    '写入前重新核验 Root',
    async (write) => {
      query.mockReset().mockResolvedValueOnce([[{ role: 'user' }]]);
      const response = res();
      await write(request({ id: 'item', ids: ['item'] }), response);
      expect(response.send.mock.calls[0][0].status).toBe(403);
      expect(query).toHaveBeenCalledTimes(1);
    },
  );
  it.each([updateKnowledgeBase, batchUpdateKnowledgeCategory])(
    '公开 FAQ 移入帮助中心必须明确确认发布',
    async (write) => {
      query.mockResolvedValueOnce([[article]]);
      const response = res();
      await write(request({ id: 'item', ids: ['item'], category: ' 帮助中心 ' }), response);
      expect(response.send.mock.calls[0][0]).toMatchObject({
        status: 400,
        data: { code: 'ADMIN_ACTION_CONFIRM_TEXT_MISMATCH' },
      });
    },
  );
  it('另一端刚修改分类，旧编辑页不能覆盖其变更', async () => {
    const first = res();
    query.mockResolvedValueOnce([[article]]);
    await getKnowledgeBaseItem(request({ id: 'item' }), first);
    const { snapshot } = first.send.mock.calls[0][0].data;
    expect(snapshot).toMatch(/^[0-9a-f]{64}$/);
    query.mockResolvedValueOnce([[{ role: 'root' }]]).mockResolvedValueOnce([[{ ...article, category: '帮助中心' }]]);
    const second = res();
    await updateKnowledgeBase(request({ id: 'item', title: '修订', snapshot }), second);
    expect(second.send.mock.calls[0][0]).toMatchObject({ status: 409, data: { code: 'KNOWLEDGE_CHANGED' } });
  });
  it('组合检索将分类、状态绑定到筛选条件，标题匹配用于排序', async () => {
    query.mockResolvedValueOnce([[]]);
    await searchKnowledgeBase(request({ keyword: '查找', category: '帮助中心', status: 'public' }), res());
    expect(query.mock.calls[1][1]).toEqual(['%查找%', '%查找%', '帮助中心', 'public', '%查找%']);
  });
});
