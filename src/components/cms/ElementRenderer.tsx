import React, { useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  BuilderColumn,
  BuilderElement,
  BuilderElementType,
  BuilderSection,
  DeviceMode,
  GlobalSiteSettings,
  sanitizeHref,
} from '../../types/cmsBuilder';

export interface DragPayload {
  kind: 'new-element' | 'move-element' | 'move-section';
  elementType?: BuilderElementType;
  sourceSectionId?: string;
  sourceColumnId?: string;
  sourceElementId?: string;
}

export interface EditorHandlers {
  selectedSectionId: string | null;
  selectedColumnId?: string | null;
  selectedElementId: string | null;
  focusedSectionId?: string | null;
  activeSystemPart?: string | null;
  deviceMode: DeviceMode;
  onSelectSection: (sectionId: string) => void;
  onSelectColumn?: (sectionId: string, columnId: string) => void;
  onSelectElement: (sectionId: string, columnId: string, elementId: string) => void;
  onToggleFocusSection?: (sectionId: string) => void;
  onSelectSystemPart?: (sectionId: string, part: string) => void;
  onUpdateSectionData?: (sectionId: string, updates: Record<string, any>) => void;
  onOpenSystemPhotoPicker?: (sectionId: string, photoSlot: 1 | 2 | 3) => void;
  onInlineUpdateElement: (
    sectionId: string,
    columnId: string,
    elementId: string,
    updates: Partial<BuilderElement>
  ) => void;
  onDuplicateElement: (sectionId: string, columnId: string, elementId: string) => void;
  onDeleteElement: (sectionId: string, columnId: string, elementId: string) => void;
  onToggleElementVisibility: (sectionId: string, columnId: string, elementId: string) => void;
  onAddElementToColumn: (
    sectionId: string,
    columnId: string,
    type: BuilderElementType,
    insertIndex?: number
  ) => void;
  onMoveElement: (
    fromSectionId: string,
    fromColumnId: string,
    elementId: string,
    toSectionId: string,
    toColumnId: string,
    toIndex: number
  ) => void;
  onMoveSectionUp: (sectionId: string) => void;
  onMoveSectionDown: (sectionId: string) => void;
  onDuplicateSection: (sectionId: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onToggleSectionVisibility: (sectionId: string) => void;
  onOpenMediaPicker?: (sectionId: string, columnId: string, elementId: string) => void;
  onOpenColumnMediaPicker?: (sectionId: string, columnId: string) => void;
}

function resolveElementStyle(el: BuilderElement, deviceMode?: DeviceMode) {
  const base = el.style || {};
  if (!deviceMode || deviceMode === 'desktop') return base;
  const overrides = base.responsive?.[deviceMode];
  if (!overrides) return base;
  return { ...base, ...overrides };
}

function resolveColumnStyle(col: BuilderColumn, deviceMode?: DeviceMode) {
  const base = col.style || {};
  if (!deviceMode || deviceMode === 'desktop') return base;
  const overrides = base.responsive?.[deviceMode];
  if (!overrides) return base;
  return { ...base, ...overrides };
}

function hexToRgba(hex: string | undefined, opacityPercent: number): string {
  const alpha = Math.max(0, Math.min(1, opacityPercent / 100));
  const raw = (hex || '#000000').trim();
  const clean = raw.startsWith('#') ? raw.slice(1) : raw;
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
  }
  return `rgba(0, 0, 0, ${alpha.toFixed(2)})`;
}

function isHiddenForDevice(
  flags: { hideOnDesktop?: boolean; hideOnTablet?: boolean; hideOnMobile?: boolean },
  deviceMode?: DeviceMode
): boolean {
  if (!deviceMode) return false;
  if (deviceMode === 'desktop' && flags.hideOnDesktop) return true;
  if (deviceMode === 'tablet' && flags.hideOnTablet) return true;
  if (deviceMode === 'mobile' && flags.hideOnMobile) return true;
  return false;
}

function responsiveVisibilityClasses(flags: {
  hideOnDesktop?: boolean;
  hideOnTablet?: boolean;
  hideOnMobile?: boolean;
}): string {
  const cls: string[] = [];
  if (flags.hideOnMobile) cls.push('max-sm:hidden');
  if (flags.hideOnTablet) cls.push('sm:max-lg:hidden');
  if (flags.hideOnDesktop) cls.push('lg:hidden');
  return cls.join(' ');
}

