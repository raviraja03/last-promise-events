import { View } from 'react-native';

import { AppImage } from './AppImage';
import { AppText } from './AppText';
import { createStyles } from './theme';

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Round image, or initials on a tonal disc when there is no image (AppAvatar). */
export function Avatar({ name, uri, size = 48 }: { name: string; uri?: string | null; size?: number }) {
  const styles = useStyles();
  const box = { borderRadius: size / 2, height: size, width: size };
  if (uri) return <AppImage alt={name} source={{ uri }} style={box} />;
  return (
    <View accessibilityLabel={name} accessible style={[styles.mark, box]}>
      <AppText style={{ fontSize: Math.round(size * 0.34), lineHeight: Math.round(size * 0.42) }} tone="accent" variant="label">{initials(name)}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  mark: { alignItems: 'center', backgroundColor: t.colors.surfaceSunken, borderColor: t.colors.border, borderWidth: t.borders.width, justifyContent: 'center' },
}));
