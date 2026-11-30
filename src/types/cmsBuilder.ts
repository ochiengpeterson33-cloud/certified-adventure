import {
  DEFAULT_HOMEPAGE_LAYOUT,
  HOMEPAGE_SECTIONS_META,
  HomepageSectionId,
} from '../hooks/useSupabaseData';

export type DeviceMode = 'desktop' | 'tablet' | 'mobile';

export type BuilderElementType =
  | 'heading'
  | 'text'
  | 'image'
  | 'button'
  | 'card'
  | 'spacer';

export interface ResponsiveStyleOverrides {
  tablet?: Record<string, string | number | boolean | undefined>;
  mobile?: Record<string, string | number | boolean | undefined>;
}

export interface ElementStyleProps {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  letterSpacing?: number;
  paddingTop?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  paddingRight?: number;
  marginTop?: number;
  marginBottom?: number;
  widthPercent?: number;
  maxWidthPx?: number;
  heightPx?: number;
  aspectRatio?: 'auto' | '16/9' | '4/3' | '1/1' | '3/4';
  objectFit?: 'cover' | 'contain' | 'fill';
  focalX?: number; // 0..100
  focalY?: number; // 0..100
  zoom?: number; // 100..200
  buttonVariant?: 'solid' | 'outline' | 'glass';
  buttonSize?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  hideOnDesktop?: boolean;
  hideOnTablet?: boolean;
  hideOnMobile?: boolean;
  responsive?: ResponsiveStyleOverrides;
}

export interface BuilderElement {
  id: string;
  type: BuilderElementType;
  visible: boolean;
  // Heading / Text
  text?: string;
  headingTag?: 'h1' | 'h2' | 'h3' | 'h4';
  // Links (Heading, Text, Image, Button, Card)
  href?: string;
  openInNewTab?: boolean;
  // Image
  src?: string;
  alt?: string;
  // Button
  buttonLabel?: string;
  // Card
  cardTitle?: string;
  cardDesc?: string;
  cardBadge?: string;
  // Spacer / Divider
  showDivider?: boolean;
  dividerColor?: string;
  dividerWidthPercent?: number;
  // Shared styles
  style: ElementStyleProps;
}

export interface ColumnStyleProps {
  backgroundImage?: string;
  backgroundColor?: string;
  backgroundSize?: 'cover' | 'contain' | 'auto';
  focalX?: number; // 0..100
  focalY?: number; // 0..100
  backgroundZoom?: number; // 100..200
  backgroundBlur?: number; // 0..24 px
  backgroundBrightness?: number; // 40..150 %
  backgroundContrast?: number; // 50..150 %
  backgroundOverlayColor?: string;
  backgroundOverlayOpacity?: number; // 0..90 %
  backdropGlass?: boolean;
  backdropBlur?: number; // 0..24 px
  verticalAlign?: 'top' | 'center' | 'bottom';
  minHeightPx?: number;
  paddingTop?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  paddingRight?: number;
  borderRadius?: number;
  borderWidth?: number;
  borderColor?: string;
  boxShadow?: 'none' | 'sm' | 'md' | 'lg' | 'glass';
  hoverEffect?: 'none' | 'zoom' | 'lift';
  responsive?: {
    tablet?: { minHeightPx?: number; paddingTop?: number; paddingBottom?: number; paddingLeft?: number; paddingRight?: number };
    mobile?: { minHeightPx?: number; paddingTop?: number; paddingBottom?: number; paddingLeft?: number; paddingRight?: number };
  };
}

export interface BuilderColumn {
  id: string;
  elements: BuilderElement[];
  style?: ColumnStyleProps;
}

export interface SectionContainerStyle {
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundOverlayOpacity?: number;
  paddingTop?: number;
  paddingBottom?: number;
  marginTop?: number;
  marginBottom?: number;
  maxWidth?: 'full' | '1280px' | '1024px' | '896px';
  minHeightPx?: number;
  borderWidth?: number;
  borderColor?: string;
  borderRadius?: number;
  columnGap?: number;
  hideOnDesktop?: boolean;
  hideOnTablet?: boolean;
  hideOnMobile?: boolean;
}

export interface WhyChooseUsItem {
  title: string;
  desc: string;
  icon?: 'Compass' | 'Shield' | 'Target' | 'Navigation';
}

export interface WhyChooseUsSectionData {
  badgeText?: string;
  title?: string;
  subtitle?: string;
  image_url?: string;
  image_url_2?: string;
  image_url_3?: string;
  imageFocus1?: { x: number; y: number };
  imageFocus2?: { x: number; y: number };
  imageFocus3?: { x: number; y: number };
  list?: WhyChooseUsItem[];
}

