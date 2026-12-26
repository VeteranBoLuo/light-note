// 社区浏览器脚本共用的编辑页操作。电脑在工具栏切换编辑方式，手机收在「更多格式」里。
export async function openEditor(page) {
  await page.locator('.feed-hero .feed-say').click();
  await page.locator('.community-writing').waitFor();
}

export async function setEditorMode(page, name) {
  const tabs = page.locator('.writing-modes');
  if (await tabs.isVisible()) return tabs.getByRole('tab', { name, exact: true }).click();
  await page.locator('.writing-toolbar .b_btn').last().click();
  await page.getByText(`编辑方式：${name}`, { exact: true }).click();
  await page.locator('.writing-body').waitFor();
}

export async function submitEditor(page) {
  await page.locator('.editor-submit:not([disabled])').click();
  await page.locator('.community-writing').waitFor({ state: 'hidden' });
}

export async function leaveEditor(page) {
  await page.locator('.editor-back').click();
  await page.locator('.bAlert').getByRole('button', { name: '退出发布', exact: true }).click();
  await page.locator('.community-writing').waitFor({ state: 'hidden' });
}
