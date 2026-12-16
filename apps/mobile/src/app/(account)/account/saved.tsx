import { EmptyState, Screen } from '@lp/ui-native';

import { useSavedVendors } from '@/features/catalog/api';
import { QueryView } from '@/shared/ui/QueryView';
import { VendorCardView } from '@/shared/ui/VendorCardView';

export default function SavedVendorsScreen() {
  const saved = useSavedVendors(true);
  return (
    <Screen align="top" edges={['bottom']} onRefresh={() => void saved.refetch()} refreshing={saved.isRefetching}>
      <QueryView query={saved}>
        {(items) => items.length ? items.map((v) => <VendorCardView key={v.id} vendor={v} />) : <EmptyState description="Tap ♡ Save on a vendor to keep them here." title="No saved vendors" />}
      </QueryView>
    </Screen>
  );
}
