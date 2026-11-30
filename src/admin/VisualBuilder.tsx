import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Monitor,
  Tablet,
  Smartphone,
  Undo2,
  Redo2,
  History,
  Eye,
  Save,
  Rocket,
  Plus,
  Layers,
  FileText,
  Palette,
  LayoutGrid,
  Type,
  Image as ImageIcon,
  MousePointerClick,
  CreditCard,
  Minus,
  Copy,
  Trash2,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Home,
  Sun,
  Moon,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Database,
  PanelLeft,
  Sliders,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  BuilderElement,
  BuilderElementType,
  BuilderSection,
  CmsPage,
  DEFAULT_GLOBAL_SETTINGS,
  DeviceMode,
  GlobalSiteSettings,
  PageContentDocument,
  SectionTemplateId,
  createDefaultElement,
  createSectionFromTemplate,
  createUid,
  normalizeSlug,
} from '../types/cmsBuilder';
import {
  useAdminCmsPages,
  useAdminGlobalSettings,
  useCmsBuilderMutations,
  usePageRevisions,
} from '../hooks/useCmsBuilder';
import { HOMEPAGE_SECTIONS_META } from '../hooks/useSupabaseData';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PageSectionsRenderer } from '../components/cms/PageSectionsRenderer';
import { DragPayload } from '../components/cms/ElementRenderer';
import { PropertiesInspector } from './builder/PropertiesInspector';
import { MediaPickerModal } from './MediaPickerModal';

type LeftTab = 'elements' | 'navigator' | 'pages' | 'global';

const WIDGET_ITEMS: {
  type: BuilderElementType;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { type: 'heading', label: 'Heading', desc: 'H1–H4 titles', icon: Type },
  { type: 'text', label: 'Text Block', desc: 'Paragraph copy', icon: FileText },
  { type: 'image', label: 'Image', desc: 'Upload, crop & fit', icon: ImageIcon },
  { type: 'button', label: 'Button', desc: 'CTA & links', icon: MousePointerClick },
  { type: 'card', label: 'Feature Card', desc: 'Icon/badge card', icon: CreditCard },
  { type: 'spacer', label: 'Spacer / Divider', desc: 'Gap or line', icon: Minus },
];

const SECTION_TEMPLATES: { id: SectionTemplateId; label: string; desc: string }[] = [
  { id: 'editorial-hero', label: 'Hero Banner', desc: 'Full-width hero w/ BG image & CTA' },
  { id: 'split-2col', label: 'Split Image + Text', desc: '2-column showcase layout' },
  { id: 'features-3col', label: '3-Column Cards', desc: 'Responsive 3-card feature row' },
  { id: 'cta-banner', label: 'CTA Callout Box', desc: 'Centered dark conversion strip' },
  { id: 'blank-1col', label: 'Blank Section', desc: 'Single empty container' },
];

