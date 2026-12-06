import React from 'react';
import { Hero } from '../Hero';
import { FeatureBar } from '../FeatureBar';
import { OurExperiences } from '../OurExperiences';
import { AdventuresSection } from '../AdventuresSection';
import { WhyChooseUs } from '../WhyChooseUs';
import { UpcomingEvents } from '../UpcomingEvents';
import { MerchStore } from '../MerchStore';
import { GalleryMasonry } from '../GalleryMasonry';
import { TestimonialsCarousel } from '../TestimonialsCarousel';
import { ContactSection } from '../ContactSection';
import {
  BuilderSection,
  GlobalSiteSettings,
} from '../../types/cmsBuilder';
import {
  ColumnDropZone,
  CustomSectionView,
  EditorSectionChrome,
} from './ElementRenderer';
import { HomepageSectionId } from '../../hooks/useSupabaseData';

export interface PageSectionsRendererProps {
  sections: BuilderSection[];
  globalSettings?: GlobalSiteSettings;
  onOpenBookingModal: (destination?: string, packageTitle?: string) => void;
  onOpenExperienceBooking?: (experience: {
    id?: string;
    title?: string;
    location?: string;
    imageUrl?: string;
    videoUrl?: string;
  }) => void;
  onNavigateSection: (sectionId: string) => void;
  editor?: React.ComponentProps<typeof EditorSectionChrome>['editor'];
}

export const PageSectionsRenderer: React.FC<PageSectionsRendererProps> = ({
  sections,
  globalSettings,
  onOpenBookingModal,
  onOpenExperienceBooking,
  onNavigateSection,
  editor,
}) => {
  const isEditor = Boolean(editor);

  const renderSystemInner = (section: BuilderSection) => {
    const systemId = section.systemId;
    switch (systemId) {
      case 'hero':
        return <Hero onOpenBookingModal={() => onOpenBookingModal()} />;
      case 'voting':
        return <FeatureBar />;
      case 'experiences':
        return <OurExperiences onOpenExperienceBooking={onOpenExperienceBooking} />;
      case 'packages':
        return <AdventuresSection onOpenBookingModal={() => onOpenBookingModal()} />;
      case 'about':
        return (
          <WhyChooseUs
            sectionData={section.sectionData}
            editor={
              isEditor && editor
                ? {
                    activePart:
                      editor.selectedSectionId === section.id ? editor.activeSystemPart : null,
                    onSelectPart: (part) => editor.onSelectSystemPart?.(section.id, part),
                    onUpdateData: (updates) => editor.onUpdateSectionData?.(section.id, updates),
                    onOpenPhotoPicker: (slot) => editor.onOpenSystemPhotoPicker?.(section.id, slot),
                  }
                : undefined
            }
          />
        );
      case 'events':
        return <UpcomingEvents onOpenBookingModal={onOpenBookingModal} />;
      case 'merch':
        return <MerchStore />;
      case 'gallery':
        return <GalleryMasonry />;
      case 'testimonials':
        return <TestimonialsCarousel />;
      case 'contact':
        return <ContactSection sectionData={section.sectionData} />;
      default:
        return null;
    }
  };

  return (
    <>
      {sections.map((section, idx) => {
        if (!isEditor && !section.visible) return null;
        if (isEditor && editor?.focusedSectionId && editor.focusedSectionId !== section.id) {
          return null;
        }

        let contentNode: React.ReactNode = null;

        if (section.kind === 'custom') {
          contentNode = (
            <CustomSectionView
              section={section}
              globalSettings={globalSettings}
              editor={editor}
              onNavigate={onNavigateSection}
            />
          );
        } else {
          const cs = section.containerStyle || {};
          const slotCol = section.columns?.[0];
          const hasSlotElements = Boolean(slotCol && slotCol.elements.length > 0);
          const slotAbove = (section.slotPosition || 'above') === 'above';

          const wrapperStyle: React.CSSProperties = {
            backgroundColor: cs.backgroundColor || undefined,
            paddingTop: cs.paddingTop ? `${cs.paddingTop}px` : undefined,
            paddingBottom: cs.paddingBottom ? `${cs.paddingBottom}px` : undefined,
            marginTop: cs.marginTop ? `${cs.marginTop}px` : undefined,
            marginBottom: cs.marginBottom ? `${cs.marginBottom}px` : undefined,
            borderRadius: cs.borderRadius ? `${cs.borderRadius}px` : undefined,
            borderWidth: cs.borderWidth ? `${cs.borderWidth}px` : undefined,
            borderColor: cs.borderColor || undefined,
          };

          const slotNode =
            slotCol && (hasSlotElements || isEditor) ? (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 relative z-20">
                <ColumnDropZone
                  section={section}
                  column={slotCol}
                  colCount={1}
                  globalSettings={globalSettings}
                  editor={editor}
                  onNavigate={onNavigateSection}
                />
              </div>
            ) : null;

          contentNode = (
            <div style={wrapperStyle} className="relative overflow-hidden">
              {slotAbove && slotNode}
              {renderSystemInner(section)}
              {!slotAbove && slotNode}
            </div>
          );
        }

        if (isEditor && editor) {
          return (
            <EditorSectionChrome
              key={section.id}
              section={section}
              index={idx}
              total={sections.length}
              editor={editor}
            >
              {contentNode}
            </EditorSectionChrome>
          );
        }

        return <React.Fragment key={section.id}>{contentNode}</React.Fragment>;
      })}
    </>
  );
};
