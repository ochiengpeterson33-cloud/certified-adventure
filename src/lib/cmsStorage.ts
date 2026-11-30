import { supabase } from './supabase';
import {
  CmsPage,
  CmsPageRevision,
  DEFAULT_GLOBAL_SETTINGS,
  GlobalSiteSettings,
  PageContentDocument,
  buildDefaultHomeDocument,
  createUid,
  normalizeSlug,
} from '../types/cmsBuilder';
import {
  DEFAULT_HOMEPAGE_LAYOUT,
  HomepageSectionConfig,
  parseHomepageLayoutConfig,
  invalidateServerCache,
} from '../hooks/useSupabaseData';

const SLUG_PAGES = 'cms-builder-pages';
const SLUG_REVISIONS = 'cms-builder-revisions';
const SLUG_GLOBALS = 'cms-builder-globals';
const SLUG_LAYOUT = 'homepage-layout';

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function readCategoryJson<T>(slug: string, fallback: T): Promise<T> {
  const { data, error } = await supabase
    .from('categories')
    .select('description')
    .eq('slug', slug)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') throw error;
  if (!data?.description) return fallback;
  try {
    return JSON.parse(data.description) as T;
  } catch {
    return fallback;
  }
}

async function upsertCategoryJson(slug: string, value: unknown): Promise<void> {
  const payload = {
    name: slug.replace(/-/g, ' ').toUpperCase(),
    slug,
    description: JSON.stringify(value),
  };

  const { data: existing, error: fetchErr } = await supabase
    .from('categories')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
  if (fetchErr) throw fetchErr;

  if (existing) {
    const { error } = await supabase.from('categories').update(payload).eq('slug', slug);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('categories').insert(payload);
    if (error) throw error;
  }
}

function normalizePageRecord(raw: any): CmsPage {
  const defaultDoc = buildDefaultHomeDocument();
  return {
    id: String(raw.id || createUid('page')),
    title: String(raw.title || 'Untitled Page'),
    slug: String(raw.slug || 'home'),
    status:
      raw.status === 'published' || raw.status === 'hidden' || raw.status === 'draft'
        ? raw.status
        : 'draft',
    is_homepage: Boolean(raw.is_homepage),
    seo_title: String(raw.seo_title || raw.title || ''),
    seo_description: String(raw.seo_description || ''),
    seo_image: String(raw.seo_image || ''),
    draft_content:
      raw.draft_content && Array.isArray(raw.draft_content.sections)
        ? raw.draft_content
        : defaultDoc,
    published_content:
      raw.published_content && Array.isArray(raw.published_content.sections)
        ? raw.published_content
        : null,
    published_at: raw.published_at || null,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
  };
}

async function buildInitialHomepageRecord(): Promise<CmsPage> {
  const savedLayoutRaw = await readCategoryJson<unknown>(SLUG_LAYOUT, null);
  const layout = savedLayoutRaw ? parseHomepageLayoutConfig(savedLayoutRaw) : DEFAULT_HOMEPAGE_LAYOUT;
  const doc = buildDefaultHomeDocument(layout);
  const now = new Date().toISOString();
  return {
    id: 'home-default',
    title: 'Home Page',
    slug: 'home',
    status: 'published',
    is_homepage: true,
    seo_title: 'Certified Adventures — Adventure Trips, Safaris & Lifestyle Experiences',
    seo_description:
      'Discover curated safaris, road trips, nganya experiences, and luxury group adventures across Kenya.',
    seo_image: '',
    draft_content: doc,
    published_content: doc,
    published_at: now,
    created_at: now,
    updated_at: now,
  };
}

function syncHomepageLayoutFromDoc(doc: PageContentDocument): HomepageSectionConfig[] {
  const systemConfigs: HomepageSectionConfig[] = [];
  for (const sec of doc.sections) {
    if (sec.kind === 'system' && sec.systemId) {
      systemConfigs.push({ id: sec.systemId, visible: sec.visible !== false });
    }
  }
  return systemConfigs.length > 0 ? systemConfigs : DEFAULT_HOMEPAGE_LAYOUT;
}

// ============================================================================
// Public Reads (Strictly Published Content Only for Visitors)
// ============================================================================

