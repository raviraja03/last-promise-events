import { View } from 'react-native';

import { createStyles } from './theme';

/** Hairline separator (AppDivider). `inset` aligns it with list-row text. */
export function Divider({ inset = 0, spacing = 0 }: { inset?: number; spacing?: number }) {
  const styles = useStyles();
  return <View accessibilityElementsHidden importantForAccessibility="no" style={[styles.line, { marginLeft: inset, marginVertical: spacing }]} />;
}

const useStyles = createStyles((t) => ({ line: { backgroundColor: t.colors.border, height: t.borders.width, width: '100%' } }));
