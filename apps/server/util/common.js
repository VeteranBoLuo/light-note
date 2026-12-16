import { formatDateTime } from './dateTime.js';
import publicResourcesRouter from '../router/publicResources.js';
import userRouter from '../router/user.js';
import appRouter from '../router/app.js';
import commonRouter from '../router/common.js';
import noteLibraryRouter from '../router/noteLibrary.js';
import bookmarkRouter from '../router/bookmark.js';
import opinionRouter from '../router/opinion.js';
import fileRouter from '../router/file.js';
import chatRouter from '../router/chat.js';
import jsonRouter from '../router/json.js';
import searchRouter from '../router/search.js';
import workbenchRouter from '../router/workbench.js';
import knowledgeBaseRouter from '../router/knowledgeBase.js';
import securityRouter from '../router/security.js';
import trashRouter from '../router/trash.js';
import seoRouter from '../router/seo.js';
import growthRouter from '../router/growth.js';
import notificationRouter from '../router/notification.js';
import inboxRouter from '../router/inbox.js';
import todoRouter from '../router/todo.js';
import tagIconRouter from '../router/tagIcon.js';
import featureRequestRouter from '../router/featureRequest.js';
import updateLogRouter from '../router/updateLog.js';
import resourceGovernanceRouter from '../router/resourceGovernance.js';
import communityChatRouter from '../router/communityChat.js';
import communityRouter from '../router/community.js';
import supportRouter from '../router/support.js';
import infraRouter from '../router/infra.js';
import assistantRouter from '../router/assistant.js';
import aiSkillsRouter from '../router/aiSkills.js';
import organizeRouter from '../router/organize.js';
import toolboxRouter from '../router/toolbox.js';
import dailyReviewRouter from '../router/dailyReview.js';
import adminAiOperationsRouter from '../router/adminAiOperations.js';
import adminAgentAccessRouter from '../router/adminAgentAccess.js';
import imagePreviewRouter from '../router/imagePreview.js';

export { INTERNAL_ROLES } from './internalRoles.js';

export const resultData = function (data = null, status = 200, msg = '') {
  if (status !== 200 && status !== 'visitor' && status !== 'preview') {
    console.error(status, msg + ' ' + formatDateTime(new Date()));
  }
  return {
    data: camelCaseKeys(data),
    status: status,
    msg: msg,
  };
};

