import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-24 text-center">
      <p className="label-micro text-accent">404</p>
      <h1 className="font-display mt-3 text-4xl tracking-tight">This piece has left the rail</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
        The page you&apos;re looking for was moved, discontinued, or never existed. The good pieces are
        still out there.
      </p>
      <div className="mt-8 flex gap-3">
        <Link href="/" className="bg-primary px-6 py-3 text-sm font-medium text-primary-foreground">Back to the store</Link>
        <Link href="/trending" className="border px-6 py-3 text-sm font-medium">What&apos;s trending</Link>
      </div>
    </div>
  );
}
