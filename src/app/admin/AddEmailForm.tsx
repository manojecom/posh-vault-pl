"use client";

import { useActionState } from "react";
import { addApprovedEmail } from "@/app/actions";

export default function AddEmailForm() {
  const [state, action, pending] = useActionState(addApprovedEmail, undefined);
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row">
      <input
        name="email"
        type="email"
        required
        placeholder="name@example.com"
        className="flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-white outline-none focus:border-amber-400"
      />
      <button
        disabled={pending}
        className="rounded-lg bg-amber-400 px-4 py-2 font-medium text-neutral-950 hover:bg-amber-300 disabled:opacity-60"
      >
        Add email
      </button>
      {state?.error && <p className="text-sm text-red-400 sm:self-center">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-400 sm:self-center">{state.ok}</p>}
    </form>
  );
}
