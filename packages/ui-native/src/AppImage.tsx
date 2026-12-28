import { Image, type ImageProps } from 'expo-image';
import { useReducedMotion } from 'react-native-reanimated';

import { durations } from '@lp/brand';

import { useTheme } from './theme';

export type AppImageProps = Omit<ImageProps, 'accessibilityLabel' | 'alt'> & {
  /** Describe meaningful images; pass `decorative` for purely visual ones. */
  alt?: string;
  decorative?: boolean;
};

/**
 * Image with memory+disk caching, a tonal placeholder and a short fade-in (none with reduce
 * motion). Built on expo-image.
 */
export function AppImage({ alt, decorative, style, transition, ...props }: AppImageProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Image
      accessibilityIgnoresInvertColors
      accessibilityLabel={decorative ? undefined : alt}
      accessible={!decorative}
      cachePolicy="memory-disk"
      contentFit="cover"
      transition={reduced ? 0 : transition ?? durations.base}
      {...props}
      style={[{ backgroundColor: colors.skeleton }, style]}
    />
  );
}
