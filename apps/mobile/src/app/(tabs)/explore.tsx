import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@lp/brand';
import { AppText, ChipGroup, EmptyState, ErrorState, LoadingState, TextField, TextLink } from '@lp/ui-native';

import { useCategories, useVendorSearch } from '@/features/catalog/api';
import { errorMessage } from '@/shared/api/apiClient';
import { VendorCardView } from '@/shared/ui/VendorCardView';

function useDebounced<T>(value: T, ms = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const t = setTimeout(() => setDebounced(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return debounced;
}

const ALL = '__all__';

export default function ExploreScreen() {
  const params = useLocalSearchParams<{ category?: string }>();
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [showCity, setShowCity] = useState(false);
  const [category, setCategory] = useState<string | undefined>(params.category);
  // A category chosen on Home arrives as a route param; adopt it when it changes.
  const [lastParam, setLastParam] = useState(params.category);
  if (params.category !== lastParam) {
    setLastParam(params.category);
    if (params.category) setCategory(params.category);
  }

  const filters = { q: useDebounced(q.trim()) || undefined, city: useDebounced(city.trim()) || undefined, category };
  const categories = useCategories();
  const search = useVendorSearch(filters);
  const vendors = search.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(filters.q || filters.city || category);

  function clearFilters() {
    setQ('');
    setCity('');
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
        ListEmptyComponent={search.isPending ? <LoadingState label="Finding vendors" /> : search.isError ? <ErrorState message={errorMessage(search.error)} onAction={() => void search.refetch()} /> : (
          <View>
            <EmptyState description={filtered ? 'Try another search, city or category.' : 'Verified vendors will appear here as they join.'} title="No vendors found" />
            {filtered ? <TextLink accessibilityRole="button" label="Clear filters" onPress={clearFilters} /> : null}
          </View>
        )}
        ListFooterComponent={search.isFetchingNextPage ? <ActivityIndicator color={colors.accent} /> : undefined}
        ListHeaderComponent={
          <View style={styles.header}>
            <AppText tone="accent" variant="eyebrow">VERIFIED VENDORS</AppText>
            <AppText accessibilityRole="header" variant="title">Explore</AppText>
            <TextField autoCorrect={false} label="Search" onChangeText={setQ} placeholder="Florals, photographers, venues…" returnKeyType="search" value={q} />
            {categories.data ? (
              <ChipGroup
                onChange={(v) => setCategory(v === ALL ? undefined : v)}
                options={[{ value: ALL, label: 'All' }, ...categories.data.map((c) => ({ value: c.slug, label: c.name }))]}
                scroll
                value={category ?? ALL}
              />
            ) : null}
            {showCity || city ? (
              <TextField autoCorrect={false} label="City" onChangeText={setCity} placeholder="Jaipur, Udaipur, Mumbai…" value={city} />
            ) : <TextLink accessibilityRole="button" label="+ Filter by city" onPress={() => setShowCity(true)} />}
            {!search.isPending && vendors.length ? (
              <View style={styles.resultRow}>
                <AppText tone="muted" variant="bodySmall">{vendors.length}{search.hasNextPage ? '+' : ''} vendor{vendors.length === 1 ? '' : 's'}</AppText>
                {filtered ? <TextLink accessibilityRole="button" label="Clear filters" onPress={clearFilters} /> : null}
              </View>
            ) : null}
          </View>
        }
        onEndReached={() => { if (search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage(); }}
        onEndReachedThreshold={0.5}
        onRefresh={() => void search.refetch()}
        refreshing={search.isRefetching && !search.isFetchingNextPage}
        renderItem={({ item }) => <VendorCardView vendor={item} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 },
  list: { gap: spacing.md, padding: spacing.lg },
  header: { gap: spacing.md },
  resultRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
});
