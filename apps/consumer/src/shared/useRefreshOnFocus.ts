import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

type Refetchable = { refetch: () => unknown; dataUpdatedAt: number; isFetching: boolean };

/**
 * Refetches the given queries when the screen regains focus (for example returning from a detail
 * screen or switching tabs), so statuses changed elsewhere are shown. Skips the first focus and
 * data fetched in the last few seconds.
 */
export function useRefreshOnFocus(...queries: Refetchable[]) {
  const latest = useRef(queries);
  useEffect(() => { latest.current = queries; });
  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    for (const query of latest.current) {
      // dataUpdatedAt 0: never loaded (for example disabled for guests), so leave it alone.
      if (query.dataUpdatedAt > 0 && !query.isFetching && Date.now() - query.dataUpdatedAt > 3_000) void query.refetch();
    }
  }, []));
}
