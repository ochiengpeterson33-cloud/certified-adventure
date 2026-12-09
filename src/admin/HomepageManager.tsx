import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { Save, Plus, Trash2, CheckCircle2, Loader2, Upload, Image as ImageIcon, Video, X, AlertCircle, Sparkles, ArrowUp, ArrowDown, Vote, RotateCcw, Clock, Copy, Sliders, Sun, Moon, ArrowRight, MapPin, Eye, EyeOff, Search, ExternalLink } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { motion } from 'motion/react';
import {
  CulturePoll,
  PollStatusMode,
  resolvePollStatus,
  useCulturePollVotes,
  broadcastPollsEvent,
  invalidateServerCache,
  ExperiencesGlassConfig,
  DEFAULT_EXPERIENCES_GLASS,
  parseExperiencesGlassConfig,
  computeExperiencesGlassStyles,
  HomepageSectionKey,
  HomepageExperienceKey,
  HomepageVisibilityConfig,
  DEFAULT_HOMEPAGE_VISIBILITY,
  parseHomepageVisibilityConfig,
  broadcastHomepageVisibilityUpdate,
  broadcastSocialLinksUpdate,
} from '../hooks/useSupabaseData';
import {
  DEFAULT_SOCIAL_VISIBILITY,
  parseSocialLinksConfig,
  SOCIAL_PLATFORMS_META,
  SocialLinksConfig,
  SocialPlatformKey,
  SocialVisibilityConfig,
} from '../lib/socialLinks';
import { optimizeImageForUpload } from '../lib/imageOptimizer';
import { SectionGlassAppearanceCard } from './SectionGlassAppearanceCard';
import aboutBgDefault from '../assets/images/about_bg_kenya_1795793071014.jpg';
import merchBgDefault from '../assets/images/merch_bg_kenya_1795794086467.jpg';

const POLLS_SETUP_SQL = `-- Complete Certified Adventures Live Voting Setup (Non-Destructive & Idempotent)
CREATE TABLE IF NOT EXISTS public.culture_poll_votes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  poll_id TEXT NOT NULL,
  option_id TEXT NOT NULL,
  voter_token TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (poll_id, voter_token)
);
CREATE UNIQUE INDEX IF NOT EXISTS culture_poll_votes_poll_user_idx ON public.culture_poll_votes (poll_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS culture_poll_votes_poll_option_idx ON public.culture_poll_votes (poll_id, option_id);
CREATE INDEX IF NOT EXISTS culture_poll_votes_voter_token_idx ON public.culture_poll_votes (voter_token);

CREATE TABLE IF NOT EXISTS public.culture_poll_tallies (
  poll_id TEXT NOT NULL,
  option_id TEXT NOT NULL,
  vote_count BIGINT NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (poll_id, option_id)
);

INSERT INTO public.culture_poll_tallies (poll_id, option_id, vote_count, updated_at)
SELECT poll_id, option_id, COUNT(*)::BIGINT, NOW() FROM public.culture_poll_votes GROUP BY poll_id, option_id
ON CONFLICT (poll_id, option_id) DO UPDATE SET vote_count = EXCLUDED.vote_count, updated_at = NOW();

CREATE OR REPLACE FUNCTION public.sync_culture_poll_tallies()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    INSERT INTO public.culture_poll_tallies (poll_id, option_id, vote_count, updated_at)
    VALUES (NEW.poll_id, NEW.option_id, 1, NOW())
    ON CONFLICT (poll_id, option_id) DO UPDATE SET vote_count = public.culture_poll_tallies.vote_count + 1, updated_at = NOW();
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE public.culture_poll_tallies SET vote_count = GREATEST(vote_count - 1, 0), updated_at = NOW()
    WHERE poll_id = OLD.poll_id AND option_id = OLD.option_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END; $$;

DROP TRIGGER IF EXISTS trg_sync_culture_poll_tallies ON public.culture_poll_votes;
CREATE TRIGGER trg_sync_culture_poll_tallies AFTER INSERT OR DELETE ON public.culture_poll_votes FOR EACH ROW EXECUTE FUNCTION public.sync_culture_poll_tallies();

CREATE OR REPLACE FUNCTION public.cast_culture_vote(p_poll_id TEXT, p_option_id TEXT, p_voter_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_poll_id TEXT := trim(COALESCE(p_poll_id, ''));
  v_option_id TEXT := trim(COALESCE(p_option_id, ''));
  v_token TEXT := trim(COALESCE(p_voter_token, ''));
  v_user_id UUID := auth.uid();
  v_polls JSONB;
  v_poll JSONB;
  v_existing TEXT;
  v_tallies JSONB;
BEGIN
  IF char_length(v_poll_id) = 0 OR char_length(v_option_id) = 0 OR char_length(v_token) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid vote request.');
  END IF;
  SELECT description::jsonb INTO v_polls FROM public.categories WHERE slug = 'homepage-culture-polls' LIMIT 1;
  SELECT elem INTO v_poll FROM jsonb_array_elements(COALESCE(v_polls, '[]'::jsonb)) AS elem WHERE elem->>'id' = v_poll_id LIMIT 1;
  IF v_poll IS NULL THEN RETURN jsonb_build_object('ok', false, 'invalid_poll', true, 'error', 'Poll not found.'); END IF;
  IF COALESCE(v_poll->>'is_active', 'true') = 'false' OR COALESCE(v_poll->>'status', '') = 'closed' THEN
    RETURN jsonb_build_object('ok', false, 'expired', true, 'error', 'This poll is closed.');
  END IF;
  IF NULLIF(trim(COALESCE(v_poll->>'closes_at', '')), '') IS NOT NULL AND NOW() >= (v_poll->>'closes_at')::timestamptz THEN
    RETURN jsonb_build_object('ok', false, 'expired', true, 'error', 'Voting deadline has passed.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(v_poll->'options', '[]'::jsonb)) AS opt WHERE opt->>'id' = v_option_id) THEN
    RETURN jsonb_build_object('ok', false, 'invalid_option', true, 'error', 'Invalid voting option.');
  END IF;
  SELECT option_id INTO v_existing FROM public.culture_poll_votes
  WHERE poll_id = v_poll_id AND (voter_token = v_token OR (v_user_id IS NOT NULL AND user_id = v_user_id)) LIMIT 1;
  IF v_existing IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('poll_id', poll_id, 'option_id', option_id, 'vote_count', vote_count)), '[]'::jsonb) INTO v_tallies FROM public.culture_poll_tallies WHERE poll_id = v_poll_id;
    RETURN jsonb_build_object('ok', false, 'already_voted', true, 'voted_option_id', v_existing, 'tallies', v_tallies);
  END IF;
  INSERT INTO public.culture_poll_votes (poll_id, option_id, voter_token, user_id) VALUES (v_poll_id, v_option_id, v_token, v_user_id);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('poll_id', poll_id, 'option_id', option_id, 'vote_count', vote_count)), '[]'::jsonb) INTO v_tallies FROM public.culture_poll_tallies WHERE poll_id = v_poll_id;
  RETURN jsonb_build_object('ok', true, 'voted_option_id', v_option_id, 'tallies', v_tallies);
END; $$;

CREATE OR REPLACE FUNCTION public.get_culture_poll_state(p_voter_token TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_token TEXT := NULLIF(trim(COALESCE(p_voter_token, '')), ''); v_user_id UUID := auth.uid(); v_tallies JSONB; v_my JSONB;
BEGIN
  SELECT COALESCE(jsonb_agg(jsonb_build_object('poll_id', poll_id, 'option_id', option_id, 'vote_count', vote_count)), '[]'::jsonb) INTO v_tallies FROM public.culture_poll_tallies;
  IF (v_token IS NOT NULL AND char_length(v_token) >= 8) OR v_user_id IS NOT NULL THEN
    SELECT COALESCE(jsonb_object_agg(poll_id, option_id), '{}'::jsonb) INTO v_my FROM (
      SELECT DISTINCT ON (poll_id) poll_id, option_id FROM public.culture_poll_votes
      WHERE (v_token IS NOT NULL AND voter_token = v_token) OR (v_user_id IS NOT NULL AND user_id = v_user_id) ORDER BY poll_id, created_at ASC
    ) s;
  ELSE v_my := '{}'::jsonb; END IF;
  RETURN jsonb_build_object('tallies', v_tallies, 'my_votes', v_my);
END; $$;

CREATE OR REPLACE FUNCTION public.reset_culture_poll_votes(p_poll_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role::text IN ('Super Admin', 'Admin')) THEN
    RAISE EXCEPTION 'Only administrators can reset poll votes.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.culture_poll_votes WHERE poll_id = trim(COALESCE(p_poll_id, ''));
  DELETE FROM public.culture_poll_tallies WHERE poll_id = trim(COALESCE(p_poll_id, ''));
  RETURN jsonb_build_object('ok', true);
END; $$;

ALTER TABLE public.culture_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.culture_poll_tallies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read culture_poll_tallies" ON public.culture_poll_tallies;
CREATE POLICY "Public read culture_poll_tallies" ON public.culture_poll_tallies FOR SELECT TO public USING (true);
GRANT EXECUTE ON FUNCTION public.cast_culture_vote(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_culture_poll_state(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_culture_poll_votes(TEXT) TO authenticated;
ALTER TABLE public.culture_poll_tallies REPLICA IDENTITY FULL;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.culture_poll_tallies; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`;

function isoToLocalInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EXPERIENCE_GLASS_PRESETS: { label: string; values: ExperiencesGlassConfig }[] = [
  {
    label: 'Airy Crystal Glass',
    values: {
      glass_opacity: 14,
      glass_blur: 16,
      glass_contrast: 28,
      section_dim: 35,
      bg_contrast: 102,
      bg_brightness: 100,
    },
  },
  {
    label: 'Balanced Frosted',
    values: { ...DEFAULT_EXPERIENCES_GLASS },
  },
  {
    label: 'High Contrast Glass',
    values: {
      glass_opacity: 54,
      glass_blur: 24,
      glass_contrast: 86,
      section_dim: 68,
      bg_contrast: 114,
      bg_brightness: 82,
    },
  },
];

