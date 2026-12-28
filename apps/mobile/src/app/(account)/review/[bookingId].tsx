import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { accessibility } from '@lp/brand';
import { AppText, Button, createStyles, haptics, Notice, Screen, TextField, useTheme, useToast } from '@lp/ui-native';

import { useSubmitReview } from '@/features/bookings/api';
import { errorMessage } from '@/shared/api/apiClient';

const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

export default function ReviewScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const submit = useSubmitReview(bookingId);
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  function send() {
    if (!rating) { setError('Choose a rating from 1 to 5 stars.'); return; }
    setError(null);
    submit.mutate({ rating, ...(title.trim() ? { title: title.trim() } : {}), ...(body.trim() ? { body: body.trim() } : {}) }, {
      onSuccess: () => { toast.show('Thank you. Your review will appear once it is approved.'); router.back(); },
      onError: (e) => setError(errorMessage(e)),
    });
  }

  return (
    <Screen edges={['bottom']} footer={<Button label="Submit review" loading={submit.isPending} onPress={send} size="lg" />}>
      <AppText accessibilityRole="header" variant="title">How was it?</AppText>
      <AppText tone="muted">Reviews are checked by the LAST PROMISE team before they are published.</AppText>
      {error ? <Notice message={error} tone="error" /> : null}
      <View accessibilityLabel="Rating" accessibilityRole="radiogroup" style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable accessibilityLabel={`${n} star${n > 1 ? 's' : ''}, ${WORDS[n]}`} accessibilityRole="radio" accessibilityState={{ checked: rating === n }} key={n} onPress={() => { haptics.selection(); setRating(n); }} style={styles.star}>
            <AppText importantForAccessibility="no" style={{ color: n <= rating ? colors.accentDecor : colors.borderStrong, fontSize: 40, lineHeight: 48 }}>★</AppText>
          </Pressable>
        ))}
      </View>
      <AppText accessibilityLiveRegion="polite" align="center" tone="muted" variant="bodySmall">{rating ? WORDS[rating] : 'Tap a star to rate'}</AppText>
      <TextField label="Title" maxLength={160} onChangeText={setTitle} optional placeholder="A beautiful mandap" value={title} />
      <TextField label="Your review" maxLength={3000} multiline onChangeText={setBody} optional placeholder="What stood out? Would you recommend them?" value={body} />
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  stars: { flexDirection: 'row', gap: t.spacing.xs, justifyContent: 'center', marginTop: t.spacing.md },
  star: { alignItems: 'center', justifyContent: 'center', minHeight: accessibility.minTouchTarget + 8, minWidth: accessibility.minTouchTarget + 8 },
}));
