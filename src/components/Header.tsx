import Link from "next/link";
import { logOut } from "@/app/actions";

export default function Header({ email, isAdmin }: { email: string; isAdmin: boolean }) {
  return (
    <header className="border-b border-neutral-800 bg-neutral-950">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
        <Link href="/dashboard" className="text-white">
          <span className="text-xs uppercase tracking-[0.2em] text-amber-400">The Posh Vault</span>
          <span className="ml-2 font-semibold">P&amp;L Dashboard</span>
        </Link>
        <nav className="flex items-center gap-5 text-sm text-neutral-300">
          <Link href="/dashboard" className="hover:text-white">Dashboard</Link>
          {isAdmin && <Link href="/admin" className="hover:text-white">Access</Link>}
          <span className="hidden text-neutral-500 sm:inline">{email}</span>
          <form action={logOut}>
            <button className="rounded-md border border-neutral-700 px-3 py-1.5 hover:border-neutral-500">Log out</button>
          </form>
        </nav>
      </div>
    </header>
  );
}
