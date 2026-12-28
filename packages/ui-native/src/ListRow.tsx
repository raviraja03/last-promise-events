import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { createStyles, useTheme } from './theme';

/** Settings-style row: leading icon, title, optional subtitle and value, chevron when pressable. */
export function ListRow({ title, subtitle, value, icon, onPress, destructive, trailing, accessibilityHint }: {
  title: string; subtitle?: string; value?: string; icon?: IconName; onPress?: () => void; destructive?: boolean; trailing?: ReactNode; accessibilityHint?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const content = (
    <>
      {icon ? <View style={styles.icon}><Icon color={destructive ? colors.danger : colors.text} name={icon} /></View> : null}
      <View style={styles.text}>
        <AppText tone={destructive ? 'danger' : 'text'} variant="body">{title}</AppText>
        {subtitle ? <AppText tone="muted" variant="bodySmall">{subtitle}</AppText> : null}
      </View>
      {value ? <AppText tone="muted" variant="bodySmall">{value}</AppText> : null}
      {trailing}
      {onPress && !trailing ? <Icon color={colors.textMuted} name="chevronRight" size="sm" /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable accessibilityHint={accessibilityHint} accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md, minHeight: accessibility.minTouchTarget + 8, paddingVertical: t.spacing.sm },
  pressed: { opacity: t.opacity.pressed },
  icon: { alignItems: 'center', width: 24 },
  text: { flex: 1, gap: 2 },
}));
