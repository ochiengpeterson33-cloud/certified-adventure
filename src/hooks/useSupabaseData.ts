import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useEffect, useState, type CSSProperties } from 'react';
import {
  parseSocialLinksConfig,
  SocialLinksConfig,
} from '../lib/socialLinks';

// ============================================================================
// Server Micro-Cache Proxy Detection (Cloud Run Express /api/public/*)
// Falls back cleanly to direct Supabase queries in `vite dev` or static builds
// ============================================================================
let serverProxyCheckPromise: Promise<boolean> | null = null;

async function isServerProxyAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!serverProxyCheckPromise) {
    serverProxyCheckPromise = (async () => {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 1500);
        const res = await fetch('/api/health', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        window.clearTimeout(timer);
        if (!res.ok) return false;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return false;
        const data = await res.json();
        return Boolean(data?.ok && data?.proxyConfigured);
      } catch {
        return false;
      }
    })();
  }
  return serverProxyCheckPromise;
}

async function fetchFromCmsProxy<T>(resource: string): Promise<T | null> {
  const useProxy = await isServerProxyAvailable();
  if (!useProxy) return null;
  try {
    const res = await fetch(`/api/public/cms/${encodeURIComponent(resource)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    const json = await res.json();
    return (json?.data ?? null) as T;
  } catch {
    return null;
  }
}

export async function invalidateServerCache(targets: ('polls' | 'tallies' | 'cms')[]): Promise<void> {
  const useProxy = await isServerProxyAvailable();
  if (!useProxy) return;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) return;
    await fetch('/api/public/cache/invalidate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ targets }),
    });
  } catch {
    // Non-fatal
  }
}

// Track tab visibility so background polling pauses completely when tab is hidden
function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onChange = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  return visible;
}

// ============================================================================
// Public CMS Hooks (Static/Admin-Managed — Zero Realtime Subscriptions)
// ============================================================================
const CMS_STALE_TIME = 1000 * 60 * 15; // 15 minutes
const CMS_GC_TIME = 1000 * 60 * 30; // 30 minutes

export function useHeroVideos() {
  return useQuery({
    queryKey: ['homepage-hero-videos'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('homepage-hero-videos');
      const row = proxied ? proxied[0] : null;
      if (row?.description) {
        try {
          const parsed = JSON.parse(row.description);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }

      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'homepage-hero-videos')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      if (data?.description) {
        try {
          const parsed = JSON.parse(data.description);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
      return [];
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useHeroSlides() {
  return useQuery({
    queryKey: ['hero_slides'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('hero_slides');
      if (proxied) return proxied;
      const { data, error } = await supabase.from('hero_slides').select('*').order('display_order');
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function usePackages() {
  return useQuery({
    queryKey: ['packages'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('packages');
      if (proxied) return proxied;
      const { data, error } = await supabase
        .from('packages')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useRoadTrips() {
  return useQuery({
    queryKey: ['road_trips'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('road_trips');
      if (proxied) return proxied;
      const { data, error } = await supabase
        .from('road_trips')
        .select('*')
        .order('start_date', { ascending: true });
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useDestinations() {
  return useQuery({
    queryKey: ['destinations'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('destinations');
      if (proxied) return proxied;
      const { data, error } = await supabase.from('destinations').select('*').order('name');
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useGallery() {
  return useQuery({
    queryKey: ['gallery'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('gallery');
      if (proxied) return proxied;
      const { data, error } = await supabase
        .from('gallery')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useTestimonials() {
  return useQuery({
    queryKey: ['testimonials'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('testimonials');
      if (proxied) return proxied;
      const { data, error } = await supabase
        .from('testimonials')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useFaqs() {
  return useQuery({
    queryKey: ['faqs'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('faqs');
      if (proxied) return proxied;
      const { data, error } = await supabase.from('faqs').select('*').order('display_order');
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useWebsiteSettings() {
  return useQuery({
    queryKey: ['website_settings'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('website_settings');
      if (proxied && proxied.length > 0) return proxied[0];
      const { data, error } = await supabase.from('website_settings').select('*').limit(1).maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

const SOCIAL_LINKS_BROADCAST_CHANNEL = 'ca-website-social-links-sync';

export function broadcastSocialLinksUpdate(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(SOCIAL_LINKS_BROADCAST_CHANNEL);
      bc.postMessage({ event: 'social_links_updated' });
      bc.close();
    }
  } catch {
    // Ignore if BroadcastChannel is unavailable
  }
}

export function useWebsiteSocialLinks() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(SOCIAL_LINKS_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev?.data?.event === 'social_links_updated') {
          queryClient.invalidateQueries({ queryKey: ['website-social-links'] });
        }
      };
    } catch {
      // Ignore
    }
    return () => {
      try {
        bc?.close();
      } catch {
        // Ignore
      }
    };
  }, [queryClient]);

  return useQuery<SocialLinksConfig>({
    queryKey: ['website-social-links'],
    queryFn: async () => {
      const [proxiedSocial, proxiedSettings] = await Promise.all([
        fetchFromCmsProxy<any[]>('website-social-links'),
        fetchFromCmsProxy<any[]>('website_settings'),
      ]);

      let socialRaw = proxiedSocial && proxiedSocial.length > 0 ? proxiedSocial[0]?.description : null;
      let settingsRow = proxiedSettings && proxiedSettings.length > 0 ? proxiedSettings[0] : null;

      if (socialRaw === null && !proxiedSocial) {
        const { data, error } = await supabase
          .from('categories')
          .select('description')
          .eq('slug', 'website-social-links')
          .maybeSingle();
        if (error && error.code !== 'PGRST116') throw error;
        socialRaw = data?.description ?? null;
      }

      if (settingsRow === null && !proxiedSettings) {
        const { data, error } = await supabase.from('website_settings').select('*').limit(1).maybeSingle();
        if (error && error.code !== 'PGRST116') throw error;
        settingsRow = data ?? null;
      }

      const fromSocial = parseSocialLinksConfig(socialRaw);
      const fromSettings = parseSocialLinksConfig(settingsRow);

      return {
        facebook_url: fromSocial.facebook_url || fromSettings.facebook_url,
        tiktok_url: fromSocial.tiktok_url || fromSettings.tiktok_url,
        instagram_url: fromSocial.instagram_url || fromSettings.instagram_url,
        twitter_url: fromSocial.twitter_url || fromSettings.twitter_url,
        youtube_url: fromSocial.youtube_url || fromSettings.youtube_url,
        whatsapp_url: fromSocial.whatsapp_url || fromSettings.whatsapp_url,
        visible_socials: fromSocial.visible_socials,
        contact_email: fromSocial.contact_email || fromSettings.contact_email,
        contact_phone: fromSocial.contact_phone || fromSettings.contact_phone,
        address: fromSocial.address || fromSettings.address,
        site_name: fromSocial.site_name || fromSettings.site_name,
      };
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: true,
  });
}

export function useEvents() {
  return useQuery({
    queryKey: ['events'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('events');
      if (proxied) return proxied;
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('is_active', true)
        .order('event_date', { ascending: true });
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useMerch() {
  return useQuery({
    queryKey: ['merch'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('merch');
      if (proxied) return proxied;
      const { data, error } = await supabase.from('merch').select('*').order('display_order');
      if (error) throw error;
      return data;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useWhyChooseUs() {
  return useQuery({
    queryKey: ['categories-why'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('homepage-why-choose-us');
      const row = proxied ? proxied[0] : null;
      if (row?.description) {
        try {
          return JSON.parse(row.description);
        } catch {
          return null;
        }
      }
      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'homepage-why-choose-us')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      if (data?.description) {
        try {
          return JSON.parse(data.description);
        } catch {
          return null;
        }
      }
      return null;
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useHomepageExperiences() {
  return useQuery({
    queryKey: ['homepage-experiences'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('homepage-experiences');
      const row = proxied ? proxied[0] : null;
      if (row?.description) {
        try {
          return JSON.parse(row.description);
        } catch {
          return {};
        }
      }
      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'homepage-experiences')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      if (data?.description) {
        try {
          return JSON.parse(data.description);
        } catch {
          return {};
        }
      }
      return {};
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export interface SectionAppearanceConfig extends Partial<ExperiencesGlassConfig> {
  section_bg_type?: 'none' | 'image';
  section_bg_image?: string;
}

async function fetchCategoryJsonBySlug(slug: string): Promise<SectionAppearanceConfig> {
  const proxied = await fetchFromCmsProxy<any[]>(slug);
  const row = proxied ? proxied[0] : null;
  if (row?.description) {
    try {
      const parsed = JSON.parse(row.description);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  const { data, error } = await supabase
    .from('categories')
    .select('description')
    .eq('slug', slug)
    .maybeSingle();
  if (error && error.code !== 'PGRST116') throw error;
  if (data?.description) {
    try {
      const parsed = JSON.parse(data.description);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function usePollsTheme() {
  return useQuery<SectionAppearanceConfig>({
    queryKey: ['homepage-polls-theme'],
    queryFn: () => fetchCategoryJsonBySlug('homepage-polls-theme'),
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useEventsTheme() {
  return useQuery<SectionAppearanceConfig>({
    queryKey: ['homepage-events-theme'],
    queryFn: () => fetchCategoryJsonBySlug('homepage-events-theme'),
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useAboutTheme() {
  return useQuery<SectionAppearanceConfig>({
    queryKey: ['homepage-about-theme'],
    queryFn: () => fetchCategoryJsonBySlug('homepage-about-theme'),
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useGalleryTheme() {
  return useQuery<SectionAppearanceConfig>({
    queryKey: ['homepage-gallery-theme'],
    queryFn: () => fetchCategoryJsonBySlug('homepage-gallery-theme'),
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useMerchTheme() {
  return useQuery<SectionAppearanceConfig>({
    queryKey: ['homepage-merch-theme'],
    queryFn: () => fetchCategoryJsonBySlug('homepage-merch-theme'),
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export type HomepageSectionId =
  | 'hero'
  | 'voting'
  | 'experiences'
  | 'packages'
  | 'about'
  | 'events'
  | 'merch'
  | 'gallery'
  | 'testimonials'
  | 'contact';

export interface HomepageSectionConfig {
  id: HomepageSectionId;
  visible: boolean;
}

export const HOMEPAGE_SECTIONS_META: {
  id: HomepageSectionId;
  label: string;
  anchor: string;
  description: string;
}[] = [
  { id: 'hero', label: 'Hero Banner', anchor: '#home', description: 'Main landing hero and booking CTA.' },
  { id: 'voting', label: 'Community Voting & Awards', anchor: '#culture-updates', description: 'Interactive Vuka Mwaka Awards voting polls.' },
  { id: 'experiences', label: 'Explore Our Experiences', anchor: '#experiences', description: 'Frosted glass adventure and charter cards.' },
  { id: 'packages', label: 'Adventures & Travel Packages', anchor: '#packages', description: 'Curated safari and group travel packages.' },
  { id: 'about', label: 'Why Choose Us', anchor: '#about', description: 'Brand story, photo collage, and highlights.' },
  { id: 'events', label: 'Live Events', anchor: '#events', description: 'Upcoming events with countdowns and tickets.' },
  { id: 'merch', label: 'Merch Store', anchor: '#merch', description: 'Certified Adventures apparel and merchandise.' },
  { id: 'gallery', label: 'Photo Gallery', anchor: '#gallery', description: 'Masonry photo gallery with lightbox viewer.' },
  { id: 'testimonials', label: 'Guest Testimonials', anchor: '#testimonials', description: 'Verified traveler reviews carousel.' },
  { id: 'contact', label: 'Contact & Newsletter', anchor: '#contact', description: 'Newsletter signup and contact callout.' },
];

export const DEFAULT_HOMEPAGE_LAYOUT: HomepageSectionConfig[] = HOMEPAGE_SECTIONS_META.map((item) => ({
  id: item.id,
  visible: true,
}));

export function parseHomepageLayoutConfig(raw: unknown): HomepageSectionConfig[] {
  const validIds = new Set<HomepageSectionId>(HOMEPAGE_SECTIONS_META.map((m) => m.id));
  if (!Array.isArray(raw)) {
    return DEFAULT_HOMEPAGE_LAYOUT.map((s) => ({ ...s }));
  }

  const seen = new Set<HomepageSectionId>();
  const result: HomepageSectionConfig[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = (item as any).id as HomepageSectionId;
    if (validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push({ id, visible: (item as any).visible !== false });
    }
  }
  for (const def of DEFAULT_HOMEPAGE_LAYOUT) {
    if (!seen.has(def.id)) {
      result.push({ ...def });
    }
  }
  return result;
}

export function useHomepageLayout() {
  return useQuery<HomepageSectionConfig[]>({
    queryKey: ['homepage-layout'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'homepage-layout')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      if (data?.description) {
        try {
          return parseHomepageLayoutConfig(JSON.parse(data.description));
        } catch {
          return DEFAULT_HOMEPAGE_LAYOUT.map((s) => ({ ...s }));
        }
      }
      return DEFAULT_HOMEPAGE_LAYOUT.map((s) => ({ ...s }));
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export type HomepageSectionKey =
  | 'hero'
  | 'polls'
  | 'experiences'
  | 'packages'
  | 'destinations'
  | 'road_trips'
  | 'why_choose_us'
  | 'events'
  | 'merch'
  | 'gallery'
  | 'testimonials'
  | 'blog'
  | 'faqs'
  | 'contact'
  | 'footer';

export type HomepageExperienceKey =
  | 'nganya'
  | 'roadtrips'
  | 'weddings'
  | 'safari'
  | 'coaster'
  | 'private';

export interface HomepageVisibilityConfig {
  sections: Record<HomepageSectionKey, boolean>;
  experience_cards: Record<HomepageExperienceKey, boolean>;
  updated_at?: string;
}

export const DEFAULT_HOMEPAGE_VISIBILITY: HomepageVisibilityConfig = {
  sections: {
    hero: true,
    polls: true,
    experiences: true,
    packages: true,
    destinations: false,
    road_trips: false,
    why_choose_us: true,
    events: true,
    merch: true,
    gallery: true,
    testimonials: true,
    blog: false,
    faqs: false,
    contact: true,
    footer: true,
  },
  experience_cards: {
    nganya: true,
    roadtrips: true,
    weddings: true,
    safari: true,
    coaster: true,
    private: true,
  },
};

export function parseHomepageVisibilityConfig(
  raw?: string | Record<string, any> | null
): HomepageVisibilityConfig {
  const fallback: HomepageVisibilityConfig = {
    sections: { ...DEFAULT_HOMEPAGE_VISIBILITY.sections },
    experience_cards: { ...DEFAULT_HOMEPAGE_VISIBILITY.experience_cards },
  };
  if (!raw) return fallback;

  let parsed: any = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
  if (!parsed || typeof parsed !== 'object') return fallback;

  const sections = { ...fallback.sections };
  if (parsed.sections && typeof parsed.sections === 'object') {
    (Object.keys(sections) as HomepageSectionKey[]).forEach((key) => {
      if (typeof parsed.sections[key] === 'boolean') {
        sections[key] = parsed.sections[key];
      }
    });
  }

  const experience_cards = { ...fallback.experience_cards };
  if (parsed.experience_cards && typeof parsed.experience_cards === 'object') {
    (Object.keys(experience_cards) as HomepageExperienceKey[]).forEach((key) => {
      if (typeof parsed.experience_cards[key] === 'boolean') {
        experience_cards[key] = parsed.experience_cards[key];
      }
    });
  }

  return {
    sections,
    experience_cards,
    updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : undefined,
  };
}

const VISIBILITY_BROADCAST_CHANNEL = 'ca-homepage-visibility-sync';

export function broadcastHomepageVisibilityUpdate(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(VISIBILITY_BROADCAST_CHANNEL);
      bc.postMessage({ event: 'visibility_updated' });
      bc.close();
    }
  } catch {
    // Ignore if BroadcastChannel is unavailable
  }
}

export function useHomepageVisibility() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(VISIBILITY_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev?.data?.event === 'visibility_updated') {
          queryClient.invalidateQueries({ queryKey: ['homepage-visibility'] });
        }
      };
    } catch {
      // Ignore
    }
    return () => {
      try {
        bc?.close();
      } catch {
        // Ignore
      }
    };
  }, [queryClient]);

  return useQuery<HomepageVisibilityConfig>({
    queryKey: ['homepage-visibility'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('homepage-visibility');
      const row = proxied ? proxied[0] : null;
      if (row?.description) {
        return parseHomepageVisibilityConfig(row.description);
      }
      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'homepage-visibility')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      return parseHomepageVisibilityConfig(data?.description);
    },
    staleTime: 1000 * 60 * 2,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: true,
  });
}

export interface ExperiencesGlassConfig {
  glass_opacity: number;
  glass_blur: number;
  glass_contrast: number;
  section_dim: number;
  bg_contrast: number;
  bg_brightness: number;
}

export const DEFAULT_EXPERIENCES_GLASS: ExperiencesGlassConfig = {
  glass_opacity: 26,
  glass_blur: 20,
  glass_contrast: 50,
  section_dim: 50,
  bg_contrast: 106,
  bg_brightness: 94,
};

export function parseExperiencesGlassConfig(data?: Record<string, any> | null): ExperiencesGlassConfig {
  if (!data || typeof data !== 'object') {
    return { ...DEFAULT_EXPERIENCES_GLASS };
  }

  const legacyOverlayNum = Number(data.section_bg_overlay);
  const fallbackSectionDim = Number.isFinite(legacyOverlayNum) && legacyOverlayNum > 0
    ? legacyOverlayNum
    : DEFAULT_EXPERIENCES_GLASS.section_dim;

  return {
    glass_opacity: clampNum(data.glass_opacity, DEFAULT_EXPERIENCES_GLASS.glass_opacity, 5, 85),
    glass_blur: clampNum(data.glass_blur, DEFAULT_EXPERIENCES_GLASS.glass_blur, 0, 36),
    glass_contrast: clampNum(data.glass_contrast, DEFAULT_EXPERIENCES_GLASS.glass_contrast, 0, 100),
    section_dim: clampNum(data.section_dim, fallbackSectionDim, 0, 85),
    bg_contrast: clampNum(data.bg_contrast, DEFAULT_EXPERIENCES_GLASS.bg_contrast, 60, 160),
    bg_brightness: clampNum(data.bg_brightness, DEFAULT_EXPERIENCES_GLASS.bg_brightness, 40, 140),
  };
}

export function computeExperiencesGlassStyles(config: ExperiencesGlassConfig, isDark: boolean) {
  const opacityRatio = config.glass_opacity / 100;
  const contrastRatio = config.glass_contrast / 100;
  const dimRatio = config.section_dim / 100;

  const cardBgAlpha = isDark
    ? Math.min(0.88, Math.max(0.08, 0.06 + opacityRatio * 0.68 + contrastRatio * 0.24))
    : Math.min(0.94, Math.max(0.24, 0.18 + opacityRatio * 0.62 + contrastRatio * 0.24));

  const cardBg = isDark
    ? `rgba(10, 20, 32, ${cardBgAlpha.toFixed(3)})`
    : `rgba(255, 255, 255, ${cardBgAlpha.toFixed(3)})`;

  const cardBorder = isDark
    ? `rgba(255, 255, 255, ${Math.min(0.42, 0.08 + contrastRatio * 0.26).toFixed(3)})`
    : `rgba(255, 255, 255, ${Math.min(0.95, 0.45 + contrastRatio * 0.42).toFixed(3)})`;

  const highlightAlpha = isDark
    ? Math.min(0.32, 0.08 + contrastRatio * 0.18)
    : Math.min(0.95, 0.55 + contrastRatio * 0.35);

  const shadowAlpha = isDark
    ? 0.26 + contrastRatio * 0.24
    : 0.06 + contrastRatio * 0.08;

  const outerRing = isDark
    ? ''
    : `, 0 0 0 1px rgba(15, 23, 42, ${(0.05 + contrastRatio * 0.09).toFixed(3)})`;

  const cardStyle: CSSProperties = {
    backgroundColor: cardBg,
    borderColor: cardBorder,
    backdropFilter: `blur(${config.glass_blur}px) saturate(155%)`,
    WebkitBackdropFilter: `blur(${config.glass_blur}px) saturate(155%)`,
    boxShadow: `inset 0 1px 0 rgba(255, 255, 255, ${highlightAlpha.toFixed(3)})${outerRing}, 0 20px 44px -16px rgba(8, 18, 27, ${shadowAlpha.toFixed(3)})`,
  };

  const sectionScrimColor = isDark
    ? `rgba(8, 18, 27, ${dimRatio.toFixed(3)})`
    : `rgba(248, 246, 242, ${Math.min(0.92, dimRatio * 1.05).toFixed(3)})`;

  const mediaFilter = `contrast(${config.bg_contrast}%) brightness(${config.bg_brightness}%)`;

  const dividerColor = isDark
    ? `rgba(255, 255, 255, ${(0.08 + contrastRatio * 0.14).toFixed(3)})`
    : `rgba(15, 23, 42, ${(0.07 + contrastRatio * 0.11).toFixed(3)})`;

  const descriptionColor = isDark
    ? `rgba(244, 232, 210, ${(0.68 + contrastRatio * 0.24).toFixed(3)})`
    : `rgba(51, 65, 85, ${(0.78 + contrastRatio * 0.20).toFixed(3)})`;

  return {
    cardStyle,
    sectionScrimColor,
    mediaFilter,
    dividerColor,
    descriptionColor,
  };
}

export interface AuthPageThemeConfig {
  image_url: string;
  glass_opacity: number;
  glass_blur: number;
  backdrop_dim: number;
  image_contrast: number;
  image_brightness: number;
}

export const DEFAULT_AUTH_PAGE_THEME: AuthPageThemeConfig = {
  image_url: '',
  glass_opacity: 24,
  glass_blur: 20,
  backdrop_dim: 28,
  image_contrast: 105,
  image_brightness: 95,
};

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function parseAuthPageThemeConfig(rawJson?: string | null): AuthPageThemeConfig {
  if (!rawJson) return { ...DEFAULT_AUTH_PAGE_THEME };
  try {
    const parsed = JSON.parse(rawJson);
    return {
      image_url: typeof parsed?.image_url === 'string' ? parsed.image_url.trim() : '',
      glass_opacity: clampNum(parsed?.glass_opacity, DEFAULT_AUTH_PAGE_THEME.glass_opacity, 0, 85),
      glass_blur: clampNum(parsed?.glass_blur, DEFAULT_AUTH_PAGE_THEME.glass_blur, 0, 36),
      backdrop_dim: clampNum(parsed?.backdrop_dim, DEFAULT_AUTH_PAGE_THEME.backdrop_dim, 0, 80),
      image_contrast: clampNum(parsed?.image_contrast, DEFAULT_AUTH_PAGE_THEME.image_contrast, 60, 160),
      image_brightness: clampNum(parsed?.image_brightness, DEFAULT_AUTH_PAGE_THEME.image_brightness, 40, 140),
    };
  } catch {
    return { ...DEFAULT_AUTH_PAGE_THEME };
  }
}

export function useAuthPageBackground() {
  return useQuery<AuthPageThemeConfig>({
    queryKey: ['auth-page-background'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('auth-page-background');
      const row = proxied ? proxied[0] : null;
      if (row?.description) {
        return parseAuthPageThemeConfig(row.description);
      }
      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'auth-page-background')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      return parseAuthPageThemeConfig(data?.description);
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

// ============================================================================
// Slide-Out Navigation Menu Glassmorphism Config
// ============================================================================
export interface MenuThemeConfig {
  enabled: boolean;
  glass_opacity: number;
  glass_blur: number;
  border_contrast: number;
  orange_glow: number;
  backdrop_dim: number;
}

export const DEFAULT_MENU_THEME: MenuThemeConfig = {
  enabled: true,
  glass_opacity: 68,
  glass_blur: 22,
  border_contrast: 36,
  orange_glow: 18,
  backdrop_dim: 55,
};

export function parseMenuThemeConfig(raw?: string | Record<string, any> | null): MenuThemeConfig {
  if (!raw) return { ...DEFAULT_MENU_THEME };
  let parsed: any = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ...DEFAULT_MENU_THEME };
    }
  }
  if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_MENU_THEME };

  return {
    enabled: parsed.enabled !== false,
    glass_opacity: clampNum(parsed.glass_opacity, DEFAULT_MENU_THEME.glass_opacity, 20, 94),
    glass_blur: clampNum(parsed.glass_blur, DEFAULT_MENU_THEME.glass_blur, 0, 36),
    border_contrast: clampNum(parsed.border_contrast, DEFAULT_MENU_THEME.border_contrast, 0, 100),
    orange_glow: clampNum(parsed.orange_glow, DEFAULT_MENU_THEME.orange_glow, 0, 60),
    backdrop_dim: clampNum(parsed.backdrop_dim, DEFAULT_MENU_THEME.backdrop_dim, 0, 85),
  };
}

export function computeMenuGlassStyles(config: MenuThemeConfig) {
  const contrastRatio = config.border_contrast / 100;
  const glowRatio = config.orange_glow / 100;
  const dimAlpha = config.backdrop_dim / 100;

  if (!config.enabled) {
    const panelStyle: CSSProperties = {
      backgroundColor: 'rgba(8, 18, 27, 0.98)',
      borderLeft: '1px solid rgba(255, 255, 255, 0.10)',
      boxShadow: '-24px 0 60px rgba(0, 0, 0, 0.65)',
    };
    const backdropStyle: CSSProperties = {
      backgroundColor: `rgba(4, 10, 16, ${Math.max(0.55, dimAlpha).toFixed(3)})`,
    };
    return {
      panelStyle,
      backdropStyle,
      dividerColor: 'rgba(255, 255, 255, 0.08)',
    };
  }

  const bgAlpha = config.glass_opacity / 100;
  const borderAlpha = 0.08 + contrastRatio * 0.28;
  const highlightAlpha = 0.08 + contrastRatio * 0.24;
  const topOrangeAlpha = glowRatio * 0.95;
  const midOrangeAlpha = glowRatio * 0.42;

  const panelStyle: CSSProperties = {
    backgroundColor: `rgba(8, 18, 27, ${bgAlpha.toFixed(3)})`,
    backgroundImage: `linear-gradient(155deg, rgba(255, 106, 0, ${topOrangeAlpha.toFixed(3)}) 0%, rgba(230, 122, 58, ${midOrangeAlpha.toFixed(3)}) 32%, rgba(8, 18, 27, 0.12) 78%)`,
    backdropFilter: `blur(${config.glass_blur}px) saturate(165%)`,
    WebkitBackdropFilter: `blur(${config.glass_blur}px) saturate(165%)`,
    borderLeft: `1px solid rgba(255, 255, 255, ${borderAlpha.toFixed(3)})`,
    boxShadow: `inset 1px 0 0 rgba(255, 255, 255, ${highlightAlpha.toFixed(3)}), -24px 0 60px rgba(0, 0, 0, 0.58)`,
  };

  const backdropStyle: CSSProperties = {
    backgroundColor: `rgba(4, 10, 16, ${dimAlpha.toFixed(3)})`,
    backdropFilter: 'blur(4px)',
    WebkitBackdropFilter: 'blur(4px)',
  };

  const dividerColor = `rgba(255, 255, 255, ${(0.06 + contrastRatio * 0.12).toFixed(3)})`;

  return {
    panelStyle,
    backdropStyle,
    dividerColor,
  };
}

const MENU_THEME_BROADCAST_CHANNEL = 'ca-navigation-menu-theme-sync';

export function broadcastMenuThemeUpdate(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(MENU_THEME_BROADCAST_CHANNEL);
      bc.postMessage({ event: 'menu_theme_updated' });
      bc.close();
    }
  } catch {
    // Ignore if BroadcastChannel is unavailable
  }
}

export function useMenuTheme() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(MENU_THEME_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev?.data?.event === 'menu_theme_updated') {
          queryClient.invalidateQueries({ queryKey: ['navigation-menu-theme'] });
        }
      };
    } catch {
      // Ignore
    }
    return () => {
      try {
        bc?.close();
      } catch {
        // Ignore
      }
    };
  }, [queryClient]);

  return useQuery<MenuThemeConfig>({
    queryKey: ['navigation-menu-theme'],
    queryFn: async () => {
      const proxied = await fetchFromCmsProxy<any[]>('navigation-menu-theme');
      const row = proxied ? proxied[0] : null;
      if (row?.description) {
        return parseMenuThemeConfig(row.description);
      }
      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'navigation-menu-theme')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      return parseMenuThemeConfig(data?.description);
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

// ============================================================================
// Community Polls & Lightweight Tally System (Free-Tier Scalable)
// ============================================================================
export type PollStatusMode = 'auto' | 'live' | 'open' | 'closed';
export type ResolvedPollStatus = 'LIVE' | 'OPEN' | 'CLOSED';

export interface CulturePollOption {
  id: string;
  title: string;
  subtitle?: string;
  image_url?: string;
}

export interface CulturePoll {
  id: string;
  question: string;
  category?: string;
  subtitle?: string;
  status?: PollStatusMode;
  closes_at?: string;
  is_active: boolean;
  options: CulturePollOption[];
}

export interface CultureTallyRow {
  poll_id: string;
  option_id: string;
  vote_count: number;
}

export type TallyMap = Record<string, Record<string, number>>;

export function resolvePollStatus(poll: CulturePoll, nowMs: number = Date.now()): ResolvedPollStatus {
  if (poll.is_active === false || poll.status === 'closed') {
    return 'CLOSED';
  }
  if (poll.closes_at) {
    const closesMs = Date.parse(poll.closes_at);
    if (!Number.isNaN(closesMs) && nowMs >= closesMs) {
      return 'CLOSED';
    }
  }
  if (poll.status === 'live') return 'LIVE';
  if (poll.status === 'open') return 'OPEN';

  if (poll.closes_at) {
    const closesMs = Date.parse(poll.closes_at);
    if (!Number.isNaN(closesMs) && closesMs - nowMs <= 48 * 60 * 60 * 1000) {
      return 'LIVE';
    }
  }
  return 'OPEN';
}

const VOTER_TOKEN_KEY = 'ca_culture_voter_token_v1';
const MY_VOTES_KEY = 'ca_culture_poll_my_votes_v1';
const POLL_BROADCAST_CHANNEL = 'ca-culture-polls-live';
export const LOCAL_POLL_SYNC_EVENT = 'ca-culture-polls-local-sync';

function buildTallyMap(rows: CultureTallyRow[]): TallyMap {
  const map: TallyMap = {};
  for (const r of rows) {
    if (!r.poll_id || !r.option_id) continue;
    if (!map[r.poll_id]) map[r.poll_id] = {};
    map[r.poll_id][r.option_id] = Number(r.vote_count || 0);
  }
  return map;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeCookie(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; SameSite=Lax`;
}

export function getOrCreateVoterToken(): string {
  if (typeof window === 'undefined') return 'server-session-token';
  let token = window.localStorage.getItem(VOTER_TOKEN_KEY) || readCookie(VOTER_TOKEN_KEY);
  if (!token || token.trim().length < 8) {
    token =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `voter_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  }
  window.localStorage.setItem(VOTER_TOKEN_KEY, token);
  writeCookie(VOTER_TOKEN_KEY, token);
  return token;
}

export function getSavedUserPollVotes(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MY_VOTES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveConfirmedUserVotes(votes: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MY_VOTES_KEY, JSON.stringify(votes));
  } catch {
    // Ignore storage quota errors
  }
}

// Local same-browser multi-tab sync only (0 Supabase Realtime connections consumed)
export function broadcastPollsEvent(
  event: 'vote_cast' | 'votes_reset' | 'polls_updated',
  payload?: Record<string, any>
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(LOCAL_POLL_SYNC_EVENT, { detail: { event, ...payload } }));
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(POLL_BROADCAST_CHANNEL);
      bc.postMessage({ event, ...payload });
      bc.close();
    }
  } catch {
    // Ignore if BroadcastChannel is blocked
  }
}

export function useCulturePolls() {
  const queryClient = useQueryClient();
  const isVisible = useDocumentVisible();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(POLL_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev?.data?.event === 'polls_updated') {
          queryClient.invalidateQueries({ queryKey: ['homepage-culture-polls'] });
          queryClient.invalidateQueries({ queryKey: ['culture-poll-tallies'] });
        }
      };
    } catch {
      // Ignore
    }
    return () => {
      try {
        bc?.close();
      } catch {
        // Ignore
      }
    };
  }, [queryClient]);

  return useQuery({
    queryKey: ['homepage-culture-polls'],
    queryFn: async () => {
      if (await isServerProxyAvailable()) {
        try {
          const res = await fetch('/api/public/polls', {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
          });
          if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
            const json = await res.json();
            if (Array.isArray(json?.polls)) {
              return json.polls as CulturePoll[];
            }
          }
        } catch {
          // Fall through to direct Supabase query
        }
      }

      const { data, error } = await supabase
        .from('categories')
        .select('description')
        .eq('slug', 'homepage-culture-polls')
        .maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      if (data?.description) {
        try {
          const parsed = JSON.parse(data.description);
          return Array.isArray(parsed) ? (parsed as CulturePoll[]) : [];
        } catch {
          return [];
        }
      }
      return [];
    },
    staleTime: 1000 * 30,
    gcTime: 1000 * 60 * 10,
    refetchInterval: isVisible ? 60_000 : false,
    refetchOnWindowFocus: false,
  });
}

// Fetch caller's confirmed remote votes once per session/user (not on every tally tick)
export function useMyRemotePollVotes(voterToken: string, userId: string | null) {
  return useQuery({
    queryKey: ['culture-my-votes', voterToken, userId || 'anon'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_culture_poll_state', {
        p_voter_token: voterToken,
      });
      if (error || !data) {
        return { myVotes: null as Record<string, string> | null, rpcAvailable: false };
      }
      const myVotes = (data?.my_votes && typeof data.my_votes === 'object' ? data.my_votes : {}) as Record<string, string>;
      // Sync authoritative confirmed DB votes to localStorage cache
      saveConfirmedUserVotes(myVotes);
      return { myVotes, rpcAvailable: true };
    },
    staleTime: 1000 * 60 * 10,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
  });
}

// Singleton ref-counted Realtime manager for lightweight culture_poll_tallies only
// Guarantees at most 1 WebSocket channel per tab and closes automatically when hidden/closed
let sharedTallyChannel: ReturnType<typeof supabase.channel> | null = null;
let sharedTallySubscribers = 0;
let sharedTallyConnected = false;
const tallyStatusListeners = new Set<(connected: boolean) => void>();

function notifyTallyStatus(connected: boolean) {
  sharedTallyConnected = connected;
  tallyStatusListeners.forEach((cb) => cb(connected));
}

function retainTallyRealtime(queryClient: ReturnType<typeof useQueryClient>): () => void {
  sharedTallySubscribers += 1;

  if (!sharedTallyChannel && typeof window !== 'undefined') {
    sharedTallyChannel = supabase
      .channel('public-culture-poll-tallies-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'culture_poll_tallies' },
        (payload) => {
          const eventType = payload.eventType;
          const nextRow = payload.new as Partial<CultureTallyRow> | null;
          const oldRow = payload.old as Partial<CultureTallyRow> | null;

          queryClient.setQueryData<{ tallies: TallyMap; tableAvailable: boolean }>(
            ['culture-poll-tallies'],
            (prev) => {
              const nextTallies: TallyMap = { ...(prev?.tallies || {}) };

              if ((eventType === 'INSERT' || eventType === 'UPDATE') && nextRow?.poll_id && nextRow?.option_id) {
                nextTallies[nextRow.poll_id] = {
                  ...(nextTallies[nextRow.poll_id] || {}),
                  [nextRow.option_id]: Number(nextRow.vote_count || 0),
                };
              } else if (eventType === 'DELETE' && oldRow?.poll_id) {
                if (oldRow.option_id && nextTallies[oldRow.poll_id]) {
                  const updatedPoll = { ...nextTallies[oldRow.poll_id] };
                  delete updatedPoll[oldRow.option_id];
                  nextTallies[oldRow.poll_id] = updatedPoll;
                } else {
                  delete nextTallies[oldRow.poll_id];
                }
              }

              return {
                tallies: nextTallies,
                tableAvailable: true,
              };
            }
          );
        }
      )
      .subscribe((status) => {
        notifyTallyStatus(status === 'SUBSCRIBED');
      });
  }

  return () => {
    sharedTallySubscribers = Math.max(0, sharedTallySubscribers - 1);
    if (sharedTallySubscribers === 0 && sharedTallyChannel) {
      const ch = sharedTallyChannel;
      sharedTallyChannel = null;
      notifyTallyStatus(false);
      void supabase.removeChannel(ch);
    }
  };
}

export function useCulturePollVotes(options?: { hasActivePolls?: boolean }) {
  const queryClient = useQueryClient();
  const isVisible = useDocumentVisible();
  const hasActivePolls = options?.hasActivePolls ?? true;
  const [isRealtimeConnected, setIsRealtimeConnected] = useState<boolean>(sharedTallyConnected);

  // Jittered fallback interval prevents synchronized thundering-herd spikes
  const [jitterMs] = useState(() => Math.floor(Math.random() * 1500));

  useEffect(() => {
    tallyStatusListeners.add(setIsRealtimeConnected);
    setIsRealtimeConnected(sharedTallyConnected);
    return () => {
      tallyStatusListeners.delete(setIsRealtimeConnected);
    };
  }, []);

  // Subscribe to lightweight tally updates only while tab is visible & polls are active
  useEffect(() => {
    if (!isVisible || !hasActivePolls) return;
    return retainTallyRealtime(queryClient);
  }, [isVisible, hasActivePolls, queryClient]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(POLL_BROADCAST_CHANNEL);
        bc.onmessage = (ev) => {
          if (ev?.data?.event === 'vote_cast' || ev?.data?.event === 'votes_reset') {
            queryClient.invalidateQueries({ queryKey: ['culture-poll-tallies'] });
            window.dispatchEvent(new CustomEvent(LOCAL_POLL_SYNC_EVENT, { detail: ev.data }));
          }
        };
      }
    } catch {
      // Ignore
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === MY_VOTES_KEY) {
        window.dispatchEvent(new CustomEvent(LOCAL_POLL_SYNC_EVENT));
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      try {
        bc?.close();
      } catch {
        // Ignore
      }
      window.removeEventListener('storage', handleStorage);
    };
  }, [queryClient]);

  // Adaptive refresh:
  // - Hidden tab or all polls closed: 0 polling
  // - Realtime subscribed: 30s background reconciliation (Realtime pushes votes <200ms)
  // - Realtime unavailable / >200 cap reached: 4–5.5s polling via Express 2s RAM micro-cache
  const refetchInterval =
    !isVisible || !hasActivePolls
      ? false
      : isRealtimeConnected
      ? 30_000
      : 4_000 + jitterMs;

  return useQuery({
    queryKey: ['culture-poll-tallies'],
    queryFn: async () => {
      // Prefer Express 2s micro-cache when active to protect Supabase Free tier
      if (await isServerProxyAvailable()) {
        try {
          const res = await fetch('/api/public/tallies', {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
          });
          if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
            const json = await res.json();
            const rows = (Array.isArray(json?.tallies) ? json.tallies : []) as CultureTallyRow[];
            return {
              tallies: buildTallyMap(rows),
              tableAvailable: true,
            };
          }
        } catch {
          // Fall back to direct lightweight Supabase tally read
        }
      }

      const { data, error } = await supabase
        .from('culture_poll_tallies')
        .select('poll_id, option_id, vote_count');

      if (error) {
        return { tallies: {} as TallyMap, tableAvailable: false };
      }

      return {
        tallies: buildTallyMap((data || []) as CultureTallyRow[]),
        tableAvailable: true,
      };
    },
    staleTime: 1000,
    gcTime: 1000 * 60 * 10,
    refetchInterval,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
}

export interface CastVoteResult {
  ok: boolean;
  alreadyVoted?: boolean;
  expired?: boolean;
  invalidOption?: boolean;
  rateLimited?: boolean;
  votedOptionId?: string;
  tallies?: CultureTallyRow[];
  persistedRemote: boolean;
  error?: string;
}

export async function castCulturePollVote(
  poll: CulturePoll,
  optionId: string
): Promise<CastVoteResult> {
  if (resolvePollStatus(poll) === 'CLOSED') {
    return {
      ok: false,
      expired: true,
      persistedRemote: false,
      error: 'This poll has closed and is no longer accepting votes.',
    };
  }

  const voterToken = getOrCreateVoterToken();

  try {
    let result: any = null;

    // Use rate-limited Express endpoint when proxy is configured (never cached)
    if (await isServerProxyAvailable()) {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;

      const res = await fetch('/api/public/vote', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          pollId: poll.id,
          optionId,
          voterToken,
        }),
      });

      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const json = await res.json();
        if (res.status === 429) {
          return {
            ok: false,
            rateLimited: true,
            persistedRemote: false,
            error: json?.error || 'Too many requests right now. Please wait a few seconds and retry.',
          };
        }
        if (res.ok) {
          result = json;
        } else if (res.status >= 400 && res.status < 500) {
          return {
            ok: false,
            persistedRemote: false,
            error: json?.error || 'Unable to submit vote. Please check and retry.',
          };
        }
      }
    }

    // Direct atomic Postgres RPC fallback (when Vite dev or proxy unavailable)
    if (!result) {
      const { data, error } = await supabase.rpc('cast_culture_vote', {
        p_poll_id: poll.id,
        p_option_id: optionId,
        p_voter_token: voterToken,
      });

      if (error) {
        return {
          ok: false,
          persistedRemote: false,
          error:
            error.code === '42883'
              ? 'Voting system setup is pending in the database. Please notify an administrator.'
              : 'Could not save your vote due to a connection issue. Please tap again to retry.',
        };
      }
      result = data;
    }

    if (result?.ok) {
      const confirmedId = result.voted_option_id || optionId;
      const prevVotes = getSavedUserPollVotes();
      saveConfirmedUserVotes({ ...prevVotes, [poll.id]: confirmedId });
      broadcastPollsEvent('vote_cast', { pollId: poll.id, optionId: confirmedId });

      return {
        ok: true,
        votedOptionId: confirmedId,
        tallies: Array.isArray(result.tallies) ? result.tallies : undefined,
        persistedRemote: true,
      };
    }

    if (result?.already_voted) {
      const confirmedId = result.voted_option_id || optionId;
      const prevVotes = getSavedUserPollVotes();
      saveConfirmedUserVotes({ ...prevVotes, [poll.id]: confirmedId });
      return {
        ok: false,
        alreadyVoted: true,
        votedOptionId: confirmedId,
        tallies: Array.isArray(result.tallies) ? result.tallies : undefined,
        persistedRemote: true,
        error: 'Your previous vote for this poll is already recorded.',
      };
    }

    if (result?.expired) {
      return {
        ok: false,
        expired: true,
        persistedRemote: false,
        error: result?.error || 'This poll has closed and is no longer accepting votes.',
      };
    }

    if (result?.invalid_option || result?.invalid_poll) {
      return {
        ok: false,
        invalidOption: true,
        persistedRemote: false,
        error: result?.error || 'This voting option is no longer valid.',
      };
    }

    return {
      ok: false,
      persistedRemote: false,
      error: result?.error || 'Unable to save your vote right now. Please tap again to retry.',
    };
  } catch {
    return {
      ok: false,
      persistedRemote: false,
      error: 'Network error while saving your vote. Your vote was NOT counted—please retry.',
    };
  }
}

export function mergePollTallyRows(
  prev: { tallies: TallyMap; tableAvailable: boolean } | undefined,
  pollId: string,
  rows: CultureTallyRow[]
): { tallies: TallyMap; tableAvailable: boolean } {
  const nextTallies: TallyMap = { ...(prev?.tallies || {}) };
  const pollCounts: Record<string, number> = {};
  for (const r of rows) {
    if (r.poll_id === pollId && r.option_id) {
      pollCounts[r.option_id] = Number(r.vote_count || 0);
    }
  }
  nextTallies[pollId] = pollCounts;
  return {
    tallies: nextTallies,
    tableAvailable: true,
  };
}
