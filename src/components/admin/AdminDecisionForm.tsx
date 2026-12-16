"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Option = { value: string; label: string; needsReason?: boolean; tone?: "primary" | "danger" };

/** Posts `{ decision, reason? }` to a same-origin admin endpoint, then refreshes the server-rendered page. */
export default function AdminDecisionForm({ endpoint, options, withReason }: { endpoint: string; options: Option[]; withReason?: boolean }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function decide(option: Option) {
    if (option.needsReason && reason.trim().length < 3) { setError("Give the vendor a reason first."); return; }
    setBusy(option.value);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withReason ? { decision: option.value, ...(reason.trim() ? { reason: reason.trim() } : {}) } : { decision: option.value }) });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        setError(body?.error?.message ?? "The decision could not be saved. Please try again.");
        return;
      }
      setReason("");
      router.refresh();
    } catch {
      setError("The decision could not be saved. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return <div className="mt-4 space-y-3">
    {withReason && <label className="block text-xs uppercase tracking-wider text-[#89705A]">Reason (sent to the vendor; required to reject or request resubmission)
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} rows={2} className="mt-2 w-full border border-[#C5BFB5] bg-white p-3 text-sm normal-case tracking-normal text-[#252322] focus:border-[#9B773F] focus:outline-none" />
    </label>}
    <div className="flex flex-wrap gap-3">
      {options.map((option) => <button key={option.value} type="button" disabled={busy !== null} onClick={() => void decide(option)}
        className={`px-5 py-2.5 text-xs uppercase tracking-wider transition disabled:opacity-50 ${option.tone === "primary" ? "bg-[#252322] text-[#F8F5EF] hover:bg-[#080808]" : option.tone === "danger" ? "border border-rose-300 text-rose-800 hover:bg-rose-50" : "border border-[#C5BFB5] text-[#252322] hover:border-[#9B773F]"}`}>
        {busy === option.value ? "Saving…" : option.label}
      </button>)}
    </div>
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
  </div>;
}
