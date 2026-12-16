import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { accessibility, spacing } from '@lp/brand';
import { AppText, Button, Notice, Screen, TextField } from '@lp/ui-native';

import { useSubmitReview } from '@/features/bookings/api';
import { errorMessage } from '@/shared/api/apiClient';

export default function ReviewScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const submit = useSubmitReview(bookingId);
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  function send() {
    if (!rating) { setError('Choose a rating from 1 to 5 stars.'); return; }
    setError(null);
    submit.mutate({ rating, ...(title.trim() ? { title: title.trim() } : {}), ...(body.trim() ? { body: body.trim() } : {}) }, { onSuccess: () => router.back(), onError: (e) => setError(errorMessage(e)) });
  }

  return (
    <Screen align="top" edges={['bottom']}>
      <AppText tone="muted">Reviews are checked by the LAST PROMISE team before they are published.</AppText>
      {error ? <Notice message={error} tone="error" /> : null}
      <View accessibilityLabel="Rating" accessibilityRole="radiogroup" style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} accessibilityRole="radio" accessibilityState={{ checked: rating === n }} key={n} onPress={() => setRating(n)} style={styles.star}>
            <AppText tone="accent" variant="display">{n <= rating ? '★' : '☆'}</AppText>
          </Pressable>
        ))}
      </View>
      <TextField label="Title (optional)" maxLength={160} onChangeText={setTitle} value={title} />
      <TextField label="Your review (optional)" maxLength={3000} multiline onChangeText={setBody} value={body} />
      <Button disabled={submit.isPending} label={submit.isPending ? 'Submitting…' : 'Submit review'} onPress={send} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
  star: { alignItems: 'center', justifyContent: 'center', minHeight: accessibility.minTouchTarget, minWidth: accessibility.minTouchTarget },
});
