import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { ErrorState, SkeletonList } from '@lp/ui-native';

import { errorMessage } from '@/shared/api/apiClient';

/** Skeleton while loading, error with retry on failure, then `children(data)`. */
export function QueryView<T>({ query, children, loadingLabel = 'Loading' }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; loadingLabel?: string }) {
  if (query.isPending) return <SkeletonList count={3} label={loadingLabel} />;
  if (query.isError) return <ErrorState message={errorMessage(query.error)} onAction={() => void query.refetch()} title="Couldn't load this" />;
  return <>{children(query.data)}</>;
}
