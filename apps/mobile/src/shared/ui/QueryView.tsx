import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { ErrorState, LoadingState } from '@lp/ui-native';

import { errorMessage } from '@/shared/api/apiClient';

/** Loading and error states for a query; renders `children(data)` once loaded. */
export function QueryView<T>({ query, children, loadingLabel = 'Loading' }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; loadingLabel?: string }) {
  if (query.isPending) return <LoadingState label={loadingLabel} />;
  if (query.isError) return <ErrorState message={errorMessage(query.error)} onAction={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}
