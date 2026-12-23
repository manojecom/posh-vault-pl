import Image from "next/image";
import Link from "next/link";
import { logOut } from "@/app/actions";

export default function Header({ email, isAdmin }: { email: string; isAdmin: boolean }) {
  return (
    <header className="bg-brand text-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
        <Link href="/dashboard" className="flex shrink-0 items-center gap-4">
          <Image src="/manofy-logo-white.png" alt="Manofy" width={120} height={22} priority className="h-auto w-24 sm:w-[120px]" />
          <span className="hidden h-6 w-px bg-white/30 sm:block" />
          <span className="hidden font-medium sm:block">The Posh Vault P&amp;L</span>
        </Link>
        <nav className="flex items-center gap-3 text-sm sm:gap-5">
          <Link href="/dashboard" className="hidden text-white/85 hover:text-white min-[400px]:inline">Dashboard</Link>
          <Link href="/costs" className="text-white/85 hover:text-white">Costs</Link>
          {isAdmin && <Link href="/admin" className="text-white/85 hover:text-white">Access</Link>}
          <span className="hidden text-white/60 md:inline">{email}</span>
          <form action={logOut}>
            <button className="whitespace-nowrap rounded-md border border-white/40 px-2.5 py-1.5 hover:bg-white/10 sm:px-3">Log out</button>
          </form>
        </nav>
      </div>
    </header>
  );
}
