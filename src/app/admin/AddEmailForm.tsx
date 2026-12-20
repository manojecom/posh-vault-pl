"use client";

import { useActionState } from "react";
import { addApprovedEmail } from "@/app/actions";

export default function AddEmailForm() {
  const [state, action, pending] = useActionState(addApprovedEmail, undefined);
  return (
    <form action={action} className="flex flex-col flex-wrap gap-2 sm:flex-row">
      <input
        name="email"
        type="email"
        required
        placeholder="name@example.com"
        className="flex-1 rounded-lg border border-line-2 bg-surface px-3 py-2 text-ink outline-none focus:border-brand"
      />
      <select name="role" defaultValue="USER" aria-label="Access level" className="rounded-lg border border-line-2 bg-surface px-3 py-2 text-ink outline-none focus:border-brand">
        <option value="USER">Client: dashboard + costs</option>
        <option value="ADMIN">Admin: also this Access page</option>
      </select>
      <button
        disabled={pending}
        className="rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand-700 disabled:opacity-60"
      >
        Add person
      </button>
      {state?.error && <p className="text-sm text-red-600 sm:self-center">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-600 sm:self-center">{state.ok}</p>}
    </form>
  );
}