export const CustomElementView: React.FC<{
  element: BuilderElement;
  sectionId: string;
  columnId: string;
  index: number;
  globalSettings?: GlobalSiteSettings;
  editor?: EditorHandlers;
  onNavigate?: (target: string) => void;
}> = ({ element, sectionId, columnId, index, globalSettings, editor, onNavigate }) => {
  const [inlineEditing, setInlineEditing] = useState(false);
  const [dropBefore, setDropBefore] = useState(false);
  const [dropAfter, setDropAfter] = useState(false);

  const isEditor = Boolean(editor);
  const isSelected = isEditor && editor?.selectedElementId === element.id;
  const st = resolveElementStyle(element, editor?.deviceMode);

  if (!isEditor && !element.visible) return null;
  if (isEditor && isHiddenForDevice(st, editor?.deviceMode) && !isSelected) {
    // Still render faded in editor so admin can click/unhide it
  }

  const publicVisibilityClass = !isEditor ? responsiveVisibilityClasses(st) : '';
  const safeHref = sanitizeHref(element.href);

  const handleLinkClick = (e: React.MouseEvent) => {
    if (isEditor) {
      e.preventDefault();
      return;
    }
    if (!safeHref) return;
    if (safeHref.startsWith('#') && onNavigate) {
      e.preventDefault();
      onNavigate(safeHref.slice(1));
    }
  };

  const renderInnerContent = () => {
    switch (element.type) {
      case 'heading': {
        const Tag = element.headingTag || 'h2';
        const headingStyle: React.CSSProperties = {
          fontFamily: st.fontFamily || globalSettings?.headingFont || 'Poppins',
          fontSize: st.fontSize ? `${st.fontSize}px` : undefined,
          fontWeight: st.fontWeight || '800',
          color: st.color || undefined,
          textAlign: st.textAlign || 'left',
          lineHeight: st.lineHeight ?? 1.18,
          letterSpacing: st.letterSpacing !== undefined ? `${st.letterSpacing}em` : undefined,
          marginTop: st.marginTop ? `${st.marginTop}px` : undefined,
          marginBottom: st.marginBottom !== undefined ? `${st.marginBottom}px` : '12px',
          paddingTop: st.paddingTop ? `${st.paddingTop}px` : undefined,
          paddingBottom: st.paddingBottom ? `${st.paddingBottom}px` : undefined,
          backgroundColor: st.backgroundColor || undefined,
          borderRadius: st.borderRadius ? `${st.borderRadius}px` : undefined,
        };

        if (isEditor && inlineEditing) {
          return (
            <input
              autoFocus
              type="text"
              value={element.text || ''}
              onChange={(e) =>
                editor?.onInlineUpdateElement(sectionId, columnId, element.id, {
                  text: e.target.value,
                })
              }
              onBlur={() => setInlineEditing(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setInlineEditing(false);
              }}
              style={headingStyle}
              className="w-full bg-white/95 dark:bg-black/95 text-black dark:text-white border-2 border-black dark:border-white rounded-lg px-2 py-1 outline-none"
            />
          );
        }

        const headingNode = (
          <Tag
            style={headingStyle}
            onDoubleClick={(e) => {
              if (!isEditor) return;
              e.stopPropagation();
              setInlineEditing(true);
            }}
            className="text-black dark:text-white break-words"
          >
            {element.text || 'Heading Text'}
          </Tag>
        );

        if (!isEditor && safeHref) {
          return (
            <a
              href={safeHref}
              target={element.openInNewTab ? '_blank' : undefined}
              rel={element.openInNewTab ? 'noopener noreferrer' : undefined}
              onClick={handleLinkClick}
              className="hover:opacity-85 transition-opacity block"
            >
              {headingNode}
            </a>
          );
        }
        return headingNode;
      }

      case 'text': {
        const textStyle: React.CSSProperties = {
          fontFamily: st.fontFamily || globalSettings?.bodyFont || 'Inter',
          fontSize: st.fontSize ? `${st.fontSize}px` : '16px',
          fontWeight: st.fontWeight || '400',
          color: st.color || undefined,
          textAlign: st.textAlign || 'left',
          lineHeight: st.lineHeight ?? 1.6,
          letterSpacing: st.letterSpacing !== undefined ? `${st.letterSpacing}em` : undefined,
          marginTop: st.marginTop ? `${st.marginTop}px` : undefined,
          marginBottom: st.marginBottom !== undefined ? `${st.marginBottom}px` : '14px',
          backgroundColor: st.backgroundColor || undefined,
          paddingTop: st.paddingTop ? `${st.paddingTop}px` : undefined,
          paddingBottom: st.paddingBottom ? `${st.paddingBottom}px` : undefined,
          borderRadius: st.borderRadius ? `${st.borderRadius}px` : undefined,
        };

        if (isEditor && inlineEditing) {
          return (
            <textarea
              autoFocus
              rows={3}
              value={element.text || ''}
              onChange={(e) =>
                editor?.onInlineUpdateElement(sectionId, columnId, element.id, {
                  text: e.target.value,
                })
              }
              onBlur={() => setInlineEditing(false)}
              style={textStyle}
              className="w-full bg-white/95 dark:bg-black/95 text-black dark:text-white border-2 border-black dark:border-white rounded-lg px-2.5 py-1.5 outline-none resize-y"
            />
          );
        }

        const pNode = (
          <p
            style={textStyle}
            onDoubleClick={(e) => {
              if (!isEditor) return;
              e.stopPropagation();
              setInlineEditing(true);
            }}
            className="text-neutral-600 dark:text-neutral-300 whitespace-pre-line break-words"
          >
            {element.text || 'Paragraph copy goes here.'}
          </p>
        );

        if (!isEditor && safeHref) {
          return (
            <a
              href={safeHref}
              target={element.openInNewTab ? '_blank' : undefined}
              rel={element.openInNewTab ? 'noopener noreferrer' : undefined}
              onClick={handleLinkClick}
              className="underline decoration-black/60 dark:decoration-white/60 hover:opacity-85 block"
            >
              {pNode}
            </a>
          );
        }
        return pNode;
      }

      case 'image': {
        const alignJustify =
          st.textAlign === 'left'
            ? 'justify-start'
            : st.textAlign === 'right'
            ? 'justify-end'
            : 'justify-center';

        const frameStyle: React.CSSProperties = {
          width: st.widthPercent ? `${st.widthPercent}%` : '100%',
          maxWidth: st.maxWidthPx ? `${st.maxWidthPx}px` : undefined,
          height: st.heightPx ? `${st.heightPx}px` : undefined,
          aspectRatio: st.heightPx ? undefined : st.aspectRatio && st.aspectRatio !== 'auto' ? st.aspectRatio : undefined,
          borderRadius: st.borderRadius !== undefined ? `${st.borderRadius}px` : '16px',
          marginTop: st.marginTop ? `${st.marginTop}px` : undefined,
          marginBottom: st.marginBottom !== undefined ? `${st.marginBottom}px` : undefined,
        };

        const imgStyle: React.CSSProperties = {
          objectFit: st.objectFit || 'cover',
          objectPosition: `${st.focalX ?? 50}% ${st.focalY ?? 50}%`,
          transform: st.zoom && st.zoom !== 100 ? `scale(${st.zoom / 100})` : undefined,
        };

        const figure = (
          <div className={`flex w-full ${alignJustify}`}>
            <div
              style={frameStyle}
              className="relative overflow-hidden bg-neutral-200 dark:bg-neutral-900 border border-black/15 dark:border-white/15 shadow-md group/img"
            >
              {element.src ? (
                <img
                  src={element.src}
                  alt={element.alt || 'Website image'}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  style={imgStyle}
                  className="w-full h-full transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-48 flex flex-col items-center justify-center text-neutral-400 gap-2">
                  <ImageIcon className="w-8 h-8" />
                  <span className="text-xs font-medium">No image selected</span>
                </div>
              )}

              {isEditor && isSelected && editor?.onOpenMediaPicker && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    editor.onOpenMediaPicker?.(sectionId, columnId, element.id);
                  }}
                  className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-lg bg-black/90 text-white text-xs font-semibold border border-white/25 hover:bg-white hover:text-black transition-colors shadow-lg cursor-pointer"
                >
                  Change Image
                </button>
              )}
            </div>
          </div>
        );

        if (!isEditor && safeHref) {
          return (
            <a
              href={safeHref}
              target={element.openInNewTab ? '_blank' : undefined}
              rel={element.openInNewTab ? 'noopener noreferrer' : undefined}
              onClick={handleLinkClick}
              className="block"
            >
              {figure}
            </a>
          );
        }
        return figure;
      }

      case 'button': {
        const alignJustify =
          st.textAlign === 'center'
            ? 'justify-center'
            : st.textAlign === 'right'
            ? 'justify-end'
            : 'justify-start';
        const sizeCls =
          st.buttonSize === 'sm'
            ? 'px-4 py-2 text-xs'
            : st.buttonSize === 'lg'
            ? 'px-8 py-4 text-base'
            : 'px-6 py-3 text-sm';

        const variant = st.buttonVariant || 'solid';
        const primaryColor = st.backgroundColor || globalSettings?.primaryColor || '#000000';
        const textColor = st.color || '#FFFFFF';
        const radius = st.borderRadius ?? globalSettings?.buttonRadius ?? 12;

        const btnStyle: React.CSSProperties =
          variant === 'outline'
            ? {
                backgroundColor: 'transparent',
                color: st.color || primaryColor,
                border: `2px solid ${primaryColor}`,
                borderRadius: `${radius}px`,
              }
            : variant === 'glass'
            ? {
                backgroundColor: 'rgba(255,255,255,0.16)',
                color: textColor,
                border: '1px solid rgba(255,255,255,0.32)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                borderRadius: `${radius}px`,
              }
            : {
                backgroundColor: primaryColor,
                color: textColor,
                borderRadius: `${radius}px`,
              };

        const wrapperStyle: React.CSSProperties = {
          marginTop: st.marginTop ? `${st.marginTop}px` : undefined,
          marginBottom: st.marginBottom ? `${st.marginBottom}px` : undefined,
        };

        return (
          <div style={wrapperStyle} className={`flex w-full ${alignJustify}`}>
            <a
              href={safeHref || '#'}
              target={element.openInNewTab ? '_blank' : undefined}
              rel={element.openInNewTab ? 'noopener noreferrer' : undefined}
              onClick={handleLinkClick}
              style={btnStyle}
              onDoubleClick={(e) => {
                if (!isEditor) return;
                e.preventDefault();
                e.stopPropagation();
                setInlineEditing(true);
              }}
              className={`inline-flex items-center justify-center font-bold tracking-wide transition-transform hover:scale-[1.02] active:scale-[0.98] shadow-md ${sizeCls} ${
                st.fullWidth ? 'w-full' : ''
              }`}
            >
              {isEditor && inlineEditing ? (
                <input
                  autoFocus
                  type="text"
                  value={element.buttonLabel || ''}
                  onChange={(e) =>
                    editor?.onInlineUpdateElement(sectionId, columnId, element.id, {
                      buttonLabel: e.target.value,
                    })
                  }
                  onBlur={() => setInlineEditing(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') setInlineEditing(false);
                  }}
                  className="bg-transparent border-b border-white outline-none text-center w-32"
                />
              ) : (
                element.buttonLabel || 'Button'
              )}
            </a>
          </div>
        );
      }

      case 'card': {
        const cardStyle: React.CSSProperties = {
          backgroundColor: st.backgroundColor || undefined,
          borderColor: st.borderColor || undefined,
          borderWidth: st.borderWidth !== undefined ? `${st.borderWidth}px` : '1px',
          borderRadius: st.borderRadius !== undefined ? `${st.borderRadius}px` : '20px',
          paddingTop: st.paddingTop !== undefined ? `${st.paddingTop}px` : '24px',
          paddingBottom: st.paddingBottom !== undefined ? `${st.paddingBottom}px` : '24px',
          paddingLeft: st.paddingLeft !== undefined ? `${st.paddingLeft}px` : '24px',
          paddingRight: st.paddingRight !== undefined ? `${st.paddingRight}px` : '24px',
          textAlign: st.textAlign || 'left',
          marginTop: st.marginTop ? `${st.marginTop}px` : undefined,
          marginBottom: st.marginBottom ? `${st.marginBottom}px` : undefined,
        };

        return (
          <div
            style={cardStyle}
            className="glass-card transition-all"
          >
            {element.src && (
              <div className="mb-4 rounded-xl overflow-hidden aspect-[16/10] bg-neutral-100 dark:bg-black">
                <img
                  src={element.src}
                  alt={element.cardTitle || 'Card media'}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            {element.cardBadge && (
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-black text-white dark:bg-white dark:text-black text-xs font-bold uppercase tracking-wider mb-2.5">
                {element.cardBadge}
              </span>
            )}
            <h4
              style={{ fontFamily: globalSettings?.headingFont || 'Poppins' }}
              className="font-bold text-lg text-black dark:text-white mb-1.5"
            >
              {element.cardTitle || 'Card Title'}
            </h4>
            <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
              {element.cardDesc || 'Card description copy.'}
            </p>
          </div>
        );
      }

      case 'spacer': {
        return (
          <div
            style={{ height: `${st.heightPx ?? 32}px` }}
            className="w-full flex items-center justify-center"
          >
            {element.showDivider && (
              <div
                style={{
                  width: `${element.dividerWidthPercent ?? 100}%`,
                  backgroundColor: element.dividerColor || 'rgba(115,115,115,0.45)',
                }}
                className="h-px"
              />
            )}
          </div>
        );
      }
    }
  };

  if (!isEditor) {
    return <div className={publicVisibilityClass}>{renderInnerContent()}</div>;
  }

  // Editor-wrapped interactive element with selection ring, drag/drop, and action pill
  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    const payload: DragPayload = {
      kind: 'move-element',
      sourceSectionId: sectionId,
      sourceColumnId: columnId,
      sourceElementId: element.id,
    };
    e.dataTransfer.setData('application/x-cms-drag', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropZone = (e: React.DragEvent, position: 'before' | 'after') => {
    e.preventDefault();
    e.stopPropagation();
    setDropBefore(false);
    setDropAfter(false);

    const raw = e.dataTransfer.getData('application/x-cms-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as DragPayload;
      const targetIndex = position === 'before' ? index : index + 1;

      if (payload.kind === 'new-element' && payload.elementType) {
        editor?.onAddElementToColumn(sectionId, columnId, payload.elementType, targetIndex);
      } else if (
        payload.kind === 'move-element' &&
        payload.sourceSectionId &&
        payload.sourceColumnId &&
        payload.sourceElementId
      ) {
        editor?.onMoveElement(
          payload.sourceSectionId,
          payload.sourceColumnId,
          payload.sourceElementId,
          sectionId,
          columnId,
          targetIndex
        );
      }
    } catch {
      // Ignore malformed drag data
    }
  };

  const hiddenFlagged = !element.visible || isHiddenForDevice(st, editor?.deviceMode);

  return (
    <div
      draggable={!inlineEditing}
      onDragStart={handleDragStart}
      onClick={(e) => {
        e.stopPropagation();
        editor?.onSelectElement(sectionId, columnId, element.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        if (e.clientY < mid) {
          setDropBefore(true);
          setDropAfter(false);
        } else {
          setDropBefore(false);
          setDropAfter(true);
        }
      }}
      onDragLeave={() => {
        setDropBefore(false);
        setDropAfter(false);
      }}
      onDrop={(e) => handleDropZone(e, dropBefore ? 'before' : 'after')}
      className={`relative group/el transition-all rounded-lg ${
        isSelected
          ? 'ring-2 ring-black dark:ring-white ring-offset-2 ring-offset-transparent'
          : 'hover:ring-1 hover:ring-black/60 dark:hover:ring-white/60'
      } ${hiddenFlagged ? 'opacity-45' : ''}`}
    >
      {dropBefore && (
        <div className="absolute -top-1.5 inset-x-0 h-1 bg-black dark:bg-white rounded-full shadow-[0_0_8px_rgba(0,0,0,0.6)] z-30 pointer-events-none" />
      )}
      {dropAfter && (
        <div className="absolute -bottom-1.5 inset-x-0 h-1 bg-black dark:bg-white rounded-full shadow-[0_0_8px_rgba(0,0,0,0.6)] z-30 pointer-events-none" />
      )}

      {/* Floating Element Action Bar */}
      <div
        className={`absolute -top-7 right-0 z-30 flex items-center gap-0.5 px-1.5 py-0.5 rounded-t-lg bg-black text-white border border-white/25 text-[10px] font-bold shadow-md transition-opacity ${
          isSelected ? 'opacity-100' : 'opacity-0 group-hover/el:opacity-100'
        }`}
      >
        <span className="cursor-grab active:cursor-grabbing p-0.5" title="Drag element">
          <GripVertical className="w-3 h-3" />
        </span>
        <span className="uppercase px-1 text-[9px] tracking-wider">{element.type}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            editor?.onDuplicateElement(sectionId, columnId, element.id);
          }}
          title="Duplicate element"
          className="p-0.5 hover:bg-black/20 rounded cursor-pointer"
        >
          <Copy className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            editor?.onToggleElementVisibility(sectionId, columnId, element.id);
          }}
          title={element.visible ? 'Hide element' : 'Show element'}
          className="p-0.5 hover:bg-black/20 rounded cursor-pointer"
        >
          {element.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            editor?.onDeleteElement(sectionId, columnId, element.id);
          }}
          title="Delete element"
          className="p-0.5 hover:bg-red-700 rounded cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>

      {renderInnerContent()}
    </div>
  );
};

