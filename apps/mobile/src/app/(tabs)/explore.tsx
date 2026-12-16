import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@lp/brand';
import { AppText, ChipGroup, EmptyState, ErrorState, LoadingState, TextField } from '@lp/ui-native';

import { useCategories, useVendorSearch } from '@/features/catalog/api';
import { errorMessage } from '@/shared/api/apiClient';
import { VendorCardView } from '@/shared/ui/VendorCardView';

function useDebounced<T>(value: T, ms = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const t = setTimeout(() => setDebounced(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return debounced;
}

export default function ExploreScreen() {
  const params = useLocalSearchParams<{ category?: string }>();
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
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

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <FlatList
        contentContainerStyle={styles.list}
        data={vendors}
        keyExtractor={(v) => v.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={search.isPending ? <LoadingState label="Finding vendors" /> : search.isError ? <ErrorState message={errorMessage(search.error)} onAction={() => void search.refetch()} /> : <EmptyState description="Try another search, city or category." title="No vendors found" />}
        ListFooterComponent={search.isFetchingNextPage ? <ActivityIndicator color={colors.accent} /> : undefined}
        ListHeaderComponent={
          <View style={styles.header}>
            <AppText accessibilityRole="header" variant="title">Explore</AppText>
            <TextField autoCorrect={false} label="Search" onChangeText={setQ} placeholder="Florals, photographers, venues…" returnKeyType="search" value={q} />
            <TextField autoCorrect={false} label="City" onChangeText={setCity} placeholder="Any city" value={city} />
            {categories.data ? <ChipGroup allowClear label="Category" onChange={setCategory} options={categories.data.map((c) => ({ value: c.slug, label: c.name }))} value={category} /> : null}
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
  header: { gap: spacing.md, marginBottom: spacing.sm },
});
