import React, { useState, useCallback, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDropzone } from 'react-dropzone';
import { Link } from 'react-router-dom';
import {
  Settings,
  Save,
  CheckCircle2,
  Image as ImageIcon,
  Upload,
  Trash2,
  Loader2,
  AlertCircle,
  Sliders,
  RotateCcw,
  ArrowRight,
  Eye,
  EyeOff,
  PanelRight,
  Home,
  Compass,
  Calendar,
  Mail,
} from 'lucide-react';
import { optimizeImageForUpload } from '../lib/imageOptimizer';
import {
  AuthPageThemeConfig,
  broadcastMenuThemeUpdate,
  broadcastSocialLinksUpdate,
  computeMenuGlassStyles,
  DEFAULT_AUTH_PAGE_THEME,
  DEFAULT_MENU_THEME,
  invalidateServerCache,
  MenuThemeConfig,
  parseAuthPageThemeConfig,
  parseMenuThemeConfig,
} from '../hooks/useSupabaseData';
import {
  buildWhatsAppHref,
  DEFAULT_SOCIAL_VISIBILITY,
  parseSocialLinksConfig,
  sanitizeSocialUrl,
  SOCIAL_PLATFORMS_META,
  SocialVisibilityConfig,
} from '../lib/socialLinks';

interface WebsiteSettings {
  id: string;
  site_name: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  tiktok_url: string;
  instagram_url: string;
  twitter_url: string;
  youtube_url: string;
  whatsapp_url: string;
  visible_socials: SocialVisibilityConfig;
}

const CONTRAST_PRESETS: { label: string; values: Omit<AuthPageThemeConfig, 'image_url'> }[] = [
  {
    label: 'Airy Light Glass',
    values: {
      glass_opacity: 16,
      glass_blur: 18,
      backdrop_dim: 18,
      image_contrast: 105,
      image_brightness: 102,
    },
  },
  {
    label: 'Balanced Frosted',
    values: {
      glass_opacity: 24,
      glass_blur: 20,
      backdrop_dim: 28,
      image_contrast: 105,
      image_brightness: 95,
    },
  },
  {
    label: 'Deep High Contrast',
    values: {
      glass_opacity: 52,
      glass_blur: 24,
      backdrop_dim: 45,
      image_contrast: 112,
      image_brightness: 82,
    },
  },
];

const MENU_GLASS_PRESETS: { label: string; values: MenuThemeConfig }[] = [
  {
    label: 'Airy Frosted Glass',
    values: {
      enabled: true,
      glass_opacity: 44,
      glass_blur: 24,
      border_contrast: 48,
      orange_glow: 22,
      backdrop_dim: 42,
    },
  },
  {
    label: 'Balanced Sunset Glass',
    values: { ...DEFAULT_MENU_THEME },
  },
  {
    label: 'Deep Smoked Glass',
    values: {
      enabled: true,
      glass_opacity: 84,
      glass_blur: 26,
      border_contrast: 30,
      orange_glow: 14,
      backdrop_dim: 68,
    },
  },
];

