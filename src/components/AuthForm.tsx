"use client";

import Image from "next/image";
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
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between bg-brand p-12 text-white lg:flex">
        <Image src="/manofy-logo-white.png" alt="Manofy" width={180} height={32} priority />
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-white/70">The Posh Vault</p>
          <h2 className="mt-3 text-4xl font-semibold leading-tight">
            Every dollar in, every dollar out.
            <br />
            One place.
          </h2>
          <p className="mt-4 max-w-md text-white/80">
            Shopify revenue, Meta spend and Klaviyo results, turned into real net profit.
          </p>
        </div>
        <p className="text-sm text-white/60">Powered by Manofy</p>
      </section>

      <section className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Image src="/manofy-logo-blue.png" alt="Manofy" width={150} height={27} priority />
          </div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-brand">The Posh Vault P&amp;L</p>
          <h1 className="mt-1 text-3xl font-semibold text-ink">{isSignup ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-2 text-sm text-ink-3">
            {isSignup ? "Only approved emails can sign up." : "Log in to see your numbers."}
          </p>
          <form action={formAction} className="mt-8 space-y-4">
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
            {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
            <button
              type="submit"
              disabled={pending}
              className="w-full rounded-lg bg-brand py-2.5 font-medium text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              {pending ? "Please wait…" : isSignup ? "Sign up" : "Log in"}
            </button>
          </form>
          <p className="mt-6 text-center text-sm text-ink-3">
            {isSignup ? "Already have an account? " : "New here? "}
            <Link href={isSignup ? "/login" : "/signup"} className="font-medium text-brand hover:underline">
              {isSignup ? "Log in" : "Sign up"}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}

function Field(props: {
  label: string;
  name: string;
  type: string;
  autoComplete: string;
  required?: boolean;
  defaultValue?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink-2">{props.label}</span>
      <input
        name={props.name}
        type={props.type}
        autoComplete={props.autoComplete}
        required={props.required ?? true}
        defaultValue={props.defaultValue}
        key={props.defaultValue ?? ""}
        className="mt-1 w-full rounded-lg border border-line-2 bg-surface px-3 py-2 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      />
    </label>
  );
}
