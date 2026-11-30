import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  Image as ImageIcon,
  Layers,
  Monitor,
  Tablet,
  Smartphone,
  Sliders,
  Type,
  Palette,
  Link as LinkIcon,
  ExternalLink,
  Trash2,
  Copy,
  Crop,
  Plus,
  ArrowUp,
  ArrowDown,
  Maximize2,
  Minimize2,
  Sparkles,
} from 'lucide-react';
import {
  BuilderColumn,
  BuilderElement,
  BuilderSection,
  ColumnStyleProps,
  ContactSectionData,
  DeviceMode,
  GlobalSiteSettings,
  WhyChooseUsItem,
  WhyChooseUsSectionData,
} from '../../types/cmsBuilder';
import { useWhyChooseUs } from '../../hooks/useSupabaseData';

interface PropertiesInspectorProps {
  selectedSection: BuilderSection | null;
  selectedColumnId: string | null;
  selectedColumn?: BuilderColumn | null;
  selectedElement: BuilderElement | null;
  activeSystemPart?: string | null;
  isSectionFocused?: boolean;
  deviceMode: DeviceMode;
  globalSettings: GlobalSiteSettings;
  onSelectColumn?: (columnId: string | null) => void;
  onToggleFocusSection?: () => void;
  onUpdateColumnStyle?: (styleUpdates: Record<string, any>) => void;
  onUpdateElement: (updates: Partial<BuilderElement>) => void;
  onUpdateElementStyle: (styleUpdates: Record<string, any>) => void;
  onUpdateSection: (updates: Partial<BuilderSection>) => void;
  onUpdateSectionContainerStyle: (styleUpdates: Record<string, any>) => void;
  onUpdateSectionData?: (updates: Record<string, any>) => void;
  onChangeSectionColumnCount: (count: number) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onOpenMediaPicker: (
    target: 'element-image' | 'section-bg' | 'column-bg' | 'why-photo-1' | 'why-photo-2' | 'why-photo-3'
  ) => void;
}

const FONT_OPTIONS = [
  'Poppins',
  'Inter',
  'Playfair Display',
  'Montserrat',
  'DM Sans',
  'Plus Jakarta Sans',
  'Georgia',
  'system-ui',
];

const BRAND_SWATCHES = [
  '#000000',
  '#171717',
  '#404040',
  '#737373',
  '#A3A3A3',
  '#D4D4D4',
  '#F5F5F5',
  '#FFFFFF',
];

