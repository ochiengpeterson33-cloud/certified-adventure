import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Navbar } from './components/Navbar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Hero } from './components/Hero';
import { OurExperiences } from './components/OurExperiences';
import { AdventuresSection } from './components/AdventuresSection';
import { WhyChooseUs } from './components/WhyChooseUs';
import { FeatureBar } from './components/FeatureBar';
import { UpcomingEvents } from './components/UpcomingEvents';
import { GalleryMasonry } from './components/GalleryMasonry';
import { MerchStore } from './components/MerchStore';
import { TestimonialsCarousel } from './components/TestimonialsCarousel';
import { ContactSection } from './components/ContactSection';
import { Footer } from './components/Footer';
import { ExperienceItem } from './types';
import fallbackHomepageBg from './assets/images/about_bg_kenya_1795793071014.jpg';
import {
  useHomepageVisibility,
  DEFAULT_HOMEPAGE_VISIBILITY,
  useHeroSlides,
  useHeroVideos,
} from './hooks/useSupabaseData';

const ExperienceModal = lazy(() =>
  import('./components/ExperienceModal').then((m) => ({ default: m.ExperienceModal }))
);
const BookingModal = lazy(() =>
  import('./components/BookingModal').then((m) => ({ default: m.BookingModal }))
);
const ExperienceBookingModal = lazy(() =>
  import('./components/ExperienceBookingModal').then((m) => ({
    default: m.ExperienceBookingModal,
  }))
);
const CustomTripBuilder = lazy(() =>
  import('./components/CustomTripBuilder').then((m) => ({ default: m.CustomTripBuilder }))
);
const DestinationsGrid = lazy(() =>
  import('./components/DestinationsGrid').then((m) => ({ default: m.DestinationsGrid }))
);
const UpcomingRoadTrips = lazy(() =>
  import('./components/UpcomingRoadTrips').then((m) => ({ default: m.UpcomingRoadTrips }))
);
const BlogSection = lazy(() =>
  import('./components/BlogSection').then((m) => ({ default: m.BlogSection }))
);
const FAQSection = lazy(() =>
  import('./components/FAQSection').then((m) => ({ default: m.FAQSection }))
);