export const ColumnDropZone: React.FC<{
  section: BuilderSection;
  column: BuilderColumn;
  colIndex?: number;
  colCount: number;
  globalSettings?: GlobalSiteSettings;
  editor?: EditorHandlers;
  onNavigate?: (target: string) => void;
}> = ({ section, column, colIndex = 0, colCount, globalSettings, editor, onNavigate }) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const isEditor = Boolean(editor);
  const cs = resolveColumnStyle(column, editor?.deviceMode);

  const hasVisualBg = Boolean(
    cs.backgroundImage || cs.backgroundColor || cs.backdropGlass || (cs.borderWidth && cs.borderWidth > 0)
  );
  const isColSelected =
    isEditor && editor?.selectedColumnId === column.id && !editor?.selectedElementId;

  const handleDropEmptyOrAppend = (e: React.DragEvent) => {
    if (!isEditor) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const raw = e.dataTransfer.getData('application/x-cms-drag');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as DragPayload;
      if (payload.kind === 'new-element' && payload.elementType) {
        editor?.onAddElementToColumn(section.id, column.id, payload.elementType);
      } else if (
        payload.kind === 'move-element' &&
        payload.sourceSectionId &&
        payload.sourceColumnId &&
        payload.sourceElementId
      ) {
        editor?.onMoveElement(
          payload.sourceSectionId,
          payload.sourceColumnId,
          payload.sourceElementId,
          section.id,
          column.id,
          column.elements.length
        );
      }
    } catch {
      // Ignore invalid payload
    }
  };

  const defaultPad = hasVisualBg ? 24 : 0;
  const radiusPx = cs.borderRadius ?? (hasVisualBg ? 20 : 12);

  const shadowValue = (() => {
    switch (cs.boxShadow) {
      case 'sm':
        return '0 4px 16px -4px rgba(0, 0, 0, 0.14)';
      case 'md':
        return '0 12px 32px -8px rgba(0, 0, 0, 0.24)';
      case 'lg':
        return '0 22px 48px -12px rgba(0, 0, 0, 0.36)';
      case 'glass':
        return '0 16px 40px -10px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.28)';
      default:
        return undefined;
    }
  })();

  const imgFilters = [
    cs.backgroundBlur ? `blur(${cs.backgroundBlur}px)` : '',
    cs.backgroundBrightness !== undefined && cs.backgroundBrightness !== 100
      ? `brightness(${cs.backgroundBrightness}%)`
      : '',
    cs.backgroundContrast !== undefined && cs.backgroundContrast !== 100
      ? `contrast(${cs.backgroundContrast}%)`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const zoomScale = (cs.backgroundZoom ?? 100) / 100;

  const verticalJustify =
    cs.verticalAlign === 'center'
      ? 'justify-center'
      : cs.verticalAlign === 'bottom'
      ? 'justify-end'
      : 'justify-start';

  const columnBoxStyle: React.CSSProperties = {
    backgroundColor: cs.backgroundColor || undefined,
    minHeight: cs.minHeightPx ? `${cs.minHeightPx}px` : undefined,
    paddingTop: cs.paddingTop !== undefined ? `${cs.paddingTop}px` : defaultPad ? `${defaultPad}px` : undefined,
    paddingBottom: cs.paddingBottom !== undefined ? `${cs.paddingBottom}px` : defaultPad ? `${defaultPad}px` : undefined,
    paddingLeft: cs.paddingLeft !== undefined ? `${cs.paddingLeft}px` : defaultPad ? `${defaultPad}px` : undefined,
    paddingRight: cs.paddingRight !== undefined ? `${cs.paddingRight}px` : defaultPad ? `${defaultPad}px` : undefined,
    borderRadius: radiusPx ? `${radiusPx}px` : undefined,
    borderWidth:
      cs.borderWidth !== undefined
        ? `${cs.borderWidth}px`
        : cs.backdropGlass
        ? '1px'
        : undefined,
    borderColor:
      cs.borderColor ||
      (cs.backdropGlass ? 'rgba(255, 255, 255, 0.28)' : undefined),
    borderStyle:
      (cs.borderWidth && cs.borderWidth > 0) || cs.backdropGlass ? 'solid' : undefined,
    boxShadow: shadowValue,
  };

  const glassBackdropClass = cs.backdropGlass && !cs.backgroundImage ? 'glass-card' : '';
  const hoverLiftClass =
    cs.hoverEffect === 'lift' ? 'hover:-translate-y-1.5 transition-transform duration-300' : '';

  return (
    <div
      onClick={(e) => {
        if (!isEditor) return;
        e.stopPropagation();
        editor?.onSelectColumn?.(section.id, column.id);
      }}
      onDragOver={(e) => {
        if (!isEditor) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDropEmptyOrAppend}
      style={columnBoxStyle}
      className={`group/col relative min-w-0 flex flex-col ${verticalJustify} transition-all ${
        hasVisualBg || isEditor ? 'overflow-hidden' : ''
      } ${glassBackdropClass} ${hoverLiftClass} ${
        isEditor && isDragOver
          ? 'bg-black/10 dark:bg-white/10 ring-2 ring-dashed ring-black dark:ring-white p-2'
          : isColSelected
          ? 'ring-2 ring-black dark:ring-white ring-offset-1 ring-offset-transparent'
          : isEditor && column.elements.length === 0
          ? 'border-2 border-dashed border-neutral-300 dark:border-white/25 p-5 items-center justify-center min-h-[110px]'
          : isEditor
          ? 'hover:ring-1 hover:ring-black/55 dark:hover:ring-white/55'
          : ''
      }`}
    >
      {/* Column Background Image Layer */}
      {cs.backgroundImage && (
        <>
          <img
            src={cs.backgroundImage}
            alt=""
            aria-hidden="true"
            loading="lazy"
            referrerPolicy="no-referrer"
            style={{
              objectFit:
                cs.backgroundSize === 'contain'
                  ? 'contain'
                  : cs.backgroundSize === 'auto'
                  ? 'none'
                  : 'cover',
              objectPosition: `${cs.focalX ?? 50}% ${cs.focalY ?? 50}%`,
              filter: imgFilters || undefined,
              transform: zoomScale !== 1 ? `scale(${zoomScale})` : undefined,
            }}
            className={`absolute inset-0 w-full h-full pointer-events-none transition-transform duration-700 ${
              cs.hoverEffect === 'zoom' && zoomScale === 1 ? 'group-hover/col:scale-105' : ''
            }`}
          />
          <div
            aria-hidden="true"
            style={{
              backgroundColor: hexToRgba(
                cs.backgroundOverlayColor || '#000000',
                cs.backgroundOverlayOpacity ?? 40
              ),
              backdropFilter:
                cs.backdropGlass || (cs.backdropBlur && cs.backdropBlur > 0)
                  ? `blur(${cs.backdropBlur ?? 8}px)`
                  : undefined,
              WebkitBackdropFilter:
                cs.backdropGlass || (cs.backdropBlur && cs.backdropBlur > 0)
                  ? `blur(${cs.backdropBlur ?? 8}px)`
                  : undefined,
            }}
            className="absolute inset-0 pointer-events-none transition-colors duration-300"
          />
        </>
      )}

      {/* Editor Column Selection Pill */}
      {isEditor && (
        <div
          className={`absolute top-1.5 left-1.5 z-30 flex items-center gap-1 transition-opacity ${
            isColSelected ? 'opacity-100' : 'opacity-0 group-hover/col:opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              editor?.onSelectColumn?.(section.id, column.id);
            }}
            title={`Style Column ${colIndex + 1}`}
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 shadow-md cursor-pointer ${
              isColSelected
                ? 'bg-white text-black border border-black/20'
                : 'bg-black/90 text-white hover:bg-white hover:text-black border border-white/25'
            }`}
          >
            <ImageIcon className="w-2.5 h-2.5" />
            <span>Col {colIndex + 1}</span>
          </button>
        </div>
      )}

      {/* Column Content */}
      <div
        className={`relative z-10 flex flex-col gap-3 w-full ${
          column.elements.length === 0 && isEditor ? 'items-center justify-center flex-1' : verticalJustify
        } ${cs.minHeightPx ? 'flex-1' : ''}`}
      >
        {column.elements.length === 0 && isEditor ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                editor?.onAddElementToColumn(section.id, column.id, 'text');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/90 dark:bg-white/10 text-black dark:text-white text-xs font-semibold border border-black/15 dark:border-white/20 hover:border-black dark:hover:border-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{colCount > 1 ? 'Add Widget' : 'Drop Widget Here'}</span>
            </button>
            {editor?.onOpenColumnMediaPicker && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  editor?.onSelectColumn?.(section.id, column.id);
                  editor?.onOpenColumnMediaPicker?.(section.id, column.id);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/85 text-white text-xs font-semibold border border-white/25 hover:bg-white hover:text-black cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{cs.backgroundImage ? 'Change BG' : 'Add BG Photo'}</span>
              </button>
            )}
          </div>
        ) : (
          column.elements.map((el, elIdx) => (
            <CustomElementView
              key={el.id}
              element={el}
              sectionId={section.id}
              columnId={column.id}
              index={elIdx}
              globalSettings={globalSettings}
              editor={editor}
              onNavigate={onNavigate}
            />
          ))
        )}
      </div>
    </div>
  );
};

