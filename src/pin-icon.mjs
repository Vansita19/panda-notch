const brands = {
  'linkedin.com': 'linkedin',
  'twitter.com': 'twitter',
  'x.com': 'twitter',
  'github.com': 'github',
  'github.io': 'github',
  'figma.com': 'figma',
  'youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'instagram.com': 'instagram',
  'dribbble.com': 'dribbble',
  'notion.so': 'notion',
  'notion.site': 'notion',
  'slack.com': 'slack',
  'chatgpt.com': 'chat',
  'openai.com': 'chat',
  'drive.google.com': 'drive',
  'docs.google.com': 'notion',
  'mail.google.com': 'mail',
  'vercel.app': 'vercel',
  'vercel.com': 'vercel',
};

const fallbackIcons = ['globe', 'bookmark', 'compass', 'layers', 'code', 'link'];

export function pinIcon(pin) {
  if (pin.kind === 'file') return 'file';
  const url = new URL(pin.url);
  if (url.protocol === 'file:') return 'file';

  let domain = url.hostname.replace(/\.$/, '');
  while (domain) {
    if (Object.hasOwn(brands, domain)) return brands[domain];
    const dot = domain.indexOf('.');
    domain = dot < 0 ? '' : domain.slice(dot + 1);
  }

  const hash = [...url.hostname.replace(/^www\./, '').replace(/\.$/, '')]
    .reduce((value, character) => Math.imul(value, 31) + character.charCodeAt(0) | 0, 0);
  return fallbackIcons[(hash >>> 0) % fallbackIcons.length];
}
