import { ButtonLink, Icon } from '@/components/ui';

export function CallToAction() {
  return (
    <section id="get-started" aria-labelledby="cta-title" className="px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
      <div className="bg-cta relative mx-auto max-w-5xl overflow-hidden rounded-3xl px-6 py-14 text-center shadow-pop sm:px-12 sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full border border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -right-10 size-72 rounded-full border border-white/10"
        />
        <h2 id="cta-title" className="relative text-3xl font-extrabold text-white sm:text-4xl">
          Your next opportunity starts with a connection
        </h2>
        <p className="relative mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[#c3d1ea]">
          Create your HypeWise profile today and start building the network your career deserves.
        </p>
        <div className="relative mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <ButtonLink to="/register" size="lg" variant="inverse" rightIcon={<Icon name="arrowRight" size={18} />}>
            Join HypeWise
          </ButtonLink>
          <ButtonLink
            to="/login"
            size="lg"
            variant="ghost"
            // Trailing "!" (important) so these override the ghost variant's colours.
            className="text-white! hover:bg-white/10! hover:text-white!"
          >
            I already have an account
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
