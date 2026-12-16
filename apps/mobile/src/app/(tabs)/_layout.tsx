import { NativeTabs } from 'expo-router/native-tabs';

import { colors, palette } from '@lp/brand';

import { useUnreadCount } from '@/features/inbox/api';

export default function TabsLayout() {
  const unread = useUnreadCount();
  return (
    <NativeTabs backgroundColor={palette.charcoal} iconColor={{ default: palette.stone, selected: colors.accent }} labelStyle={{ default: { color: palette.stone }, selected: { color: colors.accent } }} indicatorColor="rgba(214, 173, 96, 0.18)" labelVisibilityMode="labeled" rippleColor="rgba(214, 173, 96, 0.25)" tintColor={colors.accent}>
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Icon md="home" sf={{ default: 'house', selected: 'house.fill' }} />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Icon md="search" sf="magnifyingglass" />
        <NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="events">
        <NativeTabs.Trigger.Icon md="event" sf={{ default: 'calendar', selected: 'calendar' }} />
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