type HomepageManagerTab = 'visibility' | 'stats' | 'features' | 'why' | 'experiences';

const HOMEPAGE_SECTION_ITEMS: {
  key: HomepageSectionKey;
  title: string;
  description: string;
  group: 'Core' | 'Optional';
  editPath?: string;
  editTab?: HomepageManagerTab;
}[] = [
  {
    key: 'hero',
    title: 'Hero Banner & Slider',
    description: 'Main full-screen hero video, image slides, headline, and primary booking button.',
    group: 'Core',
    editPath: '/admin/hero',
  },
  {
    key: 'polls',
    title: 'Community Polls & Awards',
    description: 'Live interactive Vuka Mwaka Awards voting cards and community polls.',
    group: 'Core',
    editTab: 'features',
  },
  {
    key: 'experiences',
    title: 'Explore Our Experiences',
    description: 'Frosted glass experience cards (Nganya, Road Trips, Weddings, Safari, Coaster, Private).',
    group: 'Core',
    editTab: 'experiences',
  },
  {
    key: 'packages',
    title: 'Adventures & Travel Packages',
    description: 'Curated travel packages grid with pricing, duration, and seat capacity.',
    group: 'Core',
    editPath: '/admin/packages',
  },
  {
    key: 'destinations',
    title: 'Featured Destinations',
    description: 'Bento grid of Kenya destinations (also toggles the Destinations navbar link).',
    group: 'Optional',
    editPath: '/admin/destinations',
  },
  {
    key: 'road_trips',
    title: 'Upcoming Road Trips',
    description: 'Scheduled group caravan departures with route details and seat availability.',
    group: 'Optional',
    editPath: '/admin/road-trips',
  },
  {
    key: 'why_choose_us',
    title: 'Why Choose Us (About)',
    description: 'Brand story, three-photo rounded collage, and key trust reasons.',
    group: 'Core',
    editTab: 'why',
  },
  {
    key: 'events',
    title: 'Upcoming & Special Events',
    description: 'Featured upcoming events with live countdown timers and ticket booking.',
    group: 'Core',
    editPath: '/admin/events',
  },
  {
    key: 'merch',
    title: 'Merch Store',
    description: 'Certified Adventures apparel and gear storefront with add-to-cart controls.',
    group: 'Core',
    editPath: '/admin/merch',
  },
  {
    key: 'gallery',
    title: 'Photo Gallery',
    description: 'Filterable masonry photo showcase with full-screen lightbox viewer.',
    group: 'Core',
    editPath: '/admin/gallery',
  },
  {
    key: 'testimonials',
    title: 'Guest Testimonials',
    description: 'Verified traveler reviews and ratings carousel.',
    group: 'Core',
    editPath: '/admin/testimonials',
  },
  {
    key: 'blog',
    title: 'Travel Stories & Blog',
    description: 'Published travel guides, tips, and expedition articles from the blog.',
    group: 'Optional',
    editPath: '/admin/blog',
  },
  {
    key: 'faqs',
    title: 'Frequently Asked Questions',
    description: 'Searchable FAQ accordion organized by travel category.',
    group: 'Optional',
  },
  {
    key: 'contact',
    title: 'Contact & Newsletter',
    description: 'Stay in the Loop newsletter subscription card and contact callout.',
    group: 'Core',
    editPath: '/admin/settings',
  },
  {
    key: 'footer',
    title: 'Website Footer',
    description: 'Bottom brand signature, quick navigation links, and social media links.',
    group: 'Core',
    editPath: '/admin/settings',
  },
];

const EXPERIENCE_CARD_VISIBILITY_ITEMS: {
  key: HomepageExperienceKey;
  title: string;
  location: string;
}[] = [
  { key: 'nganya', title: 'Nganya Experience', location: 'Nairobi City & Street Culture' },
  { key: 'roadtrips', title: 'Road Trips & Adventures', location: 'Rift Valley & Scenic Escapes' },
  { key: 'weddings', title: 'Weddings & Ruracio Transport', location: 'Nairobi & Countrywide' },
  { key: 'safari', title: 'Safari Tours', location: 'Maasai Mara & Amboseli' },
  { key: 'coaster', title: 'Coaster & Group Hire', location: 'Kenya Nationwide Charter' },
  { key: 'private', title: 'Private Car Hire', location: 'Nairobi & Executive Travel' },
];

interface HomepageManagerProps {
  initialTab?: HomepageManagerTab;
}

