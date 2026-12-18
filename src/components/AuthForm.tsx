"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "@/app/actions";

type Props = {
  mode: "login" | "signup";
  action: (state: FormState, formData: FormData) => Promise<FormState>;
};

export default function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const isSignup = mode === "signup";
  return (
    <main className="min-h-screen flex items-center justify-center bg-neutral-950 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-neutral-800 bg-neutral-900 p-8 shadow-xl">
        <p className="text-xs uppercase tracking-[0.2em] text-amber-400">The Posh Vault</p>
        <h1 className="mt-1 text-2xl font-semibold text-white">{isSignup ? "Create your account" : "P&L Dashboard"}</h1>
        <p className="mt-1 text-sm text-neutral-400">
          {isSignup ? "Only approved emails can sign up." : "Log in to see your numbers."}
        </p>
        <form action={formAction} className="mt-6 space-y-4">
          {isSignup && (
            <Field label="Name" name="name" type="text" autoComplete="name" required={false} defaultValue={state?.name} />
          )}
          <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state?.email} />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
          />
          {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-lg bg-amber-400 py-2.5 font-medium text-neutral-950 hover:bg-amber-300 disabled:opacity-60"
          >
            {pending ? "Please wait…" : isSignup ? "Sign up" : "Log in"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-neutral-400">
          {isSignup ? "Already have an account? " : "New here? "}
          <Link href={isSignup ? "/login" : "/signup"} className="text-amber-400 hover:underline">
            {isSignup ? "Log in" : "Sign up"}
          </Link>
        </p>
      </div>
    </main>
  );
}

function Field(props: { label: string; name: string; type: string; autoComplete: string; required?: boolean; defaultValue?: string }) {
  return (
    <label className="block">
      <span className="text-sm text-neutral-300">{props.label}</span>
      <input
        name={props.name}
        type={props.type}
        autoComplete={props.autoComplete}
        required={props.required ?? true}
        defaultValue={props.defaultValue}
        key={props.defaultValue ?? ""}
        className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-white outline-none focus:border-amber-400"
      />
    </label>
  );
}
