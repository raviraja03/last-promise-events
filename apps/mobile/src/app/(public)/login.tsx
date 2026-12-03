import { RoutePlaceholderScreen } from '@/shared/ui/RoutePlaceholderScreen';

export default function LoginRoute() { return <RoutePlaceholderScreen title="Login" description="Sign-in is not connected yet." actions={[{ label: 'Forgot password', href: '/(public)/forgot-password' }, { label: 'Create an account', href: '/(public)/register' }]} />; }
