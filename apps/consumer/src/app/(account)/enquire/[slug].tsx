import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { ApiError } from '@lp/api-client';
import { AppText, Avatar, Button, ChipGroup, createStyles, FormError, Icon, Notice, Screen, TextField, TextLink, useTheme, useToast } from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useVendor } from '@/features/catalog/api';
import { useSendEnquiry } from '@/features/enquiries/api';
import { useEvents } from '@/features/events/api';
import { mediaUrl, newIdempotencyKey } from '@/shared/api/apiClient';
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
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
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
      toast.show(`Enquiry sent to ${vendor.data.displayName}`);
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
      <Screen edges={['bottom']}>
        <Notice message="Verify your email address before contacting vendors. We sent a 6-digit code when you registered." title="One step left" tone="warning" />
        <Button label="Verify email" onPress={() => router.push({ pathname: '/verify-email', params: { email: me.data.email } })} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']} footer={vendor.data ? <Button disabled={!openEvents.length} label="Send enquiry" loading={isSubmitting} onPress={() => void submit()} size="lg" /> : undefined}>
      <QueryView query={vendor}>
        {(v) => (
          <>
            <View style={styles.vendor}>
              <Avatar name={v.displayName} size={48} uri={mediaUrl(v.logoUrl)} />
              <View style={styles.flex}>
                <AppText tone="muted" variant="caption">Enquiry to</AppText>
                <AppText accessibilityRole="header" variant="headline">{v.displayName}</AppText>
              </View>
            </View>
            {formError ? <Notice message={formError} tone="error" /> : null}

            <AppText tone="accent" variant="eyebrow">1 · Which event?</AppText>
            <QueryView query={events}>
              {() => openEvents.length ? (
                <Controller control={control} name="eventId" render={({ field }) => (
                  <View accessibilityRole="radiogroup" style={styles.options}>
                    {openEvents.map((e) => {
                      const selected = field.value === e.id;
                      return (
                        <Pressable accessibilityLabel={`${e.title}, ${formatDate(e.eventDate)}, ${e.city}`} accessibilityRole="radio" accessibilityState={{ checked: selected }} key={e.id} onPress={() => field.onChange(e.id)} style={[styles.option, selected && styles.optionOn]}>
                          <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
                          <View style={styles.flex}>
                            <AppText variant="heading">{e.title}</AppText>
                            <AppText tone="muted" variant="bodySmall">{formatDate(e.eventDate)} · {e.city}{e.expectedGuests ? ` · ${e.expectedGuests} guests` : ''}</AppText>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                )} />
              ) : <Notice message="Add your event first so the vendor knows the date, city and guest count." />}
            </QueryView>
            {errors.eventId ? <FormError message={errors.eventId.message ?? ''} /> : null}
            <TextLink icon="plus" label="Add a new event" onPress={() => router.push({ pathname: '/event/new', params: { returnTo: slug } })} />

            {v.services.length ? (
              <>
                <AppText tone="accent" variant="eyebrow">2 · Service</AppText>
                <Controller control={control} name="vendorServiceId" render={({ field }) => <ChipGroup allowClear label="Optional. Choose one if you know what you need." onChange={field.onChange} options={v.services.map((s) => ({ value: s.id, label: s.title }))} value={field.value} />} />
              </>
            ) : null}

            <AppText tone="accent" variant="eyebrow">{v.services.length ? '3' : '2'} · Your message</AppText>
            <Controller control={control} name="message" render={({ field }) => <TextField error={errors.message?.message} label="Message" multiline onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Share your vision, timings and anything specific you need." value={field.value} />} />
            <View style={styles.privacy}>
              <Icon color={colors.textMuted} name="shield" size="sm" />
              <AppText style={styles.flex} tone="muted" variant="bodySmall">Your name, email and phone are shared with this vendor so they can reply. No payment is taken in the app.</AppText>
            </View>
          </>
        )}
      </QueryView>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  vendor: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md, marginBottom: t.spacing.sm },
  flex: { flex: 1, gap: 2 },
  options: { gap: t.spacing.sm },
  option: { alignItems: 'center', backgroundColor: t.colors.surface, borderColor: t.colors.border, borderRadius: t.radii.md, borderWidth: t.borders.width, flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md },
  optionOn: { borderColor: t.colors.text, borderWidth: t.borders.strong },
  radio: { alignItems: 'center', borderColor: t.colors.borderStrong, borderRadius: t.radii.full, borderWidth: t.borders.strong, height: 22, justifyContent: 'center', width: 22 },
  radioOn: { borderColor: t.colors.text },
  radioDot: { backgroundColor: t.colors.text, borderRadius: t.radii.full, height: 10, width: 10 },
  privacy: { alignItems: 'flex-start', flexDirection: 'row', gap: t.spacing.sm },
}));
