import { AdminShell } from "@/components/layout/AdminShell";
import { filterNavigation, navigation } from "@/config/navigation";
import { requireSession } from "@/lib/auth/session";

/**
 * Protected area. `requireSession()` is the authoritative check (pages call it again, because layouts do not
 * re-render on every client navigation). The sidebar receives only the items the user is permitted to see.
 */
export default async function AdminLayout({ children }: LayoutProps<"/">) {
  const session = await requireSession();
  return (
    <AdminShell
      navigation={filterNavigation(navigation, session.permissions, { all: session.isSuperAdmin })}
      user={{
        name: session.user.name,
        email: session.user.email,
        roleLabel: session.user.roleLabel,
        isDevPlaceholder: session.mode === "development-placeholder",
      }}
    >
      {children}
    </AdminShell>
  );
}