export async function fetchPublishedCmsPages(): Promise<CmsPage[]> {
  const { data, error } = await supabase
    .from('cms_pages')
    .select('*')
    .eq('status', 'published')
    .not('published_content', 'is', null)
    .order('is_homepage', { ascending: false })
    .order('created_at', { ascending: true });

  if (!error && Array.isArray(data)) {
    return data.map(normalizePageRecord);
  }

  if (error && !isMissingTableError(error)) {
    throw error;
  }

  // Fallback to categories-backed CMS store
  const stored = await readCategoryJson<CmsPage[]>(SLUG_PAGES, []);
  const published = stored
    .map(normalizePageRecord)
    .filter((p) => p.status === 'published' && p.published_content !== null);

  if (published.length > 0) return published;

  return [await buildInitialHomepageRecord()];
}

export async function fetchAllCmsPagesAdmin(): Promise<{
  pages: CmsPage[];
  usingDedicatedTables: boolean;
}> {
  const { data, error } = await supabase
    .from('cms_pages')
    .select('*')
    .order('is_homepage', { ascending: false })
    .order('created_at', { ascending: true });

  if (!error && Array.isArray(data)) {
    if (data.length > 0) {
      return { pages: data.map(normalizePageRecord), usingDedicatedTables: true };
    }
    // Seed initial homepage into cms_pages on first open
    const seed = await buildInitialHomepageRecord();
    const { data: inserted, error: insertErr } = await supabase
      .from('cms_pages')
      .insert({
        title: seed.title,
        slug: seed.slug,
        status: seed.status,
        is_homepage: true,
        seo_title: seed.seo_title,
        seo_description: seed.seo_description,
        seo_image: seed.seo_image,
        draft_content: seed.draft_content,
        published_content: seed.published_content,
        published_at: seed.published_at,
      })
      .select('*')
      .single();

    if (!insertErr && inserted) {
      return { pages: [normalizePageRecord(inserted)], usingDedicatedTables: true };
    }
    return { pages: [seed], usingDedicatedTables: true };
  }

  if (error && !isMissingTableError(error)) {
    throw error;
  }

  const stored = await readCategoryJson<CmsPage[]>(SLUG_PAGES, []);
  if (stored.length > 0) {
    return { pages: stored.map(normalizePageRecord), usingDedicatedTables: false };
  }

  const seed = await buildInitialHomepageRecord();
  return { pages: [seed], usingDedicatedTables: false };
}

// ============================================================================
// Admin Page Mutations (Save Draft, Publish, Revisions, Duplicate, Delete)
// ============================================================================

async function recordRevisionSnapshot(
  pageId: string,
  revisionType: 'draft' | 'published' | 'restore',
  note: string,
  content: PageContentDocument,
  usingDedicatedTables: boolean
): Promise<void> {
  if (usingDedicatedTables) {
    const { data: latest } = await supabase
      .from('cms_page_revisions')
      .select('version_number')
      .eq('page_id', pageId)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextVer = Number(latest?.version_number || 0) + 1;
    await supabase.from('cms_page_revisions').insert({
      page_id: pageId,
      version_number: nextVer,
      revision_type: revisionType,
      note,
      content,
    });
    return;
  }

  const allRevs = await readCategoryJson<CmsPageRevision[]>(SLUG_REVISIONS, []);
  const pageRevs = allRevs.filter((r) => r.page_id === pageId);
  const nextVer = pageRevs.reduce((max, r) => Math.max(max, r.version_number || 0), 0) + 1;

  const newRev: CmsPageRevision = {
    id: createUid('rev'),
    page_id: pageId,
    version_number: nextVer,
    revision_type: revisionType,
    note,
    content,
    created_at: new Date().toISOString(),
  };

  // Keep latest 40 revisions across categories storage to stay compact
  const updated = [newRev, ...allRevs].slice(0, 40);
  await upsertCategoryJson(SLUG_REVISIONS, updated);
}