export function SettingsManager() {
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Login & Register Background + Contrast State
  const [authTheme, setAuthTheme] = useState<AuthPageThemeConfig>({ ...DEFAULT_AUTH_PAGE_THEME });
  const [isUploadingAuthBg, setIsUploadingAuthBg] = useState(false);
  const [isSavingAuthBg, setIsSavingAuthBg] = useState(false);
  const [authBgSaved, setAuthBgSaved] = useState(false);
  const [authBgError, setAuthBgError] = useState<string | null>(null);
  const [galleryPickerImages, setGalleryPickerImages] = useState<{ id: string; url: string; label: string }[]>([]);

  // Slide-Out Navigation Menu Glassmorphism State
  const [menuTheme, setMenuTheme] = useState<MenuThemeConfig>({ ...DEFAULT_MENU_THEME });
  const [isSavingMenuTheme, setIsSavingMenuTheme] = useState(false);
  const [menuThemeSaved, setMenuThemeSaved] = useState(false);
  const [menuThemeError, setMenuThemeError] = useState<string | null>(null);

  const { isLoading, error } = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const [{ data, error }, { data: socialCat }] = await Promise.all([
        supabase.from('website_settings').select('*').limit(1).maybeSingle(),
        supabase
          .from('categories')
          .select('description')
          .eq('slug', 'website-social-links')
          .maybeSingle(),
      ]);
      if (error && error.code !== 'PGRST116') throw error;

      const fromTable = parseSocialLinksConfig(data);
      const fromCat = parseSocialLinksConfig(socialCat?.description ?? null);

      const currentSettings: WebsiteSettings = {
        id: data?.id || '',
        site_name: fromCat.site_name || fromTable.site_name || 'Certified Adventures',
        contact_email: fromCat.contact_email || fromTable.contact_email || 'hello@certified.com',
        contact_phone: fromCat.contact_phone || fromTable.contact_phone || '+254 707630535',
        address: fromCat.address || fromTable.address || 'Nairobi, Kenya',
        tiktok_url: fromCat.tiktok_url || fromTable.tiktok_url || '',
        instagram_url: fromCat.instagram_url || fromTable.instagram_url || '',
        twitter_url: fromCat.twitter_url || fromTable.twitter_url || '',
        youtube_url: fromCat.youtube_url || fromTable.youtube_url || '',
        whatsapp_url: fromCat.whatsapp_url || fromTable.whatsapp_url || '',
        visible_socials: fromCat.visible_socials || { ...DEFAULT_SOCIAL_VISIBILITY },
      };

      setSettings(currentSettings);
      return currentSettings;
    },
  });

  // Load current Login & Register background, Menu glassmorphism settings, and quick-pick photos
  useEffect(() => {
    async function loadThemeConfigs() {
      const [{ data: catRow }, { data: menuThemeRow }, { data: heroRows }, { data: galleryRows }] = await Promise.all([
        supabase
          .from('categories')
          .select('description')
          .eq('slug', 'auth-page-background')
          .maybeSingle(),
        supabase
          .from('categories')
          .select('description')
          .eq('slug', 'navigation-menu-theme')
          .maybeSingle(),
        supabase.from('hero_slides').select('id, image_url, title').limit(6),
        supabase.from('gallery').select('id, image_url, title').order('created_at', { ascending: false }).limit(6),
      ]);

      if (catRow?.description) {
        setAuthTheme(parseAuthPageThemeConfig(catRow.description));
      }
      if (menuThemeRow?.description) {
        setMenuTheme(parseMenuThemeConfig(menuThemeRow.description));
      }

      const picks: { id: string; url: string; label: string }[] = [];
      (heroRows || []).forEach((h: any) => {
        if (h?.image_url) picks.push({ id: `hero-${h.id}`, url: h.image_url, label: h.title || 'Hero' });
      });
      (galleryRows || []).forEach((g: any) => {
        if (g?.image_url && !picks.some((p) => p.url === g.image_url)) {
          picks.push({ id: `gal-${g.id}`, url: g.image_url, label: g.title || 'Gallery' });
        }
      });
      setGalleryPickerImages(picks.slice(0, 8));
    }

    loadThemeConfigs();
  }, []);

  const persistAuthTheme = async (nextTheme: AuthPageThemeConfig) => {
    setIsSavingAuthBg(true);
    setAuthBgSaved(false);
    setAuthBgError(null);
    try {
      const sanitized: AuthPageThemeConfig = {
        ...nextTheme,
        image_url: nextTheme.image_url.trim(),
      };

      const payload = {
        name: 'AUTH PAGE BACKGROUND',
        slug: 'auth-page-background',
        description: JSON.stringify({
          ...sanitized,
          updated_at: new Date().toISOString(),
        }),
      };

      const { data: existing, error: fetchErr } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', 'auth-page-background')
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      if (existing?.id) {
        const { error: updateErr } = await supabase
          .from('categories')
          .update(payload)
          .eq('id', existing.id);
        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase.from('categories').insert(payload);
        if (insertErr) throw insertErr;
      }

      setAuthTheme(sanitized);
      queryClient.setQueryData(['auth-page-background'], sanitized);
      queryClient.invalidateQueries({ queryKey: ['auth-page-background'] });
      await invalidateServerCache(['cms']);
      setAuthBgSaved(true);
      setTimeout(() => setAuthBgSaved(false), 3000);
    } catch (err: any) {
      console.error('Error saving auth background:', err);
      setAuthBgError(err?.message || 'Failed to save background & contrast settings.');
    } finally {
      setIsSavingAuthBg(false);
    }
  };

  const persistMenuTheme = async (nextTheme: MenuThemeConfig) => {
    setIsSavingMenuTheme(true);
    setMenuThemeSaved(false);
    setMenuThemeError(null);
    try {
      const sanitized = parseMenuThemeConfig(nextTheme);
      const payload = {
        name: 'NAVIGATION MENU THEME',
        slug: 'navigation-menu-theme',
        description: JSON.stringify({
          ...sanitized,
          updated_at: new Date().toISOString(),
        }),
      };

      const { data: existing, error: fetchErr } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', 'navigation-menu-theme')
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      if (existing?.id) {
        const { error: updateErr } = await supabase
          .from('categories')
          .update(payload)
          .eq('id', existing.id);
        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase.from('categories').insert(payload);
        if (insertErr) throw insertErr;
      }

      setMenuTheme(sanitized);
      queryClient.setQueryData(['navigation-menu-theme'], sanitized);
      queryClient.invalidateQueries({ queryKey: ['navigation-menu-theme'] });
      await invalidateServerCache(['cms']);
      broadcastMenuThemeUpdate();
      setMenuThemeSaved(true);
      setTimeout(() => setMenuThemeSaved(false), 3000);
    } catch (err: any) {
      console.error('Error saving menu glassmorphism theme:', err);
      setMenuThemeError(err?.message || 'Failed to save menu glassmorphism settings.');
    } finally {
      setIsSavingMenuTheme(false);
    }
  };

  const onDropAuthBg = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;
      setIsUploadingAuthBg(true);
      setAuthBgError(null);
      setAuthBgSaved(false);
      try {
        const optimized = await optimizeImageForUpload(acceptedFiles[0]);
        const fileExt = optimized.name.split('.').pop() || 'webp';
        const fileName = `auth_bg_${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('website-assets')
          .upload(fileName, optimized, {
            contentType: optimized.type || undefined,
          });
        if (uploadError) throw uploadError;

        const {
          data: { publicUrl },
        } = supabase.storage.from('website-assets').getPublicUrl(fileName);

        await persistAuthTheme({ ...authTheme, image_url: publicUrl });
      } catch (err: any) {
        console.error('Error uploading auth background:', err);
        setAuthBgError(err?.message || 'Failed to upload image. Please check the file and try again.');
      } finally {
        setIsUploadingAuthBg(false);
      }
    },
    [authTheme]
  );

  const authBgDropzone = useDropzone({
    onDrop: onDropAuthBg,
    accept: { 'image/*': [] },
    maxFiles: 1,
    multiple: false,
  } as any);

  const handleSave = async () => {
    if (!settings) return;
    setIsSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    try {
      type SocialUrlField = 'tiktok_url' | 'instagram_url' | 'twitter_url' | 'youtube_url';
      const urlFields: { key: SocialUrlField; label: string }[] = [
        { key: 'tiktok_url', label: 'TikTok URL' },
        { key: 'instagram_url', label: 'Instagram URL' },
        { key: 'twitter_url', label: 'X (Twitter) URL' },
        { key: 'youtube_url', label: 'YouTube URL' },
      ];

      const normalizedUrls: Partial<Pick<WebsiteSettings, SocialUrlField>> = {};
      for (const field of urlFields) {
        const raw = (settings[field.key] || '').trim();
        if (!raw) {
          normalizedUrls[field.key] = '';
          continue;
        }
        const safe = sanitizeSocialUrl(raw);
        if (!safe) {
          throw new Error(`Please enter a valid http/https link for ${field.label} (e.g. https://x.com/yourhandle).`);
        }
        normalizedUrls[field.key] = safe;
      }

      const rawWhatsapp = (settings.whatsapp_url || '').trim();
      let normalizedWhatsapp = '';
      if (rawWhatsapp) {
        const safeWhatsapp = buildWhatsAppHref(rawWhatsapp);
        if (!safeWhatsapp) {
          throw new Error('Please enter a valid WhatsApp link (https://wa.me/...) or phone number.');
        }
        normalizedWhatsapp = safeWhatsapp;
      }

      const cleanSettings: WebsiteSettings = {
        ...settings,
        ...normalizedUrls,
        whatsapp_url: normalizedWhatsapp,
        site_name: (settings.site_name || '').trim() || 'Certified Adventures',
        contact_email: (settings.contact_email || '').trim(),
        contact_phone: (settings.contact_phone || '').trim(),
        address: (settings.address || '').trim(),
      };

      // Primary reliable persistence via categories JSON config (works across all schema variants)
      const socialPayload = {
        name: 'WEBSITE SOCIAL LINKS',
        slug: 'website-social-links',
        description: JSON.stringify({
          site_name: cleanSettings.site_name,
          contact_email: cleanSettings.contact_email,
          contact_phone: cleanSettings.contact_phone,
          address: cleanSettings.address,
          tiktok_url: cleanSettings.tiktok_url,
          instagram_url: cleanSettings.instagram_url,
          twitter_url: cleanSettings.twitter_url,
          youtube_url: cleanSettings.youtube_url,
          whatsapp_url: cleanSettings.whatsapp_url,
          visible_socials: cleanSettings.visible_socials,
          updated_at: new Date().toISOString(),
        }),
      };

      const { data: existingCat, error: fetchCatErr } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', 'website-social-links')
        .maybeSingle();
      if (fetchCatErr) throw fetchCatErr;

      if (existingCat?.id) {
        const { error: updCatErr } = await supabase
          .from('categories')
          .update(socialPayload)
          .eq('id', existingCat.id);
        if (updCatErr) throw updCatErr;
      } else {
        const { error: insCatErr } = await supabase.from('categories').insert(socialPayload);
        if (insCatErr) throw insCatErr;
      }

      // Best-effort sync to website_settings using canonical schema columns (never pass empty id)
      const tableRow = {
        site_name: cleanSettings.site_name,
        email: cleanSettings.contact_email,
        phone: cleanSettings.contact_phone,
        address: cleanSettings.address,
        tiktok: cleanSettings.tiktok_url,
        instagram: cleanSettings.instagram_url,
        youtube: cleanSettings.youtube_url,
        whatsapp: cleanSettings.whatsapp_url,
      };
      if (cleanSettings.id) {
        await supabase.from('website_settings').update(tableRow).eq('id', cleanSettings.id);
      } else {
        const { data: insertedRow } = await supabase
          .from('website_settings')
          .insert(tableRow)
          .select('id')
          .maybeSingle();
        if (insertedRow?.id) {
          cleanSettings.id = insertedRow.id;
        }
      }

      setSettings(cleanSettings);
      queryClient.setQueryData(['website-social-links'], {
        facebook_url: '',
        tiktok_url: cleanSettings.tiktok_url,
        instagram_url: cleanSettings.instagram_url,
        twitter_url: cleanSettings.twitter_url,
        youtube_url: cleanSettings.youtube_url,
        whatsapp_url: cleanSettings.whatsapp_url,
        visible_socials: cleanSettings.visible_socials,
        contact_email: cleanSettings.contact_email,
        contact_phone: cleanSettings.contact_phone,
        address: cleanSettings.address,
        site_name: cleanSettings.site_name,
      });
      queryClient.invalidateQueries({ queryKey: ['website_settings'] });
      queryClient.invalidateQueries({ queryKey: ['website-social-links'] });
      await invalidateServerCache(['cms']);
      broadcastSocialLinksUpdate();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      console.error('Error saving settings:', err);
      setSaveError(err?.message || 'Failed to save settings.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <div className="p-8">Loading settings...</div>;
  if (error) return <div className="p-8 text-red-500">Error loading settings.</div>;

  const previewDim = Math.max(0, Math.min(0.8, authTheme.backdrop_dim / 100));
  const previewGlass = Math.max(0, Math.min(0.85, authTheme.glass_opacity / 100));
  const previewMenuGlass = computeMenuGlassStyles(menuTheme);
  const menuPreviewBackdrop = authTheme.image_url || galleryPickerImages[0]?.url || '';

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-8">
      <div className="flex flex-col justify-between items-start">
        <h1 className="text-3xl font-bold text-gray-900">Website Settings</h1>
        <p className="text-gray-500 mt-1">
          Configure global website preferences, contact information, and Login/Register backdrop &amp; contrast.
        </p>
      </div>

      {/* Login & Register Background & Glassmorphism Contrast Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <div>
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <ImageIcon size={20} className="text-black" />
                Login &amp; Register Background &amp; Contrast
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Upload the backdrop photo and fine-tune glassmorphism brightness, blur, and contrast.
              </p>
            </div>
            {authBgSaved && (
              <span className="text-xs font-semibold text-green-600 flex items-center gap-1.5 shrink-0">
                <CheckCircle2 size={15} /> Saved &amp; Live
              </span>
            )}
          </div>

          {authBgError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{authBgError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Live Interactive Preview */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                Live Split-Glass Preview
              </span>
              <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border border-gray-200 bg-black">
                {authTheme.image_url ? (
                  <img
                    src={authTheme.image_url}
                    alt="Login and Register background preview"
                    style={{
                      filter: `contrast(${authTheme.image_contrast}%) brightness(${authTheme.image_brightness}%)`,
                    }}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full bg-[radial-gradient(ellipse_90%_80%_at_25%_35%,rgba(255,255,255,0.12)_0%,rgba(255,255,255,0.04)_45%,#000000_85%)]" />
                )}

                {/* Scrim Overlay */}
                <div
                  style={{
                    background: `linear-gradient(90deg, rgba(0,0,0,${Math.min(0.85, previewDim * 1.15).toFixed(2)}) 0%, rgba(0,0,0,${(previewDim * 0.65).toFixed(2)}) 52%, rgba(0,0,0,${(previewDim * 0.35).toFixed(2)}) 100%)`,
                  }}
                  className="absolute inset-0"
                />

                {/* Left Headline Sample */}
                <div className="absolute inset-y-0 left-0 w-1/2 p-4 flex flex-col justify-center">
                  <p className="text-xs sm:text-sm font-bold text-white leading-tight drop-shadow">
                    Welcome Back
                  </p>
                  <p className="text-[10px] text-white/80 mt-1 leading-snug line-clamp-2">
                    Live contrast &amp; legibility preview
                  </p>
                </div>

                {/* Right Glassmorphism Sample */}
                <div
                  style={{
                    backgroundColor: `rgba(0, 0, 0, ${previewGlass.toFixed(2)})`,
                    backdropFilter: `blur(${authTheme.glass_blur}px)`,
                    WebkitBackdropFilter: `blur(${authTheme.glass_blur}px)`,
                  }}
                  className="absolute inset-y-0 right-0 w-1/2 border-l border-white/20 flex flex-col justify-center p-4 gap-2"
                >
                  <span className="text-xs font-semibold text-white">Sign In</span>
                  <div className="border-b border-white/45 pb-1 text-[10px] text-white/70">
                    Email
                  </div>
                  <div className="border-b border-white/45 pb-1 text-[10px] text-white/70">
                    Password
                  </div>
                  <div className="mt-1 inline-flex w-fit px-2.5 py-0.5 rounded-full border border-white/75 text-[9px] text-white">
                    Sign In &gt;
                  </div>
                </div>
              </div>

              {authTheme.image_url && (
                <button
                  type="button"
                  onClick={() => persistAuthTheme({ ...authTheme, image_url: '' })}
                  disabled={isSavingAuthBg || isUploadingAuthBg}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700 cursor-pointer disabled:opacity-50 pt-1"
                >
                  <Trash2 size={14} /> Remove Background Image
                </button>
              )}
            </div>

            {/* Upload Dropzone + Direct URL */}
            <div className="space-y-4">
              <div
                {...authBgDropzone.getRootProps()}
                className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
                  authBgDropzone.isDragActive
                    ? 'border-black bg-neutral-100'
                    : 'border-gray-300 hover:border-black bg-gray-50/70'
                }`}
              >
                <input {...authBgDropzone.getInputProps()} />
                {isUploadingAuthBg ? (
                  <div className="flex flex-col items-center justify-center py-2 text-black">
                    <Loader2 className="w-7 h-7 animate-spin mb-2" />
                    <span className="text-xs font-semibold">Optimizing &amp; uploading image...</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-1 text-gray-600">
                    <Upload className="w-7 h-7 text-black mb-2" />
                    <p className="text-sm font-semibold text-gray-800">
                      Click or drag &amp; drop an image
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      Automatically optimized to WebP for fast loading on phones
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Or Paste Image URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={authTheme.image_url}
                    onChange={(e) => setAuthTheme({ ...authTheme, image_url: e.target.value })}
                    placeholder="https://..."
                    className="flex-1 min-w-0 p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none text-xs sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => persistAuthTheme(authTheme)}
                    disabled={isSavingAuthBg || isUploadingAuthBg}
                    className="px-4 py-2 text-xs font-semibold text-white bg-black hover:bg-neutral-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    {isSavingAuthBg ? 'Saving...' : 'Apply'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Admin Glassmorphism & Image Contrast Controls */}
          <div className="pt-4 border-t border-gray-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Sliders size={16} className="text-black" />
                Glassmorphism &amp; Image Contrast Controls
              </h3>

              <div className="flex flex-wrap items-center gap-1.5">
                {CONTRAST_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setAuthTheme((prev) => ({ ...prev, ...preset.values }))}
                    className="px-2.5 py-1 rounded-md border border-gray-200 hover:border-black bg-gray-50 hover:bg-neutral-100 text-[11px] font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setAuthTheme((prev) => ({
                      ...DEFAULT_AUTH_PAGE_THEME,
                      image_url: prev.image_url,
                    }))
                  }
                  className="px-2.5 py-1 rounded-md border border-gray-200 hover:border-gray-300 text-[11px] font-semibold text-gray-500 hover:text-gray-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={12} /> Reset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-gray-50/80 border border-gray-200/80 rounded-xl p-4">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                  <span>Glass Darkness</span>
                  <span className="tabular-nums text-black">{authTheme.glass_opacity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={85}
                  value={authTheme.glass_opacity}
                  onChange={(e) =>
                    setAuthTheme((prev) => ({ ...prev, glass_opacity: Number(e.target.value) }))
                  }
                  className="w-full accent-black cursor-pointer"
                />
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Lower = lighter transparent glass
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                  <span>Glass Blur</span>
                  <span className="tabular-nums text-black">{authTheme.glass_blur}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={36}
                  value={authTheme.glass_blur}
                  onChange={(e) =>
                    setAuthTheme((prev) => ({ ...prev, glass_blur: Number(e.target.value) }))
                  }
                  className="w-full accent-black cursor-pointer"
                />
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Controls frost softness behind inputs
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                  <span>Backdrop Dim Scrim</span>
                  <span className="tabular-nums text-black">{authTheme.backdrop_dim}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={authTheme.backdrop_dim}
                  onChange={(e) =>
                    setAuthTheme((prev) => ({ ...prev, backdrop_dim: Number(e.target.value) }))
                  }
                  className="w-full accent-black cursor-pointer"
                />
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Darkens bright photos for text contrast
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                  <span>Photo Contrast</span>
                  <span className="tabular-nums text-black">{authTheme.image_contrast}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={160}
                  value={authTheme.image_contrast}
                  onChange={(e) =>
                    setAuthTheme((prev) => ({ ...prev, image_contrast: Number(e.target.value) }))
                  }
                  className="w-full accent-black cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                  <span>Photo Brightness</span>
                  <span className="tabular-nums text-black">{authTheme.image_brightness}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={140}
                  value={authTheme.image_brightness}
                  onChange={(e) =>
                    setAuthTheme((prev) => ({ ...prev, image_brightness: Number(e.target.value) }))
                  }
                  className="w-full accent-black cursor-pointer"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => persistAuthTheme(authTheme)}
                  disabled={isSavingAuthBg || isUploadingAuthBg}
                  className="w-full py-2.5 px-4 rounded-lg bg-black hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                >
                  <Save size={15} />
                  <span>{isSavingAuthBg ? 'Saving Contrast...' : 'Save Contrast & Backdrop'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Pick from Existing Hero / Gallery Photos */}
          {galleryPickerImages.length > 0 && (
            <div className="pt-2 border-t border-gray-100">
              <span className="block text-xs font-bold text-gray-700 mb-2">
                Quick Pick from Your Uploaded Hero &amp; Gallery Photos
              </span>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {galleryPickerImages.map((item) => {
                  const isSelected = authTheme.image_url === item.url;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => persistAuthTheme({ ...authTheme, image_url: item.url })}
                      disabled={isSavingAuthBg || isUploadingAuthBg}
                      title={item.label}
                      className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-black ring-2 ring-black/25'
                          : 'border-gray-200 hover:border-gray-400'
                      }`}
                    >
                      <img
                        src={item.url}
                        alt={item.label}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick Link to Explore Our Experiences Glassmorphism & Contrast */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-neutral-100 text-black flex items-center justify-center shrink-0">
            <Sliders size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              Explore Our Experiences — Glassmorphism &amp; Contrast
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Adjust frosted glass opacity, blur, contrast levels, and background media for the Experiences grid.
            </p>
          </div>
        </div>
        <Link
          to="/admin/homepage?tab=experiences"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold transition-colors shrink-0"
        >
          <span>Level Experiences Contrast</span>
          <ArrowRight size={14} />
        </Link>
      </div>

      {/* Slide-Out Navigation Menu — Glassmorphism Controls */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
            <div>
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <PanelRight size={20} className="text-black" />
                Slide-Out Menu — Glassmorphism
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Customize frosted glass translucency, backdrop blur, edge contrast, and sunset orange glow for the mobile &amp; tablet menu drawer.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {menuThemeSaved && (
                <span className="text-xs font-semibold text-green-600 flex items-center gap-1.5">
                  <CheckCircle2 size={15} /> Saved &amp; Live
                </span>
              )}

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-700">
                  {menuTheme.enabled ? 'Glass On' : 'Solid Dark'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={menuTheme.enabled}
                  aria-label="Toggle slide-out menu glassmorphism"
                  onClick={() =>
                    setMenuTheme((prev) => ({ ...prev, enabled: !prev.enabled }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-black ${
                    menuTheme.enabled ? 'bg-emerald-600' : 'bg-gray-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                      menuTheme.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {menuThemeError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{menuThemeError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Live Interactive Drawer Preview */}
            <div className="lg:col-span-5 space-y-2">
              <span className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                Live Right-Drawer Preview
              </span>
              <div className="relative h-[320px] w-full rounded-xl overflow-hidden border border-gray-200 bg-[#08121B]">
                {menuPreviewBackdrop ? (
                  <img
                    src={menuPreviewBackdrop}
                    alt="Slide-out menu backdrop preview"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#08121B] via-[#172f46] to-[#FF6A00]/60" />
                )}

                {/* Warm scenic accent orbs behind glass to make blur clearly visible */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-8 left-1/3 w-28 h-28 rounded-full bg-[#FF7A00]/55 blur-xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-10 left-1/4 w-24 h-24 rounded-full bg-amber-300/35 blur-lg"
                />

                {/* Overlay Dimmer */}
                <div style={previewMenuGlass.backdropStyle} className="absolute inset-0" />

                {/* Left underlying page hint */}
                <div className="absolute inset-y-0 left-0 w-[34%] p-3.5 flex flex-col justify-between text-white/80">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-[#FF9E64]">
                    Certified
                  </span>
                  <div className="space-y-1">
                    <p className="text-xs font-bold leading-tight text-white">
                      Explore Kenya
                    </p>
                    <p className="text-[10px] text-white/70 leading-snug">
                      Live site behind drawer
                    </p>
                  </div>
                </div>

                {/* Right Frosted Drawer Preview */}
                <div
                  style={previewMenuGlass.panelStyle}
                  className="absolute inset-y-0 right-0 w-[66%] flex flex-col text-[#F4E8D2] overflow-hidden"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-10 -left-8 w-24 h-24 rounded-full border-[8px] border-[#FF7A00]/[0.07]"
                  />

                  <div className="relative z-10 px-4 pt-4 pb-2.5 flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#E67A3A] to-[#FF6A00] p-[1.5px] shrink-0">
                      <div className="w-full h-full rounded-full bg-[#0C1A26] flex items-center justify-center text-[11px] font-bold text-white">
                        CA
                      </div>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        Certified Adventures
                      </p>
                      <p className="text-[10px] text-[#F4E8D2]/55 truncate">
                        Member access
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 flex-1 px-4 overflow-hidden">
                    <ul
                      style={{ '--menu-divider': previewMenuGlass.dividerColor } as React.CSSProperties}
                      className="divide-y [&>*]:border-[color:var(--menu-divider)]"
                    >
                      {[
                        { label: 'Home', Icon: Home, active: true },
                        { label: 'Experiences', Icon: Compass, active: false },
                        { label: 'Events', Icon: Calendar, active: false },
                        { label: 'Contact', Icon: Mail, active: false },
                      ].map((item) => (
                        <li key={item.label} className="py-2 flex items-center gap-2.5">
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                              item.active
                                ? 'bg-[#FF6A00]/20 text-[#FF7A00]'
                                : 'bg-[#FF7A00]/10 text-[#FF9E64]/85'
                            }`}
                          >
                            <item.Icon className="w-3 h-3" />
                          </span>
                          <span
                            className={`text-[11px] font-medium ${
                              item.active ? 'text-[#FF9E64]' : 'text-[#F4E8D2]/90'
                            }`}
                          >
                            {item.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div
                    style={{ borderColor: previewMenuGlass.dividerColor }}
                    className="relative z-10 px-4 pb-3.5 pt-2.5 border-t"
                  >
                    <div className="w-full py-1.5 rounded-full bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-center text-[11px] font-semibold text-white shadow-md shadow-[#FF6A00]/25">
                      Close
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Presets + Range Sliders */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <Sliders size={16} className="text-black" />
                  Presets &amp; Frost Controls
                </h3>

                <div className="flex flex-wrap items-center gap-1.5">
                  {MENU_GLASS_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setMenuTheme({ ...preset.values })}
                      className="px-2.5 py-1 rounded-md border border-gray-200 hover:border-black bg-gray-50 hover:bg-neutral-100 text-[11px] font-semibold text-gray-700 transition-colors cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setMenuTheme({ ...DEFAULT_MENU_THEME })}
                    className="px-2.5 py-1 rounded-md border border-gray-200 hover:border-gray-300 text-[11px] font-semibold text-gray-500 hover:text-gray-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={12} /> Reset
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50/80 border border-gray-200/80 rounded-xl p-4">
                <div className={menuTheme.enabled ? '' : 'opacity-55'}>
                  <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                    <span>Glass Opacity</span>
                    <span className="tabular-nums text-black">{menuTheme.glass_opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={94}
                    disabled={!menuTheme.enabled}
                    value={menuTheme.glass_opacity}
                    onChange={(e) =>
                      setMenuTheme((prev) => ({ ...prev, glass_opacity: Number(e.target.value) }))
                    }
                    className="w-full accent-black cursor-pointer disabled:cursor-not-allowed"
                  />
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Lower = clearer see-through glass
                  </p>
                </div>

                <div className={menuTheme.enabled ? '' : 'opacity-55'}>
                  <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                    <span>Glass Blur</span>
                    <span className="tabular-nums text-black">{menuTheme.glass_blur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    disabled={!menuTheme.enabled}
                    value={menuTheme.glass_blur}
                    onChange={(e) =>
                      setMenuTheme((prev) => ({ ...prev, glass_blur: Number(e.target.value) }))
                    }
                    className="w-full accent-black cursor-pointer disabled:cursor-not-allowed"
                  />
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Softens background detail behind links
                  </p>
                </div>

                <div className={menuTheme.enabled ? '' : 'opacity-55'}>
                  <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                    <span>Border &amp; Divider Contrast</span>
                    <span className="tabular-nums text-black">{menuTheme.border_contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    disabled={!menuTheme.enabled}
                    value={menuTheme.border_contrast}
                    onChange={(e) =>
                      setMenuTheme((prev) => ({ ...prev, border_contrast: Number(e.target.value) }))
                    }
                    className="w-full accent-black cursor-pointer disabled:cursor-not-allowed"
                  />
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Crispness of frosted rim &amp; row lines
                  </p>
                </div>

                <div className={menuTheme.enabled ? '' : 'opacity-55'}>
                  <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                    <span>Orange Ambient Glow</span>
                    <span className="tabular-nums text-black">{menuTheme.orange_glow}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    disabled={!menuTheme.enabled}
                    value={menuTheme.orange_glow}
                    onChange={(e) =>
                      setMenuTheme((prev) => ({ ...prev, orange_glow: Number(e.target.value) }))
                    }
                    className="w-full accent-black cursor-pointer disabled:cursor-not-allowed"
                  />
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Warm sunset orange tint in glass
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1">
                    <span>Backdrop Dim</span>
                    <span className="tabular-nums text-black">{menuTheme.backdrop_dim}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    value={menuTheme.backdrop_dim}
                    onChange={(e) =>
                      setMenuTheme((prev) => ({ ...prev, backdrop_dim: Number(e.target.value) }))
                    }
                    className="w-full accent-black cursor-pointer"
                  />
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Darkens page behind open menu
                  </p>
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => persistMenuTheme(menuTheme)}
                    disabled={isSavingMenuTheme}
                    className="w-full py-2.5 px-4 rounded-lg bg-black hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                  >
                    <Save size={15} />
                    <span>{isSavingMenuTheme ? 'Saving Menu Glass...' : 'Save Menu Glassmorphism'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Existing Website Settings Form */}
      {settings && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="p-6 md:p-8 space-y-8">
            {saveError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{saveError}</span>
              </div>
            )}

            {/* General Info */}
            <div>
              <h3 className="text-lg font-bold text-gray-900 mb-4 pb-2 border-b border-gray-100 flex items-center gap-2">
                <Settings size={20} className="text-black" /> General Information
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">Site Name</label>
                  <input
                    type="text"
                    value={settings.site_name}
                    onChange={(e) => setSettings({ ...settings, site_name: e.target.value })}
                    className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">Contact Email</label>
                  <input
                    type="email"
                    value={settings.contact_email || ''}
                    onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })}
                    className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">Contact Phone</label>
                  <input
                    type="text"
                    value={settings.contact_phone || ''}
                    onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })}
                    className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">Office Address</label>
                  <input
                    type="text"
                    value={settings.address || ''}
                    onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                    className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Social Links & Homepage Visibility */}
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 mb-3 border-b border-gray-100">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">
                    Social Media Links &amp; Homepage Visibility
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Choose which social icons are visible on the homepage header &amp; footer, and set where each icon links.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        visible_socials: {
                          tiktok: true,
                          instagram: true,
                          twitter: true,
                          youtube: true,
                          whatsapp: true,
                        },
                      })
                    }
                    className="px-2.5 py-1 rounded-md border border-gray-200 hover:border-black bg-gray-50 hover:bg-neutral-100 text-[11px] font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    Show All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        visible_socials: {
                          tiktok: false,
                          instagram: false,
                          twitter: false,
                          youtube: false,
                          whatsapp: false,
                        },
                      })
                    }
                    className="px-2.5 py-1 rounded-md border border-gray-200 hover:border-black bg-gray-50 hover:bg-neutral-100 text-[11px] font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    Hide All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SOCIAL_PLATFORMS_META.map((platform) => {
                  const isVisible = settings.visible_socials?.[platform.key] !== false;
                  const togglePlatform = () => {
                    const nextVis: SocialVisibilityConfig = {
                      ...DEFAULT_SOCIAL_VISIBILITY,
                      ...settings.visible_socials,
                      [platform.key]: !isVisible,
                    };
                    setSettings({ ...settings, visible_socials: nextVis });
                  };

                  return (
                    <div
                      key={platform.key}
                      className={`p-4 rounded-xl border transition-colors ${
                        platform.key === 'whatsapp' ? 'md:col-span-2' : ''
                      } ${
                        isVisible
                          ? 'bg-white border-gray-200'
                          : 'bg-gray-50/80 border-gray-200/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 mb-2.5">
                        <label
                          htmlFor={`social-input-${platform.key}`}
                          className={`text-sm font-bold ${
                            isVisible ? 'text-gray-800' : 'text-gray-500'
                          }`}
                        >
                          {platform.label}
                        </label>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              isVisible ? 'text-emerald-700' : 'text-gray-500'
                            }`}
                          >
                            {isVisible ? (
                              <>
                                <Eye size={13} />
                                <span>Visible</span>
                              </>
                            ) : (
                              <>
                                <EyeOff size={13} />
                                <span>Hidden</span>
                              </>
                            )}
                          </span>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={isVisible}
                            aria-label={`Toggle ${platform.label} visibility on homepage`}
                            onClick={togglePlatform}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-black ${
                              isVisible ? 'bg-emerald-600' : 'bg-gray-300'
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                                isVisible ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      <input
                        id={`social-input-${platform.key}`}
                        type={platform.inputType}
                        placeholder={platform.placeholder}
                        value={settings[platform.urlField] || ''}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            [platform.urlField]: e.target.value,
                          })
                        }
                        className={`w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none text-sm bg-white ${
                          isVisible ? '' : 'opacity-70'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-4 pt-4 border-t border-gray-100">
              {saveSuccess && (
                <span className="text-sm font-medium text-green-600 flex items-center gap-1.5">
                  <CheckCircle2 size={16} /> Saved Successfully
                </span>
              )}
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="px-6 py-2.5 text-sm font-medium text-white bg-black hover:bg-neutral-800 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <Save size={16} /> {isSaving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
