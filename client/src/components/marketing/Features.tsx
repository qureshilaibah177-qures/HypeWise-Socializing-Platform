import { Card, Icon } from '@/components/ui';
import type { IconName } from '@/types/ui';
import { Section } from './Section';

interface Feature {
  icon: IconName;
  title: string;
  description: string;
}

/** Product capabilities from the approved roadmap. Wording describes what the platform is built to do. */
const features: Feature[] = [
  {
    icon: 'user',
    title: 'Professional profiles',
    description: 'Present your experience, education and skills in a clear, credible profile that works as your living résumé.',
  },
  {
    icon: 'users',
    title: 'Meaningful connections',
    description: 'Send and accept connection requests, and grow a network of people you actually know and want to work with.',
  },
  {
    icon: 'layers',
    title: 'Insight-driven feed',
    description: 'Share updates, articles and media, and follow conversations from the people and topics that matter to you.',
  },
  {
    icon: 'message',
    title: 'Real-time messaging',
    description: 'Talk one-to-one with your connections in conversations that update the moment a message arrives.',
  },
  {
    icon: 'bell',
    title: 'Timely notifications',
    description: 'Stay on top of requests, replies and reactions without noise, delivered as they happen.',
  },
  {
    icon: 'shield',
    title: 'Privacy and control',
    description: 'Secure sign-in and server-enforced permissions keep you in charge of who sees your profile and activity.',
  },
];

export function Features() {
  return (
    <Section
      id="features"
      eyebrow="Platform"
      title="Everything you need to build a professional presence"
      description="One focused platform for your identity, your network and your conversations."
    >
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((feature) => (
          <li key={feature.title}>
            <Card interactive className="h-full">
              <span className="grid size-12 place-items-center rounded-xl bg-gradient-to-br from-brand-navy to-brand-electric text-white shadow-button">
                <Icon name={feature.icon} size={22} />
              </span>
              <h3 className="mt-5 text-lg font-bold text-ink">{feature.title}</h3>
              <p className="mt-2 leading-relaxed text-ink-muted">{feature.description}</p>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}
