import AdminDecisionForm from "@/components/admin/AdminDecisionForm";
import AdminNavigation from "@/components/admin/AdminNavigation";
import { requireAdminPage } from "@/lib/admin-auth";
import { getPrisma } from "@/lib/prisma";

export const metadata = { title: "Reviews" };

export default async function AdminReviewsPage() {
  const user = await requireAdminPage();
  const prisma = getPrisma();
  const reviews = prisma ? await prisma.review.findMany({
    where: { status: "PENDING_MODERATION" },
    orderBy: { createdAt: "asc" },
    take: 50,
    include: { business: { select: { displayName: true } }, author: { select: { email: true, profile: { select: { fullName: true } } } }, booking: { select: { reference: true } } },
  }) : [];

  return <>
    <AdminNavigation email={user.email} />
    <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:px-12">
      <div className="mb-8"><p className="text-xs font-medium uppercase tracking-[0.18em] text-[#9B773F]">Moderation</p><h1 className="mt-3 font-heading text-3xl font-light tracking-tight text-[#252322] sm:text-4xl">Reviews awaiting moderation</h1>
        <p className="mt-3 max-w-2xl text-sm text-[#89705A]">Reviews come only from completed bookings and are published once you approve them. Vendor ratings update automatically.</p></div>
      {!prisma && <p role="alert" className="bg-white p-6 text-sm text-rose-800">The database is unavailable.</p>}
      {prisma && reviews.length === 0 && <p className="bg-white p-6 text-sm text-[#89705A]">No reviews are waiting.</p>}
      <div className="space-y-5">{reviews.map((r) => <section key={r.id} className="bg-white p-5 sm:p-7" aria-label={`Review of ${r.business.displayName}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-heading text-xl text-[#252322]">{r.business.displayName} <span className="ml-2 text-base text-[#9B773F]" aria-label={`${r.rating} out of 5 stars`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span></h2>
          <span className="text-xs text-[#89705A]">Booking {r.booking.reference} · {r.author.profile?.fullName ?? "Customer"} ({r.author.email})</span>
        </div>
        {r.title && <p className="mt-3 font-medium text-[#252322]">{r.title}</p>}
        {r.body && <p className="mt-2 whitespace-pre-line text-sm text-[#252322]">{r.body}</p>}
        <AdminDecisionForm endpoint={`/api/admin/reviews/${r.id}`} options={[{ value: "PUBLISHED", label: "Publish", tone: "primary" }, { value: "HIDDEN", label: "Hide" }, { value: "REMOVED", label: "Remove", tone: "danger" }]} />
      </section>)}</div>
    </main>
  </>;
}
