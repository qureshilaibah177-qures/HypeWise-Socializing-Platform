import { Icon } from '@/components/ui';
import type { IconName } from '@/types/ui';
import { Section } from './Section';

interface Benefit {
  icon: IconName;
  title: string;
  description: string;
}

const benefits: Benefit[] = [
  {
    icon: 'compass',
    title: 'Discover the right people',
    description: 'Find peers, mentors and collaborators by skill, role and interest, and see who your network already knows.',
  },
  {
    icon: 'trendingUp',
    title: 'Grow your visibility',
    description: 'Share what you know. Thoughtful posts and comments put your expertise in front of people who value it.',
  },
  {
    icon: 'target',
    title: 'Stay focused on your goals',
    description: 'A calm, professional space designed for career conversations, not endless scrolling.',
  },
  {
    icon: 'award',
    title: 'Build a lasting reputation',
    description: 'A consistent profile and a record of contributions help others understand what you do best.',
  },
];

const principles = ['Respectful, professional conversation', 'Clear reporting and safety tools', 'Privacy controls you can understand'];

export function Community() {
  return (
    <Section
      id="community"
      eyebrow="Community"
      align="left"
      title="A network that works as hard as you do"
      description="HypeWise is built around relationships, not follower counts. Every feature is designed to help real professionals find one another and do their best work."
      className="bg-surface-muted/60"
    >
      <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="rounded-3xl bg-cta p-8 text-white shadow-pop sm:p-10">
          <h3 className="text-2xl font-extrabold leading-snug">Our community standards</h3>
          <p className="mt-3 leading-relaxed text-[#c3d1ea]">
            Trust is the foundation of a good professional network. These principles guide how HypeWise is designed.
          </p>
          <ul className="mt-7 space-y-4">
            {principles.map((principle) => (
              <li key={principle} className="flex items-start gap-3">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-white/15 text-[#9cc4ff]">
                  <Icon name="check" size={14} strokeWidth={3} />
                </span>
                <span className="font-medium">{principle}</span>
              </li>
            ))}
          </ul>
        </div>

        <ul className="grid gap-x-8 gap-y-9 sm:grid-cols-2">
          {benefits.map((benefit) => (
            <li key={benefit.title} className="flex gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                <Icon name={benefit.icon} size={22} />
              </span>
              <div>
                <h3 className="font-bold text-ink">{benefit.title}</h3>
                <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-muted">{benefit.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