const COLUMN_LOOK_PRESETS: { label: string; style: Partial<ColumnStyleProps> }[] = [
  {
    label: 'Moody Dark Glass',
    style: {
      backgroundOverlayColor: '#000000',
      backgroundOverlayOpacity: 55,
      backgroundBlur: 0,
      backgroundBrightness: 90,
      backgroundContrast: 108,
      backdropGlass: true,
      backdropBlur: 6,
      borderRadius: 24,
      boxShadow: 'glass',
      hoverEffect: 'zoom',
    },
  },
  {
    label: 'Smoked Charcoal Frost',
    style: {
      backgroundOverlayColor: '#262626',
      backgroundOverlayOpacity: 42,
      backgroundBlur: 2,
      backgroundBrightness: 95,
      backgroundContrast: 105,
      backdropGlass: true,
      backdropBlur: 10,
      borderRadius: 24,
      boxShadow: 'glass',
      hoverEffect: 'lift',
    },
  },
  {
    label: 'Bright Airy Frost',
    style: {
      backgroundOverlayColor: '#FFFFFF',
      backgroundOverlayOpacity: 58,
      backgroundBlur: 4,
      backgroundBrightness: 105,
      backgroundContrast: 98,
      backdropGlass: true,
      backdropBlur: 12,
      borderRadius: 24,
      boxShadow: 'glass',
      hoverEffect: 'lift',
    },
  },
  {
    label: 'Crisp Photo',
    style: {
      backgroundOverlayColor: '#000000',
      backgroundOverlayOpacity: 20,
      backgroundBlur: 0,
      backgroundBrightness: 100,
      backgroundContrast: 105,
      backdropGlass: false,
      backdropBlur: 0,
      borderRadius: 20,
      boxShadow: 'md',
      hoverEffect: 'zoom',
    },
  },
];

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({
  selectedSection,
  selectedColumnId,
  selectedColumn,
  selectedElement,
  activeSystemPart,
  isSectionFocused,
  deviceMode,
  onSelectColumn,
  onToggleFocusSection,
  onUpdateColumnStyle,
  onUpdateElement,
  onUpdateElementStyle,
  onUpdateSection,
  onUpdateSectionContainerStyle,
  onUpdateSectionData,
  onChangeSectionColumnCount,
  onDuplicateSelected,
  onDeleteSelected,
  onOpenMediaPicker,
}) => {
  const [subTab, setSubTab] = useState<'content' | 'style' | 'layout'>('content');
  const [colSubTab, setColSubTab] = useState<'photo' | 'look' | 'layout'>('photo');
  const { data: liveWhyData } = useWhyChooseUs();

  if (!selectedSection) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center text-gray-400">
        <Sliders className="w-10 h-10 mb-3 opacity-30" />
        <p className="text-sm font-semibold text-gray-700">No Element Selected</p>
        <p className="text-xs text-gray-500 mt-1 max-w-[220px]">
          Click any heading, image, button, card, or section directly on the website canvas to inspect and customize it.
        </p>
      </div>
    );
  }

  // =========================================================================
  // 1. ELEMENT INSPECTOR
  // =========================================================================
  if (selectedElement) {
    const baseStyle = selectedElement.style || {};
    const activeStyle =
      deviceMode === 'desktop'
        ? baseStyle
        : { ...baseStyle, ...(baseStyle.responsive?.[deviceMode] || {}) };

    const setDeviceAwareStyle = (key: string, value: any) => {
      if (deviceMode === 'desktop') {
        onUpdateElementStyle({ [key]: value });
      } else {
        const prevResp = baseStyle.responsive || {};
        const prevDevice = prevResp[deviceMode] || {};
        onUpdateElementStyle({
          responsive: {
            ...prevResp,
            [deviceMode]: {
              ...prevDevice,
              [key]: value,
            },
          },
        });
      }
    };

    return (
      <div className="flex flex-col h-full bg-white text-neutral-900">
        {/* Inspector Header */}
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-gray-50/70">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-black">
              Edit {selectedElement.type}
            </span>
            <p className="text-xs text-gray-500 truncate">
              {selectedSection.label} •{' '}
              <span className="capitalize font-semibold text-gray-700">{deviceMode}</span>
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onDuplicateSelected}
              title="Duplicate"
              className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-600 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDeleteSelected}
              title="Delete"
              className="p-1.5 rounded-lg hover:bg-red-100 text-red-600 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-3 border-b border-gray-200 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSubTab('content')}
            className={`py-2.5 flex items-center justify-center gap-1.5 cursor-pointer ${
              subTab === 'content'
                ? 'border-b-2 border-black text-black'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Content</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('style')}
            className={`py-2.5 flex items-center justify-center gap-1.5 cursor-pointer ${
              subTab === 'style'
                ? 'border-b-2 border-black text-black'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Style</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('layout')}
            className={`py-2.5 flex items-center justify-center gap-1.5 cursor-pointer ${
              subTab === 'layout'
                ? 'border-b-2 border-black text-black'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Spacing</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* CONTENT TAB */}
          {subTab === 'content' && (
            <>
              {(selectedElement.type === 'heading' || selectedElement.type === 'text') && (
                <>
                  {selectedElement.type === 'heading' && (
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        HTML Tag
                      </label>
                      <select
                        value={selectedElement.headingTag || 'h2'}
                        onChange={(e) =>
                          onUpdateElement({ headingTag: e.target.value as any })
                        }
                        className="w-full border border-gray-300 rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-black"
                      >
                        <option value="h1">H1 — Page Title</option>
                        <option value="h2">H2 — Section Heading</option>
                        <option value="h3">H3 — Subheading</option>
                        <option value="h4">H4 — Small Heading</option>
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Text Content
                    </label>
                    <textarea
                      rows={selectedElement.type === 'heading' ? 3 : 5}
                      value={selectedElement.text || ''}
                      onChange={(e) => onUpdateElement({ text: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
                    />
                  </div>

                  <div className="pt-2 border-t border-gray-100 space-y-2">
                    <label className="flex items-center gap-1.5 font-bold text-gray-600 uppercase text-[10px]">
                      <LinkIcon className="w-3 h-3" />
                      <span>Hyperlink (Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={selectedElement.href || ''}
                      onChange={(e) => onUpdateElement({ href: e.target.value })}
                      placeholder="e.g. #packages or https://..."
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                    <label className="flex items-center gap-2 text-gray-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedElement.openInNewTab)}
                        onChange={(e) => onUpdateElement({ openInNewTab: e.target.checked })}
                      />
                      <span>Open link in new tab</span>
                    </label>
                  </div>
                </>
              )}

              {selectedElement.type === 'image' && (
                <>
                  <div className="space-y-2">
                    <label className="block font-bold text-gray-600 uppercase text-[10px]">
                      Selected Image
                    </label>
                    <div className="relative aspect-video rounded-xl overflow-hidden bg-gray-100 border border-gray-200">
                      {selectedElement.src ? (
                        <img
                          src={selectedElement.src}
                          alt={selectedElement.alt || ''}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-400">
                          <ImageIcon className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenMediaPicker('element-image')}
                      className="w-full py-2 rounded-lg bg-black hover:bg-neutral-800 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>Choose / Upload from Media Library</span>
                    </button>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Image URL
                    </label>
                    <input
                      type="text"
                      value={selectedElement.src || ''}
                      onChange={(e) => onUpdateElement({ src: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Alt Text (Accessibility & SEO)
                    </label>
                    <input
                      type="text"
                      value={selectedElement.alt || ''}
                      onChange={(e) => onUpdateElement({ alt: e.target.value })}
                      placeholder="Describe the image..."
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Click Destination URL (Optional)
                    </label>
                    <input
                      type="text"
                      value={selectedElement.href || ''}
                      onChange={(e) => onUpdateElement({ href: e.target.value })}
                      placeholder="#packages or /safari-guide"
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>
                </>
              )}

              {selectedElement.type === 'button' && (
                <>
                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Button Text
                    </label>
                    <input
                      type="text"
                      value={selectedElement.buttonLabel || ''}
                      onChange={(e) => onUpdateElement({ buttonLabel: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 font-semibold outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Destination URL
                    </label>
                    <input
                      type="text"
                      value={selectedElement.href || ''}
                      onChange={(e) => onUpdateElement({ href: e.target.value })}
                      placeholder="#packages, /custom-page, or https://..."
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {['#packages', '#experiences', '#events', '#contact'].map((anchor) => (
                        <button
                          key={anchor}
                          type="button"
                          onClick={() => onUpdateElement({ href: anchor })}
                          className="px-2 py-0.5 rounded bg-gray-100 hover:bg-neutral-200 text-gray-600 hover:text-black text-[10px] font-semibold cursor-pointer"
                        >
                          {anchor}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-gray-600 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedElement.openInNewTab)}
                      onChange={(e) => onUpdateElement({ openInNewTab: e.target.checked })}
                    />
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in new tab</span>
                  </label>
                </>
              )}

              {selectedElement.type === 'card' && (
                <>
                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Badge / Tag
                    </label>
                    <input
                      type="text"
                      value={selectedElement.cardBadge || ''}
                      onChange={(e) => onUpdateElement({ cardBadge: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Card Title
                    </label>
                    <input
                      type="text"
                      value={selectedElement.cardTitle || ''}
                      onChange={(e) => onUpdateElement({ cardTitle: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 font-semibold outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Card Description
                    </label>
                    <textarea
                      rows={4}
                      value={selectedElement.cardDesc || ''}
                      onChange={(e) => onUpdateElement({ cardDesc: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Card Header Image (Optional)
                    </label>
                    <button
                      type="button"
                      onClick={() => onOpenMediaPicker('element-image')}
                      className="w-full py-2 rounded-lg border border-gray-300 hover:border-black text-gray-700 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4 text-black" />
                      <span>{selectedElement.src ? 'Change Card Image' : 'Add Card Image'}</span>
                    </button>
                  </div>
                </>
              )}

              {selectedElement.type === 'spacer' && (
                <>
                  <div>
                    <div className="flex justify-between mb-1">
                      <label className="font-bold text-gray-600 uppercase text-[10px]">
                        Spacer Height
                      </label>
                      <span className="font-mono text-gray-700">{activeStyle.heightPx ?? 32}px</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={160}
                      value={activeStyle.heightPx ?? 32}
                      onChange={(e) => setDeviceAwareStyle('heightPx', Number(e.target.value))}
                      className="w-full accent-black"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-gray-700 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedElement.showDivider)}
                      onChange={(e) => onUpdateElement({ showDivider: e.target.checked })}
                    />
                    <span>Show Horizontal Divider Line</span>
                  </label>
                </>
              )}
            </>
          )}

          {/* STYLE TAB */}
          {subTab === 'style' && (
            <>
              {(selectedElement.type === 'heading' || selectedElement.type === 'text') && (
                <>
                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                      Font Family
                    </label>
                    <select
                      value={activeStyle.fontFamily || 'Poppins'}
                      onChange={(e) => setDeviceAwareStyle('fontFamily', e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-2.5 py-2 outline-none"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label className="font-bold text-gray-600 uppercase text-[10px]">
                        Font Size ({deviceMode})
                      </label>
                      <span className="font-mono">{activeStyle.fontSize || 18}px</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={76}
                      value={activeStyle.fontSize || (selectedElement.type === 'heading' ? 36 : 16)}
                      onChange={(e) => setDeviceAwareStyle('fontSize', Number(e.target.value))}
                      className="w-full accent-black"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Weight
                      </label>
                      <select
                        value={activeStyle.fontWeight || '700'}
                        onChange={(e) => setDeviceAwareStyle('fontWeight', e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                      >
                        <option value="400">Regular (400)</option>
                        <option value="500">Medium (500)</option>
                        <option value="600">Semibold (600)</option>
                        <option value="700">Bold (700)</option>
                        <option value="800">ExtraBold (800)</option>
                        <option value="900">Black (900)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Line Height
                      </label>
                      <input
                        type="number"
                        step="0.05"
                        min={0.9}
                        max={2.4}
                        value={activeStyle.lineHeight ?? 1.4}
                        onChange={(e) => setDeviceAwareStyle('lineHeight', Number(e.target.value))}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1.5">
                      Text Color
                    </label>
                    <div className="flex items-center gap-2 mb-2">
                      <input
                        type="color"
                        value={activeStyle.color || '#000000'}
                        onChange={(e) => setDeviceAwareStyle('color', e.target.value)}
                        className="w-9 h-9 rounded-lg border border-gray-200 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={activeStyle.color || ''}
                        placeholder="Theme default"
                        onChange={(e) => setDeviceAwareStyle('color', e.target.value)}
                        className="flex-1 border border-gray-300 rounded-lg px-2.5 py-1.5"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {BRAND_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setDeviceAwareStyle('color', hex)}
                          style={{ backgroundColor: hex }}
                          className="w-5 h-5 rounded-full border border-gray-300 cursor-pointer"
                          title={hex}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}

              {selectedElement.type === 'image' && (
                <>
                  <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                    <div className="flex items-center gap-1.5 font-bold text-gray-700 text-[11px] uppercase">
                      <Crop className="w-3.5 h-3.5 text-black" />
                      <span>Crop & Reposition</span>
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <span>Focal Horizontal (X)</span>
                        <span className="font-mono">{activeStyle.focalX ?? 50}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={activeStyle.focalX ?? 50}
                        onChange={(e) => setDeviceAwareStyle('focalX', Number(e.target.value))}
                        className="w-full accent-black"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <span>Focal Vertical (Y)</span>
                        <span className="font-mono">{activeStyle.focalY ?? 50}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={activeStyle.focalY ?? 50}
                        onChange={(e) => setDeviceAwareStyle('focalY', Number(e.target.value))}
                        className="w-full accent-black"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <span>Zoom Crop</span>
                        <span className="font-mono">{activeStyle.zoom ?? 100}%</span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={200}
                        value={activeStyle.zoom ?? 100}
                        onChange={(e) => setDeviceAwareStyle('zoom', Number(e.target.value))}
                        className="w-full accent-black"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Aspect Ratio
                      </label>
                      <select
                        value={activeStyle.aspectRatio || '16/9'}
                        onChange={(e) => setDeviceAwareStyle('aspectRatio', e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                      >
                        <option value="auto">Original</option>
                        <option value="16/9">16:9 Wide</option>
                        <option value="4/3">4:3 Classic</option>
                        <option value="1/1">1:1 Square</option>
                        <option value="3/4">3:4 Portrait</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Image Fit
                      </label>
                      <select
                        value={activeStyle.objectFit || 'cover'}
                        onChange={(e) => setDeviceAwareStyle('objectFit', e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                      >
                        <option value="cover">Cover (Fill)</option>
                        <option value="contain">Contain (Fit)</option>
                        <option value="fill">Stretch</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label className="font-bold text-gray-600 uppercase text-[10px]">
                        Width ({deviceMode})
                      </label>
                      <span className="font-mono">{activeStyle.widthPercent ?? 100}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={activeStyle.widthPercent ?? 100}
                      onChange={(e) => setDeviceAwareStyle('widthPercent', Number(e.target.value))}
                      className="w-full accent-black"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label className="font-bold text-gray-600 uppercase text-[10px]">
                        Border Radius
                      </label>
                      <span className="font-mono">{activeStyle.borderRadius ?? 16}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={120}
                      value={activeStyle.borderRadius ?? 16}
                      onChange={(e) => setDeviceAwareStyle('borderRadius', Number(e.target.value))}
                      className="w-full accent-black"
                    />
                  </div>
                </>
              )}

              {selectedElement.type === 'button' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Style Variant
                      </label>
                      <select
                        value={activeStyle.buttonVariant || 'solid'}
                        onChange={(e) => setDeviceAwareStyle('buttonVariant', e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                      >
                        <option value="solid">Solid Fill</option>
                        <option value="outline">Outline</option>
                        <option value="glass">Frosted Glass</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Button Size
                      </label>
                      <select
                        value={activeStyle.buttonSize || 'md'}
                        onChange={(e) => setDeviceAwareStyle('buttonSize', e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                      >
                        <option value="sm">Small</option>
                        <option value="md">Medium</option>
                        <option value="lg">Large</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Button Color
                      </label>
                      <input
                        type="color"
                        value={activeStyle.backgroundColor || '#000000'}
                        onChange={(e) => setDeviceAwareStyle('backgroundColor', e.target.value)}
                        className="w-full h-9 rounded-lg border border-gray-200 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                        Text Color
                      </label>
                      <input
                        type="color"
                        value={activeStyle.color || '#FFFFFF'}
                        onChange={(e) => setDeviceAwareStyle('color', e.target.value)}
                        className="w-full h-9 rounded-lg border border-gray-200 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label className="font-bold text-gray-600 uppercase text-[10px]">
                        Corner Radius
                      </label>
                      <span className="font-mono">{activeStyle.borderRadius ?? 12}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={activeStyle.borderRadius ?? 12}
                      onChange={(e) => setDeviceAwareStyle('borderRadius', Number(e.target.value))}
                      className="w-full accent-black"
                    />
                  </div>

                  <label className="flex items-center gap-2 font-semibold text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeStyle.fullWidth)}
                      onChange={(e) => setDeviceAwareStyle('fullWidth', e.target.checked)}
                    />
                    <span>Full Width Button</span>
                  </label>
                </>
              )}

              {/* Shared Alignment Control */}
              {selectedElement.type !== 'spacer' && (
                <div className="pt-2 border-t border-gray-100">
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1.5">
                    Alignment ({deviceMode})
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['left', 'center', 'right'] as const).map((align) => (
                      <button
                        key={align}
                        type="button"
                        onClick={() => setDeviceAwareStyle('textAlign', align)}
                        className={`py-2 rounded-lg border flex items-center justify-center cursor-pointer ${
                          (activeStyle.textAlign || 'left') === align
                            ? 'border-black bg-neutral-100 text-black'
                            : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {align === 'left' ? (
                          <AlignLeft className="w-4 h-4" />
                        ) : align === 'center' ? (
                          <AlignCenter className="w-4 h-4" />
                        ) : (
                          <AlignRight className="w-4 h-4" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* LAYOUT & SPACING TAB */}
          {subTab === 'layout' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Margin Top (px)
                  </label>
                  <input
                    type="number"
                    value={activeStyle.marginTop ?? 0}
                    onChange={(e) => setDeviceAwareStyle('marginTop', Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Margin Bottom (px)
                  </label>
                  <input
                    type="number"
                    value={activeStyle.marginBottom ?? 12}
                    onChange={(e) => setDeviceAwareStyle('marginBottom', Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-gray-100 space-y-2">
                <label className="block font-bold text-gray-600 uppercase text-[10px]">
                  Responsive Visibility
                </label>
                <label className="flex items-center justify-between p-2 rounded-lg bg-gray-50 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <Monitor className="w-3.5 h-3.5 text-gray-500" />
                    <span>Hide on Desktop</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(baseStyle.hideOnDesktop)}
                    onChange={(e) => onUpdateElementStyle({ hideOnDesktop: e.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between p-2 rounded-lg bg-gray-50 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <Tablet className="w-3.5 h-3.5 text-gray-500" />
                    <span>Hide on Tablet</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(baseStyle.hideOnTablet)}
                    onChange={(e) => onUpdateElementStyle({ hideOnTablet: e.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between p-2 rounded-lg bg-gray-50 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <Smartphone className="w-3.5 h-3.5 text-gray-500" />
                    <span>Hide on Mobile</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(baseStyle.hideOnMobile)}
                    onChange={(e) => onUpdateElementStyle({ hideOnMobile: e.target.checked })}
                  />
                </label>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. COLUMN BACKGROUND & APPEARANCE INSPECTOR
  // =========================================================================
  if (selectedColumn && selectedColumnId && onUpdateColumnStyle) {
    const colIndex = selectedSection.columns.findIndex((c) => c.id === selectedColumnId);
    const colBaseStyle = selectedColumn.style || {};
    const colActiveStyle: ColumnStyleProps =
      deviceMode === 'desktop'
        ? colBaseStyle
        : { ...colBaseStyle, ...(colBaseStyle.responsive?.[deviceMode] || {}) };

    const setColDeviceAwareStyle = (key: string, value: any) => {
      if (deviceMode === 'desktop') {
        onUpdateColumnStyle({ [key]: value });
      } else {
        const prevResp = colBaseStyle.responsive || {};
        const prevDev = prevResp[deviceMode] || {};
        onUpdateColumnStyle({
          responsive: {
            ...prevResp,
            [deviceMode]: {
              ...prevDev,
              [key]: value,
            },
          },
        });
      }
    };

    const previewOverlayColor = (() => {
      const hex = (colBaseStyle.backgroundOverlayColor || '#000000').replace('#', '');
      const op = ((colBaseStyle.backgroundOverlayOpacity ?? 40) / 100).toFixed(2);
      if (/^[0-9a-fA-F]{6}$/.test(hex)) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        return `rgba(${r},${g},${b},${op})`;
      }
      return `rgba(0,0,0,${op})`;
    })();

    return (
      <div className="flex flex-col h-full bg-white text-neutral-900">
        {/* Column Inspector Header */}
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-neutral-100">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-black flex items-center gap-1">
              <ImageIcon className="w-3 h-3" />
              <span>Column {colIndex + 1} Design</span>
            </span>
            <p className="text-xs font-bold text-gray-900 truncate mt-0.5">
              {selectedSection.label} • <span className="capitalize text-gray-600">{deviceMode}</span>
            </p>
          </div>
          {onSelectColumn && (
            <button
              type="button"
              onClick={() => onSelectColumn(null)}
              className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 hover:border-black text-[11px] font-bold text-gray-700 hover:text-black cursor-pointer"
            >
              Section Settings
            </button>
          )}
        </div>

        {/* Quick Column Switcher */}
        {selectedSection.columns.length > 1 && onSelectColumn && (
          <div className="px-4 py-2 border-b border-gray-100 bg-gray-50/70 flex items-center gap-1.5 overflow-x-auto">
            {selectedSection.columns.map((c, idx) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectColumn(c.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                  c.id === selectedColumnId
                    ? 'bg-black text-white shadow-sm'
                    : 'bg-white border border-gray-200 text-gray-600 hover:border-black'
                }`}
              >
                <span>Col {idx + 1}</span>
                {c.style?.backgroundImage && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Has BG Image" />
                )}
              </button>
            ))}
          </div>
        )}

        {/* Column Sub-Tabs */}
        <div className="grid grid-cols-3 border-b border-gray-200 text-xs font-bold">
          <button
            type="button"
            onClick={() => setColSubTab('photo')}
            className={`py-2.5 flex items-center justify-center gap-1 cursor-pointer ${
              colSubTab === 'photo'
                ? 'border-b-2 border-black text-black'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Picture</span>
          </button>
          <button
            type="button"
            onClick={() => setColSubTab('look')}
            className={`py-2.5 flex items-center justify-center gap-1 cursor-pointer ${
              colSubTab === 'look'
                ? 'border-b-2 border-black text-black'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Look & FX</span>
          </button>
          <button
            type="button"
            onClick={() => setColSubTab('layout')}
            className={`py-2.5 flex items-center justify-center gap-1 cursor-pointer ${
              colSubTab === 'layout'
                ? 'border-b-2 border-black text-black'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Size & Box</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Live Column Background Preview */}
          <div
            style={{
              borderRadius: `${colBaseStyle.borderRadius ?? 20}px`,
              backgroundColor: colBaseStyle.backgroundColor || '#000000',
            }}
            className="relative h-28 overflow-hidden border border-gray-200 shadow-inner flex items-center justify-center text-center p-3"
          >
            {colBaseStyle.backgroundImage ? (
              <>
                <img
                  src={colBaseStyle.backgroundImage}
                  alt=""
                  style={{
                    objectFit:
                      colBaseStyle.backgroundSize === 'contain'
                        ? 'contain'
                        : colBaseStyle.backgroundSize === 'auto'
                        ? 'none'
                        : 'cover',
                    objectPosition: `${colBaseStyle.focalX ?? 50}% ${colBaseStyle.focalY ?? 50}%`,
                    filter: `blur(${colBaseStyle.backgroundBlur ?? 0}px) brightness(${
                      colBaseStyle.backgroundBrightness ?? 100
                    }%) contrast(${colBaseStyle.backgroundContrast ?? 100}%)`,
                    transform: `scale(${(colBaseStyle.backgroundZoom ?? 100) / 100})`,
                  }}
                  className="absolute inset-0 w-full h-full"
                />
                <div
                  style={{
                    backgroundColor: previewOverlayColor,
                    backdropFilter: colBaseStyle.backdropGlass
                      ? `blur(${colBaseStyle.backdropBlur ?? 8}px)`
                      : undefined,
                  }}
                  className="absolute inset-0"
                />
              </>
            ) : (
              <span className="text-[11px] text-gray-400 relative z-10">
                No background photo yet
              </span>
            )}
            <span className="relative z-10 text-[11px] font-bold text-white drop-shadow">
              Column {colIndex + 1} Preview
            </span>
          </div>

          {colSubTab === 'photo' && (
            <>
              <div className="space-y-2">
                <label className="block font-bold text-gray-600 uppercase text-[10px]">
                  Column Background Image
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenMediaPicker('column-bg')}
                    className="flex-1 py-2.5 rounded-xl bg-black hover:bg-neutral-800 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>
                      {colBaseStyle.backgroundImage ? 'Change BG Picture' : 'Upload / Pick Picture'}
                    </span>
                  </button>
                  {colBaseStyle.backgroundImage && (
                    <button
                      type="button"
                      onClick={() => onUpdateColumnStyle({ backgroundImage: '' })}
                      className="px-3 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 font-semibold cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={colBaseStyle.backgroundImage || ''}
                  onChange={(e) => onUpdateColumnStyle({ backgroundImage: e.target.value })}
                  placeholder="Or paste background image URL..."
                  className="w-full border border-gray-300 rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-black"
                />
              </div>

              {/* 1-Click Visual Presets */}
              <div className="pt-2 border-t border-gray-100 space-y-2">
                <label className="block font-bold text-gray-600 uppercase text-[10px]">
                  1-Click Look Presets
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {COLUMN_LOOK_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onUpdateColumnStyle(preset.style)}
                      className="px-2.5 py-2 rounded-lg border border-gray-200 hover:border-black hover:bg-neutral-100 text-[11px] font-semibold text-gray-700 text-left cursor-pointer transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Image Framing */}
              <div className="pt-2 border-t border-gray-100 space-y-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Image Fit
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'cover', label: 'Cover' },
                        { id: 'contain', label: 'Contain' },
                        { id: 'auto', label: 'Original' },
                      ] as const
                    ).map((fit) => (
                      <button
                        key={fit.id}
                        type="button"
                        onClick={() => onUpdateColumnStyle({ backgroundSize: fit.id })}
                        className={`py-1.5 rounded-lg border font-semibold cursor-pointer ${
                          (colBaseStyle.backgroundSize || 'cover') === fit.id
                            ? 'border-black bg-neutral-100 text-black'
                            : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {fit.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="font-semibold text-gray-600">Focus X</span>
                      <span className="font-mono">{colBaseStyle.focalX ?? 50}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={colBaseStyle.focalX ?? 50}
                      onChange={(e) => onUpdateColumnStyle({ focalX: Number(e.target.value) })}
                      className="w-full accent-black"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="font-semibold text-gray-600">Focus Y</span>
                      <span className="font-mono">{colBaseStyle.focalY ?? 50}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={colBaseStyle.focalY ?? 50}
                      onChange={(e) => onUpdateColumnStyle({ focalY: Number(e.target.value) })}
                      className="w-full accent-black"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-semibold text-gray-600">Zoom Scale</span>
                    <span className="font-mono">{colBaseStyle.backgroundZoom ?? 100}%</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={200}
                    value={colBaseStyle.backgroundZoom ?? 100}
                    onChange={(e) => onUpdateColumnStyle({ backgroundZoom: Number(e.target.value) })}
                    className="w-full accent-black"
                  />
                </div>
              </div>
            </>
          )}

          {colSubTab === 'look' && (
            <>
              {/* Overlay Tint & Opacity */}
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                <p className="font-bold text-gray-700 text-[10px] uppercase tracking-wider">
                  Color Overlay & Readability Dim
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={colBaseStyle.backgroundOverlayColor || '#000000'}
                    onChange={(e) =>
                      onUpdateColumnStyle({ backgroundOverlayColor: e.target.value })
                    }
                    className="w-9 h-9 rounded-lg border border-gray-200 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={colBaseStyle.backgroundOverlayColor || '#000000'}
                    onChange={(e) =>
                      onUpdateColumnStyle({ backgroundOverlayColor: e.target.value })
                    }
                    className="flex-1 border border-gray-300 rounded-lg px-2.5 py-1.5 bg-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BRAND_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateColumnStyle({ backgroundOverlayColor: hex })}
                      style={{ backgroundColor: hex }}
                      className="w-5 h-5 rounded-full border border-gray-300 cursor-pointer"
                      title={hex}
                    />
                  ))}
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-semibold text-gray-600">Overlay Opacity</span>
                    <span className="font-mono">{colBaseStyle.backgroundOverlayOpacity ?? 40}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    value={colBaseStyle.backgroundOverlayOpacity ?? 40}
                    onChange={(e) =>
                      onUpdateColumnStyle({ backgroundOverlayOpacity: Number(e.target.value) })
                    }
                    className="w-full accent-black"
                  />
                </div>
              </div>

              {/* Photo Blur, Brightness & Contrast */}
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                <p className="font-bold text-gray-700 text-[10px] uppercase tracking-wider">
                  Photo Filters & Mood
                </p>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-semibold text-gray-600">Photo Blur</span>
                    <span className="font-mono">{colBaseStyle.backgroundBlur ?? 0}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={colBaseStyle.backgroundBlur ?? 0}
                    onChange={(e) =>
                      onUpdateColumnStyle({ backgroundBlur: Number(e.target.value) })
                    }
                    className="w-full accent-black"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-semibold text-gray-600">Brightness</span>
                    <span className="font-mono">{colBaseStyle.backgroundBrightness ?? 100}%</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={150}
                    value={colBaseStyle.backgroundBrightness ?? 100}
                    onChange={(e) =>
                      onUpdateColumnStyle({ backgroundBrightness: Number(e.target.value) })
                    }
                    className="w-full accent-black"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-semibold text-gray-600">Contrast</span>
                    <span className="font-mono">{colBaseStyle.backgroundContrast ?? 100}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={150}
                    value={colBaseStyle.backgroundContrast ?? 100}
                    onChange={(e) =>
                      onUpdateColumnStyle({ backgroundContrast: Number(e.target.value) })
                    }
                    className="w-full accent-black"
                  />
                </div>
              </div>

              {/* Frosted Glass & Background Fill */}
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-bold text-gray-700">Frosted Glass Surface</span>
                  <input
                    type="checkbox"
                    checked={Boolean(colBaseStyle.backdropGlass)}
                    onChange={(e) => onUpdateColumnStyle({ backdropGlass: e.target.checked })}
                    className="accent-black w-4 h-4"
                  />
                </label>

                {colBaseStyle.backdropGlass && (
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="font-semibold text-gray-600">Glass Frost Blur</span>
                      <span className="font-mono">{colBaseStyle.backdropBlur ?? 8}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={colBaseStyle.backdropBlur ?? 8}
                      onChange={(e) =>
                        onUpdateColumnStyle({ backdropBlur: Number(e.target.value) })
                      }
                      className="w-full accent-black"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Solid / Fallback Fill Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={colBaseStyle.backgroundColor || '#000000'}
                      onChange={(e) => onUpdateColumnStyle({ backgroundColor: e.target.value })}
                      className="w-8 h-8 rounded border border-gray-200 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={colBaseStyle.backgroundColor || ''}
                      placeholder="Transparent"
                      onChange={(e) => onUpdateColumnStyle({ backgroundColor: e.target.value })}
                      className="flex-1 border border-gray-300 rounded-lg px-2 py-1 bg-white"
                    />
                    {colBaseStyle.backgroundColor && (
                      <button
                        type="button"
                        onClick={() => onUpdateColumnStyle({ backgroundColor: '' })}
                        className="text-[10px] font-bold text-gray-500 hover:text-red-600 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Hover Effect */}
              <div>
                <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1.5">
                  Hover Interaction
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'None' },
                      { id: 'zoom', label: 'Photo Zoom' },
                      { id: 'lift', label: 'Card Lift' },
                    ] as const
                  ).map((fx) => (
                    <button
                      key={fx.id}
                      type="button"
                      onClick={() => onUpdateColumnStyle({ hoverEffect: fx.id })}
                      className={`py-2 rounded-lg border font-semibold cursor-pointer ${
                        (colBaseStyle.hoverEffect || 'none') === fx.id
                          ? 'border-black bg-neutral-100 text-black'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {fx.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {colSubTab === 'layout' && (
            <>
              <div>
                <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1.5">
                  Content Vertical Alignment
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'top', label: 'Top' },
                      { id: 'center', label: 'Center' },
                      { id: 'bottom', label: 'Bottom' },
                    ] as const
                  ).map((va) => (
                    <button
                      key={va.id}
                      type="button"
                      onClick={() => onUpdateColumnStyle({ verticalAlign: va.id })}
                      className={`py-2 rounded-lg border font-semibold cursor-pointer ${
                        (colBaseStyle.verticalAlign || 'top') === va.id
                          ? 'border-black bg-neutral-100 text-black'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {va.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label className="font-bold text-gray-600 uppercase text-[10px]">
                    Min Height ({deviceMode})
                  </label>
                  <span className="font-mono">{colActiveStyle.minHeightPx ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={700}
                  step={10}
                  value={colActiveStyle.minHeightPx ?? 0}
                  onChange={(e) => setColDeviceAwareStyle('minHeightPx', Number(e.target.value))}
                  className="w-full accent-black"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Pad Top ({deviceMode})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={160}
                    value={colActiveStyle.paddingTop ?? 24}
                    onChange={(e) => setColDeviceAwareStyle('paddingTop', Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Pad Bottom ({deviceMode})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={160}
                    value={colActiveStyle.paddingBottom ?? 24}
                    onChange={(e) => setColDeviceAwareStyle('paddingBottom', Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Pad Left ({deviceMode})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={160}
                    value={colActiveStyle.paddingLeft ?? 24}
                    onChange={(e) => setColDeviceAwareStyle('paddingLeft', Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Pad Right ({deviceMode})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={160}
                    value={colActiveStyle.paddingRight ?? 24}
                    onChange={(e) => setColDeviceAwareStyle('paddingRight', Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label className="font-bold text-gray-600 uppercase text-[10px]">
                    Corner Radius
                  </label>
                  <span className="font-mono">{colBaseStyle.borderRadius ?? 20}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={48}
                  value={colBaseStyle.borderRadius ?? 20}
                  onChange={(e) => onUpdateColumnStyle({ borderRadius: Number(e.target.value) })}
                  className="w-full accent-black"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Border Width (px)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={8}
                    value={colBaseStyle.borderWidth ?? 0}
                    onChange={(e) => onUpdateColumnStyle({ borderWidth: Number(e.target.value) })}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                    Border Color
                  </label>
                  <input
                    type="color"
                    value={colBaseStyle.borderColor || '#FFFFFF'}
                    onChange={(e) => onUpdateColumnStyle({ borderColor: e.target.value })}
                    className="w-full h-9 rounded-lg border border-gray-200 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                  Shadow Depth
                </label>
                <select
                  value={colBaseStyle.boxShadow || 'none'}
                  onChange={(e) => onUpdateColumnStyle({ boxShadow: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-2.5 py-2 bg-white"
                >
                  <option value="none">None</option>
                  <option value="sm">Soft Shadow</option>
                  <option value="md">Medium Elevation</option>
                  <option value="lg">Dramatic Shadow</option>
                  <option value="glass">Frosted Glass Glow</option>
                </select>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. SECTION / CONTAINER INSPECTOR
  // =========================================================================
  const cs = selectedSection.containerStyle || {};
  const isWhyChooseUs =
    selectedSection.kind === 'system' && selectedSection.systemId === 'about';
  const isContactSection =
    selectedSection.kind === 'system' && selectedSection.systemId === 'contact';

  const whyData: WhyChooseUsSectionData = {
    badgeText: (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.badgeText ?? 'Why Choose Us',
    title:
      (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.title ??
      liveWhyData?.title ??
      'We Offer Best Services',
    subtitle:
      (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.subtitle ??
      liveWhyData?.subtitle ??
      'Enjoy thoughtful benefits crafted for a seamless adventure experience.',
    image_url:
      (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.image_url ??
      liveWhyData?.image_url ??
      '',
    image_url_2:
      (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.image_url_2 ??
      liveWhyData?.image_url_2 ??
      '',
    image_url_3:
      (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.image_url_3 ??
      liveWhyData?.image_url_3 ??
      '',
    imageFocus1: (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.imageFocus1 || { x: 50, y: 50 },
    imageFocus2: (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.imageFocus2 || { x: 50, y: 50 },
    imageFocus3: (selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.imageFocus3 || { x: 50, y: 50 },
    list:
      (Array.isArray((selectedSection.sectionData as WhyChooseUsSectionData | undefined)?.list) &&
      (selectedSection.sectionData as WhyChooseUsSectionData | undefined)!.list!.length > 0
        ? (selectedSection.sectionData as WhyChooseUsSectionData | undefined)!.list
        : Array.isArray(liveWhyData?.list) && liveWhyData.list.length > 0
        ? liveWhyData.list
        : [
            {
              title: 'Lot of Choices',
              desc: 'Explore curated tour packages tailored to every pace and destination.',
              icon: 'Compass',
            },
            {
              title: 'Easy Booking',
              desc: 'Reserve your spot effortlessly online in just a few quick steps.',
              icon: 'Shield',
            },
            {
              title: '24/7 Customer Service',
              desc: 'Count on dedicated round-the-clock support before and during your trip.',
              icon: 'Target',
            },
          ]) as WhyChooseUsItem[],
  };

  const patchWhyData = (updates: Partial<WhyChooseUsSectionData>) => {
    onUpdateSectionData?.({
      ...whyData,
      ...updates,
    });
  };

  const contactData: ContactSectionData = {
    headingPrefix: (selectedSection.sectionData as ContactSectionData | undefined)?.headingPrefix ?? 'Stay In The',
    headingHighlight: (selectedSection.sectionData as ContactSectionData | undefined)?.headingHighlight ?? 'Loop',
    subtitle:
      (selectedSection.sectionData as ContactSectionData | undefined)?.subtitle ??
      'Subscribe to our newsletter for exclusive drops, early bird tickets, and secret adventure routes.',
    buttonLabel: (selectedSection.sectionData as ContactSectionData | undefined)?.buttonLabel ?? 'Subscribe',
  };

  const SYSTEM_MANAGER_LINKS: Record<string, { label: string; to: string }> = {
    hero: { label: 'Manage Hero Slides', to: '/admin/hero' },
    voting: { label: 'Manage Community Polls', to: '/admin/polls' },
    experiences: { label: 'Manage Experiences', to: '/admin/homepage' },
    packages: { label: 'Manage Adventures', to: '/admin/packages' },
    events: { label: 'Manage Events', to: '/admin/events' },
    merch: { label: 'Manage Merch Store', to: '/admin/merch' },
    gallery: { label: 'Manage Photo Gallery', to: '/admin/gallery' },
    testimonials: { label: 'Manage Testimonials', to: '/admin/testimonials' },
  };
  const managerLink = selectedSection.systemId ? SYSTEM_MANAGER_LINKS[selectedSection.systemId] : undefined;

  return (
    <div className="flex flex-col h-full bg-white text-neutral-900">
      <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-gray-50/70">
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-black flex items-center gap-1">
            <Layers className="w-3 h-3" />
            <span>
              {isWhyChooseUs
                ? 'Why Choose Us Editor'
                : selectedSection.kind === 'system'
                ? 'Live Section Editor'
                : 'Custom Section'}
            </span>
          </span>
          <p className="text-xs font-bold text-gray-900 truncate mt-0.5">{selectedSection.label}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onDuplicateSelected}
            title="Duplicate Section"
            className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-600 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            title="Delete Section"
            className="p-1.5 rounded-lg hover:bg-red-100 text-red-600 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Prominent Focus Only This Section Toggle */}
      {onToggleFocusSection && (
        <div className="px-4 py-2.5 border-b border-gray-100 bg-neutral-50">
          <button
            type="button"
            onClick={onToggleFocusSection}
            className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isSectionFocused
                ? 'bg-neutral-900 text-white hover:bg-black'
                : 'bg-black text-white hover:bg-neutral-800 shadow-sm'
            }`}
          >
            {isSectionFocused ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Show All Website Sections</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Edit Only "{selectedSection.label}" in Preview</span>
              </>
            )}
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* DEDICATED IN-PREVIEW WHY CHOOSE US EDITOR */}
        {isWhyChooseUs && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-neutral-100 border border-neutral-300">
              <p className="text-[11px] font-bold text-black flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Direct Preview Editing Active</span>
              </p>
              <p className="text-[11px] text-gray-600 mt-0.5 leading-relaxed">
                Click any text, photo, or benefit card inside Why Choose Us on the canvas (double-click text to edit in place) or update everything below.
              </p>
            </div>

            {/* Badge, Title, Subtitle */}
            <div
              className={`p-3 rounded-xl border space-y-3 ${
                activeSystemPart === 'badge' || activeSystemPart === 'heading' || activeSystemPart === 'subtitle'
                  ? 'border-black bg-neutral-100/70'
                  : 'border-gray-200'
              }`}
            >
              <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                Header & Copy
              </h4>
              <div>
                <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                  Top Badge Label
                </label>
                <input
                  type="text"
                  value={whyData.badgeText || ''}
                  onChange={(e) => patchWhyData({ badgeText: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 font-semibold outline-none focus:ring-2 focus:ring-black"
                />
              </div>
              <div>
                <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                  Main Heading
                </label>
                <input
                  type="text"
                  value={whyData.title || ''}
                  onChange={(e) => patchWhyData({ title: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 font-bold outline-none focus:ring-2 focus:ring-black"
                />
              </div>
              <div>
                <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                  Subtitle Description
                </label>
                <textarea
                  rows={2}
                  value={whyData.subtitle || ''}
                  onChange={(e) => patchWhyData({ subtitle: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-black"
                />
              </div>
            </div>

            {/* 3 Collage Photos */}
            <div className="space-y-2.5">
              <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                Left 3-Photo Collage
              </h4>
              {(
                [
                  {
                    slot: 1 as const,
                    label: 'Photo 1 (Top Left)',
                    key: 'image_url' as const,
                    focusKey: 'imageFocus1' as const,
                    pickerTarget: 'why-photo-1' as const,
                    part: 'photo-1',
                  },
                  {
                    slot: 2 as const,
                    label: 'Photo 2 (Top Right)',
                    key: 'image_url_2' as const,
                    focusKey: 'imageFocus2' as const,
                    pickerTarget: 'why-photo-2' as const,
                    part: 'photo-2',
                  },
                  {
                    slot: 3 as const,
                    label: 'Photo 3 (Bottom Center)',
                    key: 'image_url_3' as const,
                    focusKey: 'imageFocus3' as const,
                    pickerTarget: 'why-photo-3' as const,
                    part: 'photo-3',
                  },
                ]
              ).map((p) => {
                const imgVal = whyData[p.key] || '';
                const focusVal = whyData[p.focusKey] || { x: 50, y: 50 };
                const isPhotoSelected = activeSystemPart === p.part;
                return (
                  <div
                    key={p.slot}
                    className={`p-2.5 rounded-xl border space-y-2 ${
                      isPhotoSelected
                        ? 'border-black bg-neutral-100 ring-1 ring-black'
                        : 'border-gray-200 bg-gray-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-gray-800">{p.label}</span>
                      <button
                        type="button"
                        onClick={() => onOpenMediaPicker(p.pickerTarget)}
                        className="px-2.5 py-1 rounded-lg bg-black hover:bg-neutral-800 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <ImageIcon className="w-3 h-3" />
                        <span>Choose Photo</span>
                      </button>
                    </div>
                    {imgVal && (
                      <div className="h-20 rounded-lg overflow-hidden bg-gray-200 border border-gray-200">
                        <img
                          src={imgVal}
                          alt={p.label}
                          style={{ objectPosition: `${focusVal.x}% ${focusVal.y}%` }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <input
                      type="text"
                      value={imgVal}
                      placeholder="Paste image URL or choose from Media Library"
                      onChange={(e) => patchWhyData({ [p.key]: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-2 py-1 text-[11px] bg-white"
                    />
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-gray-500">
                      <label>
                        Crop X ({focusVal.x}%)
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={focusVal.x}
                          onChange={(e) =>
                            patchWhyData({
                              [p.focusKey]: { ...focusVal, x: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-black"
                        />
                      </label>
                      <label>
                        Crop Y ({focusVal.y}%)
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={focusVal.y}
                          onChange={(e) =>
                            patchWhyData({
                              [p.focusKey]: { ...focusVal, y: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-black"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Service Benefit Cards */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                  Service Benefit Cards ({whyData.list?.length || 0})
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    patchWhyData({
                      list: [
                        ...(whyData.list || []),
                        {
                          title: 'New Benefit',
                          desc: 'Highlight another reason travelers choose Certified Adventures.',
                          icon: 'Compass',
                        },
                      ],
                    })
                  }
                  className="px-2 py-1 rounded-lg bg-black hover:bg-neutral-800 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Card</span>
                </button>
              </div>

              {(whyData.list || []).map((item, idx) => {
                const isCardSel = activeSystemPart === `card-${idx}`;
                return (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-xl border space-y-2 ${
                      isCardSel
                        ? 'border-black bg-neutral-100 ring-1 ring-black'
                        : 'border-gray-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-500 uppercase">
                        Card {idx + 1}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...(whyData.list || [])];
                            const [moved] = next.splice(idx, 1);
                            next.splice(idx - 1, 0, moved);
                            patchWhyData({ list: next });
                          }}
                          className="p-1 text-gray-500 hover:text-gray-900 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === (whyData.list?.length || 1) - 1}
                          onClick={() => {
                            const next = [...(whyData.list || [])];
                            const [moved] = next.splice(idx, 1);
                            next.splice(idx + 1, 0, moved);
                            patchWhyData({ list: next });
                          }}
                          className="p-1 text-gray-500 hover:text-gray-900 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {(whyData.list?.length || 0) > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              patchWhyData({
                                list: (whyData.list || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1 text-red-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => {
                        const next = (whyData.list || []).map((c, i) =>
                          i === idx ? { ...c, title: e.target.value } : c
                        );
                        patchWhyData({ list: next });
                      }}
                      className="w-full border border-gray-300 rounded-lg px-2 py-1 font-semibold text-xs"
                    />
                    <textarea
                      rows={2}
                      value={item.desc}
                      onChange={(e) => {
                        const next = (whyData.list || []).map((c, i) =>
                          i === idx ? { ...c, desc: e.target.value } : c
                        );
                        patchWhyData({ list: next });
                      }}
                      className="w-full border border-gray-300 rounded-lg px-2 py-1 text-[11px]"
                    />
                    <select
                      value={item.icon || 'Compass'}
                      onChange={(e) => {
                        const next = (whyData.list || []).map((c, i) =>
                          i === idx ? { ...c, icon: e.target.value as any } : c
                        );
                        patchWhyData({ list: next });
                      }}
                      className="w-full border border-gray-300 rounded-lg px-2 py-1 text-[11px] bg-white"
                    >
                      <option value="Compass">Icon: Compass</option>
                      <option value="Shield">Icon: Shield</option>
                      <option value="Target">Icon: Target</option>
                      <option value="Navigation">Icon: Navigation</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* DEDICATED NEWSLETTER / CONTACT EDITOR */}
        {isContactSection && (
          <div className="p-3 rounded-xl border border-gray-200 space-y-3">
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
              Newsletter Section Content
            </h4>
            <div>
              <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                Heading First Part
              </label>
              <input
                type="text"
                value={contactData.headingPrefix || ''}
                onChange={(e) =>
                  onUpdateSectionData?.({ ...contactData, headingPrefix: e.target.value })
                }
                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                Highlighted Accent Word
              </label>
              <input
                type="text"
                value={contactData.headingHighlight || ''}
                onChange={(e) =>
                  onUpdateSectionData?.({ ...contactData, headingHighlight: e.target.value })
                }
                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                Subtitle
              </label>
              <textarea
                rows={2}
                value={contactData.subtitle || ''}
                onChange={(e) =>
                  onUpdateSectionData?.({ ...contactData, subtitle: e.target.value })
                }
                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                Button Text
              </label>
              <input
                type="text"
                value={contactData.buttonLabel || ''}
                onChange={(e) =>
                  onUpdateSectionData?.({ ...contactData, buttonLabel: e.target.value })
                }
                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 font-semibold"
              />
            </div>
          </div>
        )}

        <div>
          <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
            Section Label
          </label>
          <input
            type="text"
            value={selectedSection.label}
            onChange={(e) => onUpdateSection({ label: e.target.value })}
            className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 font-semibold outline-none focus:ring-2 focus:ring-black"
          />
        </div>

        {selectedSection.kind === 'custom' && (
          <div className="space-y-3">
            <div>
              <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1.5">
                Column Structure
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => onChangeSectionColumnCount(count)}
                    className={`py-2 rounded-lg border font-bold cursor-pointer ${
                      selectedSection.columns.length === count
                        ? 'border-black bg-neutral-100 text-black'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {count} Col
                  </button>
                ))}
              </div>
            </div>

            {onSelectColumn && (
              <div className="p-3 rounded-xl bg-neutral-100 border border-neutral-200 space-y-2">
                <label className="block font-bold text-black uppercase text-[10px]">
                  Column Backgrounds &amp; Styling
                </label>
                <p className="text-[11px] text-gray-600">
                  Pick any column below to add a background photo and control how it looks.
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {selectedSection.columns.map((col, idx) => (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => onSelectColumn(col.id)}
                      className="p-2 rounded-lg bg-white border border-gray-200 hover:border-black text-left flex items-center justify-between gap-1.5 cursor-pointer transition-colors"
                    >
                      <span className="font-bold text-gray-800 truncate">
                        Col {idx + 1}
                      </span>
                      {col.style?.backgroundImage ? (
                        <img
                          src={col.style.backgroundImage}
                          alt=""
                          className="w-6 h-6 rounded object-cover border border-gray-200 shrink-0"
                        />
                      ) : (
                        <span className="text-[10px] font-semibold text-black shrink-0">
                          + BG
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {selectedSection.kind === 'system' && (
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-2.5">
            <p className="font-bold text-gray-800">Custom Widget Slot & Module Data</p>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Drag any widget from the Elements sidebar into this section to place custom banners, headings, or buttons above or below it.
            </p>
            {managerLink && (
              <Link
                to={managerLink.to}
                className="w-full py-2 px-3 rounded-lg bg-black hover:bg-neutral-800 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{managerLink.label}</span>
              </Link>
            )}
            <div>
              <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
                Custom Widget Slot Position
              </label>
              <select
                value={selectedSection.slotPosition || 'above'}
                onChange={(e) => onUpdateSection({ slotPosition: e.target.value as 'above' | 'below' })}
                className="w-full border border-gray-300 rounded-lg px-2 py-1.5 bg-white"
              >
                <option value="above">Above Section</option>
                <option value="below">Below Section</option>
              </select>
            </div>
          </div>
        )}

        <div>
          <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1.5">
            Background Color
          </label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={cs.backgroundColor || '#FFFFFF'}
              onChange={(e) => onUpdateSectionContainerStyle({ backgroundColor: e.target.value })}
              className="w-9 h-9 rounded-lg border border-gray-200 cursor-pointer"
            />
            <input
              type="text"
              value={cs.backgroundColor || ''}
              placeholder="Theme default"
              onChange={(e) => onUpdateSectionContainerStyle({ backgroundColor: e.target.value })}
              className="flex-1 border border-gray-300 rounded-lg px-2.5 py-1.5"
            />
            {cs.backgroundColor && (
              <button
                type="button"
                onClick={() => onUpdateSectionContainerStyle({ backgroundColor: '' })}
                className="px-2 py-1.5 text-[10px] font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {selectedSection.kind === 'custom' && (
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1.5">
              Background Image
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onOpenMediaPicker('section-bg')}
                className="flex-1 py-2 rounded-lg border border-gray-300 hover:border-black font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5 text-black" />
                <span>{cs.backgroundImage ? 'Change BG Image' : 'Add BG Image'}</span>
              </button>
              {cs.backgroundImage && (
                <button
                  type="button"
                  onClick={() => onUpdateSectionContainerStyle({ backgroundImage: '' })}
                  className="px-2.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            {cs.backgroundImage && (
              <div className="mt-2">
                <div className="flex justify-between mb-1">
                  <span>Overlay Dim</span>
                  <span className="font-mono">{cs.backgroundOverlayOpacity ?? 45}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={90}
                  value={cs.backgroundOverlayOpacity ?? 45}
                  onChange={(e) =>
                    onUpdateSectionContainerStyle({ backgroundOverlayOpacity: Number(e.target.value) })
                  }
                  className="w-full accent-black"
                />
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-gray-100">
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Padding Top (px)
            </label>
            <input
              type="number"
              value={cs.paddingTop ?? (selectedSection.kind === 'custom' ? 48 : 0)}
              onChange={(e) => onUpdateSectionContainerStyle({ paddingTop: Number(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Padding Bottom (px)
            </label>
            <input
              type="number"
              value={cs.paddingBottom ?? (selectedSection.kind === 'custom' ? 48 : 0)}
              onChange={(e) =>
                onUpdateSectionContainerStyle({ paddingBottom: Number(e.target.value) })
              }
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Margin Top (px)
            </label>
            <input
              type="number"
              value={cs.marginTop ?? 0}
              onChange={(e) => onUpdateSectionContainerStyle({ marginTop: Number(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Margin Bottom (px)
            </label>
            <input
              type="number"
              value={cs.marginBottom ?? 0}
              onChange={(e) =>
                onUpdateSectionContainerStyle({ marginBottom: Number(e.target.value) })
              }
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Max Width
            </label>
            <select
              value={cs.maxWidth || '1280px'}
              onChange={(e) => onUpdateSectionContainerStyle({ maxWidth: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            >
              <option value="full">Full Width</option>
              <option value="1280px">Boxed (1280px)</option>
              <option value="1024px">Medium (1024px)</option>
              <option value="896px">Narrow (896px)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Min Height (px)
            </label>
            <input
              type="number"
              value={cs.minHeightPx ?? 0}
              onChange={(e) => onUpdateSectionContainerStyle({ minHeightPx: Number(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Border Radius (px)
            </label>
            <input
              type="number"
              value={cs.borderRadius ?? 0}
              onChange={(e) => onUpdateSectionContainerStyle({ borderRadius: Number(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-600 uppercase text-[10px] mb-1">
              Column Gap (px)
            </label>
            <input
              type="number"
              value={cs.columnGap ?? 24}
              onChange={(e) => onUpdateSectionContainerStyle({ columnGap: Number(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-2 py-1.5"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