export async function fetchPageRevisions(pageId: string): Promise<CmsPageRevision[]> {
  const { data, error } = await supabase
    .from('cms_page_revisions')
    .select('*')
    .eq('page_id', pageId)
    .order('created_at', { ascending: false })
    .limit(25);

  if (!error && Array.isArray(data)) {
    return data.map((r: any) => ({
      id: String(r.id),
      page_id: String(r.page_id),
      version_number: Number(r.version_number || 1),
      revision_type: r.revision_type || 'draft',
      note: String(r.note || ''),
      content: r.content,
      created_at: r.created_at,
    }));
  }

  if (error && !isMissingTableError(error)) throw error;

  const allRevs = await readCategoryJson<CmsPageRevision[]>(SLUG_REVISIONS, []);
  return allRevs
    .filter((r) => r.page_id === pageId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 25);
}

export async function savePageDraft(
  page: CmsPage,
  draftContent: PageContentDocument,
  metaUpdates?: Partial<Pick<CmsPage, 'title' | 'slug' | 'seo_title' | 'seo_description' | 'seo_image' | 'status'>>,
  note = 'Saved draft'
): Promise<CmsPage> {
  const { pages, usingDedicatedTables } = await fetchAllCmsPagesAdmin();
  const nextSlug = metaUpdates?.slug ? normalizeSlug(metaUpdates.slug) || page.slug : page.slug;
  const now = new Date().toISOString();

  const updatedPage: CmsPage = {
    ...page,
    ...metaUpdates,
    slug: nextSlug,
    draft_content: draftContent,
    updated_at: now,
  };

  if (usingDedicatedTables) {
    const { data, error } = await supabase
      .from('cms_pages')
      .update({
        title: updatedPage.title,
        slug: updatedPage.slug,
        status: updatedPage.status,
        seo_title: updatedPage.seo_title,
        seo_description: updatedPage.seo_description,
        seo_image: updatedPage.seo_image,
        draft_content: updatedPage.draft_content,
        updated_at: now,
      })
      .eq('id', page.id)
      .select('*')
      .single();
    if (error) throw error;
    await recordRevisionSnapshot(page.id, 'draft', note, draftContent, true);
    return normalizePageRecord(data);
  }

  const nextPages = pages.some((p) => p.id === page.id)
    ? pages.map((p) => (p.id === page.id ? updatedPage : p))
    : [...pages, updatedPage];

  await upsertCategoryJson(SLUG_PAGES, nextPages);
  await recordRevisionSnapshot(page.id, 'draft', note, draftContent, false);
  return updatedPage;
}

export async function publishCmsPage(
  page: CmsPage,
  contentToPublish: PageContentDocument,
  metaUpdates?: Partial<Pick<CmsPage, 'title' | 'slug' | 'seo_title' | 'seo_description' | 'seo_image'>>,
  note = 'Published live'
): Promise<CmsPage> {
  const { pages, usingDedicatedTables } = await fetchAllCmsPagesAdmin();
  const nextSlug = metaUpdates?.slug ? normalizeSlug(metaUpdates.slug) || page.slug : page.slug;
  const now = new Date().toISOString();

  const publishedPage: CmsPage = {
    ...page,
    ...metaUpdates,
    slug: nextSlug,
    status: 'published',
    draft_content: contentToPublish,
    published_content: contentToPublish,
    published_at: now,
    updated_at: now,
  };

  if (usingDedicatedTables) {
    const { data, error } = await supabase
      .from('cms_pages')
      .update({
        title: publishedPage.title,
        slug: publishedPage.slug,
        status: 'published',
        seo_title: publishedPage.seo_title,
        seo_description: publishedPage.seo_description,
        seo_image: publishedPage.seo_image,
        draft_content: contentToPublish,
        published_content: contentToPublish,
        published_at: now,
        updated_at: now,
      })
      .eq('id', page.id)
      .select('*')
      .single();
    if (error) throw error;
    await recordRevisionSnapshot(page.id, 'published', note, contentToPublish, true);
    if (publishedPage.is_homepage) {
      await upsertCategoryJson(SLUG_LAYOUT, syncHomepageLayoutFromDoc(contentToPublish));
    }
    const whySection = contentToPublish.sections.find(
      (s) => s.kind === 'system' && s.systemId === 'about' && s.sectionData
    );
    if (whySection?.sectionData) {
      await upsertCategoryJson('homepage-why-choose-us', whySection.sectionData);
    }
    void invalidateServerCache(['cms']);
    return normalizePageRecord(data);
  }

  const nextPages = pages.some((p) => p.id === page.id)
    ? pages.map((p) => (p.id === page.id ? publishedPage : p))
    : [...pages, publishedPage];

  await upsertCategoryJson(SLUG_PAGES, nextPages);
  await recordRevisionSnapshot(page.id, 'published', note, contentToPublish, false);
  if (publishedPage.is_homepage) {
    await upsertCategoryJson(SLUG_LAYOUT, syncHomepageLayoutFromDoc(contentToPublish));
  }
  const whySectionFallback = contentToPublish.sections.find(
    (s) => s.kind === 'system' && s.systemId === 'about' && s.sectionData
  );
  if (whySectionFallback?.sectionData) {
    await upsertCategoryJson('homepage-why-choose-us', whySectionFallback.sectionData);
  }
  void invalidateServerCache(['cms']);
  return publishedPage;
}

