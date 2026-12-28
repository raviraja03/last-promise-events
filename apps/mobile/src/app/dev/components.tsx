import { useState, type PropsWithChildren } from 'react';
import { View } from 'react-native';

import { contrastRatio, palette, type ColorScheme, type ThemeColors, typography, type TypographyVariant } from '@lp/brand';
import {
  AppText, Avatar, Badge, Band, BottomSheet, Button, Card, Checkbox, Chip, ChipGroup, createStyles, DateField, Dialog, Divider,
  EmptyState, ErrorState, FormError, Icon, IconButton, ListRow, Logo, MetricCard, MonthCalendar, Notice, OfflineBanner,
  Screen, SearchBar, SectionHeader, Skeleton, SkeletonList, StatusTimeline, Tabs, TextField, TextLink, ThemeProvider,
  useTheme, useToast,
} from '@lp/ui-native';

/**
 * Development-only component library (Profile → Component library in dev builds). The route is
 * guarded by `__DEV__` in the root layout. Every value here is a labelled sample, not real data.
 */
export default function ComponentLibraryScreen() {
  const [scheme, setScheme] = useState<ColorScheme>(useTheme().scheme);
  return (
    <ThemeProvider scheme={scheme}>
      <Library scheme={scheme} setScheme={setScheme} />
    </ThemeProvider>
  );
}

function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <SectionHeader title={title} />
      {children}
    </View>
  );
}

const SEMANTIC: (keyof ThemeColors)[] = ['background', 'surface', 'surfaceSunken', 'band', 'text', 'textMuted', 'accent', 'accentDecor', 'primary', 'border', 'borderStrong', 'success', 'warning', 'danger'];

