export type SocialPlatformKey = 'tiktok' | 'instagram' | 'twitter' | 'youtube' | 'whatsapp';

export interface SocialVisibilityConfig {
  tiktok: boolean;
  instagram: boolean;
  twitter: boolean;
  youtube: boolean;
  whatsapp: boolean;
}

export const DEFAULT_SOCIAL_VISIBILITY: SocialVisibilityConfig = {
  tiktok: true,
  instagram: true,
  twitter: true,
  youtube: true,
  whatsapp: true,
};

export const SOCIAL_PLATFORMS_META: {
  key: SocialPlatformKey;
  label: string;
  urlField: 'tiktok_url' | 'instagram_url' | 'twitter_url' | 'youtube_url' | 'whatsapp_url';
  placeholder: string;
  inputType: 'url' | 'text';
}[] = [
  {
    key: 'tiktok',
    label: 'TikTok',
    urlField: 'tiktok_url',
    placeholder: 'https://tiktok.com/@certifiedadventures',
    inputType: 'url',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    urlField: 'instagram_url',
    placeholder: 'https://instagram.com/certifiedadventures',
    inputType: 'url',
  },
  {
    key: 'twitter',
    label: 'X (Twitter)',
    urlField: 'twitter_url',
    placeholder: 'https://x.com/certifiedadventures',
    inputType: 'url',
  },
  {
    key: 'youtube',
    label: 'YouTube',
    urlField: 'youtube_url',
    placeholder: 'https://youtube.com/@certifiedadventures',
    inputType: 'url',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp / Messages',
    urlField: 'whatsapp_url',
    placeholder: 'https://wa.me/254707630535 or +254 707630535',
    inputType: 'text',
  },
];

export interface SocialLinksConfig {
  facebook_url: string;
  tiktok_url: string;
  instagram_url: string;
  twitter_url: string;
  youtube_url: string;
  whatsapp_url: string;
  visible_socials: SocialVisibilityConfig;
  contact_email?: string;
  contact_phone?: string;
  address?: string;
  site_name?: string;
}

export const EMPTY_SOCIAL_LINKS_CONFIG: SocialLinksConfig = {
  facebook_url: '',
  tiktok_url: '',
  instagram_url: '',
  twitter_url: '',
  youtube_url: '',
  whatsapp_url: '',
  visible_socials: { ...DEFAULT_SOCIAL_VISIBILITY },
};

const BLOCKED_SCHEME_PATTERN = /^(javascript|data|vbscript|file|blob):/i;

/**
 * Validates and normalizes an admin-configured social media URL.
 * Accepts full http/https URLs or bare domains (e.g. "x.com/handle"),
 * prepending https:// when no scheme is present. Rejects dangerous schemes.
 */
export function sanitizeSocialUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Remove control characters or whitespace inside scheme checks
  const compactForScheme = trimmed.replace(/[\s\u0000-\u001F]+/g, '');
  if (BLOCKED_SCHEME_PATTERN.test(compactForScheme)) {
    return null;
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    // Reject protocol-relative URLs or paths without a domain
    if (candidate.startsWith('//') || !candidate.includes('.')) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Converts either a WhatsApp URL or phone number into a safe wa.me or https link.
 */
export function buildWhatsAppHref(rawPhoneOrUrl?: string | null): string | null {
  if (typeof rawPhoneOrUrl !== 'string') return null;
  const trimmed = rawPhoneOrUrl.trim();
  if (!trimmed) return null;

  if (/^(https?:\/\/|wa\.me\/|api\.whatsapp\.com\/)/i.test(trimmed)) {
    return sanitizeSocialUrl(trimmed);
  }

  // Only convert plain phone-number strings (avoid converting domains/text with dots)
  if (/[a-zA-Z]/.test(trimmed)) {
    return sanitizeSocialUrl(trimmed);
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return null;
  }
  return `https://wa.me/${digits}`;
}

export function parseSocialVisibility(raw: unknown): SocialVisibilityConfig {
  const result: SocialVisibilityConfig = { ...DEFAULT_SOCIAL_VISIBILITY };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }
  const obj = raw as Record<string, unknown>;
  (Object.keys(DEFAULT_SOCIAL_VISIBILITY) as SocialPlatformKey[]).forEach((key) => {
    if (typeof obj[key] === 'boolean') {
      result[key] = obj[key] as boolean;
    }
  });
  return result;
}

export function parseSocialLinksConfig(raw: unknown): SocialLinksConfig {
  let obj: Record<string, unknown> | null = null;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          obj = parsed as Record<string, unknown>;
        }
      } catch {
        obj = null;
      }
    }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  if (!obj) {
    return {
      ...EMPTY_SOCIAL_LINKS_CONFIG,
      visible_socials: { ...DEFAULT_SOCIAL_VISIBILITY },
    };
  }

  const pickString = (...keys: string[]): string => {
    for (const k of keys) {
      const val = obj?.[k];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
    return '';
  };

  return {
    facebook_url: pickString('facebook_url', 'facebook'),
    tiktok_url: pickString('tiktok_url', 'tiktok'),
    instagram_url: pickString('instagram_url', 'instagram'),
    twitter_url: pickString('twitter_url', 'x_url', 'twitter'),
    youtube_url: pickString('youtube_url', 'youtube'),
    whatsapp_url: pickString('whatsapp_url', 'whatsapp'),
    visible_socials: parseSocialVisibility(obj.visible_socials),
    contact_email: pickString('contact_email', 'email') || undefined,
    contact_phone: pickString('contact_phone', 'phone') || undefined,
    address: pickString('address') || undefined,
    site_name: pickString('site_name') || undefined,
  };
}