export async function createCmsPage(input: {
  title: string;
  slug: string;
  seo_title?: string;
  seo_description?: string;
  initialContent?: PageContentDocument;
}): Promise<CmsPage> {
  const { pages, usingDedicatedTables } = await fetchAllCmsPagesAdmin();
  const cleanSlug = normalizeSlug(input.slug || input.title) || `page-${Date.now()}`;
  const uniqueSlug = pages.some((p) => p.slug === cleanSlug)
    ? `${cleanSlug}-${Math.random().toString(36).slice(2, 5)}`
    : cleanSlug;

  const content = input.initialContent || {
    sections: [],
  };
  const now = new Date().toISOString();

  if (usingDedicatedTables) {
    const { data, error } = await supabase
      .from('cms_pages')
      .insert({
        title: input.title.trim() || 'New Page',
        slug: uniqueSlug,
        status: 'draft',
        is_homepage: false,
        seo_title: input.seo_title || input.title,
        seo_description: input.seo_description || '',
        draft_content: content,
        published_content: null,
      })
      .select('*')
      .single();
    if (error) throw error;
    return normalizePageRecord(data);
  }

  const created: CmsPage = {
    id: createUid('page'),
    title: input.title.trim() || 'New Page',
    slug: uniqueSlug,
    status: 'draft',
    is_homepage: false,
    seo_title: input.seo_title || input.title,
    seo_description: input.seo_description || '',
    seo_image: '',
    draft_content: content,
    published_content: null,
    published_at: null,
    created_at: now,
    updated_at: now,
  };

  await upsertCategoryJson(SLUG_PAGES, [...pages, created]);
  return created;
}

export async function duplicateCmsPage(page: CmsPage): Promise<CmsPage> {
  return createCmsPage({
    title: `${page.title} (Copy)`,
    slug: `${page.slug}-copy`,
    seo_title: page.seo_title,
    seo_description: page.seo_description,
    initialContent: JSON.parse(JSON.stringify(page.draft_content)),
  });
}

export async function updateCmsPageMeta(
  page: CmsPage,
  updates: Partial<Pick<CmsPage, 'title' | 'slug' | 'status' | 'seo_title' | 'seo_description' | 'seo_image'>>
): Promise<CmsPage> {
  const { pages, usingDedicatedTables } = await fetchAllCmsPagesAdmin();
  const nextSlug = updates.slug ? normalizeSlug(updates.slug) || page.slug : page.slug;
  const updated: CmsPage = {
    ...page,
    ...updates,
    slug: nextSlug,
    updated_at: new Date().toISOString(),
  };

  if (usingDedicatedTables) {
    const { data, error } = await supabase
      .from('cms_pages')
      .update({
        title: updated.title,
        slug: updated.slug,
        status: updated.status,
        seo_title: updated.seo_title,
        seo_description: updated.seo_description,
        seo_image: updated.seo_image,
      })
      .eq('id', page.id)
      .select('*')
      .single();
    if (error) throw error;
    void invalidateServerCache(['cms']);
    return normalizePageRecord(data);
  }

  const nextPages = pages.map((p) => (p.id === page.id ? updated : p));
  await upsertCategoryJson(SLUG_PAGES, nextPages);
  void invalidateServerCache(['cms']);
  return updated;
}

