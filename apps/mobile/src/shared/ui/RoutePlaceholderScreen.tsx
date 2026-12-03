import type { Href } from 'expo-router';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppScreen } from '@/shared/ui/AppScreen';
import { EmptyState } from '@/shared/ui/EmptyState';
import { colors, spacing } from '@/shared/theme/tokens';

export type RouteAction = { label: string; href: Href };

export function RoutePlaceholderScreen({
  title,
  description,
  actions = [],
}: {
  title: string;
  description: string;
  actions?: RouteAction[];
}) {
  return (
    <AppScreen>
      <View style={styles.container}>
        <Text style={styles.eyebrow}>LAST PROMISE</Text>
        <EmptyState title={title} description={description} />
        <View style={styles.actions}>
          {actions.map((action) => (
            <Link asChild href={action.href} key={`${action.label}:${action.href}`}>
              <Pressable accessibilityRole="link" style={styles.action}>
                <Text style={styles.actionLabel}>{action.label}</Text>
              </Pressable>
            </Link>
          ))}
        </View>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.page,
    width: '100%',
  },
  eyebrow: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 2.2,
  },
  actions: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    width: '100%',
  },
  action: {
    alignItems: 'center',
    borderColor: colors.accent,
    borderRadius: 4,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    maxWidth: 360,
    width: '100%',
  },
  actionLabel: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '600',
  },
});
