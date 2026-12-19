import {
  Bell,
  CalendarDays,
  ChartColumn,
  CreditCard,
  FileText,
  Handshake,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  ScanLine,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Ticket,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { NavIcon as NavIconName } from "@/config/navigation";

const icons: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  calendar: CalendarDays,
  catalogue: MapPin,
  inbox: Inbox,
  crm: Handshake,
  bookings: ShoppingBag,
  payments: CreditCard,
  tickets: Ticket,
  checkin: ScanLine,
  customers: Users,
  access: ShieldCheck,
  cms: FileText,
  notifications: Bell,
  support: LifeBuoy,
  reports: ChartColumn,
  settings: Settings,
};

export function NavIcon({ name, size = 16 }: { name: NavIconName; size?: number }) {
  const Icon = icons[name];
  return <Icon size={size} aria-hidden="true" />;
}
