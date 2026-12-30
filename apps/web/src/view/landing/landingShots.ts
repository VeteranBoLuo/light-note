import { releaseMediaUrl } from '@/utils/releaseMedia';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

export type LandingTheme = 'day' | 'night';
export interface LandingShotSource {
  src: string;
  srcset?: string;
  sizes?: string;
  onError?: (event: Event) => void;
}

const demoImages = import.meta.glob<string>(
  '../../assets/img/browser-extension/demo/{zh,en}-{day,night}-360-{bookmark,note,file}.webp',
  { eager: true, query: '?url', import: 'default' },
);

/** 官网截图按「语言-主题-画面-宽度」命名，资源清单与体积由 scripts/verify-landing-assets.mjs 校验。 */
export function useLandingShots() {
  const { locale } = useI18n();
  const lang = computed(() => (locale.value.toLowerCase().startsWith('zh') ? 'zh' : 'en'));
  const original = (key: string, theme: LandingTheme, width: number) =>
    `/screenshots/landing/${lang.value}-${theme}-${key}-${width}.webp`;

  const file = (key: string, theme: LandingTheme, width: number) => releaseMediaUrl(original(key, theme, width));
  const fallback = (key: string, theme: LandingTheme, width: number) => (event: Event) => {
    const img = event.target as HTMLImageElement;
    if (new URL(img.currentSrc || img.src, location.href).origin === location.origin) return;
    img.removeAttribute('srcset');
    img.src = original(key, theme, width);
  };
  return {
    desktopShot: (key: string, theme: LandingTheme): LandingShotSource => ({
      src: file(key, theme, 1200),
      onError: fallback(key, theme, 1200),
      srcset: `${file(key, theme, 1200)} 1200w, ${file(key, theme, 1800)} 1800w`,
      sizes: '(min-width: 1360px) 1200px, 92vw',
    }),
    phoneShot: (key: string, theme: LandingTheme): LandingShotSource => ({
      src: file(key, theme, 600),
      onError: fallback(key, theme, 600),
    }),
    extensionShot: (key: string, theme: LandingTheme): LandingShotSource => ({
      src: demoImages[`../../assets/img/browser-extension/demo/${lang.value}-${theme}-360-${key}.webp`],
    }),
  };
}
