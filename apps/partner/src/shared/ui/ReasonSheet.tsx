import { useState } from 'react';

import { AppText, BottomSheet, Button, FormError, TextField } from '@lp/ui-native';

import { errorMessage } from '@/shared/api/apiClient';

/** Confirms a destructive action that needs a reason; the customer sees the reason. */
export function ReasonSheet({ visible, onClose, title, description, actionLabel, onSubmit }: { visible: boolean; onClose: () => void; title: string; description: string; actionLabel: string; onSubmit: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (reason.trim().length < 3) { setReasonError('Please give the customer a reason.'); return; }
    setBusy(true);
    setFormError(null);
    try {
      await onSubmit(reason.trim());
      setReason('');
      onClose();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet footer={<Button label={actionLabel} loading={busy} onPress={() => void submit()} variant="danger" />} onClose={onClose} title={title} visible={visible}>
      <AppText tone="muted" variant="bodySmall">{description}</AppText>
      {formError ? <FormError message={formError} /> : null}
      <TextField error={reasonError} label="Reason" multiline onChangeText={(text) => { setReason(text); setReasonError(undefined); }} value={reason} />
    </BottomSheet>
  );
}
