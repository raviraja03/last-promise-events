import { View } from 'react-native';
import { router } from 'expo-router';

import type { VendorServiceView } from '@lp/contracts';
import { AppText, Badge, Button, Card, createStyles, EmptyState, Screen } from '@lp/ui-native';

import { useCan } from '@/features/business/api';
import { useServices } from '@/features/services/api';
import { formatMoney, statusLabel, statusTone } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

function priceText(s: VendorServiceView) {
  if (s.pricingType === 'ON_REQUEST' || !s.priceMin) return 'Price on request';
  const amount = s.pricingType === 'RANGE' && s.priceMax ? `${formatMoney(s.priceMin)} – ${formatMoney(s.priceMax)}` : `${s.pricingType === 'STARTING_FROM' ? 'From ' : ''}${formatMoney(s.priceMin)}`;
  return s.priceUnit ? `${amount} ${statusLabel(s.priceUnit)}` : amount;
}

export function ServicesScreen() {
  const styles = useStyles();
  const services = useServices();
  const canManage = useCan('services.manage');
  useRefreshOnFocus(services);
  return (
    <Screen edges={['bottom']} footer={canManage ? <Button icon="plus" label="Add a service" onPress={() => router.push('/services/new')} /> : undefined} onRefresh={() => void services.refetch()} refreshing={services.isRefetching}>
      <QueryView loadingLabel="Loading services" query={services}>
        {(items) => items.length ? items.map((s) => (
          <Card accessibilityLabel={`${s.title}, ${priceText(s)}, ${statusLabel(s.status)}`} key={s.id} onPress={canManage ? () => router.push({ pathname: '/services/[id]', params: { id: s.id } }) : undefined}>
            <View style={styles.row}>
              <AppText style={styles.flex} variant="heading">{s.title}</AppText>
              <Badge label={statusLabel(s.status)} tone={statusTone(s.status)} />
            </View>
            <AppText variant="bodySmall">{priceText(s)}</AppText>
            {s.description ? <AppText numberOfLines={2} tone="muted" variant="bodySmall">{s.description}</AppText> : null}
          </Card>
        )) : <EmptyState description="Add what you offer with a price. You can also use services to fill in quotations quickly." icon="briefcase" title="No services yet" />}
      </QueryView>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm },
  flex: { flex: 1 },
}));
