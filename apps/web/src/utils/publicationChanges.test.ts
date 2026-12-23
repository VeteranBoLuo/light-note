import { expect, it } from 'vitest';
import { publicationChanges, type PublicationChange } from './publicationChanges';

const material = (body: string, extra = {}) => ({ title: '标题', body, url: '', description: '', ...extra }) as any;
const read = (changes: PublicationChange[]) =>
  changes.map((change) =>
    change.type === 'fold' ? `~${change.count}` : { same: ' ', added: '+', removed: '-' }[change.type] + change.text,
  );

it('按段落列出改动，长段未改动的内容折叠并计数，改动前后各留一段', () => {
  const before = Array.from({ length: 10 }, (_, i) => '第' + i + '段');
  const after = [...before.slice(0, 5), '改过的一段', ...before.slice(6), '新加的一段'];
  expect(read(publicationChanges(material(before.join('\n\n')), material(after.join('\n\n'))))).toEqual([
    '~4',
    ' 第4段',
    '-第5段',
    '+改过的一段',
    ' 第6段',
    '~2',
    ' 第9段',
    '+新加的一段',
  ]);
});
it('标题、网址和说明的变化也会列出', () => {
  const before = material('', { url: 'https://a.example', description: '旧说明' }),
    after = material('', { title: '新标题', url: 'https://b.example', description: '旧说明' });
  expect(read(publicationChanges(before, after))).toEqual([
    '-标题',
    '+新标题',
    '-https://a.example',
    '+https://b.example',
    ' 旧说明',
  ]);
});
it('只有空行不同不算改动', () => {
  expect(read(publicationChanges(material('一\n\n二'), material('一\n二\n')))).toEqual(['~2']);
});
it('改动范围过大时整段列出新旧内容，一段都不丢', () => {
  const lines = (prefix: string) => Array.from({ length: 2100 }, (_, i) => prefix + i);
  const changes = publicationChanges(material(lines('旧').join('\n')), material(lines('新').join('\n')));
  expect(changes.filter((change) => change.type === 'removed')).toHaveLength(2100);
  expect(changes.filter((change) => change.type === 'added')).toHaveLength(2100);
});
