import { router } from 'expo-router';

import { EmptyState, Screen } from '@lp/ui-native';

import { useSavedVendors } from '@/features/catalog/api';
import { VendorCard } from '@/shared/ui/cards';
import { QueryView } from '@/shared/ui/QueryView';

export default function SavedVendorsScreen() {
  const saved = useSavedVendors(true);
  return (
    <Screen edges={['bottom']} onRefresh={() => void saved.refetch()} refreshing={saved.isRefetching}>
      <QueryView loadingLabel="Loading saved vendors" query={saved}>
        {(items) => items.length ? items.map((v) => <VendorCard key={v.id} vendor={v} />)
          : <EmptyState actionLabel="Explore vendors" description="Tap the heart on a vendor's profile to keep them here for later." icon="heart" onAction={() => router.push('/explore')} title="No saved vendors yet" />}
      </QueryView>
    </Screen>
  );
}
