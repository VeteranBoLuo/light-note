import type { AppLocale } from '@/i18n';
import type { AgentTool } from '@/api/agentIntegrationApi';

type ToolScenario = Pick<AgentTool, 'title' | 'description' | 'examplePrompt'> & { hint?: string };

const agentToolScenariosZh = {
  whoami: {
    title: '核对接入账号',
    description: '查看智能体当前连接的轻笺账号和授权有效期。',
    examplePrompt: '我现在连的是哪个轻笺账号？授权什么时候到期？',
  },
  query_todos: {
    title: '查看待办',
    description: '按日期、标签或清单找待办，也可以查看一条待办的详情。',
    examplePrompt: '今天到期的待办里，还有哪几件没完成？',
  },
  create_todo: {
    title: '新建待办',
    description: '记下一件要做的事，可以分别设置截止时间和提醒时间。',
    examplePrompt: '新建待办“整理会议纪要”，明天下午两点提醒我，五点前完成。',
  },
  update_todo: {
    title: '编辑待办',
    description: '修改待办的优先级、说明、标签或子任务。',
    examplePrompt: '列出我还没完成的待办，让我选一条调高优先级。',
  },
  set_todo_status: {
    title: '完成或重新打开待办',
    description: '勾选已完成的待办，也可以把它重新标为未完成。',
    examplePrompt: '我想勾掉一件已经做完的事。列出我今天到期的未完成待办，让我选。',
  },
  get_note: {
    title: '阅读笔记',
    description: '读取笔记正文，可以请智能体摘出重点或找出某段内容。',
    examplePrompt: '帮我读一下最近更新的一篇文字笔记，用三句话概括内容。如果还没有文字笔记就告诉我。',
  },
  create_note: {
    title: '新建笔记',
    description: '新建一篇笔记，或用模板在现有笔记下创建子页。',
    examplePrompt: '在我的笔记库顶层新建一篇《随手记》，第一行写上今天的日期。',
  },
  update_note: {
    title: '编辑笔记',
    description: '修改标题、替换正文，或在 Markdown 笔记末尾追加一段。',
    examplePrompt: '列出我最近的几篇 Markdown 笔记，让我选一篇，再问我要追加什么内容。',
  },
  get_cloud_file: {
    title: '查看云文件详情',
    description: '查看文件的大小、格式和所在目录，智能体也可以通过当前授权下载文件。',
    examplePrompt: '我最近上传的文件叫什么、多大、放在哪？如果云空间是空的就告诉我。',
  },
  upload_cloud_file: {
    title: '上传云文件',
    description: '把对话里的文件存进轻笺云空间，也可以取消尚未完成的上传。',
    examplePrompt: '我想把一个文件传到轻笺云空间。请用我随消息附上的文件。如果没有附件，先提醒我添加。',
  },
  organize_cloud_item: {
    title: '整理云文件和文件夹',
    description: '移动或重命名文件和文件夹，也可以一次把多个文件分到不同目录。',
    examplePrompt: '帮我整理未分类的云文件。先列出几份文件和可选文件夹，我选好再移动。',
  },
  list_cloud_folders: {
    title: '查看云空间目录',
    description: '查看某个文件夹的下级目录，也可以一次列出整个目录树。',
    examplePrompt: '把轻笺云空间的完整文件夹目录按层级列给我。',
  },
  create_cloud_folder: {
    title: '新建云文件夹',
    description: '在云空间的顶层或现有文件夹下创建文件夹。',
    examplePrompt: '在轻笺云空间顶层新建一个文件夹，叫“待整理”。同名文件夹已存在的话告诉我就好。',
  },
  get_bookmark: {
    title: '查看书签或核对网址',
    description: '按完整网址检查是否收藏过，也可以查看一条书签的详情。',
    examplePrompt: '从我最近收藏的书签里挑一条，给我看它保存的网址和描述。',
  },
  create_bookmark: {
    title: '收藏网页',
    description: '把网页地址存为书签，可指定名称并加上已有标签。',
    examplePrompt: '把 https://developer.mozilla.org/zh-CN/ 收藏到轻笺，命名为“MDN 开发文档”。',
  },
  update_bookmark: {
    title: '编辑书签',
    description: '修改书签的名称、网址、描述或标签，也可以批量补描述。',
    examplePrompt: '看看我有没有缺少描述的书签，挑几条拟好描述给我看，等我确认再补上。',
  },
  trash_resource: {
    title: '移入回收站',
    description: '将一条书签、笔记、云文件或待办移入回收站。',
    examplePrompt: '我想清理云文件。先列出最大的五个文件和大小，让我决定哪些移到回收站。',
    hint: '含子页面的笔记需要在轻笺网页确认。',
  },
  search_trash: {
    title: '查找已回收的资料',
    description: '按名称或资料类型在回收站里查找，查看回收时间。',
    examplePrompt: '我最近把哪些资料移到了回收站？列出名称和回收时间。',
  },
  restore_trash_item: {
    title: '从回收站恢复',
    description: '找回已回收的资料。恢复有子页的笔记时，同批回收的子页也会回来。',
    examplePrompt: '看看回收站里有没有能恢复的笔记，有的话列出标题，让我选一篇恢复。',
  },
  query_cloud_files: {
    title: '查找云文件',
    description: '按文件名、类型或目录找文件，也可以按大小排序。',
    examplePrompt: '列出我云空间里最大的十个文件，带上大小和文件类型。',
  },
  read_cloud_file_content: {
    title: '阅读云文件正文',
    description: '读取文本文件，或从已解析的文档中找出段落和位置。',
    examplePrompt: '我想读一份云空间里的文本文件。先列出几份让我选，再展示所选文件的开头。',
  },
  overwrite_cloud_text: {
    title: '替换文本文件内容',
    description: '用给出的全文更新云空间里的文本文件。',
    examplePrompt: '我想替换一份云空间文本文件的全文。先列出可编辑的文件，等我选好文件并给出新内容再保存。',
  },
  search_resources: {
    title: '搜索或统计个人资料',
    description: '按关键词、标签和时间筛选笔记、书签、待办或文件，也可以只问数量。',
    examplePrompt: '我最近 7 天有哪些笔记、书签和文件？按类型列出来。',
  },
  search_knowledge: {
    title: '在正文中找原文',
    description: '按内容找出哪份资料提到了某件事，并给出原句和出处。',
    examplePrompt: '我想从自己的资料里找一段原文。先问我想查什么，再把匹配的原句和出处给我。',
    hint: '搜索范围是自己已建立索引的资料。',
  },
  list_resource_backlinks: {
    title: '查看谁引用了资料',
    description: '查找引用某份资料的笔记和待办。',
    examplePrompt: '列出我最近的几篇笔记让我选，再帮我看看哪些笔记或待办引用了它。',
  },
  list_todo_lists: {
    title: '查看待办清单',
    description: '列出待办清单，查看每个清单的待办和完成数量。',
    examplePrompt: '我有哪些待办清单？每个清单完成了多少项？',
  },
  save_todo_list: {
    title: '新建或修改待办清单',
    description: '创建清单，也可以给已有清单改名或换颜色。',
    examplePrompt: '在轻笺新建一个“本周工作”待办清单。',
  },
  set_todo_series_pause: {
    title: '暂停或恢复重复计划',
    description: '暂停整个重复计划，后续待办和提醒一同暂停，之后可以恢复。',
    examplePrompt: '我想暂停一个重复计划。先列出还在运行的计划，等我选定后，再暂停整个系列及其提醒。',
  },
  skip_todo_instance: {
    title: '跳过一次重复待办',
    description: '跳过指定的那一次待办及其提醒，后续安排照常。',
    examplePrompt: '列出我接下来要做的重复待办和日期，让我选一次跳过，后续安排照常。',
  },
  query_note_tree: {
    title: '浏览笔记目录',
    description: '查看一篇笔记的直属子页面，或查它在笔记库中的位置。',
    examplePrompt: '我的笔记库顶层有哪些页面？列出标题。如果还没有，就告诉我笔记库是空的。',
  },
  move_note: {
    title: '移动笔记',
    description: '将笔记移到新的位置，它下面的子页面也会一起移动。',
    examplePrompt: '先给我看笔记库的顶层页面。我选好要移动的笔记和目标位置后，再连同子页一起移动。',
  },
  query_note_versions: {
    title: '查看笔记历史版本',
    description: '查看笔记以前保存的版本，读取某一版的正文。',
    examplePrompt: '让我从最近的文字笔记里选一篇，看看它保存过哪些版本。还没保存过版本的话告诉我就好。',
  },
  query_note_templates: {
    title: '查看笔记模板',
    description: '浏览个人和内置模板，或先看看模板里的内容。',
    examplePrompt: '轻笺有哪些内置笔记模板？列出几个，顺便说说各适合用来记什么。',
  },
  query_tags: {
    title: '查看标签和关联资料',
    description: '浏览标签，查看标签关联的书签、文件和笔记。',
    examplePrompt: '我有哪些标签？让我选一个，再列出它关联的笔记和书签。',
  },
  create_tag: {
    title: '创建标签',
    description: '创建一个可用于整理资料的标签。',
    examplePrompt: '在轻笺里建一个“读书”标签。',
  },
  delete_tag: {
    title: '删除标签',
    description: '删除标签会解除它与资料、待办和收集表单的关联。资料会保留，标签删除后无法恢复。',
    examplePrompt: '我想清理标签。先列出已有标签，让我选一个。说明删除的影响，等我确认后再删。',
  },
  change_resource_tags: {
    title: '给资料添加或移除标签',
    description: '一次给多条笔记、书签或文件添加或移除同一标签。',
    examplePrompt: '有哪些笔记还没加标签？列出几篇和我已有的标签，我选好笔记和标签后再添加。',
  },
  list_frequent_bookmarks: {
    title: '查看常用书签',
    description: '查看近期常打开的书签和记录到的打开次数。',
    examplePrompt: '我在轻笺最常打开哪些书签？',
  },
  query_duplicate_bookmarks: {
    title: '检查重复书签',
    description: '找出网址相同的书签，查看每组有哪些条目、建议保留哪一条。',
    examplePrompt: '帮我找出网址重复的书签，先列出每组建议保留的那一条。',
  },
  query_bookmark_archive: {
    title: '阅读网页存档',
    description: '查看书签的存档进度，或读取已存档的网页正文。',
    examplePrompt: '让我从最近的书签里选一条，看看它有没有网页存档。有就读一段，没有就告诉我当前状态。',
  },
  get_resource_stats: {
    title: '统计资源数量',
    description: '查看笔记、书签、文件、标签和待办总数，也能按文件类型计数、查询空间用量。',
    examplePrompt: '我有多少个文件，其中视频有多少？',
    hint: '资源总数统计正常区，回收站占用可单独查询。',
  },
  list_inbox_resources: {
    title: '查看待整理资料',
    description: '查看收件箱里的待整理资料，可以按类型或关键词筛选。',
    examplePrompt: '我的轻笺收件箱还有哪些文件没整理？',
  },
  change_inbox_resources: {
    title: '管理待整理资料',
    description: '把资料加入待整理清单，或将已经处理的条目标为整理完成。',
    examplePrompt: '帮我列出几份最近的云文件，让我选哪些加入待整理清单。',
  },
  get_daily_workspace: {
    title: '查看今日简报与回顾',
    description: '读取今天已经生成的简报和回顾内容。',
    examplePrompt: '看看我今天的简报和回顾。',
  },
  get_growth_overview: {
    title: '查看等级和积分',
    description: '查看等级、经验、积分余额，以及升级还差多少经验。',
    examplePrompt: '我现在有多少积分，离下一级还差多少经验？',
  },
  get_ai_usage: {
    title: '查看 AI 用量',
    description: '查看最近 7、30 或 90 天的 AI 调用和 Token 用量。',
    examplePrompt: '轻笺最近 7 天用了多少 AI Token？',
  },
  list_points_entries: {
    title: '查看积分明细',
    description: '逐笔查看积分奖励和消费记录。',
    examplePrompt: '我最近的积分都花在哪了？',
  },
  list_workshop_tools: {
    title: '浏览知识工坊工具',
    description: '查看工坊提供的处理方式，以及各项如何计费。',
    examplePrompt: '轻笺知识工坊有哪些文字识别方式？各自怎么计费？',
  },
  query_workshop_tasks: {
    title: '查看工坊任务进度',
    description: '查看排队中、进行中和已有结果的任务，以及任务产生的成果。',
    examplePrompt: '看看我最近的文字识别任务，有哪些已经完成？',
  },
  read_workshop_artifact: {
    title: '阅读工坊成果',
    description: '读取工坊任务已经生成的文字内容。',
    examplePrompt: '看看我的工坊任务里有哪些已经生成了文字成果，列出来让我选一份读。',
  },
  preview_bookmark_import: {
    title: '预览书签导入',
    description: '先检查书签文件里的条目、可用网址和描述，再决定如何导入。',
    examplePrompt: '我想预览书签导入。请检查我附上的浏览器书签文件，告诉我有多少条可导入。没收到文件就提醒我上传。',
  },
  import_bookmarks: {
    title: '批量导入书签',
    description: '从书签文件或书签列表导入，导入前可以选择是否覆盖已有描述。',
    examplePrompt: '我想把浏览器书签导入轻笺。先让我提供书签文件，预览后等我确认再导入，保留已有描述。',
  },
  export_bookmarks: {
    title: '导出书签',
    description: '将书签导出为浏览器可导入的 HTML，也可选择 Excel 或 JSON。',
    examplePrompt: '把我在轻笺的书签导出为可以导入浏览器的 HTML 文件。',
  },
  export_note: {
    title: '导出笔记',
    description: '按原格式导出一篇笔记，可以连同子页面一起导出。',
    examplePrompt: '列出我笔记库的顶层页面，让我选一篇，连同它的子页按各自的原格式导出。',
  },
  prepare_note_import: {
    title: '准备导入笔记',
    description: '把文档上传到轻笺的笔记导入任务，供后续解析和预览。',
    examplePrompt: '我想把文档导入笔记库。先让我附上文件，再生成导入预览。',
  },
  parse_note_import: {
    title: '解析待导入的文档',
    description: '解析已上传的文档，生成可供挑选的笔记条目。',
    examplePrompt: '我想看看一份文档能解析出哪些笔记。如果还没上传，请先让我附上文档。解析后列出标题。',
  },
  get_note_import: {
    title: '查看笔记导入进度',
    description: '查看文档解析进度、导入警告、待导入条目和已生成的笔记。',
    examplePrompt: '帮我查一下笔记导入的进度和警告。如果这段对话里没有任务信息，请先问我要哪一次的导入记录。',
    hint: '在原对话里接着问，智能体可以沿用导入任务信息。',
  },
  confirm_note_import: {
    title: '导入选中的笔记',
    description: '将预览中选定的条目写入指定的笔记目录。',
    examplePrompt: '我想从文档里挑几篇笔记导入。如果还没有预览，请先让我提供文档。有了预览，让我选条目和保存位置再导入。',
  },
  set_todo_reminder: {
    title: '调整待办提醒',
    description: '设置或取消单次待办提醒，推迟一次提醒，或让整个重复系列安静一周。',
    examplePrompt: '我想把一次提醒推迟到明天下午两点。先列出有提醒的待办让我选，只改我选中的这一次。',
  },
  preview_todo_plan: {
    title: '预览待办计划',
    description: '先看单次或重复待办会排在哪些日期、什么时候提醒，再决定是否保存。',
    examplePrompt: '我想新建每周复盘待办，每周三下午两点提醒。先给我看接下来的安排。',
  },
  save_todo_plan: {
    title: '保存待办计划',
    description: '按已预览的安排新建或调整重复计划，可指定只改本次、今后或整个系列。',
    examplePrompt: '我想新建一个每周五下午四点提醒我做周总结的计划。先预览接下来的日期，我确认后再保存。',
  },
  snapshot_note_version: {
    title: '保存笔记历史版本',
    description: '编辑前为文字笔记留一份快照，方便之后查看或恢复。',
    examplePrompt: '列出我最近编辑的几篇文字笔记，让我选一篇保存当前版本。',
  },
  restore_note_version: {
    title: '恢复笔记历史版本',
    description: '将笔记恢复为选定的历史版本，恢复前会备份当前内容。',
    examplePrompt: '我想恢复笔记旧版。先让我从已有笔记中选一篇，查看可用版本和正文，等我选好版本并确认再恢复。',
  },
  archive_bookmark: {
    title: '保存网页存档',
    description: '为已收藏的网页创建存档任务，之后可以查看进度和存档正文。',
    examplePrompt: '列出几条我最近收藏的书签，让我选一条保存网页存档。',
  },
  recheck_bookmark_link: {
    title: '检查书签链接',
    description: '重新检查已收藏的网址，查看轻笺这次能否访问。',
    examplePrompt: '检查我最近收藏的一条书签，告诉我它的网址现在能否访问。',
  },
  resolve_duplicate_bookmarks: {
    title: '整理重复书签',
    description: '选定一条保留，其余重复项移入回收站。有引用或存档的待回收项会阻止本组处理。',
    examplePrompt: '我有没有网址相同的书签？有的话先展示一组，说明建议保留哪条、哪些会移到回收站，等我确认再处理。',
  },
  set_resource_pin: {
    title: '置顶或取消置顶',
    description: '让常用的笔记、文件或书签置顶，之后也可以取消。',
    examplePrompt: '列出我最近编辑的五篇笔记，让我选一篇置顶。',
  },
  update_tag: {
    title: '修改标签',
    description: '修改标签名称或说明，并保留它与资料的关联。',
    examplePrompt: '列出我已有的标签。我选好一个并给你新名称后，再帮我改名。',
  },
  mark_daily_review_item: {
    title: '记录今日回顾进度',
    description: '标记已看过的回顾条目，也可以延后七天或忽略。',
    examplePrompt: '今天有哪些回顾条目？让我选一条延后七天。',
  },
  query_projects: {
    title: '查看工坊项目',
    description: '浏览工坊项目，或查看某个项目的概况、下一步和看板事项。',
    examplePrompt: '列出我已有的工坊项目和类型，让我选一个查看下一步。',
  },
  add_project_resources: {
    title: '把资料加入工坊项目',
    description: '将已有资料加入自己可以编辑的工坊项目。',
    examplePrompt: '我想把笔记加入工坊项目。先列出我能编辑的项目和最近的笔记，我选好后再加入。',
  },
  save_workshop_artifact: {
    title: '把工坊成果保存为笔记',
    description: '将已生成的工坊成果存成笔记，并指定标题和位置。',
    examplePrompt: '哪些工坊成果可以存为笔记？先列出来，我选好成果和保存位置后再存。',
  },
  cancel_workshop_task: {
    title: '取消工坊任务',
    description: '尝试取消仍可取消的工坊任务，可以先核对任务名称和状态。',
    examplePrompt: '我有哪些工坊任务还在排队？先列出可以取消的，让我选定后再取消。',
  },
  list_unread_notifications: {
    title: '查看未读通知',
    description: '查看轻笺站内尚未读过的通知摘要。',
    examplePrompt: '我有哪些未读通知？',
  },
  get_weekly_challenges: {
    title: '查看本周成长任务',
    description: '查看本周挑战的完成进度，以及哪些奖励已经可以领取。',
    examplePrompt: '我的本周成长任务做到哪一步了？有哪些奖励可以领？',
  },
  get_my_leaderboard_rank: {
    title: '查看个人榜单名次',
    description: '查看自己的周榜、月榜或总榜排名。',
    examplePrompt: '我现在在轻笺月榜排第几？',
  },
  get_inventory: {
    title: '查看背包物品',
    description: '查看背包里的物品和数量，也可以查积分、额外空间和 AI 额度。',
    examplePrompt: '我还有几张补签卡？',
  },
  get_manor_attention: {
    title: '查看庄园待办事项',
    description: '查看成熟作物、可领的水和奖励，以及已满的鱼缸。',
    examplePrompt: '我的知识庄园里有多少成熟作物和满载的鱼缸？',
  },
  search_public_resources: {
    title: '搜索公开资料',
    description: '在公开的笔记和书签中找参考资料，打开对应的公开页面。',
    examplePrompt: '轻笺公开资料里有哪些读书笔记的例子？给我页面链接。',
    hint: '范围是当前账号可见的公开笔记和书签。',
  },
  list_my_community_posts: {
    title: '查看社区投稿状态',
    description: '查看自己帖子是否仍在审核、当前可见状态和原帖入口。',
    examplePrompt: '看看我最近发到广场的帖子，哪些还在审核？',
  },
  query_collection_forms: {
    title: '查看收集表单和答卷统计',
    description: '查找自己的表单，查看答卷总数、有效份数和选项汇总。',
    examplePrompt: '列出我已有的收集表单，让我选一个看答卷总数和有效份数。',
  },
  get_website_link: {
    title: '查找网页入口',
    description: '查功能所在的页面和操作位置，也可以获取自己的笔记、云文件或文件夹链接。',
    examplePrompt: '回收站在哪？',
  },
  start_basic_ocr: {
    title: '识别扫描件文字',
    description: '给云空间的扫描件发起免费文字识别，完成后可读取结果。',
    examplePrompt: '我想做一次免费文字识别。先看看云空间里有哪些可用的扫描件或图片，我选定后再识别。',
  },
  quote_workshop_job: {
    title: '查看工坊处理报价',
    description: '处理资料前查看计费方式。用积分可先看所需点数，AI 额度按实际用量结算。',
    examplePrompt: '我想用积分把一份资料转成笔记。先列出可选资料，让我选一份，只查报价。',
  },
  start_quoted_workshop_job: {
    title: '按报价提交工坊任务',
    description: '核对材料、处理方式和费用后，可以按已同意的报价开始任务。',
    examplePrompt: '我想用积分把资料转成笔记。先让我选资料并核对报价，等我明确同意这笔费用再开始处理。',
  },
};

