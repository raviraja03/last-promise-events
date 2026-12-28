import { NativeTabs } from 'expo-router/native-tabs';

import { fontFamilies } from '@lp/brand';
import { useTheme } from '@lp/ui-native';

import { useDashboard } from '@/features/dashboard/api';
import { useUnreadCount } from '@/features/inbox/api';

export default function TabsLayout() {
  const unread = useUnreadCount();
  const dashboard = useDashboard();
  const newLeads = dashboard.data?.newLeads ?? 0;
  const toConfirm = dashboard.data?.pendingBookings ?? 0;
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
      <NativeTabs.Trigger name="dashboard">
        <NativeTabs.Trigger.Icon md="dashboard" sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }} />
        <NativeTabs.Trigger.Label>Overview</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="leads">
        <NativeTabs.Trigger.Icon md="person_search" sf={{ default: 'person.crop.circle.badge.questionmark', selected: 'person.crop.circle.badge.questionmark.fill' }} />
        <NativeTabs.Trigger.Label>Leads</NativeTabs.Trigger.Label>
        {newLeads > 0 ? <NativeTabs.Trigger.Badge>{String(newLeads)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="bookings">
        <NativeTabs.Trigger.Icon md="calendar_month" sf="calendar" />
        <NativeTabs.Trigger.Label>Bookings</NativeTabs.Trigger.Label>
        {toConfirm > 0 ? <NativeTabs.Trigger.Badge>{String(toConfirm)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox">
        <NativeTabs.Trigger.Icon md="chat" sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} />
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        {unread > 0 ? <NativeTabs.Trigger.Badge>{String(unread)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Icon md="menu" sf="ellipsis" />
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
