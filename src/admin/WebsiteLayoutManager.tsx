import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUp,
  ArrowDown,
  GripVertical,
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  Layers,
  Lock,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  useHomepageLayout,
  HomepageSectionConfig,
  HomepageSectionId,
  HOMEPAGE_SECTIONS_META,
  DEFAULT_HOMEPAGE_LAYOUT,
  invalidateServerCache,
} from '../hooks/useSupabaseData';

interface WebsiteLayoutManagerProps {
  embedded?: boolean;
}

export function WebsiteLayoutManager({ embedded = false }: WebsiteLayoutManagerProps) {
  const queryClient = useQueryClient();
  const { data: savedLayout, isLoading } = useHomepageLayout();

  const [sections, setSections] = useState<HomepageSectionConfig[]>(() =>
    DEFAULT_HOMEPAGE_LAYOUT.map((s) => ({ ...s }))
  );
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (savedLayout && savedLayout.length > 0) {
      setSections(savedLayout.map((s) => ({ ...s })));
    }
  }, [savedLayout]);

  const metaById = useMemo(() => {
    const map = new Map<HomepageSectionId, (typeof HOMEPAGE_SECTIONS_META)[number]>();
    for (const item of HOMEPAGE_SECTIONS_META) {
      map.set(item.id, item);
    }
    return map;
  }, []);

  const baseline = savedLayout ?? DEFAULT_HOMEPAGE_LAYOUT;
  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(sections) !== JSON.stringify(baseline),
    [sections, baseline]
  );

  const visibleCount = useMemo(
    () => sections.filter((s) => s.visible).length,
    [sections]
  );

  const moveSection = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= sections.length || fromIdx === toIdx) return;
    setSections((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setSaveSuccess(false);
  };

  const toggleVisibility = (idx: number) => {
    setSections((prev) =>
      prev.map((sec, i) => {
        if (i !== idx) return sec;
        // Prevent hiding every single section on the homepage
        const currentlyVisible = prev.filter((s) => s.visible).length;
        if (sec.visible && currentlyVisible <= 1) {
          setErrorMsg('At least one section must remain visible on the website.');
          return sec;
        }
        setErrorMsg(null);
        return { ...sec, visible: !sec.visible };
      })
    );
    setSaveSuccess(false);
  };

  const handleResetDefault = () => {
    setSections(DEFAULT_HOMEPAGE_LAYOUT.map((s) => ({ ...s })));
    setErrorMsg(null);
    setSaveSuccess(false);
  };

  const handleDiscard = () => {
    setSections(baseline.map((s) => ({ ...s })));
    setErrorMsg(null);
    setSaveSuccess(false);
  };

  const handleSaveLayout = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    setErrorMsg(null);
    try {
      const payload = {
        name: 'HOMEPAGE LAYOUT',
        slug: 'homepage-layout',
        description: JSON.stringify(sections),
      };

      const { data: existing, error: fetchErr } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', 'homepage-layout')
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      if (existing) {
        const { error } = await supabase
          .from('categories')
          .update(payload)
          .eq('slug', 'homepage-layout');
        if (error) throw error;
      } else {
        const { error } = await supabase.from('categories').insert(payload);
        if (error) throw error;
      }

      queryClient.setQueryData(['homepage-layout'], sections.map((s) => ({ ...s })));
      await queryClient.invalidateQueries({ queryKey: ['homepage-layout'] });
      void invalidateServerCache(['cms']);

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err: any) {
      console.error('Failed to save homepage layout:', err);
      setErrorMsg(
        err?.message || 'Failed to save layout order. Verify you are signed in as Admin and retry.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDragStart = (idx: number) => {
    setDraggedIdx(idx);
    setDragOverIdx(idx);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, idx: number) => {
    e.preventDefault();
    if (dragOverIdx !== idx) {
      setDragOverIdx(idx);
    }
  };

  const handleDrop = (idx: number) => {
    if (draggedIdx !== null && draggedIdx !== idx) {
      moveSection(draggedIdx, idx);
    }
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  const handleDragEnd = () => {
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  return (
    <div className={embedded ? 'w-full' : 'p-4 sm:p-6 md:p-8 max-w-7xl mx-auto w-full'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center text-black shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-2xl font-bold text-gray-900 tracking-tight">
                Arrange Website Sections
              </h2>
              <p className="text-xs sm:text-sm text-gray-500">
                Drag and drop or use arrows to reorder homepage sections and toggle visibility.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs sm:text-sm font-semibold transition-colors"
          >
            <ExternalLink className="w-4 h-4 text-black" />
            <span>Preview Site</span>
          </Link>

          <button
            type="button"
            onClick={handleResetDefault}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Default</span>
          </button>

          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleDiscard}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-300 bg-neutral-100 hover:bg-neutral-200 text-neutral-900 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <span>Discard</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveLayout}
            disabled={isSaving || isLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs sm:text-sm font-bold shadow-sm shadow-black/15 transition-all cursor-pointer disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{hasUnsavedChanges ? 'Save Order' : 'Save Layout'}</span>
          </button>
        </div>
      </div>

      {/* Status Alerts */}
      {saveSuccess && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Website arrangement saved! Your live homepage now reflects this order.</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Two-Column Builder + Visual Blueprint */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Reorder List */}
        <div className="xl:col-span-8 bg-white rounded-2xl border border-gray-200/90 shadow-sm overflow-hidden">
          {/* Fixed Top Header Indicator */}
          <div className="px-4 py-2.5 bg-slate-50 border-b border-gray-200/80 flex items-center justify-between text-xs text-slate-500">
            <div className="flex items-center gap-2 font-medium">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Top Navigation Bar (Pinned at top)</span>
            </div>
            <span className="font-semibold text-slate-600">
              {visibleCount} of {sections.length} sections visible
            </span>
          </div>

          {isLoading ? (
            <div className="p-10 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-black" />
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {sections.map((section, idx) => {
                const meta = metaById.get(section.id);
                if (!meta) return null;

                const isDragged = draggedIdx === idx;
                const isDropTarget = dragOverIdx === idx && draggedIdx !== null && draggedIdx !== idx;

                return (
                  <div
                    key={section.id}
                    draggable
                    onDragStart={() => handleDragStart(idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDrop={() => handleDrop(idx)}
                    onDragEnd={handleDragEnd}
                    className={`flex items-center gap-2.5 sm:gap-4 px-3 sm:px-5 py-3.5 transition-all select-none ${
                      isDragged
                        ? 'opacity-45 bg-neutral-100'
                        : isDropTarget
                        ? 'bg-neutral-100 ring-2 ring-inset ring-black/60'
                        : section.visible
                        ? 'bg-white hover:bg-slate-50/70'
                        : 'bg-slate-50/80 opacity-75'
                    }`}
                  >
                    {/* Drag Handle + Position Index */}
                    <div
                      className="flex items-center gap-2 shrink-0 cursor-grab active:cursor-grabbing text-gray-400 hover:text-black"
                      title="Drag to reorder"
                    >
                      <GripVertical className="w-4 h-4 sm:w-5 sm:h-5" />
                      <span className="w-6 h-6 rounded-lg bg-black text-white text-[11px] font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </div>

                    {/* Section Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm sm:text-base font-bold truncate ${
                            section.visible ? 'text-gray-900' : 'text-gray-500 line-through'
                          }`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 hidden sm:inline-block">
                          {meta.anchor}
                        </span>
                        {!section.visible && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">
                            Hidden
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 truncate mt-0.5">{meta.description}</p>
                    </div>

                    {/* Controls: Move Up / Move Down / Toggle Visibility */}
                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveSection(idx, idx - 1)}
                        disabled={idx === 0}
                        title="Move Up"
                        aria-label={`Move ${meta.label} up`}
                        className="w-8 h-8 rounded-lg border border-gray-200 bg-white hover:bg-neutral-100 hover:border-black/50 text-gray-600 hover:text-black flex items-center justify-center transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => moveSection(idx, idx + 1)}
                        disabled={idx === sections.length - 1}
                        title="Move Down"
                        aria-label={`Move ${meta.label} down`}
                        className="w-8 h-8 rounded-lg border border-gray-200 bg-white hover:bg-neutral-100 hover:border-black/50 text-gray-600 hover:text-black flex items-center justify-center transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleVisibility(idx)}
                        title={section.visible ? 'Hide section on website' : 'Show section on website'}
                        aria-label={section.visible ? `Hide ${meta.label}` : `Show ${meta.label}`}
                        className={`ml-1 inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          section.visible
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-gray-200 bg-gray-100 text-gray-500 hover:bg-gray-200'
                        }`}
                      >
                        {section.visible ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Visible</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Hidden</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Fixed Footer Indicator */}
          <div className="px-4 py-2.5 bg-slate-50 border-t border-gray-200/80 flex items-center gap-2 text-xs text-slate-500 font-medium">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            <span>Brand Footer (Pinned at bottom)</span>
          </div>
        </div>

        {/* Right: Live Page Flow Preview Card */}
        <div className="xl:col-span-4 bg-black text-neutral-200 rounded-2xl p-5 border border-white/15 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-white" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                Live Page Flow
              </h3>
            </div>
            {hasUnsavedChanges && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-white border border-white/30">
                Unsaved
              </span>
            )}
          </div>

          <p className="text-xs text-neutral-400 mb-4">
            Visitors scrolling down your homepage will see sections in this exact top-to-bottom sequence:
          </p>

          <div className="space-y-2">
            <div className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-neutral-400 flex items-center justify-between">
              <span>Header / Navbar</span>
              <span className="text-[10px] uppercase tracking-wider">Top</span>
            </div>

            {sections
              .filter((s) => s.visible)
              .map((section, visibleIdx) => {
                const meta = metaById.get(section.id);
                if (!meta) return null;
                return (
                  <div
                    key={section.id}
                    className="px-3 py-2 rounded-lg bg-white/[0.07] border border-white/15 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-white text-black text-[10px] font-bold flex items-center justify-center shrink-0">
                        {visibleIdx + 1}
                      </span>
                      <span className="text-xs font-semibold text-white truncate">
                        {meta.label}
                      </span>
                    </div>
                  </div>
                );
              })}

            <div className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-neutral-400 flex items-center justify-between">
              <span>Footer</span>
              <span className="text-[10px] uppercase tracking-wider">Bottom</span>
            </div>
          </div>

          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleSaveLayout}
              disabled={isSaving}
              className="mt-5 w-full py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-white/10 cursor-pointer disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Publish New Arrangement</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
