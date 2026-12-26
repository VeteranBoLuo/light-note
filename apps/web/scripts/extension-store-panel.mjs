export function renderStorePanel(template, capturePrefix, view) {
  const captions =
    capturePrefix === 'zh'
      ? {
          home: ['轻笺 · 随手收', '看到好内容，一键加入待整理', '稍后再回到轻笺分类、补标签'],
          batch: ['一次收好多个网页', '勾选当前窗口的多个标签页', '一次保存标题和网址，随时继续'],
          todo: ['让待办带上原文', '给待办设个日期，关联当前网页', '下次处理时，直接打开原文'],
          note: ['摘下原文，写下想法', '把摘录和来源一起写进笔记', '用 Markdown 或富文本补上想法'],
          file: ['把资料放进云空间', '拖入文件，或直接粘贴截图', '选好文件夹，再上传到云空间'],
        }
      : {
          home: ['Quick Capture', 'Save a page to your Inbox in one click.', 'Organize it later in Light Note.'],
          batch: ['Save tabs together', 'Select several tabs in this window.', 'Save them together or resume later.'],
          todo: ['Link a page to a task', 'Set a due date and attach the page.', 'Return to it when you’re ready.'],
          note: [
            'Take reading notes',
            'Keep a quote and its source together.',
            'Add thoughts in Markdown or rich text.',
          ],
          file: ['Upload to the cloud', 'Drop files or paste a screenshot.', 'Choose a cloud folder and upload.'],
        };
  const [title, first, second] = captions[view];
  return template.replace('{{title}}', title).replace('{{first}}', first).replace('{{second}}', second);
}
