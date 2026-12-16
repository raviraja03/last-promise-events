import { Image, type ImageStyle, type StyleProp } from 'react-native';

/**
 * The final LAST PROMISE logo (2172×724, transparent, for dark backgrounds). Rendered unchanged:
 * size it with `style` only and keep `resizeMode="contain"`.
 */
export function Logo({ style }: { style?: StyleProp<ImageStyle> }) {
  return (
    <Image
      accessibilityLabel="LAST PROMISE Events"
      resizeMode="contain"
      source={require('@lp/brand/assets/last-promise-logo.png')}
      style={style}
    />
  );
}