export async function setHomepageCmsPage(pageId: string): Promise<void> {
  const { pages, usingDedicatedTables } = await fetchAllCmsPagesAdmin();
  const target = pages.find((p) => p.id === pageId);
  if (!target) throw new Error('Page not found');

  if (usingDedicatedTables) {
    await supabase.from('cms_pages').update({ is_homepage: false }).neq('id', pageId);
    const { error } = await supabase
      .from('cms_pages')
      .update({
        is_homepage: true,
        status: 'published',
        published_content: target.published_content || target.draft_content,
        published_at: target.published_at || new Date().toISOString(),
      })
      .eq('id', pageId);
    if (error) throw error;
    void invalidateServerCache(['cms']);
    return;
  }

  const nextPages = pages.map((p) => ({
    ...p,
    is_homepage: p.id === pageId,
    status: p.id === pageId ? 'published' : p.status,
    published_content:
      p.id === pageId ? p.published_content || p.draft_content : p.published_content,
  }));
  await upsertCategoryJson(SLUG_PAGES, nextPages);
  void invalidateServerCache(['cms']);
}

export async function deleteCmsPage(pageId: string): Promise<void> {
  const { pages, usingDedicatedTables } = await fetchAllCmsPagesAdmin();
  const target = pages.find((p) => p.id === pageId);
  if (target?.is_homepage) {
    throw new Error('Cannot delete the active Homepage. Set another page as Homepage first.');
  }

  if (usingDedicatedTables) {
    const { error } = await supabase.from('cms_pages').delete().eq('id', pageId);
    if (error) throw error;
    void invalidateServerCache(['cms']);
    return;
  }

  await upsertCategoryJson(
    SLUG_PAGES,
    pages.filter((p) => p.id !== pageId)
  );
  void invalidateServerCache(['cms']);
}

// ============================================================================
// Global Website Settings (Draft + Published)
// ============================================================================

const LEGACY_PALETTE_HEXES = new Set([
  '#e67a3a',
  '#ff6a00',
  '#ff7a00',
  '#f97316',
  '#d85a17',
  '#ff9e64',
  '#c65b1c',
  '#d36124',
  '#c95a22',
  '#29492f',
  '#f5f2ec',
  '#faf9f6',
  '#f4e8d2',
  '#08121b',
  '#0a1622',
]);

function resolveMonochromeColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const trimmed = value.trim();
  if (LEGACY_PALETTE_HEXES.has(trimmed.toLowerCase())) return fallback;
  return trimmed;
}

