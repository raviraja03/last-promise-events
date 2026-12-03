import { RoutePlaceholderScreen } from '@/shared/ui/RoutePlaceholderScreen';

export default function RegisterRoute() { return <RoutePlaceholderScreen title="Create your account" description="Registration is not connected yet." actions={[{ label: 'Verify email', href: '/(public)/verify-email' }, { label: 'Back to login', href: '/(public)/login' }]} />; }
