import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Footer } from '../components/Footer';
import { PageSectionsRenderer } from '../components/cms/PageSectionsRenderer';
import {
  usePublishedGlobalSettings,
  usePublishedPageBySlug,
} from '../hooks/useCmsBuilder';
import {
  CmsPage,
  DEFAULT_GLOBAL_SETTINGS,
  sanitizeHref,
} from '../types/cmsBuilder';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { fetchAllCmsPagesAdmin } from '../lib/cmsStorage';
import { ArrowLeft, Loader2 } from 'lucide-react';

const BookingModal = lazy(() =>
  import('../components/BookingModal').then((m) => ({ default: m.BookingModal }))
);
const ExperienceBookingModal = lazy(() =>
  import('../components/ExperienceBookingModal').then((m) => ({
    default: m.ExperienceBookingModal,
  }))
);

export function DynamicPage() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const { isAdmin } = useAuth();
  const { page: publishedPage, isLoading } = usePublishedPageBySlug(slug);
  const { data: publishedGlobals } = usePublishedGlobalSettings();
  const globals = publishedGlobals || DEFAULT_GLOBAL_SETTINGS;

  const [draftPreviewPage, setDraftPreviewPage] = useState<CmsPage | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(false);

  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [hasOpenedBooking, setHasOpenedBooking] = useState(false);
  const [bookingDestination, setBookingDestination] = useState('Maasai Mara');
  const [bookingPackageTitle, setBookingPackageTitle] = useState('');
  const [isExperienceBookingOpen, setIsExperienceBookingOpen] = useState(false);
  const [hasOpenedExperienceBooking, setHasOpenedExperienceBooking] = useState(false);
  const [experienceBookingTarget, setExperienceBookingTarget] = useState<{
    id?: string;
    title?: string;
    location?: string;
    imageUrl?: string;
    videoUrl?: string;
  } | null>(null);

  const wantsDraftPreview =
    isAdmin && new URLSearchParams(location.search).get('preview') === 'draft';

  useEffect(() => {
    if (!wantsDraftPreview || !slug) {
      setDraftPreviewPage(null);
      return;
    }
    let mounted = true;
    setLoadingDraft(true);
    fetchAllCmsPagesAdmin()
      .then(({ pages }) => {
        if (!mounted) return;
        const found = pages.find(
          (p) => p.slug.toLowerCase() === slug.toLowerCase()
        );
        setDraftPreviewPage(found || null);
      })
      .finally(() => {
        if (mounted) setLoadingDraft(false);
      });
    return () => {
      mounted = false;
    };
  }, [wantsDraftPreview, slug]);

  const activePage = wantsDraftPreview ? draftPreviewPage : publishedPage;
  const sections = wantsDraftPreview
    ? activePage?.draft_content?.sections || []
    : activePage?.published_content?.sections || [];

  useEffect(() => {
    if (activePage?.seo_title || activePage?.title) {
      document.title = activePage.seo_title || `${activePage.title} | Certified Adventures`;
    }
    if (activePage?.seo_description) {
      let meta = document.querySelector('meta[name="description"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'description');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', activePage.seo_description);
    }
  }, [activePage?.seo_title, activePage?.seo_description, activePage?.title]);

  const handleOpenBookingModal = (destination?: string, packageTitle?: string) => {
    if (destination) setBookingDestination(destination);
    if (packageTitle) setBookingPackageTitle(packageTitle);
    setIsExperienceBookingOpen(false);
    setHasOpenedBooking(true);
    setIsBookingOpen(true);
  };

  const handleOpenExperienceBooking = (experience: {
    id?: string;
    title?: string;
    location?: string;
    imageUrl?: string;
    videoUrl?: string;
  }) => {
    setIsBookingOpen(false);
    setExperienceBookingTarget(experience);
    setHasOpenedExperienceBooking(true);
    setIsExperienceBookingOpen(true);
  };

  const handleNavigateSection = (target: string) => {
    const clean = (target || '').trim();
    if (!clean) return;
    if (clean.startsWith('/')) {
      navigate(clean);
      return;
    }
    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      const safe = sanitizeHref(clean);
      if (safe) window.location.assign(safe);
      return;
    }
    const id = clean.replace(/^#/, '');
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate(`/${id === 'home' ? '' : id}`);
    }
  };

  return (
    <div
      style={
        {
          backgroundColor: isDark
            ? globals.darkBackgroundColor || '#000000'
            : globals.lightBackgroundColor || '#FFFFFF',
          fontFamily: `${globals.bodyFont || 'Inter'}, sans-serif`,
          '--cms-primary': globals.primaryColor || '#000000',
          '--cms-secondary': globals.secondaryColor || '#262626',
          '--cms-accent': globals.accentColor || '#171717',
        } as React.CSSProperties
      }
      className="min-h-screen text-black dark:text-white flex flex-col relative overflow-x-hidden"
    >
      <div className="fixed inset-0 bg-ambient-glow opacity-65 dark:opacity-75 pointer-events-none" />
      <Navbar
        onOpenBookingModal={handleOpenBookingModal}
        onNavigateSection={handleNavigateSection}
      />

      {wantsDraftPreview && activePage && (
        <div className="mt-24 mx-auto px-4 py-2 rounded-full bg-black/90 dark:bg-white/95 backdrop-blur-md border border-black/20 dark:border-white/25 text-white dark:text-black text-xs font-bold shadow-lg relative z-10">
          Admin Draft Preview Mode — Visitors cannot see unpublished edits.
        </div>
      )}

      <main className="flex-1 pt-24 sm:pt-28 relative z-10">
        {isLoading || loadingDraft ? (
          <div className="py-36 flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-black dark:text-white" />
          </div>
        ) : !activePage || sections.length === 0 ? (
          <div className="max-w-xl mx-auto px-4 sm:px-6 py-20 sm:py-28">
            <div className="glass-panel rounded-3xl p-8 sm:p-10 text-center space-y-5">
              <p className="text-xs font-bold uppercase tracking-widest text-neutral-600 dark:text-neutral-400">
                Page Unavailable
              </p>
              <h1 className="text-3xl sm:text-4xl font-black font-['Poppins']">
                This page could not be found
              </h1>
              <p className="text-sm opacity-80">
                It may still be a draft or has been moved. Explore our live Kenyan adventures instead.
              </p>
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-black text-white dark:bg-white dark:text-black hover:bg-neutral-800 dark:hover:bg-neutral-200 font-bold text-sm border border-black/20 dark:border-white/25 transition-all shadow-lg"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Return Home</span>
              </Link>
            </div>
          </div>
        ) : (
          <PageSectionsRenderer
            sections={sections}
            globalSettings={globals}
            onOpenBookingModal={handleOpenBookingModal}
            onOpenExperienceBooking={handleOpenExperienceBooking}
            onNavigateSection={handleNavigateSection}
          />
        )}
      </main>

      <Footer
        onNavigateSection={handleNavigateSection}
        onOpenBookingModal={() => handleOpenBookingModal()}
      />

      {hasOpenedBooking && (
        <ErrorBoundary
          fallbackTitle="Booking Screen Interrupted"
          onReset={() => setIsBookingOpen(false)}
        >
          <Suspense fallback={null}>
            <BookingModal
              isOpen={isBookingOpen}
              onClose={() => setIsBookingOpen(false)}
              destination={bookingDestination}
              packageTitle={bookingPackageTitle}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {hasOpenedExperienceBooking && (
        <ErrorBoundary
          fallbackTitle="Experience Booking Interrupted"
          onReset={() => setIsExperienceBookingOpen(false)}
        >
          <Suspense fallback={null}>
            <ExperienceBookingModal
              isOpen={isExperienceBookingOpen}
              onClose={() => setIsExperienceBookingOpen(false)}
              initialExperience={experienceBookingTarget}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