export function VisualBuilder() {
  const { data: pagesResult, isLoading: pagesLoading } = useAdminCmsPages();
  const { data: globalResult } = useAdminGlobalSettings();
  const {
    saveDraftMutation,
    publishMutation,
    createPageMutation,
    duplicatePageMutation,
    updateMetaMutation,
    setHomepageMutation,
    deletePageMutation,
    saveGlobalMutation,
  } = useCmsBuilderMutations();

  const pages = pagesResult?.pages || [];
  const usingDedicatedTables = pagesResult?.usingDedicatedTables ?? false;

  const [activePageId, setActivePageId] = useState<string>('');
  const [doc, setDoc] = useState<PageContentDocument>({ sections: [] });
  const [undoStack, setUndoStack] = useState<PageContentDocument[]>([]);
  const [redoStack, setRedoStack] = useState<PageContentDocument[]>([]);

  const [globalDraft, setGlobalDraft] = useState<GlobalSiteSettings>(DEFAULT_GLOBAL_SETTINGS);

  const [leftTab, setLeftTab] = useState<LeftTab>('elements');
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('desktop');
  const [canvasDark, setCanvasDark] = useState<boolean>(false);
  const [showLeftPanel, setShowLeftPanel] = useState<boolean>(true);
  const [showRightPanel, setShowRightPanel] = useState<boolean>(true);

  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedColumnId, setSelectedColumnId] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [focusedSectionId, setFocusedSectionId] = useState<string | null>(null);
  const [activeSystemPart, setActiveSystemPart] = useState<string | null>(null);

  // Modals & Drawers
  const [showRevisionsModal, setShowRevisionsModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showNewPageModal, setShowNewPageModal] = useState(false);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');
  const [editingPageMeta, setEditingPageMeta] = useState<CmsPage | null>(null);

  const [mediaPickerTarget, setMediaPickerTarget] = useState<{
    mode:
      | 'element-image'
      | 'section-bg'
      | 'column-bg'
      | 'global-logo'
      | 'global-footer-logo'
      | 'page-seo'
      | 'why-photo-1'
      | 'why-photo-2'
      | 'why-photo-3';
    sectionId?: string;
    columnId?: string;
    elementId?: string;
  } | null>(null);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showNotice = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Initialize active page once loaded
  useEffect(() => {
    if (pages.length === 0) return;
    if (!activePageId || !pages.some((p) => p.id === activePageId)) {
      const home = pages.find((p) => p.is_homepage) || pages[0];
      setActivePageId(home.id);
      setDoc(JSON.parse(JSON.stringify(home.draft_content)));
      setUndoStack([]);
      setRedoStack([]);
      setSelectedSectionId(home.draft_content.sections[0]?.id || null);
      setSelectedColumnId(null);
      setSelectedElementId(null);
    }
  }, [pages, activePageId]);

  useEffect(() => {
    if (globalResult?.draft) {
      setGlobalDraft(globalResult.draft);
    }
  }, [globalResult]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) || null,
    [pages, activePageId]
  );

  const { data: revisions = [] } = usePageRevisions(activePage?.id);

  const hasUnsavedDraftChanges = useMemo(() => {
    if (!activePage) return false;
    return JSON.stringify(doc) !== JSON.stringify(activePage.draft_content);
  }, [activePage, doc]);

  const hasUnpublishedEdits = useMemo(() => {
    if (!activePage) return false;
    if (!activePage.published_content) return true;
    return JSON.stringify(doc) !== JSON.stringify(activePage.published_content);
  }, [activePage, doc]);

  const switchActivePage = (page: CmsPage) => {
    setActivePageId(page.id);
    setDoc(JSON.parse(JSON.stringify(page.draft_content)));
    setUndoStack([]);
    setRedoStack([]);
    setFocusedSectionId(null);
    setActiveSystemPart(null);
    setSelectedSectionId(page.draft_content.sections[0]?.id || null);
    setSelectedColumnId(null);
    setSelectedElementId(null);
  };

  // History-tracked document updater
  const updateDoc = useCallback(
    (updater: (prev: PageContentDocument) => PageContentDocument, pushHistory = true) => {
      setDoc((prev) => {
        const next = updater(prev);
        if (pushHistory) {
          setUndoStack((u) => [...u.slice(-29), prev]);
          setRedoStack([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [doc, ...r.slice(0, 29)]);
    setUndoStack((u) => u.slice(0, -1));
    setDoc(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[0];
    setUndoStack((u) => [...u.slice(-29), doc]);
    setRedoStack((r) => r.slice(1));
    setDoc(next);
  };

  // Selection resolution
  const selectedSection = useMemo(
    () => doc.sections.find((s) => s.id === selectedSectionId) || null,
    [doc.sections, selectedSectionId]
  );

  const selectedColumn = useMemo(() => {
    if (!selectedSection || !selectedColumnId) return null;
    return selectedSection.columns.find((c) => c.id === selectedColumnId) || null;
  }, [selectedSection, selectedColumnId]);

  const selectedElement = useMemo(() => {
    if (!selectedSection || !selectedElementId) return null;
    for (const col of selectedSection.columns) {
      const found = col.elements.find((e) => e.id === selectedElementId);
      if (found) return found;
    }
    return null;
  }, [selectedSection, selectedElementId]);

  // =========================================================================
  // Section & Element Manipulation Handlers
  // =========================================================================

  const addTemplateSection = (templateId: SectionTemplateId) => {
    const newSec = createSectionFromTemplate(templateId);
    updateDoc((prev) => ({
      sections: [...prev.sections, newSec],
    }));
    setSelectedSectionId(newSec.id);
    setSelectedColumnId(newSec.columns[0]?.id || null);
    setSelectedElementId(null);
  };

  const restoreSystemSection = (systemId: (typeof HOMEPAGE_SECTIONS_META)[number]['id']) => {
    const meta = HOMEPAGE_SECTIONS_META.find((m) => m.id === systemId);
    const newSec: BuilderSection = {
      id: `sys_${systemId}_${Date.now().toString(36)}`,
      kind: 'system',
      systemId,
      label: meta?.label || systemId,
      visible: true,
      columns: [{ id: createUid('slot'), elements: [] }],
      containerStyle: { maxWidth: 'full', paddingTop: 0, paddingBottom: 0 },
      slotPosition: 'above',
    };
    updateDoc((prev) => ({ sections: [...prev.sections, newSec] }));
    setSelectedSectionId(newSec.id);
    setSelectedElementId(null);
  };

  const handleAddElementToColumn = useCallback(
    (sectionId: string, columnId: string, type: BuilderElementType, insertIndex?: number) => {
      const el = createDefaultElement(type);
      updateDoc((prev) => ({
        sections: prev.sections.map((sec) => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            columns: sec.columns.map((col) => {
              if (col.id !== columnId) return col;
              const nextEls = [...col.elements];
              const idx =
                insertIndex !== undefined
                  ? Math.max(0, Math.min(nextEls.length, insertIndex))
                  : nextEls.length;
              nextEls.splice(idx, 0, el);
              return { ...col, elements: nextEls };
            }),
          };
        }),
      }));
      setSelectedSectionId(sectionId);
      setSelectedColumnId(columnId);
      setSelectedElementId(el.id);
    },
    [updateDoc]
  );

  const handleQuickAddWidget = (type: BuilderElementType) => {
    if (selectedSection) {
      const targetCol =
        selectedSection.columns.find((c) => c.id === selectedColumnId) ||
        selectedSection.columns[0];
      if (targetCol) {
        handleAddElementToColumn(selectedSection.id, targetCol.id, type);
        return;
      }
    }
    // If no section exists yet, create a blank section with the element
    const sec = createSectionFromTemplate('blank-1col');
    const el = createDefaultElement(type);
    sec.columns[0].elements = [el];
    updateDoc((prev) => ({ sections: [...prev.sections, sec] }));
    setSelectedSectionId(sec.id);
    setSelectedColumnId(sec.columns[0].id);
    setSelectedElementId(el.id);
  };

  const handleMoveElement = useCallback(
    (
      fromSectionId: string,
      fromColumnId: string,
      elementId: string,
      toSectionId: string,
      toColumnId: string,
      toIndex: number
    ) => {
      updateDoc((prev) => {
        let moved: BuilderElement | null = null;
        const stripped = prev.sections.map((sec) => {
          if (sec.id !== fromSectionId) return sec;
          return {
            ...sec,
            columns: sec.columns.map((col) => {
              if (col.id !== fromColumnId) return col;
              const found = col.elements.find((e) => e.id === elementId);
              if (found) moved = found;
              return {
                ...col,
                elements: col.elements.filter((e) => e.id !== elementId),
              };
            }),
          };
        });

        if (!moved) return prev;
        const insertedEl = moved;

        return {
          sections: stripped.map((sec) => {
            if (sec.id !== toSectionId) return sec;
            return {
              ...sec,
              columns: sec.columns.map((col) => {
                if (col.id !== toColumnId) return col;
                const next = [...col.elements];
                const idx = Math.max(0, Math.min(next.length, toIndex));
                next.splice(idx, 0, insertedEl);
                return { ...col, elements: next };
              }),
            };
          }),
        };
      });
      setSelectedSectionId(toSectionId);
      setSelectedColumnId(toColumnId);
      setSelectedElementId(elementId);
    },
    [updateDoc]
  );

  const handleInlineUpdateElement = useCallback(
    (sectionId: string, columnId: string, elementId: string, updates: Partial<BuilderElement>) => {
      updateDoc(
        (prev) => ({
          sections: prev.sections.map((sec) =>
            sec.id !== sectionId
              ? sec
              : {
                  ...sec,
                  columns: sec.columns.map((col) =>
                    col.id !== columnId
                      ? col
                      : {
                          ...col,
                          elements: col.elements.map((el) =>
                            el.id === elementId ? { ...el, ...updates } : el
                          ),
                        }
                  ),
                }
          ),
        }),
        false
      );
    },
    [updateDoc]
  );

  const handleDuplicateElement = useCallback(
    (sectionId: string, columnId: string, elementId: string) => {
      let clonedId = '';
      updateDoc((prev) => ({
        sections: prev.sections.map((sec) =>
          sec.id !== sectionId
            ? sec
            : {
                ...sec,
                columns: sec.columns.map((col) => {
                  if (col.id !== columnId) return col;
                  const idx = col.elements.findIndex((e) => e.id === elementId);
                  if (idx === -1) return col;
                  const clone: BuilderElement = {
                    ...JSON.parse(JSON.stringify(col.elements[idx])),
                    id: createUid('el'),
                  };
                  clonedId = clone.id;
                  const next = [...col.elements];
                  next.splice(idx + 1, 0, clone);
                  return { ...col, elements: next };
                }),
              }
        ),
      }));
      if (clonedId) setSelectedElementId(clonedId);
    },
    [updateDoc]
  );

  const handleDeleteElement = useCallback(
    (sectionId: string, columnId: string, elementId: string) => {
      updateDoc((prev) => ({
        sections: prev.sections.map((sec) =>
          sec.id !== sectionId
            ? sec
            : {
                ...sec,
                columns: sec.columns.map((col) =>
                  col.id !== columnId
                    ? col
                    : { ...col, elements: col.elements.filter((e) => e.id !== elementId) }
                ),
              }
        ),
      }));
      if (selectedElementId === elementId) setSelectedElementId(null);
    },
    [selectedElementId, updateDoc]
  );

  const handleToggleElementVisibility = useCallback(
    (sectionId: string, columnId: string, elementId: string) => {
      updateDoc((prev) => ({
        sections: prev.sections.map((sec) =>
          sec.id !== sectionId
            ? sec
            : {
                ...sec,
                columns: sec.columns.map((col) =>
                  col.id !== columnId
                    ? col
                    : {
                        ...col,
                        elements: col.elements.map((e) =>
                          e.id === elementId ? { ...e, visible: !e.visible } : e
                        ),
                      }
                ),
              }
        ),
      }));
    },
    [updateDoc]
  );

  const moveSectionByDelta = (sectionId: string, delta: -1 | 1) => {
    updateDoc((prev) => {
      const idx = prev.sections.findIndex((s) => s.id === sectionId);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= prev.sections.length) return prev;
      const next = [...prev.sections];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { sections: next };
    });
  };

  const duplicateSection = (sectionId: string) => {
    updateDoc((prev) => {
      const idx = prev.sections.findIndex((s) => s.id === sectionId);
      if (idx === -1) return prev;
      const source = prev.sections[idx];
      const clone: BuilderSection = {
        ...JSON.parse(JSON.stringify(source)),
        id: createUid('sec'),
        label: `${source.label} (Copy)`,
        columns: source.columns.map((c) => ({
          id: createUid('col'),
          style: c.style ? JSON.parse(JSON.stringify(c.style)) : undefined,
          elements: c.elements.map((el) => ({ ...el, id: createUid('el') })),
        })),
      };
      const next = [...prev.sections];
      next.splice(idx + 1, 0, clone);
      setSelectedSectionId(clone.id);
      setSelectedElementId(null);
      return { sections: next };
    });
  };

  const deleteSection = (sectionId: string) => {
    updateDoc((prev) => ({
      sections: prev.sections.filter((s) => s.id !== sectionId),
    }));
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(null);
      setSelectedElementId(null);
    }
  };

  const toggleSectionVisibility = (sectionId: string) => {
    updateDoc((prev) => ({
      sections: prev.sections.map((s) =>
        s.id === sectionId ? { ...s, visible: !s.visible } : s
      ),
    }));
  };

  // =========================================================================
  // Save Draft, Publish, Restore Revision
  // =========================================================================

  const handleSaveDraft = async () => {
    if (!activePage) return;
    try {
      await saveDraftMutation.mutateAsync({
        page: activePage,
        draftContent: doc,
        note: `Saved draft (${doc.sections.length} sections)`,
      });
      showNotice('success', 'Draft saved safely (visitors still see published version).');
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to save draft.');
    }
  };

  const handleConfirmPublish = async () => {
    if (!activePage) return;
    try {
      await publishMutation.mutateAsync({
        page: activePage,
        content: doc,
        note: `Published live (${doc.sections.length} sections)`,
      });
      setShowPublishModal(false);
      showNotice('success', `"${activePage.title}" is now published live!`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to publish page.');
    }
  };

  const handleRestoreRevision = async (content: PageContentDocument, version: number) => {
    if (!activePage) return;
    setDoc(JSON.parse(JSON.stringify(content)));
    setShowRevisionsModal(false);
    try {
      await saveDraftMutation.mutateAsync({
        page: activePage,
        draftContent: content,
        note: `Restored v${version}`,
      });
      showNotice('success', `Restored version v${version} to your draft canvas.`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Restored locally, save draft failed.');
    }
  };

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPageTitle.trim()) return;
    try {
      const created = await createPageMutation.mutateAsync({
        title: newPageTitle.trim(),
        slug: newPageSlug.trim() || normalizeSlug(newPageTitle),
        initialContent: {
          sections: [createSectionFromTemplate('editorial-hero'), createSectionFromTemplate('split-2col')],
        },
      });
      setShowNewPageModal(false);
      setNewPageTitle('');
      setNewPageSlug('');
      switchActivePage(created);
      showNotice('success', `Page "${created.title}" created as Draft.`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not create page.');
    }
  };

  const handleUpdateSectionData = useCallback(
    (sectionId: string, updates: Record<string, any>) => {
      updateDoc(
        (prev) => ({
          sections: prev.sections.map((s) =>
            s.id === sectionId
              ? { ...s, sectionData: { ...(s.sectionData || {}), ...updates } }
              : s
          ),
        }),
        false
      );
    },
    [updateDoc]
  );

  const handleUpdateColumnStyle = useCallback(
    (sectionId: string, columnId: string, styleUpdates: Record<string, any>) => {
      updateDoc((prev) => ({
        sections: prev.sections.map((s) =>
          s.id !== sectionId
            ? s
            : {
                ...s,
                columns: s.columns.map((c) =>
                  c.id !== columnId
                    ? c
                    : { ...c, style: { ...(c.style || {}), ...styleUpdates } }
                ),
              }
        ),
      }));
    },
    [updateDoc]
  );

  const handleToggleFocusSection = useCallback((sectionId: string) => {
    setSelectedSectionId(sectionId);
    setSelectedColumnId(null);
    setSelectedElementId(null);
    setShowRightPanel(true);
    setFocusedSectionId((curr) => (curr === sectionId ? null : sectionId));
  }, []);

  const editorHandlers: React.ComponentProps<typeof PageSectionsRenderer>['editor'] = {
    selectedSectionId,
    selectedColumnId,
    selectedElementId,
    focusedSectionId,
    activeSystemPart,
    deviceMode,
    onSelectSection: (secId) => {
      setSelectedSectionId(secId);
      setSelectedColumnId(null);
      setSelectedElementId(null);
      setActiveSystemPart(null);
      setShowRightPanel(true);
    },
    onSelectColumn: (secId, colId) => {
      setSelectedSectionId(secId);
      setSelectedColumnId(colId);
      setSelectedElementId(null);
      setActiveSystemPart(null);
      setShowRightPanel(true);
    },
    onSelectElement: (secId, colId, elId) => {
      setSelectedSectionId(secId);
      setSelectedColumnId(colId);
      setSelectedElementId(elId);
      setActiveSystemPart(null);
      setShowRightPanel(true);
    },
    onToggleFocusSection: handleToggleFocusSection,
    onSelectSystemPart: (secId, part) => {
      setSelectedSectionId(secId);
      setSelectedColumnId(null);
      setSelectedElementId(null);
      setActiveSystemPart(part);
      setShowRightPanel(true);
    },
    onUpdateSectionData: handleUpdateSectionData,
    onOpenSystemPhotoPicker: (secId, slot) => {
      setSelectedSectionId(secId);
      setActiveSystemPart(`photo-${slot}`);
      setMediaPickerTarget({
        mode: `why-photo-${slot}` as 'why-photo-1' | 'why-photo-2' | 'why-photo-3',
        sectionId: secId,
      });
    },
    onInlineUpdateElement: handleInlineUpdateElement,
    onDuplicateElement: handleDuplicateElement,
    onDeleteElement: handleDeleteElement,
    onToggleElementVisibility: handleToggleElementVisibility,
    onAddElementToColumn: handleAddElementToColumn,
    onMoveElement: handleMoveElement,
    onMoveSectionUp: (secId) => moveSectionByDelta(secId, -1),
    onMoveSectionDown: (secId) => moveSectionByDelta(secId, 1),
    onDuplicateSection: duplicateSection,
    onDeleteSection: deleteSection,
    onToggleSectionVisibility: toggleSectionVisibility,
    onOpenMediaPicker: (sectionId, columnId, elementId) =>
      setMediaPickerTarget({ mode: 'element-image', sectionId, columnId, elementId }),
    onOpenColumnMediaPicker: (sectionId, columnId) =>
      setMediaPickerTarget({ mode: 'column-bg', sectionId, columnId }),
  };

  const canvasWidthClass =
    deviceMode === 'mobile'
      ? 'max-w-[390px]'
      : deviceMode === 'tablet'
      ? 'max-w-[768px]'
      : 'max-w-full';

  const existingSystemIds = new Set(
    doc.sections.filter((s) => s.kind === 'system' && s.systemId).map((s) => s.systemId)
  );
  const missingSystemSections = HOMEPAGE_SECTIONS_META.filter((m) => !existingSystemIds.has(m.id));

  return (
    <div className="h-screen w-full flex flex-col bg-black text-white overflow-hidden select-none">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[120] px-4 py-3 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200'
              : 'bg-red-950/95 border-red-500/40 text-red-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* ===================================================================
          TOP ELEMENTOR EDITOR TOOLBAR
         =================================================================== */}
      <header className="h-14 shrink-0 bg-neutral-950 border-b border-white/15 px-3 sm:px-4 flex items-center justify-between gap-2 z-40">
        {/* Left: Back + Page Selector */}
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to="/admin"
            title="Back to Admin Dashboard"
            className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-neutral-300 hover:text-white shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={() => setShowLeftPanel((v) => !v)}
            title="Toggle Left Builder Panel"
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
              showLeftPanel
                ? 'bg-white text-black border-white'
                : 'bg-white/5 border-white/10 text-neutral-300'
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <select
              value={activePageId}
              onChange={(e) => {
                const target = pages.find((p) => p.id === e.target.value);
                if (target) switchActivePage(target);
              }}
              className="bg-black border border-white/20 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-white max-w-[160px] sm:max-w-[220px]"
            >
              {pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.is_homepage ? '🏠 ' : ''}
                  {p.title} (/{p.slug})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowNewPageModal(true)}
              title="Create New Page"
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white hover:text-black border border-white/15 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {activePage && (
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                hasUnsavedDraftChanges
                  ? 'bg-white/15 border-white/40 text-white'
                  : hasUnpublishedEdits
                  ? 'bg-neutral-800 border-white/25 text-neutral-200'
                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              {hasUnsavedDraftChanges
                ? 'Unsaved Edits'
                : hasUnpublishedEdits
                ? 'Draft Ahead of Live'
                : 'Synced Live'}
            </span>
          )}
        </div>

        {/* Center: Device Preview Switcher & Light/Dark */}
        <div className="hidden lg:flex items-center gap-1 bg-black p-1 rounded-xl border border-white/15">
          {(
            [
              { id: 'desktop', icon: Monitor, label: 'Desktop' },
              { id: 'tablet', icon: Tablet, label: 'Tablet' },
              { id: 'mobile', icon: Smartphone, label: 'Mobile' },
            ] as const
          ).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDeviceMode(d.id)}
              title={`${d.label} Preview`}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                deviceMode === d.id
                  ? 'bg-white text-black shadow'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <d.icon className="w-3.5 h-3.5" />
              <span>{d.label}</span>
            </button>
          ))}

          <div className="w-px h-5 bg-white/10 mx-1" />

          <button
            type="button"
            onClick={() => setCanvasDark((v) => !v)}
            title="Toggle Canvas Light/Dark Theme Preview"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-neutral-300 hover:text-white hover:bg-white/10 flex items-center gap-1 cursor-pointer"
          >
            {canvasDark ? <Sun className="w-3.5 h-3.5 text-white" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{canvasDark ? 'Dark' : 'Light'}</span>
          </button>
        </div>

        {/* Right: Undo/Redo, Revisions, Preview, Save Draft, Publish */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo"
            className="hidden sm:flex w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 items-center justify-center text-gray-300 disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
            className="hidden sm:flex w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 items-center justify-center text-gray-300 disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowRevisionsModal(true)}
            title="Revision History"
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-white" />
            <span className="hidden md:inline">History</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            title="Preview Draft"
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Preview</span>
          </button>

          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saveDraftMutation.isPending || !activePage}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saveDraftMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Save Draft</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPublishModal(true)}
            disabled={publishMutation.isPending || !activePage}
            className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-black text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-white/15 cursor-pointer disabled:opacity-50"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>Publish</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRightPanel((v) => !v)}
            title="Toggle Properties Inspector"
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
              showRightPanel
                ? 'bg-white text-black border-white'
                : 'bg-white/5 border-white/10 text-neutral-300'
            }`}
          >
            <Sliders className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* ===================================================================
          3-PANE VISUAL BUILDER WORKSPACE
         =================================================================== */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT SIDEBAR: Elements / Navigator / Pages / Global Theme */}
        {showLeftPanel && (
          <aside className="w-72 sm:w-80 shrink-0 bg-neutral-950 border-r border-white/15 flex flex-col min-h-0 z-20">
            {/* Sidebar Navigation Tabs */}
            <div className="grid grid-cols-4 border-b border-white/10 text-[11px] font-bold">
              {(
                [
                  { id: 'elements', label: 'Elements', icon: LayoutGrid },
                  { id: 'navigator', label: 'Layers', icon: Layers },
                  { id: 'pages', label: 'Pages', icon: FileText },
                  { id: 'global', label: 'Theme', icon: Palette },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLeftTab(t.id)}
                  className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition-colors cursor-pointer ${
                    leftTab === t.id
                      ? 'border-white text-white bg-white/[0.06]'
                      : 'border-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  <t.icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
              {/* TAB 1: WIDGETS & TEMPLATES */}
              {leftTab === 'elements' && (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Drag or Click Widgets
                      </h4>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {WIDGET_ITEMS.map((w) => {
                        const dragPayload: DragPayload = {
                          kind: 'new-element',
                          elementType: w.type,
                        };
                        return (
                          <div
                            key={w.type}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'application/x-cms-drag',
                                JSON.stringify(dragPayload)
                              );
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            onClick={() => handleQuickAddWidget(w.type)}
                            className="p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-white/50 cursor-grab active:cursor-grabbing transition-all group"
                          >
                            <w.icon className="w-5 h-5 text-white mb-1.5 group-hover:scale-110 transition-transform" />
                            <p className="text-xs font-bold text-white">{w.label}</p>
                            <p className="text-[10px] text-neutral-400 leading-tight mt-0.5">
                              {w.desc}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10">
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                      Add Section Templates
                    </h4>
                    <div className="space-y-2">
                      {SECTION_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => addTemplateSection(tpl.id)}
                          className="w-full text-left p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-white/50 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{tpl.label}</p>
                            <p className="text-[10px] text-neutral-400 truncate">{tpl.desc}</p>
                          </div>
                          <Plus className="w-4 h-4 text-white shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {missingSystemSections.length > 0 && (
                    <div className="pt-3 border-t border-white/10">
                      <h4 className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                        Add Site Module
                      </h4>
                      <div className="space-y-1.5">
                        {missingSystemSections.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => restoreSystemSection(m.id)}
                            className="w-full text-left px-3 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs font-semibold text-white flex items-center justify-between cursor-pointer"
                          >
                            <span className="truncate">{m.label}</span>
                            <Plus className="w-3.5 h-3.5 text-white shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Database Schema Status Note */}
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] text-neutral-400 flex items-start gap-2">
                    <Database className="w-4 h-4 text-white shrink-0 mt-0.5" />
                    <span>
                      {usingDedicatedTables
                        ? 'Relational CMS tables active (cms_pages & revisions).'
                        : 'Live Supabase fallback active. Run supabase/visual_cms.sql anytime for dedicated relational tables.'}
                    </span>
                  </div>
                </>
              )}

              {/* TAB 2: NAVIGATOR / LAYERS TREE */}
              {leftTab === 'navigator' && (
                <div className="space-y-2">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-2">
                    Page Structure ({doc.sections.length} Sections)
                  </h4>
                  {doc.sections.map((sec, sIdx) => {
                    const isSecSel = selectedSectionId === sec.id && !selectedElementId;
                    return (
                      <div
                        key={sec.id}
                        className={`rounded-xl border transition-colors ${
                          isSecSel
                            ? 'border-white bg-white/10'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}
                      >
                        <div
                          onClick={() => {
                            setSelectedSectionId(sec.id);
                            setSelectedElementId(null);
                            setActiveSystemPart(null);
                            setShowRightPanel(true);
                            window.setTimeout(() => {
                              document
                                .getElementById(`cms-editor-sec-${sec.id}`)
                                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }, 50);
                          }}
                          className="px-2.5 py-2 flex items-center justify-between gap-1 cursor-pointer"
                        >
                          <span className="text-xs font-bold text-white truncate flex-1">
                            {sIdx + 1}. {sec.label}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleFocusSection(sec.id);
                              }}
                              title={
                                focusedSectionId === sec.id
                                  ? 'Show All Sections'
                                  : `Edit Only "${sec.label}" in Preview`
                              }
                              className={`p-1 rounded cursor-pointer ${
                                focusedSectionId === sec.id
                                  ? 'bg-white text-black'
                                  : 'text-neutral-400 hover:text-white'
                              }`}
                            >
                              {focusedSectionId === sec.id ? (
                                <Minimize2 className="w-3 h-3" />
                              ) : (
                                <Maximize2 className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveSectionByDelta(sec.id, -1);
                              }}
                              disabled={sIdx === 0}
                              className="p-1 text-neutral-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveSectionByDelta(sec.id, 1);
                              }}
                              disabled={sIdx === doc.sections.length - 1}
                              className="p-1 text-neutral-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSectionVisibility(sec.id);
                              }}
                              className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                            >
                              {sec.visible ? (
                                <Eye className="w-3 h-3" />
                              ) : (
                                <EyeOff className="w-3 h-3 text-neutral-500" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteSection(sec.id);
                              }}
                              className="p-1 text-neutral-400 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {(sec.kind === 'custom' || sec.columns.some((c) => c.elements.length > 0)) && (
                          <div className="px-2 pb-2 space-y-1 border-t border-white/5 pt-1.5">
                            {sec.columns.map((col, cIdx) => (
                              <div key={col.id} className="space-y-0.5">
                                {sec.kind === 'custom' && (
                                  <div
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedSectionId(sec.id);
                                      setSelectedColumnId(col.id);
                                      setSelectedElementId(null);
                                      setShowRightPanel(true);
                                    }}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center justify-between cursor-pointer ${
                                      selectedColumnId === col.id && !selectedElementId
                                        ? 'bg-white text-black'
                                        : 'text-neutral-300 hover:bg-white/5'
                                    }`}
                                  >
                                    <span className="flex items-center gap-1.5">
                                      <ImageIcon className="w-3 h-3" />
                                      <span>Column {cIdx + 1}</span>
                                    </span>
                                    {col.style?.backgroundImage && (
                                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/25">
                                        BG Photo
                                      </span>
                                    )}
                                  </div>
                                )}
                                {col.elements.map((el) => (
                                  <div
                                    key={el.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedSectionId(sec.id);
                                      setSelectedColumnId(col.id);
                                      setSelectedElementId(el.id);
                                    }}
                                    className={`px-2 py-1 rounded-lg text-[11px] flex items-center justify-between cursor-pointer ${
                                      selectedElementId === el.id
                                        ? 'bg-white text-black font-bold'
                                        : 'text-neutral-300 hover:bg-white/5'
                                    }`}
                                  >
                                    <span className="truncate">
                                      {sec.columns.length > 1 ? `C${cIdx + 1} · ` : ''}
                                      {el.type}: {el.text || el.buttonLabel || el.cardTitle || el.alt || el.id}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteElement(sec.id, col.id, el.id);
                                      }}
                                      className="p-0.5 hover:text-red-500 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TAB 3: COMPLETE PAGE MANAGEMENT */}
              {leftTab === 'pages' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                      Website Pages ({pages.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowNewPageModal(true)}
                      className="px-2.5 py-1 rounded-lg bg-white text-black text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-neutral-200"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New Page</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {pages.map((p) => (
                      <div
                        key={p.id}
                        className={`p-3 rounded-xl border space-y-2 ${
                          p.id === activePageId
                            ? 'border-white bg-white/10'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            onClick={() => switchActivePage(p)}
                            className="min-w-0 flex-1 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5">
                              {p.is_homepage && <Home className="w-3.5 h-3.5 text-white" />}
                              <p className="text-xs font-bold text-white truncate">{p.title}</p>
                            </div>
                            <p className="text-[10px] text-neutral-400 truncate">/{p.slug}</p>
                          </div>

                          <span
                            className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                              p.status === 'published'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : p.status === 'hidden'
                                ? 'bg-neutral-700/60 text-neutral-300'
                                : 'bg-white/15 text-white'
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-white/10 text-[10px]">
                          <button
                            type="button"
                            onClick={() => switchActivePage(p)}
                            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPageMeta(p)}
                            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-neutral-200 font-semibold cursor-pointer"
                          >
                            SEO & Settings
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicatePageMutation.mutate(p)}
                            title="Duplicate page"
                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-neutral-300 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          {!p.is_homepage && (
                            <>
                              <button
                                type="button"
                                onClick={() => setHomepageMutation.mutate(p.id)}
                                title="Set as Homepage"
                                className="p-1 rounded bg-white/5 hover:bg-white hover:text-black text-neutral-300 cursor-pointer"
                              >
                                <Home className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deletePageMutation.mutate(p.id)}
                                title="Delete Page"
                                className="p-1 rounded bg-red-500/15 hover:bg-red-500/35 text-red-300 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 4: GLOBAL WEBSITE SETTINGS */}
              {leftTab === 'global' && (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Global Design System
                    </h4>
                  </div>

                  {/* Colors */}
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-2.5">
                    <p className="font-bold text-white text-[11px] uppercase">Brand Colors</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-neutral-400">Primary</label>
                        <input
                          type="color"
                          value={globalDraft.primaryColor}
                          onChange={(e) =>
                            setGlobalDraft((g) => ({ ...g, primaryColor: e.target.value }))
                          }
                          className="w-full h-8 rounded border border-white/15 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-neutral-400">Secondary</label>
                        <input
                          type="color"
                          value={globalDraft.secondaryColor}
                          onChange={(e) =>
                            setGlobalDraft((g) => ({ ...g, secondaryColor: e.target.value }))
                          }
                          className="w-full h-8 rounded border border-white/15 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-neutral-400">Light BG</label>
                        <input
                          type="color"
                          value={globalDraft.lightBackgroundColor}
                          onChange={(e) =>
                            setGlobalDraft((g) => ({ ...g, lightBackgroundColor: e.target.value }))
                          }
                          className="w-full h-8 rounded border border-white/15 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-neutral-400">Dark BG</label>
                        <input
                          type="color"
                          value={globalDraft.darkBackgroundColor}
                          onChange={(e) =>
                            setGlobalDraft((g) => ({ ...g, darkBackgroundColor: e.target.value }))
                          }
                          className="w-full h-8 rounded border border-white/15 bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Typography & Buttons */}
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-2.5">
                    <p className="font-bold text-white text-[11px] uppercase">
                      Typography & Buttons
                    </p>
                    <div>
                      <label className="text-[10px] text-neutral-400">Heading Font</label>
                      <select
                        value={globalDraft.headingFont}
                        onChange={(e) =>
                          setGlobalDraft((g) => ({ ...g, headingFont: e.target.value }))
                        }
                        className="w-full mt-1 bg-black border border-white/20 rounded-lg px-2 py-1.5 text-white"
                      >
                        {['Poppins', 'Inter', 'Montserrat', 'Playfair Display', 'DM Sans'].map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-neutral-400">Body Font</label>
                      <select
                        value={globalDraft.bodyFont}
                        onChange={(e) =>
                          setGlobalDraft((g) => ({ ...g, bodyFont: e.target.value }))
                        }
                        className="w-full mt-1 bg-black border border-white/20 rounded-lg px-2 py-1.5 text-white"
                      >
                        {['Inter', 'Poppins', 'DM Sans', 'Plus Jakarta Sans'].map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-neutral-400">
                        <span>Button Radius</span>
                        <span>{globalDraft.buttonRadius}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={32}
                        value={globalDraft.buttonRadius}
                        onChange={(e) =>
                          setGlobalDraft((g) => ({ ...g, buttonRadius: Number(e.target.value) }))
                        }
                        className="w-full accent-white"
                      />
                    </div>
                  </div>

                  {/* Header, Logo & Footer */}
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-2.5">
                    <p className="font-bold text-white text-[11px] uppercase">
                      Header, Logo & Footer
                    </p>
                    <div>
                      <label className="text-[10px] text-neutral-400 block mb-1">Custom Site Logo</label>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setMediaPickerTarget({ mode: 'global-logo' })}
                          className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer"
                        >
                          {globalDraft.logoUrl ? 'Change Logo' : 'Upload / Pick Logo'}
                        </button>
                        {globalDraft.logoUrl && (
                          <button
                            type="button"
                            onClick={() => setGlobalDraft((g) => ({ ...g, logoUrl: '' }))}
                            className="px-2 rounded-lg bg-red-500/20 text-red-300 cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] text-neutral-400 block mb-1">Header CTA Text</label>
                      <input
                        type="text"
                        value={globalDraft.headerCtaText}
                        onChange={(e) =>
                          setGlobalDraft((g) => ({ ...g, headerCtaText: e.target.value }))
                        }
                        className="w-full bg-black border border-white/20 rounded-lg px-2 py-1.5 text-white"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] text-neutral-400 block mb-1">Footer Tagline</label>
                      <textarea
                        rows={3}
                        value={globalDraft.footerTagline}
                        onChange={(e) =>
                          setGlobalDraft((g) => ({ ...g, footerTagline: e.target.value }))
                        }
                        className="w-full bg-black border border-white/20 rounded-lg px-2 py-1.5 text-white"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] text-neutral-400 block mb-1">
                        Footer Copyright
                      </label>
                      <input
                        type="text"
                        value={globalDraft.footerCopyright}
                        onChange={(e) =>
                          setGlobalDraft((g) => ({ ...g, footerCopyright: e.target.value }))
                        }
                        className="w-full bg-black border border-white/20 rounded-lg px-2 py-1.5 text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await saveGlobalMutation.mutateAsync({
                          settings: globalDraft,
                          publishNow: false,
                        });
                        showNotice('success', 'Global theme draft saved.');
                      }}
                      className="py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold cursor-pointer"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await saveGlobalMutation.mutateAsync({
                          settings: globalDraft,
                          publishNow: true,
                        });
                        showNotice('success', 'Global theme published live!');
                      }}
                      className="py-2 rounded-xl bg-white hover:bg-neutral-200 text-black font-bold cursor-pointer"
                    >
                      Publish Theme
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* CENTER: INTERACTIVE RESPONSIVE WEBSITE CANVAS */}
        <main
          onClick={() => {
            if (focusedSectionId) return;
            setSelectedSectionId(null);
            setSelectedElementId(null);
            setActiveSystemPart(null);
          }}
          className="flex-1 bg-neutral-950 overflow-y-auto overflow-x-hidden p-3 sm:p-6 flex flex-col items-center"
        >
          {focusedSectionId && selectedSection && (
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full ${canvasWidthClass} mx-auto mb-3 px-4 py-2.5 rounded-xl bg-neutral-900 border border-white/30 flex items-center justify-between gap-3 text-xs shadow-lg`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
                <span className="font-bold text-white truncate">
                  Editing Only: <span className="text-neutral-300">{selectedSection.label}</span>
                </span>
                <span className="hidden sm:inline text-neutral-400">
                  — Click any heading, photo, or card below to edit directly
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFocusedSectionId(null)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-black font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Show All Sections</span>
              </button>
            </div>
          )}

          {pagesLoading ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-10 h-10 animate-spin text-white" />
            </div>
          ) : (
            <div
              className={`w-full ${canvasWidthClass} mx-auto transition-all duration-300 rounded-2xl overflow-hidden shadow-[0_25px_70px_rgba(0,0,0,0.65)] border border-white/15 ${
                canvasDark ? 'dark' : ''
              }`}
            >
              <div
                style={{
                  backgroundColor: canvasDark
                    ? globalDraft.darkBackgroundColor
                    : globalDraft.lightBackgroundColor,
                  fontFamily: `${globalDraft.bodyFont}, sans-serif`,
                }}
                className={`${focusedSectionId ? 'min-h-[420px]' : 'min-h-[80vh]'} text-neutral-900 dark:text-white relative`}
              >
                {!focusedSectionId && (
                  <Navbar
                    onOpenBookingModal={() => {}}
                    onNavigateSection={() => {}}
                    globalSettingsOverride={globalDraft}
                    editorPreviewMode
                  />
                )}

                {doc.sections.length === 0 ? (
                  <div className="py-32 px-6 text-center space-y-4">
                    <Layers className="w-12 h-12 mx-auto text-neutral-400" />
                    <h3 className="text-xl font-bold">This Page Canvas Is Empty</h3>
                    <p className="text-sm opacity-70 max-w-md mx-auto">
                      Click any Section Template or drag Widgets from the left panel to start building.
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addTemplateSection('split-2col');
                      }}
                      className="px-5 py-2.5 rounded-xl bg-black dark:bg-white text-white dark:text-black font-bold text-sm cursor-pointer"
                    >
                      + Add First Section
                    </button>
                  </div>
                ) : (
                  <PageSectionsRenderer
                    sections={doc.sections}
                    globalSettings={globalDraft}
                    onOpenBookingModal={() => {}}
                    onNavigateSection={() => {}}
                    editor={editorHandlers}
                  />
                )}

                {!focusedSectionId && (
                  <Footer
                    onNavigateSection={() => {}}
                    onOpenBookingModal={() => {}}
                    globalSettingsOverride={globalDraft}
                  />
                )}
              </div>
            </div>
          )}
        </main>

        {/* RIGHT SIDEBAR: ELEMENT & SECTION PROPERTIES INSPECTOR */}
        {showRightPanel && (
          <aside className="w-80 shrink-0 border-l border-white/10 bg-white overflow-hidden flex flex-col z-20">
            <PropertiesInspector
              selectedSection={selectedSection}
              selectedColumnId={selectedColumnId}
              selectedColumn={selectedColumn}
              selectedElement={selectedElement}
              activeSystemPart={activeSystemPart}
              isSectionFocused={Boolean(focusedSectionId && selectedSection?.id === focusedSectionId)}
              deviceMode={deviceMode}
              globalSettings={globalDraft}
              onSelectColumn={(colId) => {
                setSelectedColumnId(colId);
                setSelectedElementId(null);
              }}
              onToggleFocusSection={() => {
                if (selectedSection) handleToggleFocusSection(selectedSection.id);
              }}
              onUpdateSectionData={(updates) => {
                if (!selectedSectionId) return;
                handleUpdateSectionData(selectedSectionId, updates);
              }}
              onUpdateColumnStyle={(styleUpdates) => {
                if (!selectedSectionId || !selectedColumnId) return;
                handleUpdateColumnStyle(selectedSectionId, selectedColumnId, styleUpdates);
              }}
              onUpdateElement={(updates) => {
                if (!selectedSectionId || !selectedColumnId || !selectedElementId) return;
                handleInlineUpdateElement(
                  selectedSectionId,
                  selectedColumnId,
                  selectedElementId,
                  updates
                );
              }}
              onUpdateElementStyle={(styleUpdates) => {
                if (!selectedSectionId || !selectedColumnId || !selectedElementId || !selectedElement)
                  return;
                handleInlineUpdateElement(selectedSectionId, selectedColumnId, selectedElementId, {
                  style: { ...selectedElement.style, ...styleUpdates },
                });
              }}
              onUpdateSection={(updates) => {
                if (!selectedSectionId) return;
                updateDoc((prev) => ({
                  sections: prev.sections.map((s) =>
                    s.id === selectedSectionId ? { ...s, ...updates } : s
                  ),
                }));
              }}
              onUpdateSectionContainerStyle={(styleUpdates) => {
                if (!selectedSectionId) return;
                updateDoc((prev) => ({
                  sections: prev.sections.map((s) =>
                    s.id === selectedSectionId
                      ? { ...s, containerStyle: { ...s.containerStyle, ...styleUpdates } }
                      : s
                  ),
                }));
              }}
              onChangeSectionColumnCount={(count) => {
                if (!selectedSectionId) return;
                updateDoc((prev) => ({
                  sections: prev.sections.map((s) => {
                    if (s.id !== selectedSectionId) return s;
                    const current = [...s.columns];
                    if (count > current.length) {
                      while (current.length < count) {
                        current.push({ id: createUid('col'), elements: [] });
                      }
                    } else if (count < current.length) {
                      const kept = current.slice(0, count);
                      const overflow = current.slice(count).flatMap((c) => c.elements);
                      kept[kept.length - 1] = {
                        ...kept[kept.length - 1],
                        elements: [...kept[kept.length - 1].elements, ...overflow],
                      };
                      return { ...s, columns: kept };
                    }
                    return { ...s, columns: current };
                  }),
                }));
              }}
              onDuplicateSelected={() => {
                if (selectedSectionId && selectedColumnId && selectedElementId) {
                  handleDuplicateElement(selectedSectionId, selectedColumnId, selectedElementId);
                } else if (selectedSectionId) {
                  duplicateSection(selectedSectionId);
                }
              }}
              onDeleteSelected={() => {
                if (selectedSectionId && selectedColumnId && selectedElementId) {
                  handleDeleteElement(selectedSectionId, selectedColumnId, selectedElementId);
                } else if (selectedSectionId) {
                  deleteSection(selectedSectionId);
                }
              }}
              onOpenMediaPicker={(target) => {
                if (target === 'element-image' && selectedSectionId && selectedColumnId && selectedElementId) {
                  setMediaPickerTarget({
                    mode: 'element-image',
                    sectionId: selectedSectionId,
                    columnId: selectedColumnId,
                    elementId: selectedElementId,
                  });
                } else if (target === 'column-bg' && selectedSectionId && selectedColumnId) {
                  setMediaPickerTarget({
                    mode: 'column-bg',
                    sectionId: selectedSectionId,
                    columnId: selectedColumnId,
                  });
                } else if (target === 'section-bg' && selectedSectionId) {
                  setMediaPickerTarget({
                    mode: 'section-bg',
                    sectionId: selectedSectionId,
                  });
                } else if (
                  (target === 'why-photo-1' || target === 'why-photo-2' || target === 'why-photo-3') &&
                  selectedSectionId
                ) {
                  setMediaPickerTarget({
                    mode: target,
                    sectionId: selectedSectionId,
                  });
                }
              }}
            />
          </aside>
        )}
      </div>

      {/* ===================================================================
          MODALS: MEDIA PICKER, REVISIONS, NEW PAGE, PAGE SEO, PREVIEW, PUBLISH
         =================================================================== */}
      <MediaPickerModal
        isOpen={Boolean(mediaPickerTarget)}
        onClose={() => setMediaPickerTarget(null)}
        onSelect={(url, alt) => {
          if (!mediaPickerTarget) return;
          if (
            mediaPickerTarget.mode === 'element-image' &&
            mediaPickerTarget.sectionId &&
            mediaPickerTarget.columnId &&
            mediaPickerTarget.elementId
          ) {
            handleInlineUpdateElement(
              mediaPickerTarget.sectionId,
              mediaPickerTarget.columnId,
              mediaPickerTarget.elementId,
              { src: url, alt: alt || '' }
            );
          } else if (
            mediaPickerTarget.mode === 'column-bg' &&
            mediaPickerTarget.sectionId &&
            mediaPickerTarget.columnId
          ) {
            handleUpdateColumnStyle(mediaPickerTarget.sectionId, mediaPickerTarget.columnId, {
              backgroundImage: url,
            });
          } else if (mediaPickerTarget.mode === 'section-bg' && mediaPickerTarget.sectionId) {
            updateDoc((prev) => ({
              sections: prev.sections.map((s) =>
                s.id === mediaPickerTarget.sectionId
                  ? { ...s, containerStyle: { ...s.containerStyle, backgroundImage: url } }
                  : s
              ),
            }));
          } else if (
            mediaPickerTarget.sectionId &&
            (mediaPickerTarget.mode === 'why-photo-1' ||
              mediaPickerTarget.mode === 'why-photo-2' ||
              mediaPickerTarget.mode === 'why-photo-3')
          ) {
            const key =
              mediaPickerTarget.mode === 'why-photo-1'
                ? 'image_url'
                : mediaPickerTarget.mode === 'why-photo-2'
                ? 'image_url_2'
                : 'image_url_3';
            handleUpdateSectionData(mediaPickerTarget.sectionId, { [key]: url });
          } else if (mediaPickerTarget.mode === 'global-logo') {
            setGlobalDraft((g) => ({ ...g, logoUrl: url }));
          } else if (mediaPickerTarget.mode === 'page-seo' && editingPageMeta) {
            setEditingPageMeta({ ...editingPageMeta, seo_image: url });
          }
        }}
      />

      {/* Revision History Modal */}
      {showRevisionsModal && (
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowRevisionsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white text-neutral-900 rounded-2xl shadow-2xl border border-gray-200 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-gray-900">Revision History</h3>
                <p className="text-xs text-gray-500">{activePage?.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowRevisionsModal(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-2.5">
              {revisions.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-6">
                  No snapshots saved yet. Every Save Draft or Publish creates a restorable revision!
                </p>
              ) : (
                revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-3 rounded-xl border border-gray-200 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-gray-900">
                          v{rev.version_number}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            rev.revision_type === 'published'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-neutral-100 text-neutral-800'
                          }`}
                        >
                          {rev.revision_type}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {rev.note} • {new Date(rev.created_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreRevision(rev.content, rev.version_number)}
                      className="px-3 py-1.5 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
                    >
                      Restore
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Page Modal */}
      {showNewPageModal && (
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNewPageModal(false)}
        >
          <form
            onSubmit={handleCreatePage}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white text-neutral-900 rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4"
          >
            <h3 className="font-bold text-lg text-gray-900">Create New Website Page</h3>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">
                Page Title
              </label>
              <input
                type="text"
                required
                value={newPageTitle}
                onChange={(e) => {
                  setNewPageTitle(e.target.value);
                  if (!newPageSlug) setNewPageSlug(normalizeSlug(e.target.value));
                }}
                placeholder="e.g. Corporate Retreats"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">
                URL Slug
              </label>
              <input
                type="text"
                value={newPageSlug}
                onChange={(e) => setNewPageSlug(normalizeSlug(e.target.value))}
                placeholder="corporate-retreats"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewPageModal(false)}
                className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createPageMutation.isPending}
                className="px-4 py-2 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
              >
                Create Draft Page
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Page SEO & Visibility Modal */}
      {editingPageMeta && (
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingPageMeta(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white text-neutral-900 rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4"
          >
            <h3 className="font-bold text-lg text-gray-900">Page SEO & Settings</h3>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Title</label>
              <input
                type="text"
                value={editingPageMeta.title}
                onChange={(e) =>
                  setEditingPageMeta({ ...editingPageMeta, title: e.target.value })
                }
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">
                URL Slug
              </label>
              <input
                type="text"
                value={editingPageMeta.slug}
                onChange={(e) =>
                  setEditingPageMeta({ ...editingPageMeta, slug: normalizeSlug(e.target.value) })
                }
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">
                Visibility Status
              </label>
              <select
                value={editingPageMeta.status}
                onChange={(e) =>
                  setEditingPageMeta({ ...editingPageMeta, status: e.target.value as any })
                }
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="published">Published (Live)</option>
                <option value="draft">Draft (Admin Only)</option>
                <option value="hidden">Hidden</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">
                SEO Meta Title
              </label>
              <input
                type="text"
                value={editingPageMeta.seo_title}
                onChange={(e) =>
                  setEditingPageMeta({ ...editingPageMeta, seo_title: e.target.value })
                }
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 uppercase mb-1">
                SEO Meta Description
              </label>
              <textarea
                rows={3}
                value={editingPageMeta.seo_description}
                onChange={(e) =>
                  setEditingPageMeta({ ...editingPageMeta, seo_description: e.target.value })
                }
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPageMeta(null)}
                className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updateMetaMutation.mutateAsync({
                    page: editingPageMeta,
                    updates: {
                      title: editingPageMeta.title,
                      slug: editingPageMeta.slug,
                      status: editingPageMeta.status,
                      seo_title: editingPageMeta.seo_title,
                      seo_description: editingPageMeta.seo_description,
                    },
                  });
                  setEditingPageMeta(null);
                  showNotice('success', 'Page settings updated.');
                }}
                className="px-4 py-2 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
              >
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Confirmation Modal */}
      {showPublishModal && activePage && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowPublishModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white text-neutral-900 rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-neutral-100 text-black flex items-center justify-center shrink-0">
                <Rocket className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900">Publish "{activePage.title}" Live?</h3>
                <p className="text-xs text-gray-500">
                  Public URL: {activePage.is_homepage ? '/ (Homepage)' : `/p/${activePage.slug}`}
                </p>
              </div>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              This pushes your draft ({doc.sections.length} sections) to the live website immediately and saves a snapshot to revision history.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPublish}
                disabled={publishMutation.isPending}
                className="px-5 py-2 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {publishMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm & Publish</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Draft Preview Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-[100] bg-black flex flex-col">
          <div className="h-12 px-4 bg-neutral-950 border-b border-white/15 flex items-center justify-between text-xs text-white">
            <span className="font-bold">
              Draft Preview — {activePage?.title} ({deviceMode})
            </span>
            <button
              type="button"
              onClick={() => setShowPreviewModal(false)}
              className="px-3 py-1 rounded-lg bg-white text-black hover:bg-neutral-200 font-bold cursor-pointer"
            >
              Close Preview
            </button>
          </div>
          <div className="flex-1 overflow-y-auto bg-white dark:bg-black">
            <Navbar
              onOpenBookingModal={() => {}}
              onNavigateSection={() => {}}
              globalSettingsOverride={globalDraft}
              editorPreviewMode
            />
            <PageSectionsRenderer
              sections={doc.sections}
              globalSettings={globalDraft}
              onOpenBookingModal={() => {}}
              onNavigateSection={() => {}}
            />
            <Footer
              onNavigateSection={() => {}}
              onOpenBookingModal={() => {}}
              globalSettingsOverride={globalDraft}
            />
          </div>
        </div>
      )}
    </div>
  );
}
