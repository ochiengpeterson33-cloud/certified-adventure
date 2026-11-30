-- ============================================================================
-- CERTIFIED ADVENTURES — WORDPRESS / ELEMENTOR-STYLE VISUAL CMS SCHEMA
-- Non-destructive & idempotent migration for Pages, Drafts, Published Snapshots,
-- Revision History, Global Settings, and Media Library Metadata + Usage Safety.
-- ============================================================================

-- 1. CMS PAGES (Stores Draft + Published states + SEO + Homepage flag)
CREATE TABLE IF NOT EXISTS public.cms_pages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'hidden')),
  is_homepage BOOLEAN NOT NULL DEFAULT false,
  seo_title TEXT,
  seo_description TEXT,
  seo_image TEXT,
  draft_content JSONB NOT NULL DEFAULT '{"sections":[]}'::jsonb,
  published_content JSONB,
  published_at TIMESTAMPTZ,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure at most one homepage exists at any time
CREATE UNIQUE INDEX IF NOT EXISTS cms_pages_single_homepage_idx
  ON public.cms_pages (is_homepage)
  WHERE is_homepage = true;

ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read published cms_pages" ON public.cms_pages;
CREATE POLICY "Public read published cms_pages"
  ON public.cms_pages FOR SELECT TO public
  USING (status = 'published' AND published_content IS NOT NULL);

DROP POLICY IF EXISTS "Admins manage cms_pages" ON public.cms_pages;
CREATE POLICY "Admins manage cms_pages"
  ON public.cms_pages FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND role::text IN ('Super Admin', 'Admin', 'Editor', 'Content Manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND role::text IN ('Super Admin', 'Admin', 'Editor', 'Content Manager')
    )
  );

-- 2. CMS PAGE REVISIONS (Immutable snapshot history for rollback/restore)
CREATE TABLE IF NOT EXISTS public.cms_page_revisions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  page_id UUID NOT NULL REFERENCES public.cms_pages(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  revision_type TEXT NOT NULL DEFAULT 'draft' CHECK (revision_type IN ('draft', 'published', 'restore')),
  note TEXT,
  content JSONB NOT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS cms_page_revisions_page_created_idx
  ON public.cms_page_revisions (page_id, created_at DESC);

ALTER TABLE public.cms_page_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage cms_page_revisions" ON public.cms_page_revisions;
CREATE POLICY "Admins manage cms_page_revisions"
  ON public.cms_page_revisions FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND role::text IN ('Super Admin', 'Admin', 'Editor', 'Content Manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND role::text IN ('Super Admin', 'Admin', 'Editor', 'Content Manager')
    )
  );

-- 3. CMS GLOBAL SETTINGS (Colors, Typography, Buttons, Header, Footer, Spacing)
CREATE TABLE IF NOT EXISTS public.cms_global_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  draft_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  published_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  published_at TIMESTAMPTZ,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.cms_global_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read cms_global_settings" ON public.cms_global_settings;
CREATE POLICY "Public read cms_global_settings"
  ON public.cms_global_settings FOR SELECT TO public
  USING (true);

DROP POLICY IF EXISTS "Admins manage cms_global_settings" ON public.cms_global_settings;
CREATE POLICY "Admins manage cms_global_settings"
  ON public.cms_global_settings FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND role::text IN ('Super Admin', 'Admin', 'Editor', 'Content Manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND role::text IN ('Super Admin', 'Admin', 'Editor', 'Content Manager')
    )
  );

-- 4. MEDIA FILES ENHANCEMENTS (Duplicate hash + metadata + bucket path)
ALTER TABLE public.media_files
  ADD COLUMN IF NOT EXISTS sha256_hash TEXT,
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS tags TEXT[];

CREATE INDEX IF NOT EXISTS media_files_sha256_idx
  ON public.media_files (sha256_hash)
  WHERE sha256_hash IS NOT NULL;

-- 5. UPDATED_AT TRIGGERS (Reuse trigger_set_timestamp if present)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trigger_set_timestamp') THEN
    DROP TRIGGER IF EXISTS set_timestamp_cms_pages ON public.cms_pages;
    CREATE TRIGGER set_timestamp_cms_pages
      BEFORE UPDATE ON public.cms_pages
      FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();

    DROP TRIGGER IF EXISTS set_timestamp_cms_global_settings ON public.cms_global_settings;
    CREATE TRIGGER set_timestamp_cms_global_settings
      BEFORE UPDATE ON public.cms_global_settings
      FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();
  END IF;
END $$;