export function parseGlobalSettings(raw: unknown): GlobalSiteSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GLOBAL_SETTINGS };
  const r = raw as Record<string, any>;
  return {
    ...DEFAULT_GLOBAL_SETTINGS,
    primaryColor: resolveMonochromeColor(r.primaryColor, DEFAULT_GLOBAL_SETTINGS.primaryColor),
    secondaryColor: resolveMonochromeColor(r.secondaryColor, DEFAULT_GLOBAL_SETTINGS.secondaryColor),
    accentColor: resolveMonochromeColor(r.accentColor, DEFAULT_GLOBAL_SETTINGS.accentColor),
    lightBackgroundColor: resolveMonochromeColor(
      r.lightBackgroundColor,
      DEFAULT_GLOBAL_SETTINGS.lightBackgroundColor
    ),
    darkBackgroundColor: resolveMonochromeColor(
      r.darkBackgroundColor,
      DEFAULT_GLOBAL_SETTINGS.darkBackgroundColor
    ),
    headingFont: typeof r.headingFont === 'string' && r.headingFont ? r.headingFont : DEFAULT_GLOBAL_SETTINGS.headingFont,
    bodyFont: typeof r.bodyFont === 'string' && r.bodyFont ? r.bodyFont : DEFAULT_GLOBAL_SETTINGS.bodyFont,
    buttonRadius: Number.isFinite(Number(r.buttonRadius)) ? Number(r.buttonRadius) : DEFAULT_GLOBAL_SETTINGS.buttonRadius,
    buttonStyle: r.buttonStyle === 'solid' || r.buttonStyle === 'outline' || r.buttonStyle === 'gradient' ? r.buttonStyle : DEFAULT_GLOBAL_SETTINGS.buttonStyle,
    containerMaxWidth: Number.isFinite(Number(r.containerMaxWidth)) ? Number(r.containerMaxWidth) : DEFAULT_GLOBAL_SETTINGS.containerMaxWidth,
    sectionVerticalSpacing: Number.isFinite(Number(r.sectionVerticalSpacing)) ? Number(r.sectionVerticalSpacing) : DEFAULT_GLOBAL_SETTINGS.sectionVerticalSpacing,
    headerSticky: typeof r.headerSticky === 'boolean' ? r.headerSticky : DEFAULT_GLOBAL_SETTINGS.headerSticky,
    headerShowThemeToggle: typeof r.headerShowThemeToggle === 'boolean' ? r.headerShowThemeToggle : DEFAULT_GLOBAL_SETTINGS.headerShowThemeToggle,
    headerShowCart: typeof r.headerShowCart === 'boolean' ? r.headerShowCart : DEFAULT_GLOBAL_SETTINGS.headerShowCart,
    headerCtaText: typeof r.headerCtaText === 'string' && r.headerCtaText ? r.headerCtaText : DEFAULT_GLOBAL_SETTINGS.headerCtaText,
    logoUrl: typeof r.logoUrl === 'string' ? r.logoUrl : '',
    footerLogoUrl: typeof r.footerLogoUrl === 'string' ? r.footerLogoUrl : '',
    footerTagline: typeof r.footerTagline === 'string' && r.footerTagline ? r.footerTagline : DEFAULT_GLOBAL_SETTINGS.footerTagline,
    footerCopyright: typeof r.footerCopyright === 'string' && r.footerCopyright ? r.footerCopyright : DEFAULT_GLOBAL_SETTINGS.footerCopyright,
    navLinks: Array.isArray(r.navLinks) && r.navLinks.length > 0 ? r.navLinks : DEFAULT_GLOBAL_SETTINGS.navLinks,
  };
}

export async function fetchPublishedGlobalSettings(): Promise<GlobalSiteSettings> {
  const { data, error } = await supabase
    .from('cms_global_settings')
    .select('published_settings')
    .eq('id', 'default')
    .maybeSingle();

  if (!error && data?.published_settings) {
    return parseGlobalSettings(data.published_settings);
  }
  if (error && !isMissingTableError(error) && error.code !== 'PGRST116') {
    throw error;
  }

  const stored = await readCategoryJson<{ published?: GlobalSiteSettings; draft?: GlobalSiteSettings } | null>(
    SLUG_GLOBALS,
    null
  );
  if (stored?.published) {
    return parseGlobalSettings(stored.published);
  }
  return { ...DEFAULT_GLOBAL_SETTINGS };
}

