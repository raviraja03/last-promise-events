import AdminDecisionForm from "@/components/admin/AdminDecisionForm";
import AdminNavigation from "@/components/admin/AdminNavigation";
import { requireAdminPage } from "@/lib/admin-auth";
import { getPrisma } from "@/lib/prisma";

export const metadata = { title: "Vendors" };

const DOCUMENT_LABELS: Record<string, string> = { BUSINESS_REGISTRATION: "Business registration", GST_CERTIFICATE: "GST certificate", PAN: "PAN", ID_PROOF: "Owner ID", ADDRESS_PROOF: "Address proof", OTHER: "Other" };

export default async function AdminVendorsPage() {
  const user = await requireAdminPage();
  const prisma = getPrisma();
  const [queue, recent] = prisma ? await Promise.all([
    prisma.businessVerification.findMany({
      where: { status: "SUBMITTED" },
      orderBy: { createdAt: "asc" },
      take: 50,
      include: { documents: true, business: { include: { primaryCategory: { select: { name: true } }, members: { where: { role: "OWNER", status: "ACTIVE" }, include: { user: { select: { email: true, profile: { select: { fullName: true } } } } } } } } },
    }),
    prisma.business.findMany({ where: { verificationStatus: { not: "PENDING" } }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, displayName: true, city: true, status: true, verificationStatus: true, slug: true, publishedAt: true } }),
  ]) : [[], []];

  return <>
    <AdminNavigation email={user.email} />
    <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:px-12">
      <div className="mb-8"><p className="text-xs font-medium uppercase tracking-[0.18em] text-[#9B773F]">Partner verification</p><h1 className="mt-3 font-heading text-3xl font-light tracking-tight text-[#252322] sm:text-4xl">Vendors awaiting review</h1>
        <p className="mt-3 max-w-2xl text-sm text-[#89705A]">Only vendors you approve are listed in the LAST PROMISE app. Open each document before deciding. Required document types are still pending business approval.</p></div>
      {!prisma && <p role="alert" className="bg-white p-6 text-sm text-rose-800">The database is unavailable.</p>}
      {prisma && queue.length === 0 && <p className="bg-white p-6 text-sm text-[#89705A]">No submissions are waiting.</p>}
      <div className="space-y-5">
        {queue.map((v) => {
          const owner = v.business.members[0]?.user;
          return <section key={v.id} className="bg-white p-5 sm:p-7" aria-labelledby={`v-${v.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id={`v-${v.id}`} className="font-heading text-xl text-[#252322]">{v.business.displayName}</h2>
              <span className="text-xs text-[#89705A]">Submitted {v.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-xs uppercase tracking-wider text-[#89705A]">Category · City</dt><dd className="mt-1 text-[#252322]">{v.business.primaryCategory.name} · {v.business.city}</dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-[#89705A]">Owner</dt><dd className="mt-1 text-[#252322]">{owner?.profile?.fullName ?? "—"}<br /><span className="text-[#89705A]">{owner?.email}</span></dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-[#89705A]">Business contact</dt><dd className="mt-1 text-[#252322]">{v.business.contactEmail ?? "—"}<br />{v.business.contactPhone ?? ""}</dd></div>
            </dl>
            {v.business.description && <p className="mt-4 whitespace-pre-line text-sm text-[#252322]">{v.business.description}</p>}
            {v.notes && <p className="mt-4 border-l-2 border-[#D6AD60] pl-3 text-sm text-[#252322]"><span className="text-xs uppercase tracking-wider text-[#89705A]">Vendor note: </span>{v.notes}</p>}
            <ul className="mt-4 flex flex-wrap gap-3">{v.documents.map((d) => <li key={d.id}><a href={`/api/v1/media/${d.mediaId}`} target="_blank" rel="noopener noreferrer" className="inline-block border border-[#C5BFB5] px-3 py-2 text-xs uppercase tracking-wider text-[#252322] hover:border-[#9B773F]">{DOCUMENT_LABELS[d.documentType] ?? d.documentType} ↗</a></li>)}</ul>
            <AdminDecisionForm endpoint={`/api/admin/verifications/${v.id}`} withReason options={[{ value: "APPROVED", label: "Approve and list", tone: "primary" }, { value: "RESUBMISSION_REQUIRED", label: "Request resubmission", needsReason: true }, { value: "REJECTED", label: "Reject", needsReason: true, tone: "danger" }]} />
          </section>;
        })}
      </div>
      {recent.length > 0 && <section className="mt-12" aria-labelledby="recent-vendors">
        <h2 id="recent-vendors" className="mb-4 text-xs font-medium uppercase tracking-[0.18em] text-[#9B773F]">Recently updated vendors</h2>
        <div className="overflow-x-auto bg-white"><table className="w-full text-left text-sm"><thead><tr className="border-b border-[#C5BFB5]/60 text-xs uppercase tracking-wider text-[#89705A]"><th className="p-4 font-normal">Vendor</th><th className="p-4 font-normal">City</th><th className="p-4 font-normal">Status</th><th className="p-4 font-normal">Verification</th><th className="p-4 font-normal">Listed</th></tr></thead>
          <tbody>{recent.map((b) => <tr key={b.id} className="border-b border-[#C5BFB5]/30 last:border-0"><td className="p-4 text-[#252322]">{b.displayName}</td><td className="p-4">{b.city}</td><td className="p-4">{b.status}</td><td className="p-4">{b.verificationStatus}</td><td className="p-4">{b.status === "ACTIVE" && b.verificationStatus === "VERIFIED" && b.publishedAt ? "Yes" : "No"}</td></tr>)}</tbody></table></div>
      </section>}
    </main>
  </>;
}