export function HomepageManager({ initialTab = 'visibility' }: HomepageManagerProps) {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const isValidTab = (t: string | null): t is HomepageManagerTab =>
    t === 'visibility' || t === 'experiences' || t === 'why' || t === 'features' || t === 'stats';
  const resolvedInitialTab: HomepageManagerTab = isValidTab(tabParam) ? tabParam : initialTab;

  const [activeTab, setActiveTab] = useState<HomepageManagerTab>(resolvedInitialTab);
  const [visibility, setVisibility] = useState<HomepageVisibilityConfig>({
    sections: { ...DEFAULT_HOMEPAGE_VISIBILITY.sections },
    experience_cards: { ...DEFAULT_HOMEPAGE_VISIBILITY.experience_cards },
  });
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'visible' | 'hidden'>('all');
  const [visibilitySearch, setVisibilitySearch] = useState('');
  const [socialConfig, setSocialConfig] = useState<SocialLinksConfig>(() => parseSocialLinksConfig(null));
  const [experiences, setExperiences] = useState<Record<string, any>>({});
  const [previewExpDark, setPreviewExpDark] = useState(true);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Sync tab when navigating between /admin/visibility, /admin/polls, /admin/homepage, or ?tab=...
  useEffect(() => {
    if (isValidTab(tabParam)) {
      setActiveTab(tabParam);
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, tabParam]);

  // States for each section
  const [stats, setStats] = useState<any[]>([]);
  const [polls, setPolls] = useState<CulturePoll[]>([]);
  const [pollsLoaded, setPollsLoaded] = useState(false);
  const [why, setWhy] = useState<any>({ title: '', subtitle: '', list: [], image_url: '', image_url_2: '', image_url_3: '' });
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const { data: liveVotesData } = useCulturePollVotes();

  const uploadWhySlotImage = useCallback(async (file: File, field: 'image_url' | 'image_url_2' | 'image_url_3') => {
    setIsUploading(true);
    setUploadingTarget(`why-${field}`);
    setErrorMsg(null);
    try {
      const optimized = await optimizeImageForUpload(file);
      const fileExt = optimized.name.split('.').pop() || 'webp';
      const fileName = `why_${field}_${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('website-assets').upload(fileName, optimized, {
        contentType: optimized.type || undefined,
      });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('website-assets').getPublicUrl(fileName);
      setWhy((prev: any) => ({ ...prev, [field]: publicUrl }));
    } catch (error) {
      console.error("Error uploading image:", error);
      setErrorMsg("Failed to upload image. Please check the file and try again.");
    } finally {
      setIsUploading(false);
      setUploadingTarget(null);
    }
  }, []);

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    await uploadWhySlotImage(acceptedFiles[0], 'image_url');
  }, [uploadWhySlotImage]);
  const dropzoneOptions: any = { onDrop, accept: {'image/*': []}, maxFiles: 1 };
  const { getRootProps, getInputProps, isDragActive } = useDropzone(dropzoneOptions);

  const [merch, setMerch] = useState<any[]>([]);

  // Fetch initial data
  useEffect(() => {
    async function fetchData() {
      const { data } = await supabase.from('categories').select('*');
      if (data) {
        data.forEach(row => {
          try {
            const parsed = JSON.parse(row.description || 'null');
            if (!parsed) return;
            if (row.slug === 'homepage-stats') setStats(parsed);
            if (row.slug === 'homepage-culture-polls' && Array.isArray(parsed)) {
              setPolls(parsed);
            }
            if (row.slug === 'homepage-why-choose-us') setWhy(parsed);
            if (row.slug === 'homepage-merch-store') setMerch(parsed);
            if (row.slug === 'homepage-experiences') setExperiences(parsed);
            if (row.slug === 'homepage-visibility') setVisibility(parseHomepageVisibilityConfig(parsed));
            if (row.slug === 'website-social-links') setSocialConfig(parseSocialLinksConfig(parsed));
          } catch (e) {}
        });
      }
      setPollsLoaded(true);
    }
    fetchData();
  }, []);

  const handleSave = async (slug: string, data: any) => {
    setSaveSuccess(false);
    setErrorMsg(null);

    if (slug === 'homepage-culture-polls' && Array.isArray(data)) {
      const invalidPoll = (data as CulturePoll[]).find(
        (p) => !p.question?.trim() || (p.options || []).filter((o) => o.title?.trim()).length < 2
      );
      if (invalidPoll) {
        setErrorMsg('Every poll must have a question and at least 2 named voting choices before saving.');
        return;
      }
    }

    setIsSaving(true);
    try {
      const payload = {
        name: slug.replace(/-/g, ' ').toUpperCase(),
        slug,
        description: JSON.stringify(data)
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

      if (slug === 'homepage-experiences') {
        queryClient.invalidateQueries({ queryKey: ['homepage-experiences'] });
        void invalidateServerCache(['cms']);
      } else if (slug === 'homepage-visibility') {
        queryClient.setQueryData(['homepage-visibility'], data);
        queryClient.invalidateQueries({ queryKey: ['homepage-visibility'] });
        void invalidateServerCache(['cms']);
        broadcastHomepageVisibilityUpdate();
      } else if (slug === 'homepage-why-choose-us') {
        queryClient.invalidateQueries({ queryKey: ['categories-why'] });
        void invalidateServerCache(['cms']);
      } else if (slug === 'homepage-culture-polls') {
        queryClient.invalidateQueries({ queryKey: ['homepage-culture-polls'] });
        queryClient.invalidateQueries({ queryKey: ['culture-poll-tallies'] });
        void invalidateServerCache(['polls', 'tallies']);
        void broadcastPollsEvent('polls_updated');
      } else {
        void invalidateServerCache(['cms']);
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error: any) {
      console.error("Error saving:", error);
      setErrorMsg(error?.message || "Failed to save changes. Please verify you are signed in as an Admin and try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const persistVisibility = async (nextConfig: HomepageVisibilityConfig) => {
    const prevConfig = visibility;
    const payload: HomepageVisibilityConfig = {
      ...nextConfig,
      updated_at: new Date().toISOString(),
    };
    setVisibility(payload);
    setErrorMsg(null);

    try {
      const dbPayload = {
        name: 'HOMEPAGE VISIBILITY',
        slug: 'homepage-visibility',
        description: JSON.stringify(payload),
      };

      const { data: existing, error: fetchErr } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', 'homepage-visibility')
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      if (existing) {
        const { error } = await supabase.from('categories').update(dbPayload).eq('slug', 'homepage-visibility');
        if (error) throw error;
      } else {
        const { error } = await supabase.from('categories').insert(dbPayload);
        if (error) throw error;
      }

      queryClient.setQueryData(['homepage-visibility'], payload);
      queryClient.invalidateQueries({ queryKey: ['homepage-visibility'] });
      void invalidateServerCache(['cms']);
      broadcastHomepageVisibilityUpdate();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2200);
    } catch (error: any) {
      console.error('Error saving homepage visibility:', error);
      setVisibility(prevConfig);
      setErrorMsg(error?.message || 'Failed to update homepage visibility. Please ensure you are signed in as an Admin.');
    }
  };

  const toggleSectionVisibility = (key: HomepageSectionKey) => {
    const nextConfig: HomepageVisibilityConfig = {
      ...visibility,
      sections: {
        ...visibility.sections,
        [key]: !visibility.sections[key],
      },
    };
    void persistVisibility(nextConfig);
  };

  const toggleExperienceCardVisibility = (key: HomepageExperienceKey) => {
    const nextConfig: HomepageVisibilityConfig = {
      ...visibility,
      experience_cards: {
        ...visibility.experience_cards,
        [key]: !visibility.experience_cards[key],
      },
    };
    void persistVisibility(nextConfig);
  };

  const persistSocialVisibility = async (nextVis: SocialVisibilityConfig) => {
    const prevConfig = socialConfig;
    const optimistic: SocialLinksConfig = {
      ...prevConfig,
      visible_socials: nextVis,
    };
    setSocialConfig(optimistic);
    setErrorMsg(null);

    try {
      const { data: existingRow, error: fetchErr } = await supabase
        .from('categories')
        .select('id, description')
        .eq('slug', 'website-social-links')
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      let existingObj: Record<string, unknown> = {};
      if (existingRow?.description) {
        try {
          const parsed = JSON.parse(existingRow.description);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            existingObj = parsed as Record<string, unknown>;
          }
        } catch {
          existingObj = {};
        }
      }

      const nextPayloadObj = {
        ...existingObj,
        visible_socials: nextVis,
        updated_at: new Date().toISOString(),
      };

      const dbPayload = {
        name: 'WEBSITE SOCIAL LINKS',
        slug: 'website-social-links',
        description: JSON.stringify(nextPayloadObj),
      };

      if (existingRow?.id) {
        const { error } = await supabase
          .from('categories')
          .update(dbPayload)
          .eq('id', existingRow.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('categories').insert(dbPayload);
        if (error) throw error;
      }

      const merged = parseSocialLinksConfig(nextPayloadObj);
      setSocialConfig(merged);
      queryClient.setQueryData(['website-social-links'], merged);
      queryClient.invalidateQueries({ queryKey: ['website-social-links'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      void invalidateServerCache(['cms']);
      broadcastSocialLinksUpdate();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2200);
    } catch (error: any) {
      console.error('Error saving social media visibility:', error);
      setSocialConfig(prevConfig);
      setErrorMsg(error?.message || 'Failed to update social media visibility. Please ensure you are signed in as an Admin.');
    }
  };

  const toggleSocialVisibility = (key: SocialPlatformKey) => {
    const current = socialConfig.visible_socials?.[key] !== false;
    const nextVis: SocialVisibilityConfig = {
      ...DEFAULT_SOCIAL_VISIBILITY,
      ...socialConfig.visible_socials,
      [key]: !current,
    };
    void persistSocialVisibility(nextVis);
  };

  const handlePollOptionImageUpload = async (
    pollIdx: number,
    optIdx: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const rawFile = e.target.files[0];
    setIsUploading(true);
    setUploadingTarget(`poll_${pollIdx}_opt_${optIdx}`);
    setErrorMsg(null);
    try {
      const optimized = await optimizeImageForUpload(rawFile, { maxWidth: 960, maxHeight: 960 });
      const fileExt = optimized.name.split('.').pop() || 'webp';
      const fileName = `poll_${pollIdx}_${optIdx}_${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('website-assets').upload(fileName, optimized, {
        contentType: optimized.type || undefined,
      });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('website-assets').getPublicUrl(fileName);
      setPolls(prev =>
        prev.map((poll, pIdx) =>
          pIdx === pollIdx
            ? {
                ...poll,
                options: poll.options.map((opt, oIdx) =>
                  oIdx === optIdx ? { ...opt, image_url: publicUrl } : opt
                ),
              }
            : poll
        )
      );
    } catch (err) {
      console.error(err);
      setErrorMsg('Failed to upload option image.');
    } finally {
      setIsUploading(false);
      setUploadingTarget(null);
      e.target.value = '';
    }
  };

  const movePoll = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= polls.length) return;
    const next = [...polls];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setPolls(next);
  };

  const handleResetPollVotes = async (pollId: string) => {
    setErrorMsg(null);
    try {
      const { error } = await supabase.rpc('reset_culture_poll_votes', { p_poll_id: pollId });
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['culture-poll-tallies'] });
      queryClient.invalidateQueries({ queryKey: ['culture-my-votes'] });
      void invalidateServerCache(['polls', 'tallies']);
      void broadcastPollsEvent('votes_reset', { pollId });
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err?.message || 'Failed to reset poll votes. Ensure supabase/culture_polls.sql has been run and you are signed in as Admin.');
    }
  };

  const handleExperienceUpload = async (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const rawFile = e.target.files[0];
    setIsUploading(true);
    setUploadingTarget(`img_${id}`);
    setErrorMsg(null);
    try {
      const optimized = await optimizeImageForUpload(rawFile);
      const fileExt = optimized.name.split('.').pop() || 'webp';
      const fileName = `exp_${id}_${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('website-assets').upload(fileName, optimized, {
        contentType: optimized.type || undefined,
      });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('website-assets').getPublicUrl(fileName);
      setExperiences(prev => ({ ...prev, [id]: publicUrl }));
    } catch (err) {
      console.error(err);
      setErrorMsg('Image upload failed. Please try again.');
    } finally {
      setIsUploading(false);
      setUploadingTarget(null);
      e.target.value = '';
    }
  };

  const handleVideoUpload = async (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    const fileExt = file.name.split('.').pop();
    const fileName = `exp_vid_${id}_${Date.now()}.${fileExt}`;
    setIsUploading(true);
    setUploadingTarget(`vid_${id}`);
    setErrorMsg(null);
    try {
      const { error: uploadError } = await supabase.storage.from('website-assets').upload(fileName, file);
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('website-assets').getPublicUrl(fileName);
      setExperiences(prev => ({ ...prev, [id + '_video']: publicUrl }));
    } catch (err) {
      console.error(err);
      setErrorMsg('Video upload failed. Please try again.');
    } finally {
      setIsUploading(false);
      setUploadingTarget(null);
      e.target.value = '';
    }
  };

  const handleSectionBgUpload = async (mediaType: 'image' | 'video', e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const rawFile = e.target.files[0];
    setIsUploading(true);
    setUploadingTarget(`section_${mediaType}`);
    setErrorMsg(null);
    try {
      const fileToUpload = mediaType === 'image' ? await optimizeImageForUpload(rawFile) : rawFile;
      const fileExt = fileToUpload.name.split('.').pop() || (mediaType === 'image' ? 'webp' : 'mp4');
      const fileName = `exp_section_bg_${mediaType}_${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('website-assets').upload(fileName, fileToUpload, {
        contentType: fileToUpload.type || undefined,
      });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('website-assets').getPublicUrl(fileName);
      setExperiences(prev => ({
        ...prev,
        section_bg_type: mediaType,
        [mediaType === 'image' ? 'section_bg_image' : 'section_bg_video']: publicUrl,
      }));
    } catch (err) {
      console.error(err);
      setErrorMsg(`Failed to upload section background ${mediaType}.`);
    } finally {
      setIsUploading(false);
      setUploadingTarget(null);
      e.target.value = '';
    }
  };

  const experienceCards = [
    { id: 'nganya', title: 'Nganya Experience' },
    { id: 'roadtrips', title: 'Road Trips & Adventures' },
    { id: 'weddings', title: 'Weddings & Ruracio Transport' },
    { id: 'safari', title: 'Safari Tours' },
    { id: 'coaster', title: 'Coaster & Group Hire' },
    { id: 'private', title: 'Private Car Hire' }
  ];

  const sectionBgType = (experiences.section_bg_type as 'none' | 'image' | 'video') ||
    (experiences.section_bg_video ? 'video' : experiences.section_bg_image ? 'image' : 'none');
  const expGlassConfig = parseExperiencesGlassConfig(experiences);
  const expGlassPreviewStyles = computeExperiencesGlassStyles(expGlassConfig, previewExpDark);
  const updateExpGlass = (patch: Partial<ExperiencesGlassConfig>) => {
    setExperiences((prev) => ({ ...prev, ...patch }));
  };

  const renderExperiences = () => (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-gray-900">Explore Our Experiences</h3>
          <p className="text-sm text-gray-500">Customize glassmorphism contrast levels, section background media, and card visuals.</p>
        </div>
        <button
          onClick={() => handleSave('homepage-experiences', experiences)}
          disabled={isSaving || isUploading}
          className="bg-[#FF6A00] hover:bg-[#e65c00] disabled:opacity-50 text-white px-6 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Changes
        </button>
      </div>

      {/* Glassmorphism & Contrast Controls + Live WYSIWYG Preview */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#FF6A00] flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-gray-900 text-base">Glassmorphism &amp; Contrast Level</h4>
              <p className="text-xs text-gray-500">Fine-tune card glass frost, contrast separation, and backdrop balance for light &amp; dark themes.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {EXPERIENCE_GLASS_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => updateExpGlass(preset.values)}
                className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:border-[#FF6A00] bg-gray-50 hover:bg-orange-50 text-[11px] font-bold text-gray-700 transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => updateExpGlass(DEFAULT_EXPERIENCES_GLASS)}
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:border-gray-300 text-[11px] font-semibold text-gray-500 hover:text-gray-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Sliders Column */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50/80 border border-gray-200/80 rounded-xl p-4">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                <span>Glass Contrast Level</span>
                <span className="tabular-nums text-[#FF6A00]">{expGlassConfig.glass_contrast}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={expGlassConfig.glass_contrast}
                onChange={(e) => updateExpGlass({ glass_contrast: Number(e.target.value) })}
                className="w-full accent-[#FF6A00] cursor-pointer"
              />
              <p className="text-[11px] text-gray-500 mt-0.5">
                Raises border crispness, tint depth &amp; text contrast
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                <span>Glass Frost Opacity</span>
                <span className="tabular-nums text-[#FF6A00]">{expGlassConfig.glass_opacity}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={85}
                value={expGlassConfig.glass_opacity}
                onChange={(e) => updateExpGlass({ glass_opacity: Number(e.target.value) })}
                className="w-full accent-[#FF6A00] cursor-pointer"
              />
              <p className="text-[11px] text-gray-500 mt-0.5">
                Lower = clearer transparent glass; higher = richer frost
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                <span>Glass Blur</span>
                <span className="tabular-nums text-[#FF6A00]">{expGlassConfig.glass_blur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={36}
                value={expGlassConfig.glass_blur}
                onChange={(e) => updateExpGlass({ glass_blur: Number(e.target.value) })}
                className="w-full accent-[#FF6A00] cursor-pointer"
              />
              <p className="text-[11px] text-gray-500 mt-0.5">
                Controls backdrop frost blur inside each card
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                <span>Background Scrim Dim</span>
                <span className="tabular-nums text-[#FF6A00]">{expGlassConfig.section_dim}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={85}
                value={expGlassConfig.section_dim}
                onChange={(e) => updateExpGlass({ section_dim: Number(e.target.value) })}
                className="w-full accent-[#FF6A00] cursor-pointer"
              />
              <p className="text-[11px] text-gray-500 mt-0.5">
                Dims background photo/video for sharper section readability
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                <span>Backdrop Contrast</span>
                <span className="tabular-nums text-[#FF6A00]">{expGlassConfig.bg_contrast}%</span>
              </div>
              <input
                type="range"
                min={60}
                max={160}
                value={expGlassConfig.bg_contrast}
                onChange={(e) => updateExpGlass({ bg_contrast: Number(e.target.value) })}
                className="w-full accent-[#FF6A00] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                <span>Backdrop Brightness</span>
                <span className="tabular-nums text-[#FF6A00]">{expGlassConfig.bg_brightness}%</span>
              </div>
              <input
                type="range"
                min={40}
                max={140}
                value={expGlassConfig.bg_brightness}
                onChange={(e) => updateExpGlass({ bg_brightness: Number(e.target.value) })}
                className="w-full accent-[#FF6A00] cursor-pointer"
              />
            </div>

            <div className="sm:col-span-2 pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => handleSave('homepage-experiences', experiences)}
                disabled={isSaving || isUploading}
                className="px-4 py-2 rounded-xl bg-gray-900 hover:bg-[#FF6A00] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Glass &amp; Contrast Level</span>
              </button>
            </div>
          </div>

          {/* Live Interactive Card + Section Preview */}
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-600">
                Live Glass Card Preview
              </span>
              <div className="inline-flex rounded-lg bg-gray-100 p-0.5 border border-gray-200">
                <button
                  type="button"
                  onClick={() => setPreviewExpDark(false)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    !previewExpDark ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Sun className="w-3 h-3 text-[#FF6A00]" /> Light
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewExpDark(true)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    previewExpDark ? 'bg-[#08121B] text-white shadow-sm' : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Moon className="w-3 h-3 text-[#FF6A00]" /> Dark
                </button>
              </div>
            </div>

            <div
              className={`relative rounded-2xl overflow-hidden border p-4 transition-colors duration-300 ${
                previewExpDark ? 'bg-[#08121B] border-gray-800' : 'bg-[#F5F2EC] border-gray-200'
              }`}
            >
              {/* Simulated Section Background */}
              {sectionBgType === 'video' && experiences.section_bg_video ? (
                <video
                  src={experiences.section_bg_video}
                  poster={experiences.section_bg_image || undefined}
                  style={{ filter: expGlassPreviewStyles.mediaFilter }}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : sectionBgType !== 'none' && experiences.section_bg_image ? (
                <img
                  src={experiences.section_bg_image}
                  alt="Experiences preview backdrop"
                  style={{ filter: expGlassPreviewStyles.mediaFilter }}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 pointer-events-none">
                  <div className="absolute -top-10 left-1/4 w-44 h-44 bg-[#E67A3A]/35 blur-[55px] rounded-full" />
                  <div className="absolute -bottom-10 right-6 w-44 h-44 bg-[#29492F]/35 blur-[55px] rounded-full" />
                </div>
              )}

              {sectionBgType !== 'none' && ((sectionBgType === 'video' && experiences.section_bg_video) || (sectionBgType === 'image' && experiences.section_bg_image)) && (
                <div
                  style={{ backgroundColor: expGlassPreviewStyles.sectionScrimColor }}
                  className="absolute inset-0 transition-colors duration-200"
                />
              )}

              {/* Preview Glass Card */}
              <div
                style={expGlassPreviewStyles.cardStyle}
                className="relative z-10 rounded-2xl overflow-hidden border max-w-[260px] mx-auto transition-all duration-200"
              >
                <div className="p-2 pb-0">
                  <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#08121B] relative">
                    {experiences.nganya ? (
                      <img src={experiences.nganya} alt="Nganya preview" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#08121B] via-[#102436] to-[#29492F]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                  </div>
                </div>
                <div className="p-3.5 pt-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#FF6A00] mb-0.5">
                    Culture &amp; Vibe
                  </p>
                  <p className={`text-sm font-bold leading-snug mb-1 ${previewExpDark ? 'text-white' : 'text-slate-900'}`}>
                    Nganya Experience
                  </p>
                  <p
                    style={{ color: expGlassPreviewStyles.descriptionColor }}
                    className="text-[11px] line-clamp-2 mb-2"
                  >
                    Ride Nairobi&apos;s most iconic matatus with music, lights and street culture.
                  </p>
                  <div className={`flex items-center gap-1 text-[10px] mb-2.5 ${previewExpDark ? 'text-[#F4E8D2]/70' : 'text-slate-600'}`}>
                    <MapPin className="w-3 h-3 text-[#E67A3A] shrink-0" />
                    <span className="truncate">Nairobi City &amp; Street Culture</span>
                  </div>
                  <div style={{ borderColor: expGlassPreviewStyles.dividerColor }} className="pt-2 border-t">
                    <div className="w-full rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider flex items-center justify-between">
                      <span>Book Now</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section Background Manager (Video or Image) */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#FF6A00] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-gray-900 text-base">Section Background Media</h4>
              <p className="text-xs text-gray-500">Set an atmospheric video or photo behind the Explore Our Experiences glass cards.</p>
            </div>
          </div>

          {/* Background Type Toggle */}
          <div className="inline-flex bg-gray-100 p-1 rounded-xl gap-1 self-start sm:self-auto">
            {[
              { value: 'none', label: 'Default' },
              { value: 'image', label: 'Image', icon: ImageIcon },
              { value: 'video', label: 'Video', icon: Video },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setExperiences(prev => ({ ...prev, section_bg_type: opt.value }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  sectionBgType === opt.value
                    ? 'bg-white text-[#FF6A00] shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {opt.icon && <opt.icon className="w-3.5 h-3.5" />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Uploaders & URL Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Background Image Box */}
          <div className={`p-4 rounded-xl border transition-colors ${sectionBgType === 'image' ? 'border-[#FF6A00]/50 bg-orange-50/20' : 'border-gray-200 bg-gray-50/50'}`}>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#FF6A00]" />
                <span>Background Image {sectionBgType === 'video' ? '(Poster Fallback)' : ''}</span>
              </label>
              {experiences.section_bg_image && (
                <button
                  type="button"
                  onClick={() => setExperiences(prev => ({
                    ...prev,
                    section_bg_image: '',
                    section_bg_type: prev.section_bg_type === 'image' ? 'none' : prev.section_bg_type
                  }))}
                  className="text-xs text-red-500 hover:text-red-700 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>

            <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden relative group border border-gray-200 mb-3">
              {experiences.section_bg_image ? (
                <img src={experiences.section_bg_image} alt="Experiences section background" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 p-4 text-center">
                  <ImageIcon className="w-8 h-8 opacity-40 mb-1.5" />
                  <span className="text-xs">Upload JPG, PNG, or WEBP background image</span>
                </div>
              )}
              <label className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold cursor-pointer transition-opacity">
                {uploadingTarget === 'section_image' ? (
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />
                ) : (
                  <Upload className="w-5 h-5 mr-2" />
                )}
                {uploadingTarget === 'section_image' ? 'Uploading...' : 'Upload Image'}
                <input type="file" accept="image/*" onChange={(e) => handleSectionBgUpload('image', e)} className="hidden" />
              </label>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Paste background image URL..."
                value={experiences.section_bg_image || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setExperiences(prev => ({
                    ...prev,
                    section_bg_image: val,
                    section_bg_type: val && (!prev.section_bg_type || prev.section_bg_type === 'none') ? 'image' : prev.section_bg_type
                  }));
                }}
                className="flex-1 min-w-0 border border-gray-200 bg-white rounded-lg px-3 py-2 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
              />
              <label className="px-3 py-2 rounded-lg bg-gray-900 hover:bg-[#FF6A00] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>File</span>
                <input type="file" accept="image/*" onChange={(e) => handleSectionBgUpload('image', e)} className="hidden" />
              </label>
            </div>
          </div>

          {/* Background Video Box */}
          <div className={`p-4 rounded-xl border transition-colors ${sectionBgType === 'video' ? 'border-[#FF6A00]/50 bg-orange-50/20' : 'border-gray-200 bg-gray-50/50'}`}>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-[#FF6A00]" />
                <span>Background Video (.mp4, .webm)</span>
              </label>
              {experiences.section_bg_video && (
                <button
                  type="button"
                  onClick={() => setExperiences(prev => ({
                    ...prev,
                    section_bg_video: '',
                    section_bg_type: prev.section_bg_type === 'video' ? (prev.section_bg_image ? 'image' : 'none') : prev.section_bg_type
                  }))}
                  className="text-xs text-red-500 hover:text-red-700 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>

            <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden relative group border border-gray-200 mb-3">
              {experiences.section_bg_video ? (
                <video
                  src={experiences.section_bg_video}
                  poster={experiences.section_bg_image || undefined}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 p-4 text-center">
                  <Video className="w-8 h-8 opacity-40 mb-1.5" />
                  <span className="text-xs">Upload looping MP4 or WebM background video</span>
                </div>
              )}
              <label className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold cursor-pointer transition-opacity">
                {uploadingTarget === 'section_video' ? (
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />
                ) : (
                  <Upload className="w-5 h-5 mr-2" />
                )}
                {uploadingTarget === 'section_video' ? 'Uploading...' : 'Upload Video'}
                <input type="file" accept="video/*" onChange={(e) => handleSectionBgUpload('video', e)} className="hidden" />
              </label>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Paste background video URL..."
                value={experiences.section_bg_video || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setExperiences(prev => ({
                    ...prev,
                    section_bg_video: val,
                    section_bg_type: val ? 'video' : (prev.section_bg_image ? 'image' : 'none')
                  }));
                }}
                className="flex-1 min-w-0 border border-gray-200 bg-white rounded-lg px-3 py-2 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
              />
              <label className="px-3 py-2 rounded-lg bg-gray-900 hover:bg-[#FF6A00] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>File</span>
                <input type="file" accept="video/*" onChange={(e) => handleSectionBgUpload('video', e)} className="hidden" />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Individual Experience Cards Media */}
      <div>
        <h4 className="text-base font-bold text-gray-900 mb-3">Experience Card Media</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {experienceCards.map(card => (
            <div key={card.id} className="bg-white p-4 rounded-xl border border-gray-200 flex flex-col gap-4">
              <h5 className="font-bold text-gray-900">{card.title}</h5>
              <div className="flex flex-col xl:flex-row gap-4">
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-500 uppercase">Card Image</label>
                    {experiences[card.id] && (
                      <button
                        type="button"
                        onClick={() => setExperiences(prev => ({ ...prev, [card.id]: '' }))}
                        className="text-[11px] text-red-500 hover:text-red-700 font-semibold cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden relative group border border-gray-200 mb-2">
                    {experiences[card.id] ? (
                      <img src={experiences[card.id]} alt={card.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400">
                        <ImageIcon className="w-8 h-8 opacity-50" />
                      </div>
                    )}
                    <label className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold cursor-pointer transition-opacity">
                      {uploadingTarget === `img_${card.id}` ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Upload className="w-5 h-5 mr-2" />}
                      Upload
                      <input type="file" accept="image/*" onChange={(e) => handleExperienceUpload(card.id, e)} className="hidden" />
                    </label>
                  </div>
                  <input type="text" placeholder="Image URL" value={experiences[card.id] || ''} onChange={(e) => setExperiences(prev => ({...prev, [card.id]: e.target.value}))} className="w-full border border-gray-200 rounded-lg p-2 text-xs sm:text-sm" />
                </div>

                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-500 uppercase">Card Video (Optional)</label>
                    {experiences[card.id + '_video'] && (
                      <button
                        type="button"
                        onClick={() => setExperiences(prev => ({ ...prev, [card.id + '_video']: '' }))}
                        className="text-[11px] text-red-500 hover:text-red-700 font-semibold cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden relative group border border-gray-200 mb-2">
                    {experiences[card.id + '_video'] ? (
                      <video src={experiences[card.id + '_video']} className="w-full h-full object-cover" muted loop autoPlay playsInline />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">
                        No Video
                      </div>
                    )}
                    <label className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold cursor-pointer transition-opacity">
                      {uploadingTarget === `vid_${card.id}` ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Upload className="w-5 h-5 mr-2" />}
                      Upload
                      <input type="file" accept="video/*" onChange={(e) => handleVideoUpload(card.id, e)} className="hidden" />
                    </label>
                  </div>
                  <input type="text" placeholder="Video URL" value={experiences[card.id + '_video'] || ''} onChange={(e) => setExperiences(prev => ({...prev, [card.id + '_video']: e.target.value}))} className="w-full border border-gray-200 rounded-lg p-2 text-xs sm:text-sm" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );


  const renderStats = () => (
    <div className="space-y-4">
      <h3 className="text-xl font-bold mb-4">Stats Counter</h3>
      {stats.map((stat, idx) => (
        <div key={idx} className="grid grid-cols-4 gap-4 bg-white p-4 rounded-xl border border-gray-100">
          <div>
            <label className="block text-sm text-gray-500 mb-1">Value (Number)</label>
            <input type="number" value={stat.value} onChange={(e) => {
              const newStats = [...stats];
              newStats[idx].value = Number(e.target.value);
              setStats(newStats);
            }} className="w-full border border-gray-200 rounded-lg p-2" />
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Suffix (e.g. + or %)</label>
            <input type="text" value={stat.suffix} onChange={(e) => {
              const newStats = [...stats];
              newStats[idx].suffix = e.target.value;
              setStats(newStats);
            }} className="w-full border border-gray-200 rounded-lg p-2" />
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Label</label>
            <input type="text" value={stat.label} onChange={(e) => {
              const newStats = [...stats];
              newStats[idx].label = e.target.value;
              setStats(newStats);
            }} className="w-full border border-gray-200 rounded-lg p-2" />
          </div>
          <div className="flex items-end pb-2">
            <button onClick={() => setStats(stats.filter((_, i) => i !== idx))} className="text-red-500 hover:text-red-700">
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      ))}
      <button onClick={() => setStats([...stats, { value: 0, suffix: '', label: '', format: true }])} className="text-[#FF6A00] font-bold flex items-center gap-2 text-sm mt-4">
        <Plus className="w-4 h-4" /> Add Stat
      </button>
      <div className="mt-8 flex justify-end">
        <button onClick={() => handleSave('homepage-stats', stats)} disabled={isSaving} className="bg-[#FF6A00] text-white px-6 py-2 rounded-xl font-bold flex items-center gap-2">
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />} Save Stats
        </button>
      </div>
    </div>
  );

  const getOptionLiveVotes = (pollId: string, optionId: string) => {
    return Number(liveVotesData?.tallies?.[pollId]?.[optionId] || 0);
  };

  const renderFeatures = () => (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Vote className="w-5 h-5 text-[#FF6A00]" />
            <span>Certified Adventures Vuka Mwaka Awards 2026</span>
          </h3>
          <p className="text-sm text-gray-500">
            Create interactive award polls with thumbnails, LIVE/OPEN/CLOSED status control, and automatic expiry deadlines.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setPolls([
                {
                  id: `poll-${Date.now()}`,
                  question: '',
                  category: 'Vuka Mwaka Awards 2026',
                  subtitle: '',
                  status: 'live',
                  closes_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                  is_active: true,
                  options: [
                    { id: `opt-${Date.now()}-1`, title: '', subtitle: '', image_url: '' },
                    { id: `opt-${Date.now()}-2`, title: '', subtitle: '', image_url: '' },
                  ],
                },
                ...polls,
              ])
            }
            className="bg-orange-50 hover:bg-orange-100 text-[#FF6A00] px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Poll</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave('homepage-culture-polls', polls)}
            disabled={isSaving || isUploading}
            className="bg-[#FF6A00] hover:bg-[#e65c00] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save Polls</span>
          </button>
        </div>
      </div>

      <SectionGlassAppearanceCard
        slug="homepage-polls-theme"
        title="Voting Section Background Picture & Glassmorphism"
        subtitle="Upload a custom background picture and adjust frosted glass contrast behind the Vuka Mwaka Awards voting cards."
        previewKind="polls"
        uploadPrefix="polls_section_bg"
      />

      {liveVotesData && !liveVotesData.tableAvailable && (
        <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-200">
            <strong className="text-[#FF6A00]">Database Setup Required for Shared Voting:</strong> Run <code className="text-white">/supabase/culture_polls.sql</code> in your Supabase SQL Editor so tallies and atomic vote validation work cleanly.
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(POLLS_SETUP_SQL);
              setCopiedSql(true);
              setTimeout(() => setCopiedSql(false), 2500);
            }}
            className="px-3.5 py-2 rounded-lg bg-[#FF6A00] hover:bg-[#e65c00] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copiedSql ? 'SQL Copied!' : 'Copy Setup SQL'}</span>
          </button>
        </div>
      )}

      <div className="space-y-5">
        {polls.map((poll, pollIdx) => {
          const resolvedStatus = resolvePollStatus(poll);
          const totalPollVotes = poll.options.reduce(
            (sum, o) => sum + getOptionLiveVotes(poll.id, o.id),
            0
          );

          return (
            <div key={poll.id} className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
              {/* Poll Header Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#FF6A00]/15 text-[#FF6A00] text-xs font-black flex items-center justify-center">
                    {pollIdx + 1}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                      resolvedStatus === 'LIVE'
                        ? 'bg-orange-100 text-[#FF6A00]'
                        : resolvedStatus === 'OPEN'
                        ? 'bg-slate-900 text-white'
                        : 'bg-gray-200 text-gray-700'
                    }`}
                  >
                    {resolvedStatus}
                  </span>
                  <span className="text-xs font-semibold text-gray-500 tabular-nums">
                    {totalPollVotes} total votes
                  </span>
                  <label className="inline-flex items-center gap-1.5 ml-2 text-xs font-semibold text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={poll.is_active !== false}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPolls((prev) =>
                          prev.map((p, idx) => (idx === pollIdx ? { ...p, is_active: checked } : p))
                        );
                      }}
                      className="accent-[#FF6A00] w-3.5 h-3.5 rounded"
                    />
                    <span>{poll.is_active !== false ? 'Visible' : 'Hidden'}</span>
                  </label>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleResetPollVotes(poll.id)}
                    title="Reset Database Votes"
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Votes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => movePoll(pollIdx, -1)}
                    disabled={pollIdx === 0}
                    title="Move Up"
                    className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => movePoll(pollIdx, 1)}
                    disabled={pollIdx === polls.length - 1}
                    title="Move Down"
                    className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPolls(polls.filter((_, i) => i !== pollIdx))}
                    title="Delete Poll"
                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer ml-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Poll Metadata */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                    Poll Question
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Which Kenyan Cultural Experience Deserves Next Feature?"
                    value={poll.question || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPolls((prev) =>
                        prev.map((p, idx) => (idx === pollIdx ? { ...p, question: val } : p))
                      );
                    }}
                    className="w-full border border-gray-200 rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#FF6A00]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    placeholder="Culture Spotlight"
                    value={poll.category || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPolls((prev) =>
                        prev.map((p, idx) => (idx === pollIdx ? { ...p, category: val } : p))
                      );
                    }}
                    className="w-full border border-gray-200 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                    Poll Status Mode
                  </label>
                  <select
                    value={poll.status || 'auto'}
                    onChange={(e) => {
                      const val = e.target.value as PollStatusMode;
                      setPolls((prev) =>
                        prev.map((p, idx) => (idx === pollIdx ? { ...p, status: val } : p))
                      );
                    }}
                    className="w-full border border-gray-200 rounded-xl p-2.5 text-sm bg-white outline-none focus:ring-2 focus:ring-[#FF6A00]"
                  >
                    <option value="auto">Auto (Deadline Based)</option>
                    <option value="live">LIVE (Until Deadline)</option>
                    <option value="open">OPEN (Until Deadline)</option>
                    <option value="closed">CLOSED (Highlight Winner)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                    Short Description (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Tell visitors what they are voting on..."
                    value={poll.subtitle || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPolls((prev) =>
                        prev.map((p, idx) => (idx === pollIdx ? { ...p, subtitle: val } : p))
                      );
                    }}
                    className="w-full border border-gray-200 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#FF6A00]" />
                    <span>Voting Deadline (Auto-Closes Poll)</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="datetime-local"
                      value={isoToLocalInput(poll.closes_at)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const iso = raw ? new Date(raw).toISOString() : '';
                        setPolls((prev) =>
                          prev.map((p, idx) => (idx === pollIdx ? { ...p, closes_at: iso } : p))
                        );
                      }}
                      className="flex-1 min-w-[180px] border border-gray-200 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const iso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
                        setPolls((prev) =>
                          prev.map((p, idx) => (idx === pollIdx ? { ...p, closes_at: iso } : p))
                        );
                      }}
                      className="px-2.5 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
                    >
                      +24h
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const iso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
                        setPolls((prev) =>
                          prev.map((p, idx) => (idx === pollIdx ? { ...p, closes_at: iso } : p))
                        );
                      }}
                      className="px-2.5 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
                    >
                      +7d
                    </button>
                    {poll.closes_at && (
                      <button
                        type="button"
                        onClick={() => {
                          setPolls((prev) =>
                            prev.map((p, idx) => (idx === pollIdx ? { ...p, closes_at: '' } : p))
                          );
                        }}
                        className="px-2 py-2 rounded-lg text-xs font-bold text-red-500 hover:bg-red-50 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Poll Choices / Nominees */}
              <div className="pt-2 border-t border-gray-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-600">
                    Voting Choices ({poll.options.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPolls((prev) =>
                        prev.map((p, idx) =>
                          idx === pollIdx
                            ? {
                                ...p,
                                options: [
                                  ...p.options,
                                  { id: `opt-${Date.now()}`, title: '', subtitle: '', image_url: '' },
                                ],
                              }
                            : p
                        )
                      );
                    }}
                    className="text-xs font-bold text-[#FF6A00] hover:text-[#e65c00] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Choice</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {poll.options.map((opt, optIdx) => {
                    const totalOptVotes = getOptionLiveVotes(poll.id, opt.id);
                    return (
                      <div
                        key={opt.id}
                        className="p-3.5 rounded-xl bg-gray-50/70 border border-gray-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                      >
                        <div className="md:col-span-4">
                          <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                            Choice #{optIdx + 1} Title
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Nairobi Nganya Night Tour"
                            value={opt.title || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPolls((prev) =>
                                prev.map((p, pIdx) =>
                                  pIdx === pollIdx
                                    ? {
                                        ...p,
                                        options: p.options.map((o, oIdx) =>
                                          oIdx === optIdx ? { ...o, title: val } : o
                                        ),
                                      }
                                    : p
                                )
                              );
                            }}
                            className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                            Short Description
                          </label>
                          <input
                            type="text"
                            placeholder="Short description..."
                            value={opt.subtitle || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPolls((prev) =>
                                prev.map((p, pIdx) =>
                                  pIdx === pollIdx
                                    ? {
                                        ...p,
                                        options: p.options.map((o, oIdx) =>
                                          oIdx === optIdx ? { ...o, subtitle: val } : o
                                        ),
                                      }
                                    : p
                                )
                              );
                            }}
                            className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
                          />
                        </div>

                        <div className="md:col-span-4">
                          <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                            Thumbnail Image
                          </label>
                          <div className="flex items-center gap-2">
                            {opt.image_url && (
                              <img
                                src={opt.image_url}
                                alt=""
                                className="w-9 h-9 rounded-lg object-cover border border-gray-200 shrink-0"
                              />
                            )}
                            <input
                              type="text"
                              placeholder="Thumbnail URL..."
                              value={opt.image_url || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPolls((prev) =>
                                  prev.map((p, pIdx) =>
                                    pIdx === pollIdx
                                      ? {
                                          ...p,
                                          options: p.options.map((o, oIdx) =>
                                            oIdx === optIdx ? { ...o, image_url: val } : o
                                          ),
                                        }
                                      : p
                                  )
                                );
                              }}
                              className="flex-1 min-w-0 bg-white border border-gray-200 rounded-lg px-2.5 py-2 text-xs outline-none focus:ring-2 focus:ring-[#FF6A00]"
                            />
                            <label className="px-2.5 py-2 rounded-lg bg-gray-900 hover:bg-[#FF6A00] text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0">
                              {uploadingTarget === `poll_${pollIdx}_opt_${optIdx}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handlePollOptionImageUpload(pollIdx, optIdx, e)}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>

                        <div className="md:col-span-1 flex items-center justify-between md:justify-end gap-2 pt-3 md:pt-4">
                          <span className="text-[11px] font-bold text-gray-600 tabular-nums whitespace-nowrap">
                            {totalOptVotes}v
                          </span>
                          {poll.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPolls((prev) =>
                                  prev.map((p, idx) =>
                                    idx === pollIdx
                                      ? {
                                          ...p,
                                          options: p.options.filter((_, i) => i !== optIdx),
                                        }
                                      : p
                                  )
                                );
                              }}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                              title="Remove Choice"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}

        {!pollsLoaded ? (
          <div className="p-8 flex justify-center bg-white rounded-2xl border border-gray-200">
            <Loader2 className="w-6 h-6 animate-spin text-[#FF6A00]" />
          </div>
        ) : polls.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-gray-300 space-y-3">
            <p className="text-gray-700 font-semibold text-sm">
              No polls added yet. Only polls created and saved here will appear on the website.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setPolls([
                    {
                      id: `poll-${Date.now()}`,
                      question: '',
                      category: 'Vuka Mwaka Awards 2026',
                      subtitle: '',
                      status: 'live',
                      closes_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                      is_active: true,
                      options: [
                        { id: `opt-${Date.now()}-1`, title: '', subtitle: '', image_url: '' },
                        { id: `opt-${Date.now()}-2`, title: '', subtitle: '', image_url: '' },
                      ],
                    },
                  ])
                }
                className="px-4 py-2 rounded-xl bg-[#FF6A00] hover:bg-[#e65c00] text-white text-xs font-bold cursor-pointer"
              >
                + Create First Poll
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  const renderWhy = () => (
    <div className="space-y-4">
      <h3 className="text-xl font-bold mb-4">Why Choose Us</h3>
      
      <div className="mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-3">
          <label className="block text-sm font-semibold text-gray-700">
            Three-Picture Rounded Collage
          </label>
          <span className="text-xs text-gray-400">
            Slots 2 &amp; 3 automatically draw from your Gallery if left empty.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Slot 1: Top-Left (Dropzone) */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold uppercase tracking-wider text-gray-500">
              Photo 1 • Top-Left
            </span>
            <div
              {...getRootProps()}
              className={`relative aspect-[4/3] rounded-2xl overflow-hidden border-2 border-dashed cursor-pointer transition-colors group ${
                isDragActive ? 'border-[#E67A3A] bg-[#E67A3A]/5' : 'border-gray-300 bg-gray-50 hover:border-[#E67A3A]'
              }`}
            >
              <input {...getInputProps()} />
              {why.image_url ? (
                <>
                  <img src={why.image_url} alt="Collage Photo 1" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span className="text-white text-xs font-medium flex items-center gap-1.5">
                      <Upload size={15} /> Replace
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-gray-500 px-3 text-center">
                  <Upload size={20} className="mb-1.5 text-gray-400" />
                  <span className="text-xs font-medium">Upload Top-Left Photo</span>
                </div>
              )}
              {isUploading && uploadingTarget === 'why-image_url' && (
                <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                  <div className="animate-spin w-7 h-7 border-4 border-[#E67A3A] border-t-transparent rounded-full"></div>
                </div>
              )}
            </div>
          </div>

          {/* Slot 2 & Slot 3 */}
          {([
            { field: 'image_url_2', label: 'Photo 2 • Top-Right' },
            { field: 'image_url_3', label: 'Photo 3 • Bottom-Center' },
          ] as const).map(({ field, label }) => {
            const val = why[field] || '';
            const busy = isUploading && uploadingTarget === `why-${field}`;
            return (
              <div key={field} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {label}
                  </span>
                  {val && (
                    <button
                      type="button"
                      onClick={() => setWhy((prev: any) => ({ ...prev, [field]: '' }))}
                      className="text-[11px] font-semibold text-red-500 hover:text-red-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <label className="relative block aspect-[4/3] rounded-2xl overflow-hidden border-2 border-dashed border-gray-300 bg-gray-50 hover:border-[#E67A3A] cursor-pointer transition-colors group">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadWhySlotImage(file, field);
                      e.target.value = '';
                    }}
                  />
                  {val ? (
                    <>
                      <img src={val} alt={label} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <span className="text-white text-xs font-medium flex items-center gap-1.5">
                          <Upload size={15} /> Replace
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-gray-500 px-3 text-center">
                      <Upload size={20} className="mb-1.5 text-gray-400" />
                      <span className="text-xs font-medium">Upload {label.split('•')[1]}</span>
                    </div>
                  )}
                  {busy && (
                    <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                      <div className="animate-spin w-7 h-7 border-4 border-[#E67A3A] border-t-transparent rounded-full"></div>
                    </div>
                  )}
                </label>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div>
          <label className="block text-sm text-gray-500 mb-1">Title</label>
          <input type="text" value={why.title || ''} onChange={(e) => setWhy({...why, title: e.target.value})} className="w-full border border-gray-200 rounded-lg p-2" />
        </div>
        <div>
          <label className="block text-sm text-gray-500 mb-1">Subtitle</label>
          <input type="text" value={why.subtitle || ''} onChange={(e) => setWhy({...why, subtitle: e.target.value})} className="w-full border border-gray-200 rounded-lg p-2" />
        </div>
      </div>

      
      <h4 className="font-bold text-sm text-gray-500 mb-2 uppercase">Reasons</h4>
      {(why.list || []).map((item: any, idx: number) => (
        <div key={idx} className="bg-white p-4 rounded-xl border border-gray-100 flex gap-4">
          <div className="flex-1 space-y-2">
            <input type="text" placeholder="Title" value={item.title} onChange={(e) => {
              const newList = [...(why.list || [])];
              newList[idx].title = e.target.value;
              setWhy({...why, list: newList});
            }} className="w-full border border-gray-200 rounded-lg p-2 font-bold" />
            <textarea placeholder="Description" value={item.desc} onChange={(e) => {
              const newList = [...(why.list || [])];
              newList[idx].desc = e.target.value;
              setWhy({...why, list: newList});
            }} className="w-full border border-gray-200 rounded-lg p-2 text-sm h-20" />
          </div>
          <div className="flex items-center">
            <button onClick={() => {
              const newList = (why.list || []).filter((_: any, i: number) => i !== idx);
              setWhy({...why, list: newList});
            }} className="text-red-500 hover:text-red-700 p-2">
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      ))}
      <button onClick={() => setWhy({...why, list: [...(why.list || []), { title: '', desc: '' }]})} className="text-[#FF6A00] font-bold flex items-center gap-2 text-sm mt-4">
        <Plus className="w-4 h-4" /> Add Reason
      </button>

      <div className="mt-8 flex justify-end">
        <button onClick={() => handleSave('homepage-why-choose-us', why)} disabled={isSaving} className="bg-[#FF6A00] text-white px-6 py-2 rounded-xl font-bold flex items-center gap-2 cursor-pointer">
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />} Save Content
        </button>
      </div>

      <div className="pt-4">
        <SectionGlassAppearanceCard
          slug="homepage-about-theme"
          title="About Section Background Picture & Glassmorphism"
          subtitle="Upload a custom background picture and tune frosted glass contrast behind the About / Why Choose Us showcase."
          previewKind="about"
          uploadPrefix="about_section_bg"
          defaultBgImage={aboutBgDefault}
          defaultOpen={true}
        />
      </div>
    </div>
  );

  const renderMerch = () => (
    <div className="space-y-4">
      <h3 className="text-xl font-bold mb-4">Merch Store</h3>
      {merch.map((prod, idx) => (
        <div key={idx} className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-white p-4 rounded-xl border border-gray-100">
          <div>
            <label className="block text-sm text-gray-500 mb-1">Product Name</label>
            <input type="text" value={prod.name} onChange={(e) => {
              const newM = [...merch];
              newM[idx].name = e.target.value;
              setMerch(newM);
            }} className="w-full border border-gray-200 rounded-lg p-2" />
          </div>
          <div>
            <label className="block text-sm text-gray-500 mb-1">Price (e.g. $65)</label>
            <input type="text" value={prod.price} onChange={(e) => {
              const newM = [...merch];
              newM[idx].price = e.target.value;
              setMerch(newM);
            }} className="w-full border border-gray-200 rounded-lg p-2" />
          </div>
          <div className="md:col-span-2 flex gap-4">
            <div className="flex-1">
              <label className="block text-sm text-gray-500 mb-1">Image URL</label>
              <input type="text" value={prod.img} onChange={(e) => {
                const newM = [...merch];
                newM[idx].img = e.target.value;
                setMerch(newM);
              }} className="w-full border border-gray-200 rounded-lg p-2" />
            </div>
            <div className="flex items-end pb-2">
              <button onClick={() => setMerch(merch.filter((_, i) => i !== idx))} className="text-red-500 hover:text-red-700">
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      ))}
      <button onClick={() => setMerch([...merch, { id: Math.random().toString(), name: '', price: '', img: '' }])} className="text-[#FF6A00] font-bold flex items-center gap-2 text-sm mt-4">
        <Plus className="w-4 h-4" /> Add Product
      </button>
      <div className="mt-8 flex justify-end">
        <button onClick={() => handleSave('homepage-merch-store', merch)} disabled={isSaving} className="bg-[#FF6A00] text-white px-6 py-2 rounded-xl font-bold flex items-center gap-2 cursor-pointer">
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />} Save Merch
        </button>
      </div>

      <div className="pt-4">
        <SectionGlassAppearanceCard
          slug="homepage-merch-theme"
          title="Rep The Vibe Background Picture & Glassmorphism"
          subtitle="Upload a custom background picture and tune frosted glass contrast behind the Merch Store."
          previewKind="merch"
          uploadPrefix="merch_section_bg"
          defaultBgImage={merchBgDefault}
          defaultOpen={true}
        />
      </div>
    </div>
  );

  const renderVisibility = () => {
    const visibleSectionCount = HOMEPAGE_SECTION_ITEMS.filter(
      (item) => visibility.sections[item.key]
    ).length;
    const hiddenSectionCount = HOMEPAGE_SECTION_ITEMS.length - visibleSectionCount;
    const visibleCardCount = EXPERIENCE_CARD_VISIBILITY_ITEMS.filter(
      (item) => visibility.experience_cards[item.key]
    ).length;

    const searchTerm = visibilitySearch.trim().toLowerCase();
    const filteredSections = HOMEPAGE_SECTION_ITEMS.filter((item) => {
      const isVis = visibility.sections[item.key];
      if (visibilityFilter === 'visible' && !isVis) return false;
      if (visibilityFilter === 'hidden' && isVis) return false;
      if (!searchTerm) return true;
      return (
        item.title.toLowerCase().includes(searchTerm) ||
        item.description.toLowerCase().includes(searchTerm)
      );
    });

    return (
      <div className="space-y-8">
        {/* Header & Quick Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-bold text-gray-900">Homepage Visibility Controls</h3>
            <p className="text-sm text-gray-500 mt-0.5">
              Choose which sections and cards appear on the public homepage. Changes apply immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/"
              target="_blank"
              className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:border-gray-300 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#FF6A00]" />
              <span>Preview Homepage</span>
            </Link>
            <button
              type="button"
              onClick={() =>
                persistVisibility({
                  sections: { ...DEFAULT_HOMEPAGE_VISIBILITY.sections },
                  experience_cards: { ...DEFAULT_HOMEPAGE_VISIBILITY.experience_cards },
                })
              }
              disabled={isSaving}
              className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
            <button
              type="button"
              onClick={() => handleSave('homepage-visibility', visibility)}
              disabled={isSaving}
              className="bg-[#FF6A00] hover:bg-[#e65c00] disabled:opacity-50 text-white px-5 py-2 rounded-xl font-bold text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Visibility</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-gray-200 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500">Visible Sections</p>
              <p className="text-2xl font-bold text-gray-900 tabular-nums mt-0.5">
                {visibleSectionCount} <span className="text-sm font-normal text-gray-400">/ {HOMEPAGE_SECTION_ITEMS.length}</span>
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500">Invisible Sections</p>
              <p className="text-2xl font-bold text-gray-900 tabular-nums mt-0.5">{hiddenSectionCount}</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-gray-100 text-gray-500 flex items-center justify-center shrink-0">
              <EyeOff className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500">Visible Experience Cards</p>
              <p className="text-2xl font-bold text-gray-900 tabular-nums mt-0.5">
                {visibleCardCount} <span className="text-sm font-normal text-gray-400">/ {EXPERIENCE_CARD_VISIBILITY_ITEMS.length}</span>
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-orange-50 text-[#FF6A00] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Filter Bar & Batch Toggles */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={visibilitySearch}
                  onChange={(e) => setVisibilitySearch(e.target.value)}
                  placeholder="Filter homepage sections..."
                  className="pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-xs sm:text-sm text-gray-800 placeholder-gray-400 outline-none focus:border-[#FF6A00] w-full sm:w-60"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-gray-100 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'visible', label: 'Visible' },
                    { id: 'hidden', label: 'Invisible' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setVisibilityFilter(f.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      visibilityFilter === f.id
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const allVisible = HOMEPAGE_SECTION_ITEMS.reduce(
                    (acc, item) => ({ ...acc, [item.key]: true }),
                    {} as Record<HomepageSectionKey, boolean>
                  );
                  void persistVisibility({ ...visibility, sections: allVisible });
                }}
                className="px-3 py-1.5 rounded-lg border border-gray-200 hover:border-emerald-300 hover:bg-emerald-50 text-xs font-semibold text-gray-700 hover:text-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Make All Visible
              </button>
              <button
                type="button"
                onClick={() => {
                  const allHidden = HOMEPAGE_SECTION_ITEMS.reduce(
                    (acc, item) => ({ ...acc, [item.key]: false }),
                    {} as Record<HomepageSectionKey, boolean>
                  );
                  void persistVisibility({ ...visibility, sections: allHidden });
                }}
                className="px-3 py-1.5 rounded-lg border border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-600 transition-colors cursor-pointer whitespace-nowrap"
              >
                Hide All
              </button>
            </div>
          </div>

          {/* Sections Visibility List */}
          {filteredSections.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-500">
              No homepage sections match your filter.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {filteredSections.map((item) => {
                const isVisible = visibility.sections[item.key];
                const orderNum = HOMEPAGE_SECTION_ITEMS.findIndex((x) => x.key === item.key) + 1;
                return (
                  <div
                    key={item.key}
                    className={`px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                      isVisible ? 'bg-white hover:bg-gray-50/70' : 'bg-gray-50/70 hover:bg-gray-100/60'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span className="text-xs font-mono font-semibold text-gray-400 tabular-nums pt-1 w-6 shrink-0">
                        {String(orderNum).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4
                            className={`text-sm sm:text-base font-bold ${
                              isVisible ? 'text-gray-900' : 'text-gray-500 line-through decoration-gray-300'
                            }`}
                          >
                            {item.title}
                          </h4>
                          <span className="text-xs text-gray-400" aria-hidden="true">·</span>
                          <span className="text-xs font-medium text-gray-500">
                            {item.group} Section
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0 pl-9 sm:pl-0">
                      {item.editPath ? (
                        <Link
                          to={item.editPath}
                          className="text-xs font-semibold text-gray-600 hover:text-[#FF6A00] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <span>Manage</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      ) : item.editTab ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab(item.editTab!)}
                          className="text-xs font-semibold text-gray-600 hover:text-[#FF6A00] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <span>Manage</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : null}

                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold w-20 justify-end ${
                            isVisible ? 'text-emerald-700' : 'text-gray-500'
                          }`}
                        >
                          {isVisible ? (
                            <>
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>Visible</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5 shrink-0" />
                              <span>Invisible</span>
                            </>
                          )}
                        </span>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={isVisible}
                          aria-label={`Toggle ${item.title} visibility`}
                          onClick={() => toggleSectionVisibility(item.key)}
                          className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] ${
                            isVisible ? 'bg-emerald-600' : 'bg-gray-300'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                              isVisible ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Individual Experience Cards Visibility */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-base font-bold text-gray-900">
                Explore Our Experiences — Individual Cards
              </h4>
              <p className="text-xs text-gray-500 mt-0.5">
                Hide or show specific experience cards inside the Explore Our Experiences section.
                {!visibility.sections.experiences && ' Note: The parent Experiences section is currently set to Invisible.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('experiences')}
              className="text-xs font-semibold text-[#FF6A00] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Customize Card Media</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-gray-100">
            {EXPERIENCE_CARD_VISIBILITY_ITEMS.map((card, idx) => {
              const isVisible = visibility.experience_cards[card.key];
              return (
                <div
                  key={card.key}
                  className={`px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                    isVisible ? 'bg-white' : 'bg-gray-50/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono font-semibold text-gray-400 tabular-nums w-6 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm font-bold truncate ${isVisible ? 'text-gray-900' : 'text-gray-500 line-through decoration-gray-300'}`}>
                        {card.title}
                      </p>
                      <p className="text-xs text-gray-500 truncate">{card.location}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold w-20 justify-end ${
                        isVisible ? 'text-emerald-700' : 'text-gray-500'
                      }`}
                    >
                      {isVisible ? (
                        <>
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>Visible</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                          <span>Invisible</span>
                        </>
                      )}
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isVisible}
                      aria-label={`Toggle ${card.title} visibility`}
                      onClick={() => toggleExperienceCardVisibility(card.key)}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] ${
                        isVisible ? 'bg-emerald-600' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                          isVisible ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Social Media Icons Visibility */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-base font-bold text-gray-900">
                Social Media Icons on Homepage
              </h4>
              <p className="text-xs text-gray-500 mt-0.5">
                Choose which social platforms are displayed in the homepage header top bar and footer.
              </p>
            </div>
            <Link
              to="/admin/settings"
              className="text-xs font-semibold text-[#FF6A00] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>Manage Social Links</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-gray-100">
            {SOCIAL_PLATFORMS_META.map((platform, idx) => {
              const isVisible = socialConfig.visible_socials?.[platform.key] !== false;
              const configuredUrl = socialConfig[platform.urlField];
              return (
                <div
                  key={platform.key}
                  className={`px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                    isVisible ? 'bg-white' : 'bg-gray-50/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono font-semibold text-gray-400 tabular-nums w-6 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm font-bold truncate ${isVisible ? 'text-gray-900' : 'text-gray-500 line-through decoration-gray-300'}`}>
                        {platform.label}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        {configuredUrl || 'No profile URL set yet (scrolls to Contact)'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold w-20 justify-end ${
                        isVisible ? 'text-emerald-700' : 'text-gray-500'
                      }`}
                    >
                      {isVisible ? (
                        <>
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>Visible</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                          <span>Invisible</span>
                        </>
                      )}
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isVisible}
                      aria-label={`Toggle ${platform.label} homepage visibility`}
                      onClick={() => toggleSocialVisibility(platform.key)}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] ${
                        isVisible ? 'bg-emerald-600' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                          isVisible ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto w-full">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl font-black font-['Poppins'] uppercase tracking-tight text-gray-900 mb-2">
          Homepage Content
        </h1>
        <p className="text-gray-500 text-sm sm:text-base">Manage dynamic sections and control what is visible on the main landing page.</p>
      </div>

      {saveSuccess && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6 p-4 bg-green-50 text-green-700 rounded-xl flex items-center gap-3 border border-green-100">
          <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
          <span className="font-bold text-sm sm:text-base">Changes saved and live on homepage!</span>
        </motion.div>
      )}

      {errorMsg && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6 p-4 bg-red-50 text-red-700 rounded-xl flex items-center justify-between gap-3 border border-red-200">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0" />
            <span className="font-semibold text-sm">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-red-500 hover:text-red-700 p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      <div className="flex gap-2 sm:gap-4 mb-6 sm:mb-8 border-b border-gray-200 overflow-x-auto no-scrollbar">
        <button onClick={() => setActiveTab('visibility')} className={`pb-4 px-4 font-bold uppercase tracking-wider text-sm whitespace-nowrap cursor-pointer inline-flex items-center gap-2 ${activeTab === 'visibility' ? 'border-b-2 border-[#FF6A00] text-[#FF6A00]' : 'text-gray-500'}`}>
          <Eye className="w-4 h-4" />
          <span>Homepage Visibility</span>
        </button>
        <button onClick={() => setActiveTab('stats')} className={`pb-4 px-4 font-bold uppercase tracking-wider text-sm whitespace-nowrap cursor-pointer ${activeTab === 'stats' ? 'border-b-2 border-[#FF6A00] text-[#FF6A00]' : 'text-gray-500'}`}>Stats Counter</button>
        <button onClick={() => setActiveTab('features')} className={`pb-4 px-4 font-bold uppercase tracking-wider text-sm whitespace-nowrap cursor-pointer ${activeTab === 'features' ? 'border-b-2 border-[#FF6A00] text-[#FF6A00]' : 'text-gray-500'}`}>Community Polls</button>
        <button onClick={() => setActiveTab('why')} className={`pb-4 px-4 font-bold uppercase tracking-wider text-sm whitespace-nowrap cursor-pointer ${activeTab === 'why' ? 'border-b-2 border-[#FF6A00] text-[#FF6A00]' : 'text-gray-500'}`}>Why Choose Us</button>
        <button onClick={() => setActiveTab('experiences')} className={`pb-4 px-4 font-bold uppercase tracking-wider text-sm whitespace-nowrap cursor-pointer ${activeTab === 'experiences' ? 'border-b-2 border-[#FF6A00] text-[#FF6A00]' : 'text-gray-500'}`}>Our Experiences</button>
      </div>

      <div className="max-w-5xl">
        {activeTab === 'visibility' && renderVisibility()}
        {activeTab === 'stats' && renderStats()}
        {activeTab === 'features' && renderFeatures()}
        {activeTab === 'why' && renderWhy()}
        {activeTab === 'experiences' && renderExperiences()}
      </div>
    </div>
  );
}
