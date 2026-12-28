import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { iconSizes } from '@lp/brand';

import { useTheme } from './theme';

/**
 * The one icon set for both apps: SF Symbols on iOS and Material Symbols on Android, through
 * expo-symbols. Add names here rather than using emoji or ad-hoc glyphs.
 */
type PlatformSymbol = Exclude<SymbolViewProps['name'], string>;

const ICONS = {
  home: { ios: 'house', android: 'home' },
  search: { ios: 'magnifyingglass', android: 'search' },
  calendar: { ios: 'calendar', android: 'calendar_month' },
  chat: { ios: 'bubble.left.and.bubble.right', android: 'chat' },
  person: { ios: 'person', android: 'person' },
  bell: { ios: 'bell', android: 'notifications' },
  heart: { ios: 'heart', android: 'favorite' },
  heartFilled: { ios: 'heart.fill', android: 'favorite' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right' },
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left' },
  close: { ios: 'xmark', android: 'close' },
  check: { ios: 'checkmark', android: 'check' },
  plus: { ios: 'plus', android: 'add' },
  location: { ios: 'mappin.and.ellipse', android: 'location_on' },
  star: { ios: 'star.fill', android: 'star' },
  filter: { ios: 'slider.horizontal.3', android: 'tune' },
  mail: { ios: 'envelope', android: 'mail' },
  lock: { ios: 'lock', android: 'lock' },
  edit: { ios: 'pencil', android: 'edit' },
  trash: { ios: 'trash', android: 'delete' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  verified: { ios: 'checkmark.seal.fill', android: 'verified' },
  info: { ios: 'info.circle', android: 'info' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning' },
  clock: { ios: 'clock', android: 'schedule' },
  send: { ios: 'paperplane.fill', android: 'send' },
  image: { ios: 'photo', android: 'image' },
  offline: { ios: 'wifi.slash', android: 'wifi_off' },
  guests: { ios: 'person.2', android: 'group' },
  rupee: { ios: 'indianrupeesign', android: 'currency_rupee' },
  sparkle: { ios: 'sparkles', android: 'auto_awesome' },
  help: { ios: 'questionmark.circle', android: 'help' },
  shield: { ios: 'lock.shield', android: 'shield' },
  document: { ios: 'doc.text', android: 'description' },
  arrowRight: { ios: 'arrow.right', android: 'arrow_forward' },
  bookmark: { ios: 'bookmark', android: 'bookmark' },
  briefcase: { ios: 'briefcase', android: 'work' },
} as const satisfies Record<string, Required<Pick<PlatformSymbol, 'ios' | 'android'>>>;

export type IconName = keyof typeof ICONS;

export type IconProps = {
  name: IconName;
  size?: keyof typeof iconSizes | number;
  color?: ColorValue;
};

/** Decorative by default (hidden from screen readers); label the control that contains it. */
export function Icon({ name, size = 'md', color }: IconProps) {
  const { colors } = useTheme();
  const px = typeof size === 'number' ? size : iconSizes[size];
  return (
    <SymbolView
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      name={ICONS[name]}
      size={px}
      style={{ height: px, width: px }}
      tintColor={color ?? colors.text}
      type="monochrome"
    />
  );
}
