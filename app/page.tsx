import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-ink text-paper flex flex-col">
      <div className="mx-auto max-w-5xl w-full px-6 py-16 flex-1 flex flex-col justify-center">
        <span className="text-saffron font-body text-sm tracking-[0.2em] uppercase mb-4">
          Table-side ordering
        </span>
        <h1 className="font-display font-800 text-5xl sm:text-7xl leading-[0.95] mb-6">
          Scan the table.
          <br />
          <span className="text-saffron">Skip the wait.</span>
        </h1>
        <p className="text-paper/70 max-w-xl text-lg mb-10">
          Guests scan a QR code, order straight from their phone, and your kitchen sees
          it appear instantly. No app to install, no waiting for a waiter to take
          notes.
        </p>
        <div className="flex flex-wrap gap-4">
          <Link
            href="/admin/login"
            className="bg-saffron text-ink font-semibold px-6 py-3 rounded-full hover:bg-saffron/90 transition"
          >
            Owner &amp; staff login
          </Link>
          <Link
            href="/admin/signup"
            className="border border-paper/30 px-6 py-3 rounded-full hover:border-paper/60 transition"
          >
            Set up your restaurant
          </Link>
        </div>

        <div className="mt-16 grid sm:grid-cols-3 gap-6 text-sm text-paper/60">
          <div className="border-t border-paper/15 pt-4">
            <p className="text-paper font-medium mb-1">01 — Set up</p>
            Add your menu, categories and tables from the admin panel.
          </div>
          <div className="border-t border-paper/15 pt-4">
            <p className="text-paper font-medium mb-1">02 — Print</p>
            Download a QR code per table and place it on top.
          </div>
          <div className="border-t border-paper/15 pt-4">
            <p className="text-paper font-medium mb-1">03 — Serve</p>
            Orders and bill/waiter requests land on your kitchen dashboard live.
          </div>
        </div>
      </div>
    </main>
  );
}
