import { ButtonLink, Icon } from '@/components/ui';
import { NetworkIllustration } from './NetworkIllustration';

const highlights = ['Free to join', 'Your data stays yours', 'Built for professionals'];

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="bg-hero relative -mt-16 overflow-hidden pt-16">
      <div className="bg-dots mask-fade pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pb-20 pt-16 sm:px-6 sm:pb-24 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-6 lg:px-8 lg:pt-24">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-sm font-semibold text-accent backdrop-blur">
            <Icon name="zap" size={15} />
            The professional network for what&rsquo;s next
          </p>
          <h1 id="hero-title" className="mt-6 text-[2.5rem] font-extrabold leading-[1.05] text-ink sm:text-6xl">
            Connect. Collaborate.
            <br />
            <span className="text-gradient">Grow.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted sm:text-xl">
            HypeWise brings the people, ideas and opportunities that shape your career into one focused place. Build a credible
            profile, grow a network that matters and share your expertise with the right audience.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <ButtonLink to="/register" size="lg" rightIcon={<Icon name="arrowRight" size={18} />}>
              Create your profile
            </ButtonLink>
            <ButtonLink to="/login" size="lg" variant="outline">
              Sign in
            </ButtonLink>
          </div>
          <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-ink-muted">
            {highlights.map((item) => (
              <li key={item} className="inline-flex items-center gap-2">
                <Icon name="checkCircle" size={18} className="text-accent" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <NetworkIllustration className="w-full animate-float drop-shadow-[0_24px_40px_rgb(16_31_60/0.18)]" />
        </div>
      </div>
    </section>
  );
}