export const CustomSectionView: React.FC<{
  section: BuilderSection;
  globalSettings?: GlobalSiteSettings;
  editor?: EditorHandlers;
  onNavigate?: (target: string) => void;
}> = ({ section, globalSettings, editor, onNavigate }) => {
  const isEditor = Boolean(editor);
  const cs = section.containerStyle || {};

  if (!isEditor && !section.visible) return null;

  const publicVisibilityClass = !isEditor ? responsiveVisibilityClasses(cs) : '';
  const colCount = Math.max(1, Math.min(4, section.columns.length || 1));

  // Respect simulated deviceMode inside Editor canvas!
  const gridColsClass = (() => {
    if (isEditor && editor?.deviceMode === 'mobile') return 'grid-cols-1';
    if (isEditor && editor?.deviceMode === 'tablet') {
      return colCount >= 2 ? 'grid-cols-2' : 'grid-cols-1';
    }
    if (colCount === 2) return 'grid-cols-1 md:grid-cols-2';
    if (colCount === 3) return 'grid-cols-1 md:grid-cols-3';
    if (colCount === 4) return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
    return 'grid-cols-1';
  })();

  const maxWidthStyle =
    cs.maxWidth === 'full'
      ? '100%'
      : cs.maxWidth || `${globalSettings?.containerMaxWidth || 1280}px`;

  const outerStyle: React.CSSProperties = {
    backgroundColor: cs.backgroundColor || undefined,
    marginTop: cs.marginTop ? `${cs.marginTop}px` : undefined,
    marginBottom: cs.marginBottom ? `${cs.marginBottom}px` : undefined,
    paddingTop: cs.paddingTop !== undefined ? `${cs.paddingTop}px` : '48px',
    paddingBottom: cs.paddingBottom !== undefined ? `${cs.paddingBottom}px` : '48px',
    minHeight: cs.minHeightPx ? `${cs.minHeightPx}px` : undefined,
    borderWidth: cs.borderWidth ? `${cs.borderWidth}px` : undefined,
    borderColor: cs.borderColor || undefined,
    borderRadius: cs.borderRadius ? `${cs.borderRadius}px` : undefined,
  };

  return (
    <section
      style={outerStyle}
      className={`relative overflow-hidden transition-colors ${publicVisibilityClass}`}
    >
      {cs.backgroundImage && (
        <>
          <img
            src={cs.backgroundImage}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
          />
          <div
            aria-hidden="true"
            style={{
              backgroundColor: `rgba(0, 0, 0, ${((cs.backgroundOverlayOpacity ?? 45) / 100).toFixed(2)})`,
            }}
            className="absolute inset-0 pointer-events-none"
          />
        </>
      )}

      <div
        style={{ maxWidth: maxWidthStyle }}
        className="mx-auto px-4 sm:px-6 lg:px-8 relative z-10"
      >
        <div
          style={{ gap: cs.columnGap !== undefined ? `${cs.columnGap}px` : '24px' }}
          className={`grid ${gridColsClass} items-stretch`}
        >
          {section.columns.map((col, colIdx) => (
            <ColumnDropZone
              key={col.id}
              section={section}
              column={col}
              colIndex={colIdx}
              colCount={colCount}
              globalSettings={globalSettings}
              editor={editor}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

export const EditorSectionChrome: React.FC<{
  section: BuilderSection;
  index: number;
  total: number;
  editor: EditorHandlers;
  children: React.ReactNode;
}> = ({ section, index, total, editor, children }) => {
  const isSelected = editor.selectedSectionId === section.id && !editor.selectedElementId;
  const isFocused = editor.focusedSectionId === section.id;
  const hiddenForDevice =
    !section.visible || isHiddenForDevice(section.containerStyle || {}, editor.deviceMode);

  return (
    <div
      id={`cms-editor-sec-${section.id}`}
      onClick={(e) => {
        e.stopPropagation();
        editor.onSelectSection(section.id);
      }}
      className={`relative group/sec transition-all ${
        isSelected || isFocused
          ? 'ring-2 ring-inset ring-black dark:ring-white'
          : 'hover:ring-1 hover:ring-inset hover:ring-black/55 dark:hover:ring-white/55'
      } ${hiddenForDevice ? 'opacity-45' : ''}`}
    >
      {/* Elementor-style top section tab */}
      <div className="sticky top-2 z-40 flex justify-center -mb-8 pointer-events-none">
        <div
          className={`pointer-events-auto flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/95 text-white border border-white/40 shadow-xl text-[11px] font-bold transition-opacity ${
            isSelected || isFocused ? 'opacity-100' : 'opacity-0 group-hover/sec:opacity-100'
          }`}
        >
          <span className="px-1.5 text-white truncate max-w-[140px]">{section.label}</span>
          {editor.onToggleFocusSection && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                editor.onToggleFocusSection?.(section.id);
              }}
              title={isFocused ? 'Show All Sections' : 'Edit Only This Section in Preview'}
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                isFocused
                  ? 'bg-white text-black'
                  : 'bg-white/15 hover:bg-white hover:text-black text-white'
              }`}
            >
              {isFocused ? (
                <>
                  <Minimize2 className="w-3 h-3" />
                  <span>Show All</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3 h-3" />
                  <span>Edit Only This</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              editor.onMoveSectionUp(section.id);
            }}
            disabled={index === 0}
            title="Move Section Up"
            className="p-1 hover:bg-white/15 rounded disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              editor.onMoveSectionDown(section.id);
            }}
            disabled={index === total - 1}
            title="Move Section Down"
            className="p-1 hover:bg-white/15 rounded disabled:opacity-30 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              editor.onDuplicateSection(section.id);
            }}
            title="Duplicate Section"
            className="p-1 hover:bg-white/15 rounded cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              editor.onToggleSectionVisibility(section.id);
            }}
            title={section.visible ? 'Hide Section' : 'Show Section'}
            className="p-1 hover:bg-white/15 rounded cursor-pointer"
          >
            {section.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              editor.onDeleteSection(section.id);
            }}
            title="Delete Section"
            className="p-1 hover:bg-red-600 rounded cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {children}
    </div>
  );
};
