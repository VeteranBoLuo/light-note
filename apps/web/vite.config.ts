import { localTestPorts } from '../server/util/localTestPorts.js';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import Components from 'unplugin-vue-components/vite';
import AutoImport from 'unplugin-auto-import/vite';
import androidColorMixFallback from './src/vite/androidColorMixFallback';
import androidFontWeightFallback from './src/vite/androidFontWeightFallback';
import dynamicViewportFallback from './src/vite/dynamicViewportFallback';
import earlyAppEntryBootstrap from './src/vite/earlyAppEntryBootstrap';
import macosPwaManifest from './src/vite/macosPwaManifest';
import { assertLocalViteBackend, createLocalBackendProxy } from './src/vite/localBackendProxy';
import seoPreviewRoutes from './src/vite/seoPreviewRoutes';
import manorRuntime from './src/vite/manorRuntime';
import pdfJsCmaps from './src/vite/pdfJsCmaps';
import imageRepairModel from './src/vite/imageRepairModel';
import splitEnglishLocale from './src/vite/splitEnglishLocale';
import staticPrewarmManifestPlugin, { publicArtworkPlugin } from './src/vite/staticPrewarm';

import path from 'path';
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const isolated = env.LIGHTNOTE_LOCAL_TEST === '1';
  // 构建产物在生产域名下直接走同源请求；Vite serve 只允许连接本机后端，
  // 避免缺失或误配 .env 时把调试请求、游客在线状态写入生产运行时。
  if (command === 'serve') assertLocalViteBackend(env.VITE_ENV);
  return {
    // 只从应用入口扫描，避免本地历史 HTML 产物中的失效引用中断预构建。
    optimizeDeps: {
      entries: ['index.html'],
    },
    esbuild: {
      pure: ['console.log'], // 构建时删除 console.log
      drop: ['debugger'], // 构建时删除 debugger
    },
    build: {
      outDir: 'dist', // D:\nginx-1.24.0\html\dist
      sourcemap: false, // 默认就是false
      manifest: true,
    },
    plugins: [
      {
        name: 'lightnote-dev-cache',
        apply: 'serve',
        // 在 CLI 参数合并后隔离各端口的预构建产物，避免并行服务互相替换依赖。
        config(config) {
          const port = config.server?.port ?? 5173;
          if (!config.cacheDir) return { cacheDir: `node_modules/.vite/dev-${port}` };
        },
      },
      manorRuntime(),
      pdfJsCmaps(),
      imageRepairModel(),
      publicArtworkPlugin(),
      splitEnglishLocale(),
      staticPrewarmManifestPlugin(),
      earlyAppEntryBootstrap(),
      macosPwaManifest(),
      seoPreviewRoutes(),
      vue(),
      vueJsx(),
      Components({
        dirs: ['src/components/base/*'],
        directoryAsNamespace: true,
        deep: true,
      }),
      AutoImport({
        imports: [
          {
            'vue-i18n': ['useI18n'],
          },
        ],
      }),
    ],
    css: {
      postcss: {
        plugins: [androidColorMixFallback(), androidFontWeightFallback(), dynamicViewportFallback()],
      },
    },
    envPrefix: 'VITE_',
    envDir: './',
    server: {
      // 读 PORT 环境变量(便于 CI / 多实例 / 预览工具用分配端口);缺省仍用 vite 默认端口
      port: process.env.PORT ? Number(process.env.PORT) : undefined,
      proxy: {
        ...createLocalBackendProxy({ isolated }),
        '/obs': {
          target: isolated ? `http://127.0.0.1:${localTestPorts(env).storage}` : 'https://obs.cn-south-1.myhuaweicloud.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/obs/, ''),
          // 可能需要配置secure，如果遇到证书问题可尝试设置为false
          // secure: false,
        },
      },
      open: !isolated,
    },
    preview: {
      proxy: createLocalBackendProxy({ isolated }),
    },
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(__dirname, 'src') },
        { find: 'assets', replacement: path.resolve(__dirname, 'src/assets') },
      ],
    },
  };
});
