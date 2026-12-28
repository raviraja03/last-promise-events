import { AppText, Badge, Card, Detail, Notice, Screen, SectionHeader, StatusTimeline } from '@lp/ui-native';

import { useVerification } from '@/features/business/api';
import { formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

const STEPS = [
  { label: 'Business added', detail: 'Your profile is saved as a draft.' },
  { label: 'Documents submitted', detail: 'Proof that the business is yours.' },
  { label: 'Reviewed by LAST PROMISE', detail: 'We check your documents and may ask for more.' },
  { label: 'Listed for customers', detail: 'Customers can find you and send enquiries.' },
] as const;
const STEP: Record<string, number> = { UNVERIFIED: 1, RESUBMISSION_REQUIRED: 1, REJECTED: 1, PENDING: 2, VERIFIED: STEPS.length };

/** Status only for now: submitting documents needs the file picker, which is not added yet. */
export function VerificationScreen() {
  const verification = useVerification();
  useRefreshOnFocus(verification);
  return (
    <Screen edges={['bottom']} onRefresh={() => void verification.refetch()} refreshing={verification.isRefetching}>
      <QueryView loadingLabel="Loading verification" query={verification}>
        {(v) => (
          <>
            <Badge label={statusLabel(v.status)} tone={statusTone(v.status)} />
            <AppText accessibilityRole="header" variant="title">{v.status === 'VERIFIED' ? "You're verified" : 'Get verified'}</AppText>
            {v.latest?.decisionReason && v.status !== 'VERIFIED' ? <Notice message={v.latest.decisionReason} title="From the reviewer" tone="warning" /> : null}
            {['UNVERIFIED', 'RESUBMISSION_REQUIRED', 'REJECTED'].includes(v.status) ? <Notice message="Submitting documents from the app is coming soon." /> : null}
            <Card><StatusTimeline current={STEP[v.status] ?? 1} steps={STEPS} /></Card>
            {v.latest ? (
              <>
                <SectionHeader title="Last submission" />
                <Card>
                  <Detail label="Sent" value={formatTimestamp(v.latest.createdAt)} />
                  <Detail label="Documents" value={String(v.latest.documents.length)} />
                  {v.latest.reviewedAt ? <Detail label="Reviewed" value={formatTimestamp(v.latest.reviewedAt)} /> : null}
                </Card>
              </>
            ) : null}
          </>
        )}
      </QueryView>
    </Screen>
  );
}
