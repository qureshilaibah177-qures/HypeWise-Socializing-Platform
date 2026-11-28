/** Usernames that would collide with routes or look official. Compared in lower case. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'me', 'admin', 'administrator', 'root', 'system', 'support', 'help', 'api', 'www', 'null', 'undefined',
  'settings', 'search', 'profile', 'login', 'logout', 'register', 'signup', 'signin', 'home', 'network',
  'messages', 'notifications', 'followers', 'following', 'hypewise', 'official', 'staff', 'moderator',
]);
