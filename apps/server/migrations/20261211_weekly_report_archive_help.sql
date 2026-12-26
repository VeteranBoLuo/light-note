UPDATE knowledge_base
SET content = REPLACE(content,
  '可以下载图片、通过系统支持的文件分享方式分享，或保存到云空间“周报”文件夹；环境不支持文件分享时回退下载。',
  '可下载图片或通过系统分享周报卡。在本人本周或上周的实时周报中，点「AI 写周报」生成可编辑的草稿。点「保存为笔记」时，轻笺把笔记放入笔记库的「周报」目录，将周报卡存入云空间「周报」文件夹，并在笔记末尾引用卡片。再次打开同一周可直接查看已保存的笔记。')
WHERE (id = '9b48d748-9d7b-4dc8-b5b0-e0218d4e7b39' OR title = '成长周报：查看、分享与统计口径')
  AND category = '帮助中心' AND status = 'public' AND type = 'markdown'
  AND content LIKE '%或保存到云空间“周报”文件夹%';
