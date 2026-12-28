import { Pressable, View } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { haptics } from './haptics';
import { Icon } from './Icon';
import { FormError } from './Notice';
import { createStyles, useTheme } from './theme';

/** Checkbox with its label as part of the 48pt touch target. */
export function Checkbox({ label, checked, onChange, error }: { label: string; checked: boolean; onChange: (checked: boolean) => void; error?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => { haptics.selection(); onChange(!checked); }}
        style={styles.row}
      >
        <View style={[styles.box, checked && styles.boxOn, error ? styles.boxError : null]}>
          {checked ? <Icon color={colors.onPrimary} name="check" size={14} /> : null}
        </View>
        <AppText style={styles.label} variant="bodySmall">{label}</AppText>
      </Pressable>
      {error ? <FormError message={error} /> : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  wrap: { gap: t.spacing.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md, minHeight: accessibility.minTouchTarget },
  box: { alignItems: 'center', backgroundColor: t.colors.surface, borderColor: t.colors.borderStrong, borderRadius: t.radii.sm, borderWidth: t.borders.strong, height: 24, justifyContent: 'center', width: 24 },
  boxOn: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  boxError: { borderColor: t.colors.danger },
  label: { flex: 1 },
}));
