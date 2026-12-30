import { describe, expect, it } from 'vitest';
import { chatArtworkPrewarmSelections } from './chatArtworkPrewarm';

describe('chatArtworkPrewarmSelections', () => {
  it('进入聊天室前就预热首屏贴纸，其余表情作为可选低优先级', () => {
    const [firstScreen, artwork] = chatArtworkPrewarmSelections(false);
    expect(firstScreen.label).toBe('chat.first-screen');
    expect(firstScreen.urls).toHaveLength(8);
    expect(artwork).toMatchObject({ label: 'chat.artwork', optional: true });
  });

  it('聊天室核心模式只准备首屏贴纸', () => {
    const selections = chatArtworkPrewarmSelections(true);
    expect(selections.map((item) => item.label)).toEqual(['chat.first-screen', 'chat.artwork']);
    expect(selections.map((item) => item.optional)).toEqual([false, true]);
  });
});
