/// <reference types="vite/client" />

declare module 'virtual:lightnote-public-art' {
  const urls: Record<string, string>;
  export default urls;
}

declare module 'virtual:lightnote-pdf-cmaps' {
  const cMapUrl: string;
  export default cMapUrl;
}

declare module 'virtual:lightnote-image-repair-model' {
  const assetsUrl: string;
  export default assetsUrl;
}

interface ImportMetaEnv {
  /** 可选的公开爱发电创作者主页覆盖；不得填写 API Token 或其他凭据。 */
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface IntersectionObserverInit {
  /** 浏览器已支持（Chrome 120 起），TypeScript 自带类型尚未收录。 */
  scrollMargin?: string;
}

declare module '*.vue' {
  import { DefineComponent } from 'vue';
  const Component: DefineComponent<{}, {}, any>;
  export default Component;
}
