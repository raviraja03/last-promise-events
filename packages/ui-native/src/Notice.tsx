import { View } from 'react-native';

import { AppText, type TextTone } from './AppText';
import { Icon, type IconName } from './Icon';
import { createStyles, useTheme } from './theme';

type Tone = 'info' | 'success' | 'warning' | 'error';
const ICON: Record<Tone, IconName> = { info: 'info', success: 'check', warning: 'warning', error: 'warning' };
const TEXT: Record<Tone, TextTone> = { info: 'text', success: 'success', warning: 'warning', error: 'danger' };

/** Inline message with icon on a tinted surface. Errors are announced (role alert). */
export function Notice({ message, title, tone = 'info' }: { message: string; title?: string; tone?: Tone }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const iconColor = { info: colors.textMuted, success: colors.success, warning: colors.warning, error: colors.danger }[tone];
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole={tone === 'error' ? 'alert' : 'text'} style={[styles.notice, styles[tone]]}>
      <Icon color={iconColor} name={ICON[tone]} size="sm" />
      <View style={styles.body}>
        {title ? <AppText tone={TEXT[tone]} variant="heading">{title}</AppText> : null}
        <AppText tone={tone === 'info' ? 'text' : TEXT[tone]} variant="bodySmall">{message}</AppText>
      </View>
    </View>
  );
}

/** Form-level or field-level error (FormError). */
export function FormError({ message }: { message: string }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 6 }}>
      <View style={{ paddingTop: 2 }}><Icon color={colors.danger} name="warning" size={14} /></View>
      <AppText style={{ flex: 1 }} tone="danger" variant="bodySmall">{message}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  notice: { alignItems: 'flex-start', borderRadius: t.radii.md, flexDirection: 'row', gap: t.spacing.sm, padding: t.spacing.md, width: '100%' },
  body: { flex: 1, gap: 2 },
  info: { backgroundColor: t.colors.surfaceSunken },
  success: { backgroundColor: t.colors.successSurface },
  warning: { backgroundColor: t.colors.warningSurface },
  error: { backgroundColor: t.colors.dangerSurface },
}));
