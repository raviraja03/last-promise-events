import { NativeTabs } from 'expo-router/native-tabs';

import { fontFamilies } from '@lp/brand';
import { useTheme } from '@lp/ui-native';

import { useUnreadCount } from '@/features/inbox/api';

export default function TabsLayout() {
  const unread = useUnreadCount();
  const { colors } = useTheme();
  const label = { fontFamily: fontFamilies.medium, fontSize: 12 };
  return (
    <NativeTabs
      backgroundColor={colors.chrome}
      badgeBackgroundColor={colors.primary}
      iconColor={{ default: colors.textMuted, selected: colors.text }}
      indicatorColor={colors.chromeIndicator}
      labelStyle={{ default: { ...label, color: colors.textMuted }, selected: { ...label, color: colors.text } }}
      labelVisibilityMode="labeled"
      rippleColor={colors.surfaceSunken}
      tintColor={colors.text}
    >
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Icon md="home" sf={{ default: 'house', selected: 'house.fill' }} />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Icon md="search" sf="magnifyingglass" />
        <NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="events">
        <NativeTabs.Trigger.Icon md="calendar_month" sf={{ default: 'calendar', selected: 'calendar' }} />
        <NativeTabs.Trigger.Label>My Events</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox">
        <NativeTabs.Trigger.Icon md="chat" sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} />
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        {unread > 0 ? <NativeTabs.Trigger.Badge>{String(unread)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon md="person" sf={{ default: 'person', selected: 'person.fill' }} />
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
