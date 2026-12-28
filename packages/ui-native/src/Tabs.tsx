import { Pressable, View } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { haptics } from './haptics';
import { createStyles } from './theme';

export type TabOption<T extends string> = { value: T; label: string; count?: number };

/** In-page segmented tabs with an underline (AppTabs). */
export function Tabs<T extends string>({ options, value, onChange }: { options: readonly TabOption<T>[]; value: T; onChange: (v: T) => void }) {
  const styles = useStyles();
  return (
    <View accessibilityRole="tablist" style={styles.bar}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            accessibilityLabel={o.count ? `${o.label}, ${o.count}` : o.label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            key={o.value}
            onPress={() => { if (!selected) { haptics.selection(); onChange(o.value); } }}
            style={[styles.tab, selected && styles.selected]}
          >
            <AppText tone={selected ? 'text' : 'muted'} variant="label">{o.label}{o.count ? `  ${o.count}` : ''}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  bar: { borderBottomColor: t.colors.border, borderBottomWidth: t.borders.width, flexDirection: 'row', gap: t.spacing.lg, width: '100%' },
  tab: { borderBottomColor: 'transparent', borderBottomWidth: 2, justifyContent: 'center', marginBottom: -1, minHeight: accessibility.minTouchTarget },
  selected: { borderBottomColor: t.colors.text },
}));
