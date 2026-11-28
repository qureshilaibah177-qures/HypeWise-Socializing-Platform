import { CallToAction } from '@/components/marketing/CallToAction';
import { Community } from '@/components/marketing/Community';
import { Features } from '@/components/marketing/Features';
import { Hero } from '@/components/marketing/Hero';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function LandingPage() {
  useDocumentTitle();
  return (
    <>
      <Hero />
      <Features />
      <Community />
      <CallToAction />
    </>
  );
}
