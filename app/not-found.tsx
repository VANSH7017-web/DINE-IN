import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-dvh grid place-items-center bg-ink text-paper px-6 text-center">
      <div>
        <h1 className="font-display font-800 text-4xl mb-3">Page not found</h1>
        <p className="text-paper/60 mb-6">Check the link, or scan the table's QR code again.</p>
        <Link href="/" className="text-saffron underline">
          Go home
        </Link>
      </div>
    </main>
  );
}