export interface ContactSectionData {
  headingPrefix?: string;
  headingHighlight?: string;
  subtitle?: string;
  buttonLabel?: string;
}

export interface BuilderSection {
  id: string;
  kind: 'system' | 'custom';
  systemId?: HomepageSectionId;
  label: string;
  visible: boolean;
  columns: BuilderColumn[];
  containerStyle: SectionContainerStyle;
  /** Optional custom banner/widgets placed inside or above a system section */
  slotPosition?: 'above' | 'below';
  /** In-preview editable content overrides for integrated system sections (e.g. Why Choose Us, Contact) */
  sectionData?: Record<string, any>;
}

export interface PageContentDocument {
  sections: BuilderSection[];
}

export type CmsPageStatus = 'draft' | 'published' | 'hidden';

export interface CmsPage {
  id: string;
  title: string;
  slug: string;
  status: CmsPageStatus;
  is_homepage: boolean;
  seo_title: string;
  seo_description: string;
  seo_image: string;
  draft_content: PageContentDocument;
  published_content: PageContentDocument | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CmsPageRevision {
  id: string;
  page_id: string;
  version_number: number;
  revision_type: 'draft' | 'published' | 'restore';
  note: string;
  content: PageContentDocument;
  created_by_email?: string;
  created_at: string;
}

export interface GlobalNavLinkConfig {
  id: string;
  label: string;
  target: string; // e.g. 'home', 'experiences', '/custom-page', 'https://...'
}

export interface GlobalSiteSettings {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  lightBackgroundColor: string;
  darkBackgroundColor: string;
  headingFont: string;
  bodyFont: string;
  buttonRadius: number;
  buttonStyle: 'solid' | 'gradient' | 'outline';
  containerMaxWidth: number;
  sectionVerticalSpacing: number;
  headerSticky: boolean;
  headerShowThemeToggle: boolean;
  headerShowCart: boolean;
  headerCtaText: string;
  logoUrl: string;
  footerLogoUrl: string;
  footerTagline: string;
  footerCopyright: string;
  navLinks: GlobalNavLinkConfig[];
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSiteSettings = {
  primaryColor: '#000000',
  secondaryColor: '#262626',
  accentColor: '#171717',
  lightBackgroundColor: '#FFFFFF',
  darkBackgroundColor: '#000000',
  headingFont: 'Poppins',
  bodyFont: 'Inter',
  buttonRadius: 12,
  buttonStyle: 'solid',
  containerMaxWidth: 1280,
  sectionVerticalSpacing: 96,
  headerSticky: true,
  headerShowThemeToggle: true,
  headerShowCart: true,
  headerCtaText: 'BOOK NOW',
  logoUrl: '',
  footerLogoUrl: '',
  footerTagline:
    'Certified Adventures provides world-class, premium adventure experiences. We turn ordinary trips into extraordinary lifestyle memories.',
  footerCopyright: `© ${new Date().getFullYear()} Certified Adventures. All rights reserved.`,
  navLinks: [
    { id: 'home', label: 'HOME', target: 'home' },
    { id: 'experiences', label: 'EXPERIENCES', target: 'experiences' },
    { id: 'packages', label: 'ADVENTURES', target: 'packages' },
    { id: 'gallery', label: 'GALLERY', target: 'gallery' },
    { id: 'events', label: 'EVENTS', target: 'events' },
    { id: 'merch', label: 'MERCH', target: 'merch' },
    { id: 'about', label: 'ABOUT', target: 'about' },
    { id: 'contact', label: 'CONTACT', target: 'contact' },
  ],
};

export function createUid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeHref(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:')
  ) {
    return trimmed;
  }
  // Reject javascript:, data:, vbscript:, etc.
  return '';
}

export function createDefaultElement(type: BuilderElementType): BuilderElement {
  const id = createUid('el');
  switch (type) {
    case 'heading':
      return {
        id,
        type: 'heading',
        visible: true,
        text: 'Craft Unforgettable Journeys',
        headingTag: 'h2',
        style: {
          fontFamily: 'Poppins',
          fontSize: 36,
          fontWeight: '800',
          textAlign: 'left',
          lineHeight: 1.15,
          letterSpacing: -0.02,
          marginBottom: 12,
        },
      };
    case 'text':
      return {
        id,
        type: 'text',
        visible: true,
        text: 'Add compelling copy, story highlights, or trip details here. Click directly on any text in the canvas to edit.',
        style: {
          fontFamily: 'Inter',
          fontSize: 16,
          fontWeight: '400',
          textAlign: 'left',
          lineHeight: 1.6,
          marginBottom: 16,
        },
      };
    case 'image':
      return {
        id,
        type: 'image',
        visible: true,
        src: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?auto=format&fit=crop&w=1000&q=80',
        alt: 'Adventure landscape',
        style: {
          widthPercent: 100,
          aspectRatio: '16/9',
          objectFit: 'cover',
          focalX: 50,
          focalY: 50,
          zoom: 100,
          borderRadius: 20,
          textAlign: 'center',
          marginBottom: 16,
        },
      };
    case 'button':
      return {
        id,
        type: 'button',
        visible: true,
        buttonLabel: 'Explore Packages',
        href: '#packages',
        openInNewTab: false,
        style: {
          backgroundColor: '#000000',
          color: '#FFFFFF',
          borderRadius: 12,
          buttonVariant: 'solid',
          buttonSize: 'md',
          textAlign: 'left',
          marginTop: 8,
          marginBottom: 8,
        },
      };
    case 'card':
      return {
        id,
        type: 'card',
        visible: true,
        cardBadge: 'Featured',
        cardTitle: 'Private Safari Guide',
        cardDesc: 'Dedicated 4x4 transport, local experts, and hand-picked luxury camps.',
        src: '',
        style: {
          borderRadius: 20,
          paddingTop: 24,
          paddingBottom: 24,
          paddingLeft: 24,
          paddingRight: 24,
          borderWidth: 1,
          textAlign: 'left',
        },
      };
    case 'spacer':
      return {
        id,
        type: 'spacer',
        visible: true,
        showDivider: true,
        dividerColor: '#525252',
        dividerWidthPercent: 100,
        style: {
          heightPx: 32,
        },
      };
  }
}

export type SectionTemplateId =
  | 'blank-1col'
  | 'split-2col'
  | 'features-3col'
  | 'cta-banner'
  | 'editorial-hero';

export function createSectionFromTemplate(template: SectionTemplateId): BuilderSection {
  const id = createUid('sec');
  switch (template) {
    case 'split-2col':
      return {
        id,
        kind: 'custom',
        label: 'Split Feature Section',
        visible: true,
        containerStyle: {
          paddingTop: 64,
          paddingBottom: 64,
          maxWidth: '1280px',
          columnGap: 36,
        },
        columns: [
          {
            id: createUid('col'),
            elements: [
              {
                ...createDefaultElement('image'),
                style: {
                  widthPercent: 100,
                  aspectRatio: '4/3',
                  objectFit: 'cover',
                  focalX: 50,
                  focalY: 50,
                  zoom: 100,
                  borderRadius: 24,
                  textAlign: 'center',
                },
              },
            ],
          },
          {
            id: createUid('col'),
            elements: [
              {
                ...createDefaultElement('heading'),
                text: 'Designed Around Your Pace',
                style: {
                  fontFamily: 'Poppins',
                  fontSize: 34,
                  fontWeight: '800',
                  textAlign: 'left',
                  lineHeight: 1.18,
                  marginBottom: 14,
                },
              },
              {
                ...createDefaultElement('text'),
                text: 'From sunrise balloon safaris over the Mara to private coastal escapes, every itinerary is crafted by local expedition specialists.',
              },
              {
                ...createDefaultElement('button'),
                buttonLabel: 'Plan Your Trip',
                href: '#contact',
              },
            ],
          },
        ],
      };

    case 'features-3col':
      return {
        id,
        kind: 'custom',
        label: '3-Column Highlights',
        visible: true,
        containerStyle: {
          paddingTop: 64,
          paddingBottom: 64,
          maxWidth: '1280px',
          columnGap: 24,
        },
        columns: [
          {
            id: createUid('col'),
            elements: [
              {
                ...createDefaultElement('card'),
                cardBadge: '01',
                cardTitle: 'Curated Routes',
                cardDesc: 'Scenic detours and hidden viewpoints beyond typical tourist trails.',
              },
            ],
          },
          {
            id: createUid('col'),
            elements: [
              {
                ...createDefaultElement('card'),
                cardBadge: '02',
                cardTitle: 'Vetted Fleet',
                cardDesc: 'Executive 4x4 cruisers, custom nganyas, and luxury group coaches.',
              },
            ],
          },
          {
            id: createUid('col'),
            elements: [
              {
                ...createDefaultElement('card'),
                cardBadge: '03',
                cardTitle: '24/7 Concierge',
                cardDesc: 'Real-time assistance from initial inquiry through safe return.',
              },
            ],
          },
        ],
      };

    case 'cta-banner':
      return {
        id,
        kind: 'custom',
        label: 'Call To Action Banner',
        visible: true,
        containerStyle: {
          backgroundColor: '#0A0A0A',
          paddingTop: 64,
          paddingBottom: 64,
          maxWidth: '1024px',
          borderRadius: 28,
          marginTop: 24,
          marginBottom: 24,
        },
        columns: [
          {
            id: createUid('col'),
            elements: [
              {
                ...createDefaultElement('heading'),
                text: 'Ready for Your Next Adventure?',
                style: {
                  fontFamily: 'Poppins',
                  fontSize: 38,
                  fontWeight: '800',
                  color: '#FFFFFF',
                  textAlign: 'center',
                  lineHeight: 1.15,
                  marginBottom: 12,
                },
              },
              {
                ...createDefaultElement('text'),
                text: 'Speak with our concierge team to lock in seasonal group rates or custom private dates.',
                style: {
                  fontFamily: 'Inter',
                  fontSize: 16,
                  color: '#D4D4D4',
                  textAlign: 'center',
                  lineHeight: 1.6,
                  marginBottom: 20,
                },
              },
              {
                ...createDefaultElement('button'),
                buttonLabel: 'Reserve Now',
                href: '#contact',
                style: {
                  backgroundColor: '#FFFFFF',
                  color: '#000000',
                  borderRadius: 999,
                  buttonVariant: 'solid',
                  buttonSize: 'lg',
                  textAlign: 'center',
                },
              },
            ],
          },
        ],
      };

    case 'editorial-hero':
      return {
        id,
        kind: 'custom',
        label: 'Page Hero Banner',
        visible: true,
        containerStyle: {
          backgroundColor: '#000000',
          backgroundImage:
            'https://images.unsplash.com/photo-1547471080-7cc2caa01a7e?auto=format&fit=crop&w=1600&q=80',
          backgroundOverlayOpacity: 55,
          paddingTop: 112,
          paddingBottom: 88,
          maxWidth: '1280px',
          minHeightPx: 420,
        },
        columns: [
          {
            id: createUid('col'),
            elements: [
              {
                ...createDefaultElement('heading'),
                headingTag: 'h1',
                text: 'Explore Kenya With Certified Guides',
                style: {
                  fontFamily: 'Poppins',
                  fontSize: 48,
                  fontWeight: '900',
                  color: '#FFFFFF',
                  textAlign: 'left',
                  lineHeight: 1.1,
                  marginBottom: 16,
                },
              },
              {
                ...createDefaultElement('text'),
                text: 'Tailored wildlife expeditions, road trips, and lifestyle celebrations across East Africa.',
                style: {
                  fontFamily: 'Inter',
                  fontSize: 18,
                  color: '#E5E5E5',
                  textAlign: 'left',
                  lineHeight: 1.55,
                  marginBottom: 24,
                },
              },
              {
                ...createDefaultElement('button'),
                buttonLabel: 'Start Planning',
                href: '#contact',
              },
            ],
          },
        ],
      };

    case 'blank-1col':
    default:
      return {
        id,
        kind: 'custom',
        label: 'Custom Content Section',
        visible: true,
        containerStyle: {
          paddingTop: 56,
          paddingBottom: 56,
          maxWidth: '1280px',
          columnGap: 24,
        },
        columns: [
          {
            id: createUid('col'),
            elements: [createDefaultElement('heading'), createDefaultElement('text')],
          },
        ],
      };
  }
}

export function buildDefaultHomeDocument(
  existingLayout = DEFAULT_HOMEPAGE_LAYOUT
): PageContentDocument {
  const metaMap = new Map(HOMEPAGE_SECTIONS_META.map((m) => [m.id, m]));
  const sections: BuilderSection[] = existingLayout.map((item) => {
    const meta = metaMap.get(item.id);
    return {
      id: `sys_${item.id}`,
      kind: 'system',
      systemId: item.id,
      label: meta?.label || item.id,
      visible: item.visible !== false,
      columns: [{ id: `slot_${item.id}`, elements: [] }],
      containerStyle: {
        paddingTop: 0,
        paddingBottom: 0,
        marginTop: 0,
        marginBottom: 0,
        maxWidth: 'full',
      },
      slotPosition: 'above',
    };
  });

  return { sections };
}

export function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
