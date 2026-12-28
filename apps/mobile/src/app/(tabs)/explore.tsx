import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText, BottomSheet, Button, Chip, ChipGroup, createStyles, EmptyState, ErrorState, IconButton, PageHeader,
  SearchBar, SkeletonList, TextField, TextLink, useTheme,
} from '@lp/ui-native';

import { useCategories, useVendorSearch } from '@/features/catalog/api';
import { errorMessage } from '@/shared/api/apiClient';
import { VendorCard } from '@/shared/ui/cards';

function useDebounced<T>(value: T, ms = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const t = setTimeout(() => setDebounced(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return debounced;
}

const ALL = '__all__';

export default function ExploreScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ category?: string }>();
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [cityDraft, setCityDraft] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [category, setCategory] = useState<string | undefined>(params.category);
  // A category chosen on Home arrives as a route param; adopt it when it changes.
  const [lastParam, setLastParam] = useState(params.category);
  if (params.category !== lastParam) {
    setLastParam(params.category);
    if (params.category) setCategory(params.category);
  }

  const filters = { q: useDebounced(q.trim()) || undefined, city: city.trim() || undefined, category };
  const categories = useCategories();
  const search = useVendorSearch(filters);
  const vendors = search.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(filters.q || filters.city || category);

  function clearFilters() {
    setQ('');
    setCity('');
    setCityDraft('');
    setCategory(undefined);
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <FlatList
        contentContainerStyle={styles.list}
        data={vendors}
        keyExtractor={(v) => v.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={search.isPending ? <SkeletonList count={4} label="Finding vendors" /> : search.isError ? <ErrorState message={errorMessage(search.error)} onAction={() => void search.refetch()} title="Couldn't load vendors" /> : (
          <EmptyState
            actionLabel={filtered ? 'Clear filters' : undefined}
            description={filtered ? 'Try another search, city or category.' : 'Verified vendors will appear here as they join.'}
            icon="search"
            onAction={filtered ? clearFilters : undefined}
            title="No vendors found"
          />
        )}
        ListFooterComponent={search.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={styles.more} /> : undefined}
        ListHeaderComponent={
          <View style={styles.header}>
            <PageHeader eyebrow="Verified vendors" title="Explore" />
            <View style={styles.searchRow}>
              <View style={styles.flex}>
                <SearchBar label="Search vendors" onChangeText={setQ} onClear={() => setQ('')} placeholder="Florists, venues, photographers…" value={q} />
              </View>
              <IconButton badge={city ? 1 : undefined} icon="filter" label="Filters" onPress={() => { setCityDraft(city); setFiltersOpen(true); }} variant="tonal" />
            </View>
            {categories.data ? (
              <ChipGroup
                onChange={(v) => setCategory(v === ALL ? undefined : v)}
                options={[{ value: ALL, label: 'All' }, ...categories.data.map((c) => ({ value: c.slug, label: c.name }))]}
                scroll
                value={category ?? ALL}
              />
            ) : null}
            {city ? <View style={styles.applied}><Chip icon="location" label={city} onPress={() => setCity('')} role="button" /><AppText tone="muted" variant="caption">Tap to remove</AppText></View> : null}
            {!search.isPending && vendors.length ? (
              <View style={styles.resultRow}>
                <AppText accessibilityLiveRegion="polite" tone="muted" variant="bodySmall">{vendors.length}{search.hasNextPage ? '+' : ''} verified vendor{vendors.length === 1 ? '' : 's'}</AppText>
                {filtered ? <TextLink accessibilityRole="button" label="Clear filters" onPress={clearFilters} /> : null}
              </View>
            ) : null}
          </View>
        }
        onEndReached={() => { if (search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage(); }}
        onEndReachedThreshold={0.5}
        onRefresh={() => void search.refetch()}
        refreshing={search.isRefetching && !search.isFetchingNextPage}
        renderItem={({ item }) => <VendorCard vendor={item} />}
      />
      <BottomSheet
        footer={<Button label="Show vendors" onPress={() => { setCity(cityDraft.trim()); setFiltersOpen(false); }} />}
        onClose={() => setFiltersOpen(false)}
        title="Filters"
        visible={filtersOpen}
      >
        <TextField autoCorrect={false} label="City" onChangeText={setCityDraft} onSubmitEditing={() => { setCity(cityDraft.trim()); setFiltersOpen(false); }} placeholder="Jaipur, Udaipur, Mumbai…" returnKeyType="done" value={cityDraft} />
        <AppText tone="muted" variant="bodySmall">Vendors based in or travelling to this city.</AppText>
      </BottomSheet>
    </SafeAreaView>
  );
}

const useStyles = createStyles((t) => ({
  safe: { backgroundColor: t.colors.background, flex: 1 },
  list: { alignSelf: 'center', gap: t.spacing.md, maxWidth: t.layout.maxContentWidth, paddingBottom: t.spacing.xxl, paddingHorizontal: t.spacing.gutter, width: '100%' },
  header: { gap: t.spacing.md, paddingTop: t.spacing.md },
  searchRow: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm },
  flex: { flex: 1 },
  applied: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm },
  resultRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 32 },
  more: { marginVertical: t.spacing.md },
}));