function Library({ scheme, setScheme }: { scheme: ColorScheme; setScheme: (s: ColorScheme) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [date, setDate] = useState('');
  const [check, setCheck] = useState(true);
  const [chip, setChip] = useState<string | undefined>('a');
  const [tab, setTab] = useState<'one' | 'two'>('one');
  const [text, setText] = useState('');

  return (
    <Screen edges={['bottom']}>
      <Notice message="Development build only. All content below is sample data for reviewing components." title="Component library" />
      <Tabs onChange={setScheme} options={[{ value: 'light', label: 'Light theme' }, { value: 'dark', label: 'Dark theme' }]} value={scheme} />

      <Section title="Colour">
        <View style={styles.swatches}>
          {SEMANTIC.map((key) => (
            <View key={key} style={styles.swatch}>
              <View style={[styles.chipColor, { backgroundColor: colors[key] }]} />
              <AppText variant="caption">{key}</AppText>
              <AppText tone="muted" variant="caption">{colors[key]}{key.startsWith('text') || key === 'accent' || ['success', 'warning', 'danger'].includes(key) ? ` · ${contrastRatio(colors[key], colors.background).toFixed(1)}:1` : ''}</AppText>
            </View>
          ))}
        </View>
        <View style={styles.swatches}>
          {(['gilt', 'champagne', 'terracotta', 'sage', 'sandstone', 'ivory', 'ink', 'charcoal'] as const).map((k) => (
            <View key={k} style={styles.swatch}><View style={[styles.chipColor, { backgroundColor: palette[k] }]} /><AppText variant="caption">{k}</AppText></View>
          ))}
        </View>
      </Section>

      <Section title="Typography">
        {(Object.keys(typography) as TypographyVariant[]).map((v) => <AppText key={v} variant={v}>{v} · Plan the moments ₹2,77,300</AppText>)}
      </Section>

      <Section title="Brand band">
        <Band><Logo style={styles.logo} /><AppText tone="accentOnBand" variant="eyebrow">Eyebrow on band</AppText><AppText tone="onBand" variant="title">Editorial headline</AppText><Button label="On band" variant="onBand" /><Button label="On band secondary" variant="onBandSecondary" /></Band>
      </Section>

      <Section title="Buttons">
        <Button label="Primary" onPress={() => toast.show('Primary pressed')} />
        <Button icon="plus" label="Secondary with icon" variant="secondary" />
        <Button label="Loading" loading />
        <Button disabled label="Disabled" />
        <Button label="Danger" variant="danger" />
        <Button label="Ghost" variant="ghost" />
        <View style={styles.row}>
          <IconButton icon="bell" label="Plain icon button" />
          <IconButton icon="filter" label="Tonal" variant="tonal" />
          <IconButton badge={3} icon="bell" label="With badge" variant="tonal" />
          <IconButton icon="heart" label="On image" variant="onImage" />
        </View>
        <TextLink icon="arrowRight" label="Text link" />
      </Section>

      <Section title="Inputs">
        <TextField hint="Helper text" label="Default" onChangeText={setText} placeholder="Placeholder" value={text} />
        <TextField error="This field has an error." label="Error" value="Wrong value" />
        <TextField editable={false} label="Disabled" optional value="Read only" />
        <SearchBar label="Search" onChangeText={setText} onClear={() => setText('')} value={text} />
        <DateField label="Date" onChange={setDate} optional value={date} />
        <Checkbox checked={check} label="Checkbox label" onChange={setCheck} />
        <Checkbox checked={false} error="Please accept to continue." label="Checkbox with error" onChange={() => undefined} />
        <FormError message="Form-level error message" />
      </Section>

      <Section title="Selection">
        <ChipGroup label="Chip group" onChange={setChip} options={[{ value: 'a', label: 'Selected' }, { value: 'b', label: 'Option' }, { value: 'c', label: 'Another' }]} value={chip} />
        <View style={styles.row}><Chip icon="location" label="Action chip" onPress={() => undefined} role="button" /></View>
        <Tabs onChange={setTab} options={[{ value: 'one', label: 'First', count: 2 }, { value: 'two', label: 'Second' }]} value={tab} />
      </Section>

      <Section title="Status">
        <View style={styles.row}>
          <Badge label="Neutral" /><Badge label="Accent" tone="accent" /><Badge label="Confirmed" tone="success" /><Badge label="Awaiting" tone="warning" /><Badge label="Declined" tone="danger" />
        </View>
        <Notice message="Informational notice." />
        <Notice message="Something succeeded." title="Success" tone="success" />
        <Notice message="Needs attention." title="Warning" tone="warning" />
        <Notice message="Something failed." title="Error" tone="error" />
        <StatusTimeline current={2} steps={[{ label: 'Done step' }, { label: 'Done step' }, { label: 'Active step', detail: 'Detail shown on the active step.' }, { label: 'Upcoming step' }]} />
      </Section>

      <Section title="Content">
        <Card><AppText variant="heading">Outlined card</AppText><AppText tone="muted" variant="bodySmall">Default surface with hairline.</AppText></Card>
        <Card variant="sunken"><AppText variant="heading">Sunken card</AppText></Card>
        <Card onPress={() => undefined}><AppText variant="heading">Pressable card</AppText></Card>
        <View style={styles.row}><Avatar name="Sample Vendor" /><Avatar name="Another Name" size={64} /></View>
        <View style={styles.row}><MetricCard caption="Sample value" label="Metric" value="12" /><MetricCard label="Unknown" value={null} /></View>
        <View>
          <ListRow icon="bell" onPress={() => undefined} title="List row" value="Value" />
          <Divider inset={40} />
          <ListRow icon="mail" subtitle="With subtitle" title="List row" />
          <Divider inset={40} />
          <ListRow destructive icon="trash" onPress={() => undefined} title="Destructive row" />
        </View>
        <Card><MonthCalendar marks={{}} minDate={undefined} onSelect={setDate} value={date || undefined} /></Card>
      </Section>

      <Section title="Feedback">
        <Skeleton height={20} width="60%" />
        <SkeletonList count={1} media />
        <OfflineBanner onRetry={() => undefined} visible />
        <EmptyState actionLabel="Action" description="Explains why this is empty and what to do next." onAction={() => undefined} title="Empty state" />
        <ErrorState message="Explains what failed." onAction={() => undefined} />
        <Button label="Show toast" onPress={() => toast.show('This is a toast')} variant="secondary" />
        <Button label="Open bottom sheet" onPress={() => setSheet(true)} variant="secondary" />
        <Button label="Open dialog" onPress={() => setDialog(true)} variant="secondary" />
      </Section>

      <View style={styles.row}><Icon name="sparkle" /><AppText tone="muted" variant="caption">Icons: SF Symbols (iOS) and Material Symbols (Android)</AppText></View>

      <BottomSheet footer={<Button label="Done" onPress={() => setSheet(false)} />} onClose={() => setSheet(false)} title="Bottom sheet" visible={sheet}>
        <AppText>Drag the handle down, tap outside or press back to close.</AppText>
      </BottomSheet>
      <Dialog actions={<><Button label="Confirm" onPress={() => setDialog(false)} /><Button label="Cancel" onPress={() => setDialog(false)} variant="ghost" /></>} message="Short decision with explicit actions." onClose={() => setDialog(false)} title="Dialog" visible={dialog} />
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  section: { gap: t.spacing.md },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md },
  swatch: { gap: 2, width: 96 },
  chipColor: { borderColor: t.colors.border, borderRadius: t.radii.sm, borderWidth: t.borders.width, height: 40 },
  row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
  logo: { height: 40, width: 128 },
}));