export async function fetchAdminGlobalSettings(): Promise<{
  draft: GlobalSiteSettings;
  published: GlobalSiteSettings;
  usingDedicatedTables: boolean;
}> {
  const { data, error } = await supabase
    .from('cms_global_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle();

  if (!error) {
    const draft = parseGlobalSettings(data?.draft_settings);
    const published = parseGlobalSettings(data?.published_settings || data?.draft_settings);
    return { draft, published, usingDedicatedTables: true };
  }
  if (error && !isMissingTableError(error) && error.code !== 'PGRST116') {
    throw error;
  }

  const stored = await readCategoryJson<{ draft?: GlobalSiteSettings; published?: GlobalSiteSettings } | null>(
    SLUG_GLOBALS,
    null
  );
  return {
    draft: parseGlobalSettings(stored?.draft),
    published: parseGlobalSettings(stored?.published || stored?.draft),
    usingDedicatedTables: false,
  };
}

export async function saveGlobalSettings(
  settings: GlobalSiteSettings,
  publishNow: boolean
): Promise<void> {
  const { usingDedicatedTables } = await fetchAdminGlobalSettings();
  const now = new Date().toISOString();

  if (usingDedicatedTables) {
    const payload: Record<string, any> = {
      id: 'default',
      draft_settings: settings,
      updated_at: now,
    };
    if (publishNow) {
      payload.published_settings = settings;
      payload.published_at = now;
    }
    const { error } = await supabase
      .from('cms_global_settings')
      .upsert(payload, { onConflict: 'id' });
    if (error) throw error;
    void invalidateServerCache(['cms']);
    return;
  }

  const existing = await readCategoryJson<{ draft?: GlobalSiteSettings; published?: GlobalSiteSettings } | null>(
    SLUG_GLOBALS,
    null
  );
  await upsertCategoryJson(SLUG_GLOBALS, {
    draft: settings,
    published: publishNow ? settings : existing?.published || settings,
    updated_at: now,
  });
  void invalidateServerCache(['cms']);
}

// ============================================================================
// Media Library Intelligence (Duplicate SHA-256 Detection & Usage Safety Scan)
// ============================================================================

export async function computeFileSha256(file: File): Promise<string> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return '';
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

export async function findDuplicateMedia(
  fileName: string,
  fileSize: number,
  sha256Hash: string
): Promise<{ id: string; public_url: string; file_name: string; bucket_name: string } | null> {
  if (sha256Hash) {
    const { data, error } = await supabase
      .from('media_files')
      .select('id, public_url, file_name, bucket_name')
      .eq('sha256_hash', sha256Hash)
      .limit(1)
      .maybeSingle();
    if (!error && data) return data;
  }

  // Fallback check by exact file_name + file_size
  const { data: fallback } = await supabase
    .from('media_files')
    .select('id, public_url, file_name, bucket_name')
    .eq('file_name', fileName)
    .eq('file_size', fileSize)
    .limit(1)
    .maybeSingle();

  return fallback || null;
}

export async function scanMediaUsage(publicUrl: string): Promise<string[]> {
  if (!publicUrl) return [];
  const usages: string[] = [];

  const [
    pagesRes,
    heroRes,
    pkgRes,
    destRes,
    galRes,
    evtRes,
    merchRes,
    catsRes,
  ] = await Promise.all([
    fetchAllCmsPagesAdmin().catch(() => ({ pages: [] as CmsPage[] })),
    supabase.from('hero_slides').select('title, image_url'),
    supabase.from('packages').select('title, featured_image, image'),
    supabase.from('destinations').select('name, hero_image'),
    supabase.from('gallery').select('title, image_url'),
    supabase.from('events').select('title, image_url'),
    supabase.from('merch').select('name, image_url'),
    supabase.from('categories').select('slug, description'),
  ]);

  for (const page of pagesRes.pages) {
    const draftStr = JSON.stringify(page.draft_content || {});
    const pubStr = JSON.stringify(page.published_content || {});
    if (draftStr.includes(publicUrl) || pubStr.includes(publicUrl) || page.seo_image === publicUrl) {
      usages.push(`Page: ${page.title} (/${page.slug})`);
    }
  }

  (heroRes.data || []).forEach((h: any) => {
    if (h.image_url === publicUrl) usages.push(`Hero Slide: ${h.title || 'Untitled'}`);
  });
  (pkgRes.data || []).forEach((p: any) => {
    if (p.featured_image === publicUrl || p.image === publicUrl) {
      usages.push(`Package: ${p.title || 'Untitled'}`);
    }
  });
  (destRes.data || []).forEach((d: any) => {
    if (d.hero_image === publicUrl) usages.push(`Destination: ${d.name || 'Untitled'}`);
  });
  (galRes.data || []).forEach((g: any) => {
    if (g.image_url === publicUrl) usages.push(`Gallery Item: ${g.title || 'Photo'}`);
  });
  (evtRes.data || []).forEach((e: any) => {
    if (e.image_url === publicUrl) usages.push(`Event: ${e.title || 'Untitled'}`);
  });
  (merchRes.data || []).forEach((m: any) => {
    if (m.image_url === publicUrl) usages.push(`Merch Product: ${m.name || 'Item'}`);
  });
  (catsRes.data || []).forEach((c: any) => {
    if (c.slug !== SLUG_PAGES && c.slug !== SLUG_REVISIONS && String(c.description || '').includes(publicUrl)) {
      usages.push(`Homepage Block: ${c.slug.replace(/-/g, ' ')}`);
    }
  });

  return Array.from(new Set(usages));
}
