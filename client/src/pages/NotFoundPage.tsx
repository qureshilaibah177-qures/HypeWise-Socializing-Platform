import { ButtonLink, Logo } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <main className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <Logo className="mb-10" />
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-accent">Error 404</p>
        <h1 className="mt-3 text-4xl font-extrabold text-ink sm:text-5xl">This page doesn&rsquo;t exist</h1>
        <p className="mx-auto mt-4 max-w-md text-lg text-ink-muted">
          The link may be broken, or the page may have moved. Let&rsquo;s get you back on track.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <ButtonLink to="/" size="lg">
            Back to home
          </ButtonLink>
          <ButtonLink to="/home" size="lg" variant="outline">
            Go to your dashboard
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}
