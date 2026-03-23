import Link from "next/link";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
          <Link href="/templates" className="font-semibold">
            setzNrepz
          </Link>

          <nav className="flex items-center gap-4 text-sm">
            <Link className="underline" href="/templates">
              Templates
            </Link>
            <Link className="underline" href="/logbook">
              Logbook
            </Link>
            <Link className="underline" href="/account">
              Account
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-6">{children}</main>
    </div>
  );
}
