import React, { useEffect, useState } from 'react';
import {
  Image as ImageIcon,
  Upload,
  X,
  Sliders,
  Sun,
  Moon,
  RotateCcw,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Calendar,
  MapPin,
  Vote,
  ArrowRight,
  Compass,
  Camera,
  ShoppingBag,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { optimizeImageForUpload } from '../lib/imageOptimizer';
import {
  ExperiencesGlassConfig,
  DEFAULT_EXPERIENCES_GLASS,
  parseExperiencesGlassConfig,
  computeExperiencesGlassStyles,
  SectionAppearanceConfig,
  invalidateServerCache,
} from '../hooks/useSupabaseData';

const SECTION_GLASS_PRESETS: { label: string; values: ExperiencesGlassConfig }[] = [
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

interface SectionGlassAppearanceCardProps {
  slug:
    | 'homepage-polls-theme'
    | 'homepage-events-theme'
    | 'homepage-about-theme'
    | 'homepage-gallery-theme'
    | 'homepage-merch-theme';
  title: string;
  subtitle: string;
  previewKind: 'polls' | 'events' | 'about' | 'gallery' | 'merch';
  uploadPrefix: string;
  defaultOpen?: boolean;
  defaultBgImage?: string;
}

export const SectionGlassAppearanceCard: React.FC<SectionGlassAppearanceCardProps> = ({
  slug,
  title,
  subtitle,
  previewKind,
  uploadPrefix,
  defaultOpen = true,
  defaultBgImage,
}) => {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewDark, setPreviewDark] = useState(true);

  const [config, setConfig] = useState<SectionAppearanceConfig>({
    section_bg_type: defaultBgImage ? 'image' : 'none',
    section_bg_image: '',
    ...DEFAULT_EXPERIENCES_GLASS,
  });

  useEffect(() => {
    let active = true;
    async function load() {
      setIsLoading(true);
      try {
        const { data, error } = await supabase
          .from('categories')
          .select('description')
          .eq('slug', slug)
          .maybeSingle();
        if (error && error.code !== 'PGRST116') throw error;
        if (active && data?.description) {
          const parsed = JSON.parse(data.description);
          if (parsed && typeof parsed === 'object') {
            setConfig({
              ...DEFAULT_EXPERIENCES_GLASS,
              ...parsed,
            });
          }
        }
      } catch {
        // Use defaults if not saved yet
      } finally {
        if (active) setIsLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [slug]);

  const glassConfig = parseExperiencesGlassConfig(config);
  const glassPreviewStyles = computeExperiencesGlassStyles(glassConfig, previewDark);
  const activeBgImage = config.section_bg_image || defaultBgImage || '';
  const bgType: 'none' | 'image' =
    config.section_bg_type === 'none'
      ? 'none'
      : activeBgImage
      ? 'image'
      : 'none';
  const showBgImage = bgType === 'image' && Boolean(activeBgImage);

  const updateGlass = (patch: Partial<ExperiencesGlassConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const rawFile = e.target.files[0];
    setIsUploading(true);
    setErrorMsg(null);
    setSaveSuccess(false);
    try {
      const fileToUpload = await optimizeImageForUpload(rawFile);
      const fileExt = fileToUpload.name.split('.').pop() || 'webp';
      const fileName = `${uploadPrefix}_${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage
        .from('website-assets')
        .upload(fileName, fileToUpload, {
          contentType: fileToUpload.type || undefined,
        });
      if (uploadError) throw uploadError;
      const {
        data: { publicUrl },
      } = supabase.storage.from('website-assets').getPublicUrl(fileName);
      setConfig((prev) => ({
        ...prev,
        section_bg_type: 'image',
        section_bg_image: publicUrl,
      }));
    } catch (err: any) {
      console.error('Error uploading section background:', err);
      setErrorMsg(err?.message || 'Failed to upload background picture.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    setErrorMsg(null);
    try {
      const customImage = (config.section_bg_image || '').trim();
      const payloadData: SectionAppearanceConfig = {
        ...glassConfig,
        section_bg_image: customImage,
        section_bg_type:
          bgType === 'image' && (customImage || defaultBgImage) ? 'image' : 'none',
      };

      const dbPayload = {
        name: slug.replace(/-/g, ' ').toUpperCase(),
        slug,
        description: JSON.stringify(payloadData),
      };

      const { data: existing, error: fetchErr } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', slug)
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      if (existing) {
        const { error } = await supabase.from('categories').update(dbPayload).eq('slug', slug);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('categories').insert(dbPayload);
        if (error) throw error;
      }

      queryClient.setQueryData([slug], payloadData);
      queryClient.invalidateQueries({ queryKey: [slug] });
      void invalidateServerCache(['cms']);

      setSaveSuccess(true);
      window.setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      console.error('Error saving section appearance:', err);
      setErrorMsg(
        err?.message || 'Failed to save background and glassmorphism settings. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-3 text-left cursor-pointer group min-w-0"
        >
          <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#FF6A00] flex items-center justify-center shrink-0">
            <Sliders className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-bold text-gray-900 text-base group-hover:text-[#FF6A00] transition-colors">
                {title}
              </h4>
              <span className="text-[11px] font-semibold text-gray-500">
                {showBgImage
                  ? config.section_bg_image
                    ? '· Custom Background Image'
                    : '· Active Default Photo'
                  : '· Ambient Backdrop'}
              </span>
            </div>
            <p className="text-xs text-gray-500 truncate sm:whitespace-normal">{subtitle}</p>
          </div>
        </button>

        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isUploading || isLoading}
            className="bg-[#FF6A00] hover:bg-[#e65c00] disabled:opacity-50 text-white px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Appearance</span>
          </button>
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            aria-expanded={isOpen}
            aria-label={isOpen ? 'Collapse appearance settings' : 'Expand appearance settings'}
            className="p-2 rounded-xl border border-gray-200 text-gray-500 hover:text-gray-900 hover:bg-gray-50 transition-colors cursor-pointer"
          >
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {saveSuccess && (
        <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Background picture and glassmorphism settings saved to homepage.</span>
        </div>
      )}

      {errorMsg && (
        <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isOpen && (
        <div className="p-4 sm:p-6 space-y-6">
          {isLoading ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#FF6A00]" />
            </div>
          ) : (
            <>
              {/* Background Picture + Live Glass Preview Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Background Picture Manager */}
                <div className="lg:col-span-6 p-4 rounded-xl border border-gray-200 bg-gray-50/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[#FF6A00]" />
                      <span>Section Background Picture</span>
                    </label>

                    <div className="inline-flex bg-gray-200/75 p-0.5 rounded-lg gap-0.5">
                      <button
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, section_bg_type: 'none' }))}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                          bgType === 'none'
                            ? 'bg-white text-gray-900 shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        No Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, section_bg_type: 'image' }))}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                          bgType === 'image'
                            ? 'bg-white text-[#FF6A00] shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        Picture
                      </button>
                    </div>
                  </div>

                  <div className="aspect-video bg-gray-100 rounded-xl overflow-hidden relative group border border-gray-200">
                    {activeBgImage ? (
                      <img
                        src={activeBgImage}
                        alt={`${title} background`}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover transition-opacity ${
                          bgType === 'none' ? 'opacity-40 grayscale' : 'opacity-100'
                        }`}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 p-4 text-center">
                        <ImageIcon className="w-8 h-8 opacity-40 mb-1.5" />
                        <span className="text-xs font-medium">
                          Upload JPG, PNG, or WEBP background picture
                        </span>
                      </div>
                    )}

                    <label className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold cursor-pointer transition-opacity">
                      {isUploading ? (
                        <Loader2 className="w-5 h-5 animate-spin mr-2" />
                      ) : (
                        <Upload className="w-5 h-5 mr-2" />
                      )}
                      {isUploading
                        ? 'Uploading...'
                        : activeBgImage
                        ? 'Replace Picture'
                        : 'Upload Picture'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      placeholder="Paste background picture URL..."
                      value={config.section_bg_image || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setConfig((prev) => ({
                          ...prev,
                          section_bg_image: val,
                          section_bg_type: val.trim() || defaultBgImage ? 'image' : 'none',
                        }));
                      }}
                      className="flex-1 min-w-[180px] border border-gray-200 bg-white rounded-lg px-3 py-2 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-[#FF6A00]"
                    />
                    <label className="px-3 py-2 rounded-lg bg-gray-900 hover:bg-[#FF6A00] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                    {config.section_bg_image && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            section_bg_image: '',
                            section_bg_type: defaultBgImage ? 'image' : 'none',
                          }))
                        }
                        className="px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{defaultBgImage ? 'Use Default' : 'Remove'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Interactive Glass Preview */}
                <div className="lg:col-span-6 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-gray-600">
                      Live Glass Card Preview
                    </span>
                    <div className="inline-flex rounded-lg bg-gray-100 p-0.5 border border-gray-200">
                      <button
                        type="button"
                        onClick={() => setPreviewDark(false)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                          !previewDark
                            ? 'bg-white text-gray-900 shadow-xs'
                            : 'text-gray-500 hover:text-gray-800'
                        }`}
                      >
                        <Sun className="w-3 h-3 text-[#FF6A00]" /> Light
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewDark(true)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                          previewDark
                            ? 'bg-[#08121B] text-white shadow-xs'
                            : 'text-gray-500 hover:text-gray-800'
                        }`}
                      >
                        <Moon className="w-3 h-3 text-[#FF6A00]" /> Dark
                      </button>
                    </div>
                  </div>

                  <div
                    className={`relative rounded-2xl overflow-hidden border p-5 min-h-[250px] flex items-center justify-center transition-colors duration-300 ${
                      previewDark ? 'bg-[#08121B] border-gray-800' : 'bg-[#F5F2EC] border-gray-200'
                    }`}
                  >
                    {showBgImage && activeBgImage ? (
                      <>
                        <img
                          src={activeBgImage}
                          alt="Section preview backdrop"
                          referrerPolicy="no-referrer"
                          style={{ filter: glassPreviewStyles.mediaFilter }}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div
                          style={{ backgroundColor: glassPreviewStyles.sectionScrimColor }}
                          className="absolute inset-0 transition-colors duration-200"
                        />
                      </>
                    ) : (
                      <div className="absolute inset-0 pointer-events-none">
                        <div className="absolute -top-10 left-1/4 w-44 h-44 bg-[#E67A3A]/35 blur-[55px] rounded-full" />
                        <div className="absolute -bottom-10 right-6 w-44 h-44 bg-[#29492F]/35 blur-[55px] rounded-full" />
                      </div>
                    )}

                    {/* Preview Card */}
                    <div
                      style={glassPreviewStyles.cardStyle}
                      className="relative z-10 w-full max-w-[320px] rounded-2xl border p-4 transition-all duration-200"
                    >
                      {previewKind === 'polls' ? (
                        <div className="space-y-3">
                          <div
                            style={{ borderColor: glassPreviewStyles.dividerColor }}
                            className="flex items-center justify-between pb-2 border-b text-[10px] font-bold uppercase tracking-wider"
                          >
                            <span className="inline-flex items-center gap-1 text-[#FF6A00]">
                              <Vote className="w-3 h-3" /> Live Poll
                            </span>
                            <span className={previewDark ? 'text-white/70' : 'text-slate-600'}>
                              2d 14h left
                            </span>
                          </div>
                          <div>
                            <p
                              className={`text-sm font-bold leading-snug ${
                                previewDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              Best Kenyan Cultural Road Trip 2026
                            </p>
                            <p
                              style={{ color: glassPreviewStyles.descriptionColor }}
                              className="text-[11px] mt-0.5"
                            >
                              Tap your favourite nominee to cast a verified vote.
                            </p>
                          </div>
                          <div
                            className={`rounded-xl border p-2.5 flex items-center justify-between ${
                              previewDark
                                ? 'border-white/20 bg-white/[0.06] text-white'
                                : 'border-slate-900/12 bg-white/60 text-slate-900'
                            }`}
                          >
                            <span className="text-xs font-bold">Nganya Culture Night</span>
                            <span className="text-xs font-black tabular-nums text-[#FF6A00]">64%</span>
                          </div>
                        </div>
                      ) : previewKind === 'about' ? (
                        <div className="space-y-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#E67A3A] to-[#FF6A00] text-white flex items-center justify-center shrink-0 shadow-md">
                              <Compass className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-bold leading-tight ${
                                  previewDark ? 'text-white' : 'text-slate-900'
                                }`}
                              >
                                Proven Travel Experience
                              </p>
                              <p
                                style={{ color: glassPreviewStyles.descriptionColor }}
                                className="text-[11px] mt-0.5 line-clamp-2"
                              >
                                Curated Kenya safaris, road trips, and getaways led by seasoned explorers.
                              </p>
                            </div>
                          </div>
                          <div
                            style={{ borderColor: glassPreviewStyles.dividerColor }}
                            className="pt-2.5 border-t flex items-center justify-between gap-2"
                          >
                            <span
                              className={`text-[11px] font-semibold ${
                                previewDark ? 'text-white/75' : 'text-slate-700'
                              }`}
                            >
                              Why Choose Us?
                            </span>
                            <span className="rounded-lg bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                              Travel With Us <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      ) : previewKind === 'gallery' ? (
                        <div className="space-y-3">
                          <div
                            style={{ borderColor: glassPreviewStyles.dividerColor }}
                            className="flex items-center justify-between pb-2 border-b text-[10px] font-bold uppercase tracking-wider"
                          >
                            <span className="inline-flex items-center gap-1 text-[#FF6A00]">
                              <Camera className="w-3 h-3" /> Event Gallery
                            </span>
                            <span className={previewDark ? 'text-white/70' : 'text-slate-600'}>
                              Featured Frame
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div
                              className={`col-span-2 h-20 rounded-xl border flex flex-col justify-end p-2.5 ${
                                previewDark
                                  ? 'border-white/20 bg-white/[0.06] text-white'
                                  : 'border-slate-900/12 bg-white/60 text-slate-900'
                              }`}
                            >
                              <span className="text-[9px] font-bold uppercase text-[#FF6A00]">Events</span>
                              <span className="text-xs font-bold truncate">Sunset Road Trip</span>
                            </div>
                            <div
                              className={`h-20 rounded-xl border flex flex-col justify-end p-2 ${
                                previewDark
                                  ? 'border-white/20 bg-white/[0.06] text-white'
                                  : 'border-slate-900/12 bg-white/60 text-slate-900'
                              }`}
                            >
                              <span className="text-[9px] font-bold uppercase text-[#FF6A00]">Crowd</span>
                              <span className="text-[11px] font-bold truncate">Live Vibe</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between">
                            <span
                              style={{ color: glassPreviewStyles.descriptionColor }}
                              className="text-[11px]"
                            >
                              Real moments. Unfiltered vibes.
                            </span>
                            <span className="rounded-lg bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                              Explore <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      ) : previewKind === 'merch' ? (
                        <div className="space-y-3">
                          <div
                            style={{ borderColor: glassPreviewStyles.dividerColor }}
                            className="flex items-center justify-between pb-2 border-b text-[10px] font-bold uppercase tracking-wider"
                          >
                            <span className="inline-flex items-center gap-1 text-[#FF6A00]">
                              <ShoppingBag className="w-3 h-3" /> Rep The Vibe
                            </span>
                            <span className="tabular-nums text-[#FF6A00] font-black">KES 4,500</span>
                          </div>
                          <div>
                            <p
                              className={`text-sm font-bold leading-snug ${
                                previewDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              Certified Safari Hoodie
                            </p>
                            <div className="flex items-center gap-1.5 mt-2">
                              {['S', 'M', 'L', 'XL'].map((s, idx) => (
                                <span
                                  key={s}
                                  className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                                    idx === 1
                                      ? 'bg-[#E67A3A] text-white'
                                      : previewDark
                                      ? 'bg-white/10 text-white/80'
                                      : 'bg-slate-900/10 text-slate-700'
                                  }`}
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div
                            style={{ borderColor: glassPreviewStyles.dividerColor }}
                            className="pt-2.5 border-t flex items-center justify-between gap-2"
                          >
                            <span
                              style={{ color: glassPreviewStyles.descriptionColor }}
                              className="text-[10px] font-medium"
                            >
                              Official Gear
                            </span>
                            <span className="rounded-lg bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                              Add to Cart <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF6A00]">
                              Live Event
                            </span>
                            <span
                              className={`text-[10px] font-semibold inline-flex items-center gap-1 ${
                                previewDark ? 'text-white/75' : 'text-slate-600'
                              }`}
                            >
                              <Calendar className="w-3 h-3 text-[#FF6A00]" /> Dec 31
                            </span>
                          </div>
                          <div>
                            <p
                              className={`text-sm font-bold leading-snug ${
                                previewDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              Vuka Mwaka Coastal Festival
                            </p>
                            <div
                              style={{ color: glassPreviewStyles.descriptionColor }}
                              className="flex items-center gap-1 text-[11px] mt-1"
                            >
                              <MapPin className="w-3 h-3 text-[#FF6A00] shrink-0" />
                              <span>Diani Beach, Kwale</span>
                            </div>
                          </div>
                          <div
                            style={{ borderColor: glassPreviewStyles.dividerColor }}
                            className="pt-2.5 border-t flex items-center justify-between gap-2"
                          >
                            <span
                              className={`text-xs font-black tabular-nums ${
                                previewDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              12d : 08h : 40m
                            </span>
                            <span className="rounded-lg bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                              Book Ticket <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Glassmorphism & Contrast Controls */}
              <div className="space-y-3 pt-2 border-t border-gray-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-600">
                    Glassmorphism &amp; Contrast Level
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SECTION_GLASS_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => updateGlass(preset.values)}
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:border-[#FF6A00] bg-gray-50 hover:bg-orange-50 text-[11px] font-bold text-gray-700 transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => updateGlass(DEFAULT_EXPERIENCES_GLASS)}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:border-gray-300 text-[11px] font-semibold text-gray-500 hover:text-gray-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-gray-50/80 border border-gray-200/80 rounded-xl p-4">
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                      <span>Glass Contrast Level</span>
                      <span className="tabular-nums text-[#FF6A00]">
                        {glassConfig.glass_contrast}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={glassConfig.glass_contrast}
                      onChange={(e) => updateGlass({ glass_contrast: Number(e.target.value) })}
                      className="w-full accent-[#FF6A00] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                      <span>Glass Frost Opacity</span>
                      <span className="tabular-nums text-[#FF6A00]">
                        {glassConfig.glass_opacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={85}
                      value={glassConfig.glass_opacity}
                      onChange={(e) => updateGlass({ glass_opacity: Number(e.target.value) })}
                      className="w-full accent-[#FF6A00] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                      <span>Glass Blur</span>
                      <span className="tabular-nums text-[#FF6A00]">
                        {glassConfig.glass_blur}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={36}
                      value={glassConfig.glass_blur}
                      onChange={(e) => updateGlass({ glass_blur: Number(e.target.value) })}
                      className="w-full accent-[#FF6A00] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                      <span>Background Scrim Dim</span>
                      <span className="tabular-nums text-[#FF6A00]">
                        {glassConfig.section_dim}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={glassConfig.section_dim}
                      onChange={(e) => updateGlass({ section_dim: Number(e.target.value) })}
                      className="w-full accent-[#FF6A00] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                      <span>Backdrop Contrast</span>
                      <span className="tabular-nums text-[#FF6A00]">
                        {glassConfig.bg_contrast}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={160}
                      value={glassConfig.bg_contrast}
                      onChange={(e) => updateGlass({ bg_contrast: Number(e.target.value) })}
                      className="w-full accent-[#FF6A00] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1">
                      <span>Backdrop Brightness</span>
                      <span className="tabular-nums text-[#FF6A00]">
                        {glassConfig.bg_brightness}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={140}
                      value={glassConfig.bg_brightness}
                      onChange={(e) => updateGlass({ bg_brightness: Number(e.target.value) })}
                      className="w-full accent-[#FF6A00] cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
