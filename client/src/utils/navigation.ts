import type { IconName } from '@/types/ui';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Shows a live badge next to the item. */
  badge?: 'notifications' | 'messages';
}

/** Primary navigation inside the authenticated app shell. */
export const appNavItems: NavItem[] = [
  { to: '/home', label: 'Home', icon: 'home' },
  { to: '/profile', label: 'Profile', icon: 'user' },
  { to: '/network', label: 'My network', icon: 'users' },
  { to: '/messages', label: 'Messages', icon: 'message', badge: 'messages' },
  { to: '/notifications', label: 'Notifications', icon: 'bell', badge: 'notifications' },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: '/settings/profile', label: 'Settings', icon: 'sliders' },
];

/** The five destinations shown in the mobile bottom bar. */
export const mobileNavItems: NavItem[] = [
  { to: '/home', label: 'Home', icon: 'home' },
  { to: '/network', label: 'Network', icon: 'users' },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: '/messages', label: 'Messages', icon: 'message', badge: 'messages' },
  { to: '/notifications', label: 'Alerts', icon: 'bell', badge: 'notifications' },
];

export interface SectionLink {
  label: string;
  hash: string;
}

/** In-page sections of the public landing page. */
export const landingSections: SectionLink[] = [
  { label: 'Features', hash: '#features' },
  { label: 'Community', hash: '#community' },
  { label: 'Get started', hash: '#get-started' },
];