// 读请求语言:前端每次请求都带 X-Lang 头(见 web/src/http/request.ts),缺失时退回 accept-language。返回 'zh-CN' | 'en-US'
export function reqLang(req) {
  const xl = String(req?.headers?.['x-lang'] || '').toLowerCase();
  if (xl.startsWith('zh')) return 'zh-CN';
  if (xl.startsWith('en')) return 'en-US';
  const al = String(req?.headers?.['accept-language'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return al.startsWith('en') ? 'en-US' : 'zh-CN';
}

// 后端无独立 i18n 系统,面向用户的错误提示就近双语:L(req, '中文', 'English')
export function L(req, zh, en) {
  return reqLang(req) === 'en-US' ? en : zh;
}

export { formatDateTime } from './dateTime.js';

// 下划线转驼峰
const camelCaseKeys = function (input) {
  // 定义一个处理函数，用于将单个对象中的键转换为驼峰命名
  function toCamelCase(obj) {
    // Format Date to local datetime string
    if (obj instanceof Date) {
      return formatDateTime(obj);
    }
    if (Array.isArray(obj)) {
      // 如果是数组，递归映射每个元素到处理函数
      return obj.map(toCamelCase);
    } else if (typeof obj === 'object' && obj !== null) {
      // 如果是对象，递归处理每个属性
      const result = {};
      for (let key in obj) {
        // 递归处理对象的值
        const value = toCamelCase(obj[key]);
        let newKey =
          key[0].toLowerCase() +
          key.slice(1).replace(/_([a-z])/g, function ($0, $1) {
            return $1.toUpperCase();
          });
        result[newKey] = value;
      }
      return result;
    } else {
      // 如果既不是对象也不是数组，返回原值
      return obj;
    }
  }

  // 检查输入类型并调用处理函数
  return toCamelCase(input);
};

// 驼峰转下划线
export const snakeCaseKeys = function (input) {
  // 定义一个处理函数，用于将单个对象中的键转换为下划线命名
  function toSnakeCase(obj) {
    if (Array.isArray(obj)) {
      // 如果是数组，递归映射每个元素到处理函数
      return obj.map(toSnakeCase);
    } else if (typeof obj === 'object' && obj !== null) {
      // 如果是对象，递归处理每个属性
      const result = {};
      for (let key in obj) {
        // 递归处理对象的值
        const value = toSnakeCase(obj[key]);
        let newKey =
          key[0].toLowerCase() +
          key.slice(1).replace(/([A-Z])/g, function ($0, $1) {
            return '_' + $1.toLowerCase();
          });
        result[newKey] = value;
      }
      return result;
    } else {
      // 如果既不是对象也不是数组，返回原值
      return obj;
    }
  }

  // 检查输入类型并调用处理函数
  if (input === null || input === undefined) return input;
  return toSnakeCase(JSON.parse(JSON.stringify(input)));
};

// 前端没有传但后端定义了的参数过滤掉
export const mergeExistingProperties = function (source, outValue = [undefined], outKey = []) {
  let target = {};
  for (const key in source) {
    // 检查value是否在outValue中
    if (outValue.includes(source[key])) {
      continue;
    }
    // 检查key是否在outKey中
    if (outKey.includes(key)) {
      continue;
    }
    // 需要判断空数组
    if (outValue.some((value) => Array.isArray(value) && value.length === 0) && source[key].length === 0) {
      continue;
    }
    // 如果都不在，则添加到target中
    target[key] = source[key];
  }
  return target;
};
// 生成 UUID v1（时间戳-based，与 MySQL UUID() 格式一致，InnoDB 友好）
export const generateUUID = function () {
  const EPOCH_OFFSET = 122192928000000000;
  const timestamp = Date.now() * 10000 + EPOCH_OFFSET;

  const timeLow = (timestamp & 0xffffffff) >>> 0;
  const timeMid = ((timestamp / 0x100000000) & 0xffff) >>> 0;
  const timeHi = (((timestamp / 0x10000000000) & 0x0fff) | 0x1000) >>> 0;

  const clockSeq = ((Math.random() * 0x4000) | 0x8000) >>> 0;

  const node = Array.from({ length: 6 }, () => Math.floor(Math.random() * 256));

  const h = (n, len) => n.toString(16).padStart(len, '0');
  return `${h(timeLow, 8)}-${h(timeMid, 4)}-${h(timeHi, 4)}-${h(clockSeq, 4)}-${node.map((b) => h(b, 2)).join('')}`;
};

// INSERT 专用：自动注入 UUID 并转 snake_case
export const insertData = function (params) {
  const data = { ...params };
  if (!data.id || data.id === '') {
    data.id = generateUUID();
  }
  return snakeCaseKeys(data);
};

export const baseRouter = [
  {
    path: '/image-previews',
    router: imagePreviewRouter,
  },
  {
    path: '/admin/ai-operations',
    router: adminAiOperationsRouter,
  },
  {
    path: '/admin/agent-access',
    router: adminAgentAccessRouter,
  },
  {
    path: '/daily-review',
    router: dailyReviewRouter,
  },
  {
    path: '/toolbox',
    router: toolboxRouter,
  },
  {
    path: '/assistant',
    router: assistantRouter,
  },
  {
    path: '/ai/skills',
    router: aiSkillsRouter,
  },
  {
    path: '/support',
    router: supportRouter,
  },
  {
    path: '/user',
    router: userRouter,
  },
  {
    path: '/notification',
    router: notificationRouter,
  },
  {
    path: '/json',
    router: jsonRouter,
  },
  {
    // 安装包永久地址（公开，未登录可访问）
    path: '/app',
    router: appRouter,
  },
  {
    path: '/common',
    router: commonRouter,
  },
  {
    path: '/infra',
    router: infraRouter,
  },
  {
    path: '/note',
    router: noteLibraryRouter,
  },
  {
    path: '/bookmark',
    router: bookmarkRouter,
  },
  {
    path: '/opinion',
    router: opinionRouter,
  },
  {
    path: '/file',
    router: fileRouter,
  },
  {
    path: '/chat',
    router: chatRouter,
  },
  {
    // 公共社区与私人 AI chat 在路由、权限和数据模型上完全隔离。
    path: '/community-chat',
    router: communityChatRouter,
  },
  {
    path: '/community',
    router: communityRouter,
  },
  { path: '/public-resources', router: publicResourcesRouter },
  {
    path: '/search',
    router: searchRouter,
  },
  {
    path: '/workbench',
    router: workbenchRouter,
  },
  {
    path: '/security',
    router: securityRouter,
  },
  {
    path: '/trash',
    router: trashRouter,
  },
  {
    path: '/knowledgeBase',
    router: knowledgeBaseRouter,
  },
  {
    path: '/growth',
    router: growthRouter,
  },
  {
    path: '/inbox',
    router: inboxRouter,
  },
  {
    path: '/organize',
    router: organizeRouter,
  },
  {
    path: '/todo',
    router: todoRouter,
  },
  {
    path: '/featureRequest',
    router: featureRequestRouter,
  },
  {
    path: '/updateLog',
    router: updateLogRouter,
  },
  {
    path: '/tagIcon',
    router: tagIconRouter,
  },
  {
    path: '/resource-governance',
    router: resourceGovernanceRouter,
  },
  {
    // SEO 内容页(/helpCenter、/helpCenter/:id、/sitemap.xml)：挂根路径，只注册 GET，
    // 未匹配的请求穿透到后续路由，不影响其他接口
    path: '/',
    router: seoRouter,
  },
];