export function PublicSite() {
  const location = useLocation();
  const { data: visibilityData } = useHomepageVisibility();
  const { data: dbSlides } = useHeroSlides();
  const { data: dbVideos } = useHeroVideos();
  const visibility = visibilityData || DEFAULT_HOMEPAGE_VISIBILITY;
  const visSections = visibility.sections;

  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [isHeroAutoPlaying, setIsHeroAutoPlaying] = useState(true);

  const heroSlides = useMemo(
    () => (dbSlides && dbSlides.length > 0 ? dbSlides.filter((s: any) => s.is_active !== false) : []),
    [dbSlides]
  );
  const activeHeroVideo = useMemo(() => {
    const active = (dbVideos || [])
      .filter((v: any) => v.is_active)
      .sort((a: any, b: any) => a.display_order - b.display_order);
    return active.length > 0 ? active[0] : null;
  }, [dbVideos]);
  const currentHeroSlide = heroSlides.length > 0 ? heroSlides[heroSlideIndex % heroSlides.length] : null;

  useEffect(() => {
    if (!isHeroAutoPlaying || heroSlides.length <= 1 || activeHeroVideo) return;
    const interval = setInterval(() => {
      setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [isHeroAutoPlaying, heroSlides.length, activeHeroVideo]);

  const [selectedExperience, setSelectedExperience] = useState<ExperienceItem | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [isExperienceBookingOpen, setIsExperienceBookingOpen] = useState(false);
  const [isAiPlannerOpen, setIsAiPlannerOpen] = useState(false);

  const [hasOpenedExperience, setHasOpenedExperience] = useState(false);
  const [hasOpenedBooking, setHasOpenedBooking] = useState(false);
  const [hasOpenedExperienceBooking, setHasOpenedExperienceBooking] = useState(false);
  const [hasOpenedAiPlanner, setHasOpenedAiPlanner] = useState(false);

  const [bookingDestination, setBookingDestination] = useState<string>('Maasai Mara');
  const [bookingPackageTitle, setBookingPackageTitle] = useState<string>('');
  const [bookingEventId, setBookingEventId] = useState<string | undefined>(undefined);
  const [experienceBookingTarget, setExperienceBookingTarget] = useState<{
    id?: string;
    title?: string;
    location?: string;
    imageUrl?: string;
    videoUrl?: string;
  } | null>(null);

  const [, setFilterDestination] = useState<string>('');
  const [, setFilterType] = useState<string>('');

  useEffect(() => {
    if (selectedExperience) setHasOpenedExperience(true);
  }, [selectedExperience]);

  useEffect(() => {
    if (isBookingModalOpen) setHasOpenedBooking(true);
  }, [isBookingModalOpen]);

  useEffect(() => {
    if (isExperienceBookingOpen) setHasOpenedExperienceBooking(true);
  }, [isExperienceBookingOpen]);

  useEffect(() => {
    if (isAiPlannerOpen) setHasOpenedAiPlanner(true);
  }, [isAiPlannerOpen]);

  // Handle section scrolling on page mount or refresh
  useEffect(() => {
    const rawPath = location.pathname.replace(/^\//, '');
    const rawHash = location.hash.replace(/^#/, '');
    const sectionMap: Record<string, string> = {
      experiences: 'experiences',
      adventures: 'packages',
      packages: 'packages',
      destinations: 'destinations',
      gallery: 'gallery',
      events: 'events',
      merch: 'merch',
      about: 'about',
      contact: 'contact',
      home: 'home',
    };

    const target = sectionMap[rawHash] || sectionMap[rawPath];
    if (target) {
      const timer = setTimeout(() => {
        const el = document.getElementById(target);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        } else if (target === 'home') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [location.pathname, location.hash]);

  const handleOpenBookingModal = (destination?: string, packageTitle?: string, eventId?: string) => {
    setSelectedExperience(null);
    setIsAiPlannerOpen(false);
    setIsExperienceBookingOpen(false);
    setBookingDestination(destination || 'Maasai Mara');
    setBookingPackageTitle(packageTitle || '');
    setBookingEventId(eventId);
    setHasOpenedBooking(true);
    setIsBookingModalOpen(true);
  };

  const handleOpenExperienceBooking = (experience: {
    id?: string;
    title?: string;
    location?: string;
    imageUrl?: string;
    videoUrl?: string;
  }) => {
    setSelectedExperience(null);
    setIsAiPlannerOpen(false);
    setIsBookingModalOpen(false);
    setExperienceBookingTarget(experience);
    setHasOpenedExperienceBooking(true);
    setIsExperienceBookingOpen(true);
  };

  const handleNavigateSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else if (sectionId === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const anyMainSectionVisible =
    visSections.hero ||
    visSections.polls ||
    visSections.experiences ||
    visSections.packages ||
    visSections.destinations ||
    visSections.road_trips ||
    visSections.why_choose_us ||
    visSections.events ||
    visSections.merch ||
    visSections.gallery ||
    visSections.testimonials ||
    visSections.blog ||
    visSections.faqs ||
    visSections.contact;

  return (
    <div className="min-h-screen bg-[#08121B] text-slate-900 dark:text-[#F4E8D2] font-['Inter',sans-serif] selection:bg-[#E67A3A] selection:text-white relative transition-colors duration-300">
      {/* Single Continuous Fixed Background Fetched From Hero Section */}
      <div
        aria-hidden="true"
        className="fixed -top-8 -bottom-24 inset-x-0 z-0 pointer-events-none overflow-hidden bg-[#08121B]"
      >
        {activeHeroVideo?.video_url ? (
          <video
            key={activeHeroVideo.video_url}
            src={activeHeroVideo.video_url}
            poster={activeHeroVideo.poster_url || currentHeroSlide?.image_url || fallbackHomepageBg}
            autoPlay
            muted
            loop
            playsInline
            className="w-full h-full object-cover object-center scale-[1.03] transform-gpu will-change-transform select-none"
          />
        ) : currentHeroSlide?.image_url ? (
          <AnimatePresence initial={false}>
            <motion.img
              key={currentHeroSlide.id || currentHeroSlide.image_url}
              src={currentHeroSlide.image_url}
              alt=""
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.1, ease: 'easeInOut' }}
              decoding="async"
              fetchPriority="high"
              className="absolute inset-0 w-full h-full object-cover object-center scale-[1.03] transform-gpu will-change-transform select-none"
            />
          </AnimatePresence>
        ) : (
          <img
            src={fallbackHomepageBg}
            alt=""
            decoding="async"
            fetchPriority="high"
            className="w-full h-full object-cover object-center scale-[1.03] transform-gpu will-change-transform select-none"
          />
        )}
        {/* Dark transparent overlay for readability & dark adventure aesthetic */}
        <div className="absolute inset-0 bg-[#08121B]/58" />
        {/* Subtle vertical & warm radial depth gradients for contrast across all sections */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#08121B]/45 via-[#08121B]/30 to-[#08121B]/72" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_85%_55%_at_50%_18%,rgba(230,122,58,0.14)_0%,transparent_72%)]" />
      </div>

      {/* Navigation Header */}
      <Navbar
        onOpenBookingModal={handleOpenBookingModal}
        onNavigateSection={handleNavigateSection}
      />

      {/* Hero Section */}
      {visSections.hero && (
        <Hero
          onOpenBookingModal={() => handleOpenBookingModal()}
          slideIndex={heroSlideIndex}
          onSlideIndexChange={(idx) => {
            setIsHeroAutoPlaying(false);
            setHeroSlideIndex(idx);
          }}
        />
      )}

      <div
        className={`relative z-10 bg-gradient-to-b from-transparent via-[#F5F2EC]/78 via-[length:96px] to-[#F5F2EC]/78 dark:bg-none dark:bg-transparent transition-colors duration-300 ${
          !visSections.hero ? 'pt-24 sm:pt-28' : ''
        }`}
      >
        {/* Feature Bar / Community Voting */}
        {visSections.polls && <FeatureBar />}

        {/* Our Experiences Section */}
        {visSections.experiences && (
          <OurExperiences
            onOpenExperienceBooking={handleOpenExperienceBooking}
            visibleCards={visibility.experience_cards}
          />
        )}

        {/* Adventures Section */}
        {visSections.packages && (
          <AdventuresSection onOpenBookingModal={() => handleOpenBookingModal()} />
        )}

        {/* Featured Destinations (optional) */}
        {visSections.destinations && (
          <Suspense fallback={null}>
            <DestinationsGrid onSelectDestination={(dest) => handleOpenBookingModal(dest)} />
          </Suspense>
        )}

        {/* Upcoming Road Trips (optional) */}
        {visSections.road_trips && (
          <Suspense fallback={null}>
            <UpcomingRoadTrips onOpenBookingModal={handleOpenBookingModal} />
          </Suspense>
        )}

        {/* Why Choose Us / About */}
        {visSections.why_choose_us && <WhyChooseUs />}

        {/* Special Events */}
        {visSections.events && (
          <UpcomingEvents onOpenBookingModal={handleOpenBookingModal} />
        )}

        {/* Merch Store */}
        {visSections.merch && <MerchStore />}

        {/* Photo Gallery Masonry & Lightbox */}
        {visSections.gallery && <GalleryMasonry />}

        {/* Verified Guest Testimonials */}
        {visSections.testimonials && <TestimonialsCarousel />}

        {/* Blog Stories (optional) */}
        {visSections.blog && (
          <Suspense fallback={null}>
            <BlogSection />
          </Suspense>
        )}

        {/* FAQs (optional) */}
        {visSections.faqs && (
          <Suspense fallback={null}>
            <FAQSection />
          </Suspense>
        )}

        {/* Contact & Newsletter Section */}
        {visSections.contact && <ContactSection />}

        {!anyMainSectionVisible && (
          <section className="py-32 px-4 text-center max-w-2xl mx-auto relative z-10">
            <h1 className="font-['Poppins'] font-bold text-2xl sm:text-3xl text-slate-900 dark:text-white mb-3">
              Homepage Sections Hidden
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#F4E8D2]/70">
              All homepage sections are currently set to invisible in the admin panel. Enable sections under Homepage Visibility to display them here.
            </p>
          </section>
        )}
      </div>

      {/* Brand Footer */}
      {visSections.footer && (
        <div className="relative z-10 bg-[#F5F2EC]/78 dark:bg-transparent transition-colors duration-300">
          <Footer
            onNavigateSection={handleNavigateSection}
            onOpenBookingModal={() => handleOpenBookingModal()}
          />
        </div>
      )}

      {/* Lazy-Loaded Interactive Modals (only downloaded & mounted when opened) */}
      {hasOpenedExperience && (
        <Suspense fallback={null}>
          <ExperienceModal
            experience={selectedExperience}
            onClose={() => setSelectedExperience(null)}
            onOpenBookingModal={handleOpenBookingModal}
          />
        </Suspense>
      )}

      {hasOpenedBooking && (
        <ErrorBoundary
          fallbackTitle="Booking Screen Interrupted"
          onReset={() => setIsBookingModalOpen(false)}
        >
          <Suspense fallback={null}>
            <BookingModal
              isOpen={isBookingModalOpen}
              onClose={() => setIsBookingModalOpen(false)}
              destination={bookingDestination}
              packageTitle={bookingPackageTitle}
              eventId={bookingEventId}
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

      {hasOpenedAiPlanner && (
        <Suspense fallback={null}>
          <CustomTripBuilder
            isOpen={isAiPlannerOpen}
            onClose={() => setIsAiPlannerOpen(false)}
            onOpenBookingModal={handleOpenBookingModal}
          />
        </Suspense>
      )}
    </div>
  );
}
