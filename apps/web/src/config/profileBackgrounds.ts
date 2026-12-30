import { isProfileBackgroundId, type ProfileBackgroundId } from '@lightnote/shared/profile-backgrounds';
import sail from '@/assets/profile-backgrounds/member-sail-scene-v2.webp';
import mountains from '@/assets/profile-backgrounds/mountains.webp';
import sky from '@/assets/profile-backgrounds/sky.webp';
import coast from '@/assets/profile-backgrounds/coast.webp';
import fountain from '@/assets/profile-backgrounds/fountain.webp';
import mountainsThumb from '@/assets/profile-backgrounds/mountains-thumb.webp';
import skyThumb from '@/assets/profile-backgrounds/sky-thumb.webp';
import coastThumb from '@/assets/profile-backgrounds/coast-thumb.webp';
import fountainThumb from '@/assets/profile-backgrounds/fountain-thumb.webp';
import mountainsPoster from '@/assets/profile-backgrounds/mountains-poster.webp?inline';
import skyPoster from '@/assets/profile-backgrounds/sky-poster.webp?inline';
import coastPoster from '@/assets/profile-backgrounds/coast-poster.webp?inline';
import fountainPoster from '@/assets/profile-backgrounds/fountain-poster.webp?inline';

export const MEMBER_PROFILE_BACKGROUND_ID = 'background_member_sail';

type ProfileBackground = {
  src: string;
  srcWidth: number;
  thumbnail: string;
  poster: string;
  dark: boolean;
  animated?: 'fountain' | 'lighthouse' | 'sail';
  /** 名片把文字直接写在画上：veil 是左侧衬底的 RGB，ink 是浅色画面上的文字色，均从各自的画面取色。 */
  veil: string;
  ink: string;
};

const backgrounds: Record<ProfileBackgroundId, ProfileBackground> = {
  [MEMBER_PROFILE_BACKGROUND_ID]: { src: sail, srcWidth: 1400, thumbnail: sail, poster: sail, dark: true, animated: 'sail', veil: '30, 0, 24', ink: '#fff' },
  background_mountains: {
    src: mountains,
    srcWidth: 1600,
    thumbnail: mountainsThumb,
    poster: mountainsPoster,
    dark: false,
    veil: '246, 243, 234',
    ink: '#1f3029',
  },
  background_sky: {
    src: sky,
    srcWidth: 1600,
    thumbnail: skyThumb,
    poster: skyPoster,
    dark: false,
    veil: '232, 240, 252',
    ink: '#1d2c4a',
  },
  background_coast: {
    src: coast,
    srcWidth: 1600,
    thumbnail: coastThumb,
    poster: coastPoster,
    dark: false,
    animated: 'lighthouse',
    veil: '255, 205, 166',
    ink: '#3d1f0f',
  },
  background_stars: {
    src: fountain,
    srcWidth: 1920,
    thumbnail: fountainThumb,
    poster: fountainPoster,
    dark: true,
    animated: 'fountain',
    veil: '12, 9, 28',
    ink: '#fff',
  },
};

export function profileBackground(id: unknown) {
  return isProfileBackgroundId(id) ? backgrounds[id] : null;
}

export function profileBackgroundAssetUrls(thumbnailsOnly = false) {
  return Object.values(backgrounds).flatMap((background) =>
    thumbnailsOnly ? [background.thumbnail] : [background.thumbnail, background.src],
  );
}
