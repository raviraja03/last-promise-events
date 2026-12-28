import type { ReactNode } from 'react';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { View } from 'react-native';

import type { Page } from '@lp/contracts';
import { Button, createStyles, ErrorState, SkeletonList } from '@lp/ui-native';

import { errorMessage } from '@/shared/api/apiClient';

/** Loading, error, empty and "Show more" states for a cursor-paged list. */
export function PagedList<T extends { id: string }>({ query, renderItem, empty, loadingLabel }: { query: UseInfiniteQueryResult<InfiniteData<Page<T>>>; renderItem: (item: T) => ReactNode; empty: ReactNode; loadingLabel: string }) {
  const styles = useStyles();
  if (query.isPending) return <SkeletonList count={3} label={loadingLabel} />;
  if (query.isError && !query.data) return <ErrorState message={errorMessage(query.error)} onAction={() => void query.refetch()} title="Couldn't load this" />;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (!items.length) return <>{empty}</>;
  return (
    <View style={styles.list}>
      {items.map((item) => <View key={item.id}>{renderItem(item)}</View>)}
      {query.hasNextPage ? <Button label="Show more" loading={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} variant="secondary" /> : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({ list: { gap: t.spacing.md } }));