const agentToolScenariosEn: typeof agentToolScenariosZh = {
  whoami: {
    title: 'Check your connection',
    description: 'See which LightNote account the agent is connected to and when its access expires.',
    examplePrompt: 'Which LightNote account is connected, and when does its authorization expire?',
  },
  query_todos: {
    title: 'Find tasks',
    description: 'Find tasks by date, tag or list, or read the details of one task.',
    examplePrompt: 'Which tasks due today are still open?',
  },
  create_todo: {
    title: 'Create a task',
    description: 'Add a task with a due time and, if you like, an earlier reminder.',
    examplePrompt: 'Add a task to write up the meeting notes. Remind me tomorrow at 2 pm and make it due at 5 pm.',
  },
  update_todo: {
    title: 'Edit a task',
    description: 'Change a task’s priority, notes, tags or checklist.',
    examplePrompt: 'Show my open tasks and let me choose one to mark as high priority.',
  },
  set_todo_status: {
    title: 'Complete or reopen a task',
    description: 'Mark a task as done or return it to your open tasks.',
    examplePrompt: 'I’d like to check off something I’ve finished. Show my open tasks due today so I can choose one.',
  },
  get_note: {
    title: 'Read a note',
    description: 'Read a note and ask the agent to pick out decisions or find a passage.',
    examplePrompt: 'Summarize my most recently updated text note in three sentences. If I have no text notes yet, tell me.',
  },
  create_note: {
    title: 'Create a note',
    description: 'Start a note from scratch or create a child page from a template.',
    examplePrompt: 'Create a top-level note called “Quick notes” with today’s date on the first line.',
  },
  update_note: {
    title: 'Edit a note',
    description: 'Rename a note, replace its text or append a paragraph to a Markdown note.',
    examplePrompt: 'List my recent Markdown notes. Let me choose one, then ask what I want to append.',
  },
  get_cloud_file: {
    title: 'Check a file’s details',
    description: 'Look up a file’s size, format and folder. The agent can also download it using the current connection.',
    examplePrompt: 'What’s the name, size and location of my latest upload? Let me know if my cloud storage is empty.',
  },
  upload_cloud_file: {
    title: 'Upload a file',
    description: 'Save an attached file to cloud storage or cancel an unfinished upload.',
    examplePrompt: 'Upload the file attached to my message to LightNote. If I haven’t attached one yet, ask me to add it.',
  },
  organize_cloud_item: {
    title: 'Organize cloud files and folders',
    description: 'Move or rename files and folders, or sort several files into different folders at once.',
    examplePrompt: 'Help me organize my unfiled cloud files. Show me a few files and the available folders, then let me choose what to move and where.',
  },
  list_cloud_folders: {
    title: 'Browse cloud folders',
    description: 'See the folders under a particular folder or list your whole folder tree.',
    examplePrompt: 'Show my entire LightNote folder tree, with the levels indented.',
  },
  create_cloud_folder: {
    title: 'Create a cloud folder',
    description: 'Create a folder at the top level or inside an existing folder.',
    examplePrompt: 'Create a top-level cloud folder called “To organize”. If it already exists, just let me know.',
  },
  get_bookmark: {
    title: 'Look up a bookmark',
    description: 'Check whether a particular web address is bookmarked or read a bookmark’s details.',
    examplePrompt: 'Show me the saved URL and description of one of my recent bookmarks.',
  },
  create_bookmark: {
    title: 'Bookmark a page',
    description: 'Save a web address with a name and optional existing tags.',
    examplePrompt: 'Bookmark https://developer.mozilla.org/en-US/ in LightNote as “MDN Web Docs”.',
  },
  update_bookmark: {
    title: 'Edit bookmarks',
    description: 'Update a bookmark’s name, address, description or tags, or fill in descriptions for several bookmarks.',
    examplePrompt: 'Find a few of my bookmarks that lack descriptions. Draft descriptions for me to review before saving them.',
  },
  trash_resource: {
    title: 'Move an item to Trash',
    description: 'Move a bookmark, note, cloud file or task to Trash.',
    examplePrompt: 'Show me my five largest cloud files and their sizes. Let me choose which ones to move to Trash.',
    hint: 'Notes with child pages require confirmation on the website.',
  },
  search_trash: {
    title: 'Find items in Trash',
    description: 'Search Trash by name or item type and check when something was removed.',
    examplePrompt: 'What have I recently moved to Trash? List the names and when they were removed.',
  },
  restore_trash_item: {
    title: 'Restore an item from Trash',
    description: 'Recover an item. Restoring a note also brings back child pages trashed with it.',
    examplePrompt: 'Are there any notes I can recover from Trash? If so, list their titles and let me choose one to restore.',
  },
  query_cloud_files: {
    title: 'Find cloud files',
    description: 'Find files by name, type or folder, or sort them by size.',
    examplePrompt: 'List the ten largest files in my cloud storage with their sizes and types.',
  },
  read_cloud_file_content: {
    title: 'Read a cloud file',
    description: 'Read plain text or locate passages in a document that has already been processed.',
    examplePrompt: 'I’d like to read a text file in my cloud storage. List a few to choose from, then show the start of the one I select.',
  },
  overwrite_cloud_text: {
    title: 'Replace a text file’s contents',
    description: 'Replace the full text of a cloud file with wording you supply.',
    examplePrompt: 'I’d like to replace the text of a cloud file. Show me editable files, then wait for me to choose one and provide the new text before saving.',
  },
  search_resources: {
    title: 'Find or count personal items',
    description: 'Filter notes, bookmarks, tasks or files by keyword, tag or time range, or just ask for a count.',
    examplePrompt: 'Which notes, bookmarks and files do I have from the last 7 days? List them by type.',
  },
  search_knowledge: {
    title: 'Find a passage and its source',
    description: 'Look inside your materials for a phrase and get the original passage and its source.',
    examplePrompt: 'I want to find a passage in my own materials. Ask me what to look for, then show the matching text and its source.',
    hint: 'Search covers your own indexed materials.',
  },
  list_resource_backlinks: {
    title: 'Find references to an item',
    description: 'See which notes and tasks link back to a particular item.',
    examplePrompt: 'Show me a few recent notes to choose from, then find which notes or tasks reference the one I select.',
  },
  list_todo_lists: {
    title: 'Browse task lists',
    description: 'See your task lists and how many items are completed in each.',
    examplePrompt: 'What task lists do I have, and how many tasks are done in each?',
  },
  save_todo_list: {
    title: 'Create or edit a task list',
    description: 'Create a list, rename it or change its color.',
    examplePrompt: 'Create a LightNote task list called “This week’s work”.',
  },
  set_todo_series_pause: {
    title: 'Pause or resume a recurring plan',
    description: 'Pause future tasks and reminders for a whole series, then resume it later.',
    examplePrompt: 'Show me my active recurring plans. Once I choose one, pause that entire series and its reminders.',
  },
  skip_todo_instance: {
    title: 'Skip one occurrence',
    description: 'Skip one occurrence and its reminder while keeping future occurrences scheduled.',
    examplePrompt: 'Show my upcoming recurring tasks and their dates. Let me pick a single occurrence to skip while keeping the rest as scheduled.',
  },
  query_note_tree: {
    title: 'Browse the note tree',
    description: 'List a note’s immediate child pages or find its path in the library.',
    examplePrompt: 'List the top-level pages in my note library. If there are none, tell me it’s empty.',
  },
  move_note: {
    title: 'Move a note',
    description: 'Move a note and its child pages to a new parent or to the top level.',
    examplePrompt: 'Show the top-level pages in my note library. Wait for me to choose the note and destination before moving it with its child pages.',
  },
  query_note_versions: {
    title: 'Read an earlier note version',
    description: 'See the versions saved for a note and read the text of a particular version.',
    examplePrompt: 'Let me choose one of my recent text notes and show its saved versions. If it has none, just tell me.',
  },
  query_note_templates: {
    title: 'Browse note templates',
    description: 'Explore your own and built-in templates, or read a template before using it.',
    examplePrompt: 'Show me a few built-in note templates and tell me what each is useful for.',
  },
  query_tags: {
    title: 'Browse tags and tagged items',
    description: 'Explore tags and see the bookmarks, files and notes linked to them.',
    examplePrompt: 'What tags do I have? Let me choose one and then list its notes and bookmarks.',
  },
  create_tag: {
    title: 'Create a tag',
    description: 'Create a tag for organizing your materials.',
    examplePrompt: 'Create a “Reading” tag in LightNote.',
  },
  delete_tag: {
    title: 'Delete a tag',
    description: 'Deleting a tag permanently removes its links to items, tasks and collection forms. The items are kept.',
    examplePrompt: 'I’d like to clean up my tags. List the ones I have and let me choose one. Explain what deleting it would affect and wait for confirmation.',
  },
  change_resource_tags: {
    title: 'Tag several items',
    description: 'Add or remove a tag on several notes, bookmarks or files at once.',
    examplePrompt: 'Which notes are still untagged? Show a few alongside my existing tags, then let me choose what to tag and which tag to add.',
  },
  list_frequent_bookmarks: {
    title: 'Find frequently used bookmarks',
    description: 'See your frequently opened bookmarks and their recorded open counts.',
    examplePrompt: 'Which bookmarks do I open most often in LightNote?',
  },
  query_duplicate_bookmarks: {
    title: 'Review duplicate bookmarks',
    description: 'Find bookmarks with the same address and see which one is suggested for keeping.',
    examplePrompt: 'Find duplicate bookmark addresses and suggest one bookmark to keep in each group.',
  },
  query_bookmark_archive: {
    title: 'Read an archived page',
    description: 'Check a bookmark’s archive status or read its saved page text.',
    examplePrompt: 'Let me choose a recent bookmark and check its archive. Read me a passage if it’s ready, or tell me its current status.',
  },
  get_resource_stats: {
    title: 'Count resources',
    description: 'Get counts for notes, bookmarks, files, tags and tasks, plus file counts by type and storage usage.',
    examplePrompt: 'How many files do I have, and how many are videos?',
    hint: 'Item totals exclude Trash. You can also ask how much storage Trash uses.',
  },
  list_inbox_resources: {
    title: 'Browse items to organize',
    description: 'Find items awaiting organization in your inbox by type or keyword.',
    examplePrompt: 'Which files in my LightNote inbox still need organizing?',
  },
  change_inbox_resources: {
    title: 'Manage items to organize',
    description: 'Add items to the organization inbox or mark them as organized.',
    examplePrompt: 'List a few recent cloud files and let me choose which to add to my organization inbox.',
  },
  get_daily_workspace: {
    title: 'Read today’s brief and review',
    description: 'Read the brief and review already available for today.',
    examplePrompt: 'Show me today’s brief and review.',
  },
  get_growth_overview: {
    title: 'Check level and points',
    description: 'See your level, experience, points balance and progress toward the next level.',
    examplePrompt: 'How many points do I have, and how much experience do I need for the next level?',
  },
  get_ai_usage: {
    title: 'Check AI usage',
    description: 'See AI calls and token usage over the last 7, 30 or 90 days.',
    examplePrompt: 'How many AI tokens did I use in LightNote over the last 7 days?',
  },
  list_points_entries: {
    title: 'Review points activity',
    description: 'See individual points earned and spent.',
    examplePrompt: 'What have I spent points on recently?',
  },
  list_workshop_tools: {
    title: 'Explore workshop tools',
    description: 'Find available workshop tools, how they run and how they are billed.',
    examplePrompt: 'Which text recognition options does the workshop offer, and how is each billed?',
  },
  query_workshop_tasks: {
    title: 'Check workshop tasks',
    description: 'See queued, active and finished tasks and find their available results.',
    examplePrompt: 'Which of my recent text recognition tasks have finished?',
  },
  read_workshop_artifact: {
    title: 'Read a workshop result',
    description: 'Read the text produced by a completed workshop task.',
    examplePrompt: 'Which of my workshop tasks have text results ready? List them so I can choose one to read.',
  },
  preview_bookmark_import: {
    title: 'Preview a bookmark import',
    description: 'Check entries, usable addresses and descriptions before deciding what to import.',
    examplePrompt: 'Preview the browser bookmarks file attached to my message and tell me how many entries can be imported. If it’s missing, ask me to attach it.',
  },
  import_bookmarks: {
    title: 'Import bookmarks',
    description: 'Import bookmarks from a file or list and choose whether existing descriptions may be overwritten.',
    examplePrompt: 'Help me import browser bookmarks into LightNote. Ask for the file, show me a preview and wait for confirmation. Keep existing descriptions.',
  },
  export_bookmarks: {
    title: 'Export bookmarks',
    description: 'Export bookmarks as browser-compatible HTML, Excel or JSON.',
    examplePrompt: 'Export my LightNote bookmarks as an HTML file that I can import into a browser.',
  },
  export_note: {
    title: 'Export notes',
    description: 'Export a note in its original format, optionally including its child pages.',
    examplePrompt: 'List my top-level note pages so I can choose one to export with its child pages, each in its original format.',
  },
  prepare_note_import: {
    title: 'Prepare a note import',
    description: 'Upload documents for processing so you can preview them before import.',
    examplePrompt: 'I want to import a document into my notes. Ask me to attach the file, then prepare an import preview.',
  },
  parse_note_import: {
    title: 'Process documents for import',
    description: 'Process uploaded documents to produce a list of notes you can choose from.',
    examplePrompt: 'Show me which notes can be extracted from a document. If I haven’t uploaded it yet, ask for the file first. List the titles after processing.',
  },
  get_note_import: {
    title: 'Check a note import',
    description: 'See processing progress, warnings, items ready to import and notes already created.',
    examplePrompt: 'Check the progress and warnings for my note import. If this chat has no import details, ask which import record I mean.',
    hint: 'In the original chat, the agent can reuse the import task details.',
  },
  confirm_note_import: {
    title: 'Import selected notes',
    description: 'Save the entries you selected in the preview to a particular place in your note library.',
    examplePrompt: 'I want to import selected notes from a document. If there’s no preview yet, ask for the document. Once it’s ready, let me choose the entries and destination before importing.',
  },
  set_todo_reminder: {
    title: 'Adjust task reminders',
    description: 'Set or cancel a one-off reminder, snooze one occurrence or mute reminders for a recurring series for a week.',
    examplePrompt: 'I’d like to snooze one reminder until 2 pm tomorrow. List tasks with reminders so I can pick one. Change only that occurrence.',
  },
  preview_todo_plan: {
    title: 'Preview a task schedule',
    description: 'See the dates and reminders for a one-off or recurring task before saving it.',
    examplePrompt: 'I’d like a new weekly review task with a reminder every Wednesday at 2 pm. Preview the upcoming schedule.',
  },
  save_todo_plan: {
    title: 'Save a task schedule',
    description: 'Save a previewed schedule or apply a change to one occurrence, future occurrences or the whole series.',
    examplePrompt: 'Set up a weekly review reminder for Fridays at 4 pm. Show me the upcoming dates first and save it after I confirm.',
  },
  snapshot_note_version: {
    title: 'Save a note version',
    description: 'Keep a snapshot of a text note before editing so you can read or restore it later.',
    examplePrompt: 'List a few text notes I’ve edited recently and let me choose one to snapshot.',
  },
  restore_note_version: {
    title: 'Restore a note version',
    description: 'Restore a saved version of a note. The current contents are backed up before restoration.',
    examplePrompt: 'Help me restore an earlier note version. Let me choose a note, show its available versions and text, then wait for my choice and confirmation.',
  },
  archive_bookmark: {
    title: 'Archive a bookmarked page',
    description: 'Queue a saved bookmark for archiving, then check its progress or read the archived text.',
    examplePrompt: 'List a few of my recent bookmarks and let me choose one to archive.',
  },
  recheck_bookmark_link: {
    title: 'Check a bookmark link',
    description: 'Run a fresh check to see whether LightNote can reach a bookmarked address.',
    examplePrompt: 'Check one of my most recent bookmarks and tell me whether its web address is reachable.',
  },
  resolve_duplicate_bookmarks: {
    title: 'Resolve duplicate bookmarks',
    description: 'Keep one bookmark in a group and trash the others. References or archives on an item to be trashed can block the group.',
    examplePrompt: 'Do any of my bookmarks have the same URL? If so, show one group, suggest which to keep, and wait for confirmation before moving the others to Trash.',
  },
  set_resource_pin: {
    title: 'Pin or unpin an item',
    description: 'Keep a frequently used note, file or bookmark at the top, or unpin it later.',
    examplePrompt: 'List my five most recently edited notes and let me choose one to pin.',
  },
  update_tag: {
    title: 'Edit a tag',
    description: 'Change a tag’s name or description while keeping its links to your items.',
    examplePrompt: 'List my existing tags. Once I choose one and give you a new name, rename it.',
  },
  mark_daily_review_item: {
    title: 'Update a daily review item',
    description: 'Mark an item as viewed, put it off for seven days or dismiss it.',
    examplePrompt: 'What’s in my review today? Let me choose one item to postpone for seven days.',
  },
  query_projects: {
    title: 'Browse workshop projects',
    description: 'List projects or check one project’s overview, next step and board items.',
    examplePrompt: 'List my workshop projects and their types. Let me pick one to see its next step.',
  },
  add_project_resources: {
    title: 'Add items to a project',
    description: 'Add existing materials to a workshop project you can edit.',
    examplePrompt: 'Show the workshop projects I can edit and a few recent notes. Let me choose the notes and their destination before adding them.',
  },
  save_workshop_artifact: {
    title: 'Save a workshop result as a note',
    description: 'Turn a workshop result into a note with your chosen title and location.',
    examplePrompt: 'Which of my workshop results can be saved as notes? List them, then let me choose a result and a destination before saving.',
  },
  cancel_workshop_task: {
    title: 'Cancel a workshop task',
    description: 'Check a task’s status and cancel it if it is still eligible.',
    examplePrompt: 'Which of my workshop tasks are still queued? List those eligible for cancellation and wait for me to choose one.',
  },
  list_unread_notifications: {
    title: 'Read unread notifications',
    description: 'See a summary of unread notifications in LightNote.',
    examplePrompt: 'Which LightNote notifications are unread?',
  },
  get_weekly_challenges: {
    title: 'Review weekly challenges',
    description: 'Check progress on this week’s challenges and see which rewards are available to claim.',
    examplePrompt: 'How far along are my weekly challenges, and which rewards can I claim?',
  },
  get_my_leaderboard_rank: {
    title: 'Check your leaderboard rank',
    description: 'Look up your position on the weekly, monthly or all-time leaderboard.',
    examplePrompt: 'What’s my rank on LightNote’s monthly leaderboard?',
  },
  get_inventory: {
    title: 'Check your inventory',
    description: 'See your items and quantities, points, extra storage and AI allowance.',
    examplePrompt: 'How many make-up check-in cards do I have left?',
  },
  get_manor_attention: {
    title: 'Check what needs attention in the manor',
    description: 'See ripe crops, water and rewards ready to claim, and full fish tanks.',
    examplePrompt: 'How many ripe crops and full fish tanks are there in my manor?',
  },
  search_public_resources: {
    title: 'Search public materials',
    description: 'Find examples in published notes and bookmarks and open their public pages.',
    examplePrompt: 'Find examples of reading notes in LightNote’s public materials and give me their links.',
    hint: 'Includes published notes and bookmarks visible to your account.',
  },
  list_my_community_posts: {
    title: 'Check your community posts',
    description: 'Check moderation status, visibility and links for posts you submitted.',
    examplePrompt: 'Which of my recent community posts are still under review?',
  },
  query_collection_forms: {
    title: 'Review collection forms and responses',
    description: 'Find your forms and see total responses, valid responses and option counts.',
    examplePrompt: 'List my collection forms. Let me choose one to see its total and valid response counts.',
  },
  get_website_link: {
    title: 'Find a page link',
    description: 'Find a feature’s page and what to do there, or get a link to one of your notes, cloud files or folders.',
    examplePrompt: 'Where is Trash?',
  },
  start_basic_ocr: {
    title: 'Recognize text in a scan',
    description: 'Run free basic text recognition on a scan in your cloud storage and read the result when it is ready.',
    examplePrompt: 'I’d like to run free text recognition. Show eligible scans or images in my cloud storage and wait for me to choose one.',
  },
  quote_workshop_job: {
    title: 'Get a workshop quote',
    description: 'Check billing before processing materials. Points have a quoted cost, while AI allowance is charged on actual usage.',
    examplePrompt: 'I’d like to convert some material to a note using points. Show eligible items, let me choose one and get a quote only.',
  },
  start_quoted_workshop_job: {
    title: 'Start a quoted workshop task',
    description: 'Start a workshop job once you have reviewed the materials, processing method and charge and accepted the quote.',
    examplePrompt: 'Help me turn material into a note using points. Let me choose the material, show the quote and wait for my explicit approval of the charge before starting.',
  },
};

export const agentToolScenarios: Record<AppLocale, Partial<Record<string, ToolScenario>>> = {
  'zh-CN': agentToolScenariosZh,
  'en-US': agentToolScenariosEn,
};
