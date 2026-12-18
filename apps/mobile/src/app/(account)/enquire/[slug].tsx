import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { ApiError } from '@lp/api-client';
import { AppText, Button, ChipGroup, Notice, Screen, TextField, TextLink } from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useVendor } from '@/features/catalog/api';
import { useSendEnquiry } from '@/features/enquiries/api';
import { useEvents } from '@/features/events/api';
import { newIdempotencyKey } from '@/shared/api/apiClient';
import { formatDate } from '@/shared/format';
import { applyApiError } from '@/shared/forms';
import { QueryView } from '@/shared/ui/QueryView';

const schema = z.object({
  eventId: z.string().min(1, 'Choose the event this is for.'),
  vendorServiceId: z.string().optional(),
  message: z.string().trim().min(10, 'Tell the vendor a little about what you need (at least 10 characters).').max(5000),
});
type Form = z.input<typeof schema>;

export default function EnquireScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const vendor = useVendor(slug);
  const events = useEvents();
  const me = useMe();
  const [idempotencyKey] = useState(newIdempotencyKey);
  const send = useSendEnquiry(idempotencyKey);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, setValue, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { eventId: '', message: '' } });
  const openEvents = (events.data ?? []).filter((e) => e.status === 'PLANNING' || e.status === 'BOOKED');
  // Pre-select the newest event (for example one just created from this screen).
  const newestId = openEvents[0]?.id;
  useEffect(() => { if (newestId) setValue('eventId', newestId); }, [newestId, setValue]);

  const submit = handleSubmit(async (values) => {
    if (!vendor.data) return;
    setFormError(null);
    try {
      const enquiry = await send.mutateAsync({ businessId: vendor.data.id, eventId: values.eventId, message: values.message, ...(values.vendorServiceId ? { vendorServiceId: values.vendorServiceId } : {}) });
      router.replace({ pathname: '/enquiry/[id]', params: { id: enquiry.id } });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'ALREADY_EXISTS' && error.fields?.existingId?.[0]) {
        setFormError('You have already contacted this vendor about this event.');
        router.replace({ pathname: '/enquiry/[id]', params: { id: error.fields.existingId[0] } });
        return;
      }
      setFormError(applyApiError(error, setError, ['eventId', 'vendorServiceId', 'message']));
    }
  });

  if (me.data && !me.data.emailVerified) {
    return (
      <Screen align="top" edges={['bottom']}>
        <Notice message="Verify your email address before contacting vendors." />
        <Button label="Verify email" onPress={() => router.push({ pathname: '/verify-email', params: { email: me.data.email } })} />
      </Screen>
    );
  }

  return (
    <Screen align="top" edges={['bottom']}>
      <QueryView query={vendor}>
        {(v) => (
          <>
            <AppText accessibilityRole="header" variant="title">{v.displayName}</AppText>
            <AppText tone="muted" variant="bodySmall">Your name, email and phone are shared with this vendor so they can reply. There is no payment in the app; you agree terms directly with the vendor.</AppText>
            {formError ? <Notice message={formError} tone="error" /> : null}
            <QueryView query={events}>
              {() => openEvents.length ? (
                <Controller control={control} name="eventId" render={({ field }) => <ChipGroup label="Which event?" onChange={(id) => field.onChange(id ?? '')} options={openEvents.map((e) => ({ value: e.id, label: `${e.title} · ${formatDate(e.eventDate)}` }))} value={field.value || undefined} />} />
              ) : <Notice message="Add your event first so the vendor knows the date, city and guest count." />}
            </QueryView>
            {errors.eventId ? <AppText accessibilityRole="alert" style={{ color: '#F2A7A7' }} variant="bodySmall">{errors.eventId.message}</AppText> : null}
            <TextLink label="+ Add a new event" onPress={() => router.push({ pathname: '/event/new', params: { returnTo: slug } })} />
            {v.services.length ? (
              <Controller control={control} name="vendorServiceId" render={({ field }) => <ChipGroup allowClear label="Service (optional)" onChange={field.onChange} options={v.services.map((s) => ({ value: s.id, label: s.title }))} value={field.value} />} />
            ) : null}
            <Controller control={control} name="message" render={({ field }) => <TextField error={errors.message?.message} label="Message" multiline onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Share your vision, timings and anything specific you need." value={field.value} />} />
            <Button disabled={isSubmitting || !openEvents.length} label={isSubmitting ? 'Sending…' : 'Send enquiry'} onPress={() => void submit()} />
          </>
        )}
      </QueryView>
    </Screen>
  );
}
