import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, MapPin, Calendar, Image as ImageIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  useGallery,
  useEvents,
  useGalleryTheme,
  parseExperiencesGlassConfig,
  computeExperiencesGlassStyles,
} from '../hooks/useSupabaseData';
import { useTheme } from '../contexts/ThemeContext';

interface GalleryPhoto {
  id: string;
  title: string;
  image_url: string;
  category: 'events' | 'crowd' | 'moments' | 'backstage';
  location?: string;
  dateLabel?: string;
  objectPosition?: string;
}

type FilterCategory = 'All' | 'Events' | 'Crowd' | 'Moments' | 'Backstage';

const AUTO_SCROLL_PX_PER_MS = 0.048; // ~48px/s smooth continuous progression
const IDLE_RESUME_AFTER_INTERACTION_MS = 2600;

function formatEventDateLabel(rawDate?: string | null): string | undefined {
  if (!rawDate || typeof rawDate !== 'string') return undefined;
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Computes continuous center-focus scaling, horizontal spacing compensation, side-preview dark overlay, and z-index:
 * - Center (d = 0): scale 1.22, dimmer 0, highest zIndex (30)
 * - Adjacent (d = 1): scale 0.78, dimmer 0.42, zIndex (20), tx = 0 (preserves exact `gap` to center)
 * - Distant (d >= 2): scale 0.62, dimmer 0.56, zIndex (10), tx = -0.30 * W (preserves exact `gap` to adjacent)
 */
function computeCenterFocusVisuals(
  signedNormDist: number,
  cardWidth: number
): {
  scale: number;
  translateX: number;
  dimOpacity: number;
  zIndex: number;
} {
  const d = Math.abs(signedNormDist);
  const sign = signedNormDist >= 0 ? 1 : -1;

  let scale = 0.62;
  let dimOpacity = 0.56;
  let zIndex = 10;

  if (d <= 1) {
    const falloff = Math.pow(Math.max(0, 1 - d), 1.45);
    scale = 0.78 + (1.22 - 0.78) * falloff;
    dimOpacity = 0.42 * (1 - falloff);
    zIndex = d < 0.45 ? 30 : 20;
  } else {
    const t = Math.min(1, d - 1);
    const smooth = t * t * (3 - 2 * t);
    scale = 0.78 - (0.78 - 0.62) * smooth;
    dimOpacity = 0.42 + (0.56 - 0.42) * smooth;
    zIndex = d < 1.25 ? 20 : 10;
  }

  let txFactor = 0;
  if (d <= 1) {
    txFactor = 0;
  } else if (d <= 2) {
    const s = (d - 1) * (d - 1) * (3 - 2 * (d - 1));
    txFactor = -0.3 * s;
  } else {
    txFactor = -0.3 - 0.38 * (d - 2);
  }

  const translateX = sign * txFactor * cardWidth;

  return { scale, translateX, dimOpacity, zIndex };
}

export const GalleryMasonry: React.FC = () => {
  const { data: dbGallery, isLoading } = useGallery();
  const { data: dbEvents } = useEvents();
  const { data: galleryTheme } = useGalleryTheme();
  const { isDark } = useTheme();

  const [activeFilter, setActiveFilter] = useState<FilterCategory>('All');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [activeOriginalIndex, setActiveOriginalIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Refs for 60fps DOM transform & smooth rAF auto-scroll without React re-render overhead
  const sectionRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const cardElsRef = useRef<(HTMLElement | null)[]>([]);
  const dimmerElsRef = useRef<(HTMLDivElement | null)[]>([]);
  const virtualScrollLeftRef = useRef(0);
  const activeIndexRef = useRef(0);
  const prevClientWidthRef = useRef(0);

  // Interaction & pause coordination refs
  const isHoveredRef = useRef(false);
  const isDraggingRef = useRef(false);
  const isTouchingRef = useRef(false);
  const isInViewRef = useRef(true);
  const isTabVisibleRef = useRef(
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const resumeAtRef = useRef(0);
  const suppressClickUntilRef = useRef(0);
  const arrowAnimRafRef = useRef<number | null>(null);

  // Touch tracking for mobile swipe navigation in lightbox
  const touchStartXRef = useRef<number | null>(null);
  const touchEndXRef = useRef<number | null>(null);

  const glassConfig = parseExperiencesGlassConfig(galleryTheme);
  const glassStyles = computeExperiencesGlassStyles(glassConfig, isDark);

  // Respect prefers-reduced-motion dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Pause animation when browser tab is hidden
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => {
      isTabVisibleRef.current = document.visibilityState !== 'hidden';
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Pause auto-scroll when gallery section is scrolled outside viewport
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        isInViewRef.current = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const processedPhotos = useMemo<GalleryPhoto[]>(() => {
    if (!dbGallery || dbGallery.length === 0) return [];

    const eventsList = Array.isArray(dbEvents) ? dbEvents : [];

    return dbGallery
      .filter((item) => Boolean(item.image_url))
      .map((item, idx) => {
        const title = item.title || `Adventure Capture ${idx + 1}`;
        const titleLower = title.toLowerCase();

        let cat: 'events' | 'crowd' | 'moments' | 'backstage' = 'moments';
        if (
          item.category === 'events' ||
          item.category === 'crowd' ||
          item.category === 'moments' ||
          item.category === 'backstage'
        ) {
          cat = item.category;
        } else if (
          titleLower.includes('chill') ||
          titleLower.includes('event') ||
          titleLower.includes('bus') ||
          titleLower.includes('jav')
        ) {
          cat = 'events';
        } else if (
          titleLower.includes('fam') ||
          titleLower.includes('crowd') ||
          titleLower.includes('people') ||
          titleLower.includes('queen')
        ) {
          cat = 'crowd';
        } else if (
          titleLower.includes('stage') ||
          titleLower.includes('backstage') ||
          titleLower.includes('crew')
        ) {
          cat = 'backstage';
        } else {
          const cats: ('events' | 'crowd' | 'moments' | 'backstage')[] = [
            'events',
            'crowd',
            'moments',
            'backstage',
          ];
          cat = cats[idx % cats.length];
        }

        const matchedEvent = eventsList.find((ev: any) => {
          if (item.event_id && ev.id === item.event_id) return true;
          const evTitle = typeof ev.title === 'string' ? ev.title.trim().toLowerCase() : '';
          if (evTitle.length >= 5 && (titleLower.includes(evTitle) || evTitle.includes(titleLower))) {
            return true;
          }
          return false;
        });

        const rawLocation =
          (typeof item.location === 'string' && item.location.trim()) ||
          (typeof item.venue === 'string' && item.venue.trim()) ||
          (typeof matchedEvent?.location === 'string' && matchedEvent.location.trim()) ||
          undefined;

        const rawDate = item.event_date || item.date || matchedEvent?.event_date || undefined;

        return {
          id: item.id,
          title,
          image_url: item.image_url,
          category: cat,
          location: rawLocation,
          dateLabel: formatEventDateLabel(rawDate),
          objectPosition: 'center 25%',
        };
      });
  }, [dbGallery, dbEvents]);

  const filteredPhotos = useMemo(() => {
    if (activeFilter === 'All') return processedPhotos;
    const key = activeFilter.toLowerCase();
    return processedPhotos.filter((p) => p.category === key);
  }, [processedPhotos, activeFilter]);

  // Build seamless 3-set track (doubling tiny 2-3 item lists per set so each cycle exceeds viewport width)
  const { isLooped, cycleLen, trackItems } = useMemo(() => {
    const count = filteredPhotos.length;
    if (count === 0) {
      return {
        isLooped: false,
        cycleLen: 0,
        trackItems: [] as Array<{ photo: GalleryPhoto; originalIndex: number; cloneKey: string }>,
      };
    }
    if (count === 1) {
      return {
        isLooped: false,
        cycleLen: 1,
        trackItems: [
          {
            photo: filteredPhotos[0],
            originalIndex: 0,
            cloneKey: `${filteredPhotos[0].id}-single`,
          },
        ],
      };
    }

    const baseIndices: number[] = [];
    const repeatInsideSet = count <= 3 ? 2 : 1;
    for (let r = 0; r < repeatInsideSet; r += 1) {
      for (let i = 0; i < count; i += 1) {
        baseIndices.push(i);
      }
    }

    const items: Array<{ photo: GalleryPhoto; originalIndex: number; cloneKey: string }> = [];
    for (let setIdx = 0; setIdx < 3; setIdx += 1) {
      for (let pos = 0; pos < baseIndices.length; pos += 1) {
        const origIdx = baseIndices[pos];
        const photo = filteredPhotos[origIdx];
        items.push({
          photo,
          originalIndex: origIdx,
          cloneKey: `${photo.id}-s${setIdx}-p${pos}`,
        });
      }
    }

    return {
      isLooped: true,
      cycleLen: baseIndices.length,
      trackItems: items,
    };
  }, [filteredPhotos]);

  // Prune stale card & dimmer ref entries when filtered items shrink
  useEffect(() => {
    cardElsRef.current.length = trackItems.length;
    dimmerElsRef.current.length = trackItems.length;
  }, [trackItems.length]);

  // Measure stride & one cycle pixel width from actual DOM cards
  const getTrackMetrics = useCallback(() => {
    const track = trackRef.current;
    if (!track || trackItems.length === 0) return null;
    const firstCard = cardElsRef.current[0];
    if (!firstCard) return null;

    const style = window.getComputedStyle(track);
    const gap = parseFloat(style.columnGap || style.gap || '28') || 28;
    const cardWidth = firstCard.offsetWidth;
    const stride = cardWidth + gap;
    const cycleWidth = isLooped && cycleLen > 0 ? stride * cycleLen : 0;

    return { track, cardWidth, gap, stride, cycleWidth };
  }, [trackItems.length, isLooped, cycleLen]);

  // Apply continuous GPU scale, inward spacing compensation & side-preview dark overlay based on distance from center
  const updateCenterFocusTransforms = useCallback(() => {
    const metrics = getTrackMetrics();
    if (!metrics) return;

    const { track, cardWidth, stride } = metrics;
    const centerInContent = track.scrollLeft + track.clientWidth / 2;

    let closestDist = Infinity;
    let closestOriginalIdx = 0;

    for (let i = 0; i < trackItems.length; i += 1) {
      const el = cardElsRef.current[i];
      if (!el) continue;
      const dimmerEl = dimmerElsRef.current[i];

      const cardCenter = el.offsetLeft + el.offsetWidth / 2;
      const signedDist = cardCenter - centerInContent;
      const absDist = Math.abs(signedDist);
      const signedNormDist = stride > 0 ? signedDist / stride : 0;

      if (absDist < closestDist) {
        closestDist = absDist;
        closestOriginalIdx = trackItems[i].originalIndex;
      }

      if (prefersReducedMotion && !isLooped) {
        el.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
        el.style.zIndex = '10';
        if (dimmerEl) dimmerEl.style.opacity = '0';
      } else if (prefersReducedMotion) {
        const isCenter = Math.abs(signedNormDist) < 0.45;
        el.style.transform = isCenter
          ? 'translate3d(0px, 0px, 0px) scale(1.18)'
          : 'translate3d(0px, 0px, 0px) scale(0.78)';
        el.style.zIndex = isCenter ? '30' : '10';
        if (dimmerEl) dimmerEl.style.opacity = isCenter ? '0' : '0.45';
      } else {
        const { scale, translateX, dimOpacity, zIndex } = computeCenterFocusVisuals(
          signedNormDist,
          cardWidth
        );
        el.style.transform = `translate3d(${translateX.toFixed(1)}px, 0px, 0px) scale(${scale.toFixed(4)})`;
        el.style.zIndex = String(zIndex);
        if (dimmerEl) dimmerEl.style.opacity = dimOpacity.toFixed(3);
      }
    }

    if (closestOriginalIdx !== activeIndexRef.current) {
      activeIndexRef.current = closestOriginalIdx;
      setActiveOriginalIndex(closestOriginalIdx);
    }
  }, [getTrackMetrics, trackItems, prefersReducedMotion, isLooped]);

  // Keep scroll position inside the middle cloned set cleanly with zero visible jump
  const normalizeInfiniteLoopScroll = useCallback(() => {
    if (!isLooped) return;
    const metrics = getTrackMetrics();
    if (!metrics || metrics.cycleWidth <= 0) return;

    const { track, cycleWidth } = metrics;
    const sl = track.scrollLeft;

    if (sl >= cycleWidth * 2) {
      const wrapped = sl - cycleWidth;
      track.scrollLeft = wrapped;
      virtualScrollLeftRef.current = wrapped;
    } else if (sl < cycleWidth * 0.5) {
      const wrapped = sl + cycleWidth;
      track.scrollLeft = wrapped;
      virtualScrollLeftRef.current = wrapped;
    }
  }, [isLooped, getTrackMetrics]);

  // Center the initial active card cleanly in the middle set on mount / filter change
  const centerMiddleSetOnInit = useCallback(() => {
    const metrics = getTrackMetrics();
    if (!metrics) return;
    const { track, stride, cycleWidth } = metrics;

    if (isLooped && cycleLen > 0) {
      const middleCardEl = cardElsRef.current[cycleLen];
      if (middleCardEl) {
        const targetScroll =
          middleCardEl.offsetLeft + middleCardEl.offsetWidth / 2 - track.clientWidth / 2;
        const safeScroll = targetScroll >= 0 ? targetScroll : cycleWidth;
        track.scrollLeft = safeScroll;
        virtualScrollLeftRef.current = safeScroll;
      } else if (stride > 0) {
        track.scrollLeft = cycleWidth;
        virtualScrollLeftRef.current = cycleWidth;
      }
    } else {
      track.scrollLeft = 0;
      virtualScrollLeftRef.current = 0;
    }

    activeIndexRef.current = 0;
    setActiveOriginalIndex(0);
    updateCenterFocusTransforms();
  }, [getTrackMetrics, isLooped, cycleLen, updateCenterFocusTransforms]);

  useEffect(() => {
    if (isLoading || trackItems.length === 0) return;
    const rafId = requestAnimationFrame(() => {
      centerMiddleSetOnInit();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isLoading, trackItems.length, activeFilter, centerMiddleSetOnInit]);

  // Recalculate transforms smoothly on scroll & viewport resize
  useEffect(() => {
    const track = trackRef.current;
    if (!track || trackItems.length === 0) return;

    const handleScroll = () => {
      normalizeInfiniteLoopScroll();
      if (!arrowAnimRafRef.current) {
        virtualScrollLeftRef.current = track.scrollLeft;
      }
      updateCenterFocusTransforms();
    };

    track.addEventListener('scroll', handleScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      prevClientWidthRef.current = track.clientWidth;
      ro = new ResizeObserver(() => {
        const nextWidth = track.clientWidth;
        if (Math.abs(nextWidth - prevClientWidthRef.current) > 2) {
          prevClientWidthRef.current = nextWidth;
          if (isLooped && cycleLen > 0) {
            const targetEl = cardElsRef.current[cycleLen + activeIndexRef.current];
            if (targetEl) {
              const centeredScroll =
                targetEl.offsetLeft + targetEl.offsetWidth / 2 - nextWidth / 2;
              if (centeredScroll >= 0) {
                track.scrollLeft = centeredScroll;
                virtualScrollLeftRef.current = centeredScroll;
              }
            }
          }
        }
        normalizeInfiniteLoopScroll();
        updateCenterFocusTransforms();
      });
      ro.observe(track);
    } else {
      window.addEventListener('resize', updateCenterFocusTransforms);
    }

    return () => {
      track.removeEventListener('scroll', handleScroll);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', updateCenterFocusTransforms);
    };
  }, [trackItems.length, normalizeInfiniteLoopScroll, updateCenterFocusTransforms]);

  // Continuous left-to-right automatic scrolling via requestAnimationFrame
  useEffect(() => {
    if (prefersReducedMotion || !isLooped || trackItems.length === 0 || isLoading) return;

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(48, Math.max(0, now - lastTs));
      lastTs = now;

      const track = trackRef.current;
      const canAutoAdvance =
        Boolean(track) &&
        lightboxIndex === null &&
        !isHoveredRef.current &&
        !isDraggingRef.current &&
        !isTouchingRef.current &&
        isInViewRef.current &&
        isTabVisibleRef.current &&
        arrowAnimRafRef.current === null &&
        now >= resumeAtRef.current;

      if (track && canAutoAdvance && dt > 0) {
        const metrics = getTrackMetrics();
        if (metrics && metrics.cycleWidth > 0) {
          let nextScroll = virtualScrollLeftRef.current + AUTO_SCROLL_PX_PER_MS * dt;
          if (nextScroll >= metrics.cycleWidth * 2) {
            nextScroll -= metrics.cycleWidth;
          } else if (nextScroll < metrics.cycleWidth * 0.5) {
            nextScroll += metrics.cycleWidth;
          }
          virtualScrollLeftRef.current = nextScroll;
          track.scrollLeft = nextScroll;
          updateCenterFocusTransforms();
        }
      } else if (track && !arrowAnimRafRef.current) {
        virtualScrollLeftRef.current = track.scrollLeft;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [
    prefersReducedMotion,
    isLooped,
    trackItems.length,
    isLoading,
    lightboxIndex,
    getTrackMetrics,
    updateCenterFocusTransforms,
  ]);

  // Smooth rAF-driven scroll when clicking pagination dots
  const scrollToPhotoIndex = useCallback(
    (targetOriginalIndex: number) => {
      const metrics = getTrackMetrics();
      if (!metrics || filteredPhotos.length === 0) return;
      const { track, cycleWidth } = metrics;

      if (arrowAnimRafRef.current !== null) {
        cancelAnimationFrame(arrowAnimRafRef.current);
        arrowAnimRafRef.current = null;
      }

      resumeAtRef.current = performance.now() + IDLE_RESUME_AFTER_INTERACTION_MS;

      const centerInContent = track.scrollLeft + track.clientWidth / 2;
      let targetEl: HTMLElement | null = null;
      let minDist = Infinity;

      for (let i = 0; i < trackItems.length; i += 1) {
        if (trackItems[i].originalIndex !== targetOriginalIndex) continue;
        const el = cardElsRef.current[i];
        if (!el) continue;
        const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - centerInContent);
        if (d < minDist) {
          minDist = d;
          targetEl = el;
        }
      }

      if (!targetEl) return;
      const startLeft = track.scrollLeft;
      const targetLeft = targetEl.offsetLeft + targetEl.offsetWidth / 2 - track.clientWidth / 2;

      if (prefersReducedMotion) {
        let clamped = targetLeft;
        if (isLooped && cycleWidth > 0) {
          if (clamped >= cycleWidth * 2) clamped -= cycleWidth;
          else if (clamped < cycleWidth * 0.5) clamped += cycleWidth;
        }
        track.scrollLeft = clamped;
        virtualScrollLeftRef.current = clamped;
        updateCenterFocusTransforms();
        return;
      }

      const delta = targetLeft - startLeft;
      const duration = 420;
      const startTime = performance.now();

      const animateStep = (now: number) => {
        const progress = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        let current = startLeft + delta * eased;

        if (isLooped && cycleWidth > 0) {
          if (current >= cycleWidth * 2) current -= cycleWidth;
          else if (current < cycleWidth * 0.5) current += cycleWidth;
        }

        track.scrollLeft = current;
        virtualScrollLeftRef.current = current;
        updateCenterFocusTransforms();

        if (progress < 1) {
          arrowAnimRafRef.current = requestAnimationFrame(animateStep);
        } else {
          arrowAnimRafRef.current = null;
          normalizeInfiniteLoopScroll();
          virtualScrollLeftRef.current = track.scrollLeft;
          resumeAtRef.current = performance.now() + IDLE_RESUME_AFTER_INTERACTION_MS;
        }
      };

      arrowAnimRafRef.current = requestAnimationFrame(animateStep);
    },
    [
      getTrackMetrics,
      filteredPhotos.length,
      trackItems,
      prefersReducedMotion,
      isLooped,
      updateCenterFocusTransforms,
      normalizeInfiniteLoopScroll,
    ]
  );

  // Clean up any in-flight arrow animation on unmount
  useEffect(() => {
    return () => {
      if (arrowAnimRafRef.current !== null) {
        cancelAnimationFrame(arrowAnimRafRef.current);
      }
    };
  }, []);

  // Desktop mouse drag-to-scroll (leaves mobile touch scrolling native & pauses auto-scroll cleanly)
  const handleTrackPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;

    if (arrowAnimRafRef.current !== null) {
      cancelAnimationFrame(arrowAnimRafRef.current);
      arrowAnimRafRef.current = null;
    }

    isDraggingRef.current = true;
    const startX = e.clientX;
    const startScrollLeft = track.scrollLeft;
    let moved = false;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      if (!moved && Math.abs(dx) > 6) {
        moved = true;
        setIsDragging(true);
      }
      if (moved) {
        moveEvent.preventDefault();
        track.scrollLeft = startScrollLeft - dx;
        virtualScrollLeftRef.current = track.scrollLeft;
      }
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      isDraggingRef.current = false;
      setIsDragging(false);
      if (moved) {
        suppressClickUntilRef.current = performance.now() + 140;
      }
      resumeAtRef.current = performance.now() + IDLE_RESUME_AFTER_INTERACTION_MS;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, []);

  // Touch & wheel pause coordination
  const handleTrackTouchStart = useCallback(() => {
    if (arrowAnimRafRef.current !== null) {
      cancelAnimationFrame(arrowAnimRafRef.current);
      arrowAnimRafRef.current = null;
    }
    isTouchingRef.current = true;
  }, []);

  const handleTrackTouchEnd = useCallback(() => {
    isTouchingRef.current = false;
    if (trackRef.current) {
      virtualScrollLeftRef.current = trackRef.current.scrollLeft;
    }
    resumeAtRef.current = performance.now() + IDLE_RESUME_AFTER_INTERACTION_MS;
  }, []);

  const handleTrackWheel = useCallback(() => {
    resumeAtRef.current = performance.now() + IDLE_RESUME_AFTER_INTERACTION_MS;
  }, []);

  // Lightbox keyboard navigation
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (lightboxIndex === null || filteredPhotos.length === 0) return;
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev !== null ? (prev + 1) % filteredPhotos.length : 0));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev !== null ? (prev - 1 + filteredPhotos.length) % filteredPhotos.length : 0
        );
      }
    },
    [lightboxIndex, filteredPhotos.length]
  );

  useEffect(() => {
    if (lightboxIndex !== null) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [lightboxIndex, handleKeyDown]);

  const openLightboxAtIndex = (originalIndex: number) => {
    if (performance.now() < suppressClickUntilRef.current) return;
    setLightboxIndex(originalIndex);
  };

  // Mobile swipe handlers inside Lightbox
  const handleLightboxTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.targetTouches[0].clientX;
  };

  const handleLightboxTouchMove = (e: React.TouchEvent) => {
    touchEndXRef.current = e.targetTouches[0].clientX;
  };

  const handleLightboxTouchEnd = () => {
    if (touchStartXRef.current === null || touchEndXRef.current === null || filteredPhotos.length === 0) {
      return;
    }
    const distance = touchStartXRef.current - touchEndXRef.current;
    const minSwipeDistance = 45;

    if (distance > minSwipeDistance) {
      setLightboxIndex((prev) => (prev !== null ? (prev + 1) % filteredPhotos.length : 0));
    } else if (distance < -minSwipeDistance) {
      setLightboxIndex((prev) =>
        prev !== null ? (prev - 1 + filteredPhotos.length) % filteredPhotos.length : 0
      );
    }

    touchStartXRef.current = null;
    touchEndXRef.current = null;
  };

  const markImageFailed = (id: string) => {
    setFailedImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const activePhoto = lightboxIndex !== null ? filteredPhotos[lightboxIndex] : null;

  return (
    <section
      ref={sectionRef}
      id="gallery"
      className="py-16 sm:py-20 lg:py-24 scroll-mt-24 sm:scroll-mt-28 bg-transparent relative overflow-x-hidden transition-colors duration-300 font-['Poppins']"
    >
      {/* Subtle atmospheric accent glow matching site palette */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute bottom-10 right-1/4 w-[320px] sm:w-[440px] h-[320px] sm:h-[440px] bg-[#29492F]/10 dark:bg-[#29492F]/18 rounded-full blur-[110px]" />
      </div>

      {/* SECTION HEADER & CONTROLS */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-7 sm:mb-9 gap-4 sm:gap-6">
          <div className="max-w-2xl">
            <span className="block text-[#D85A17] dark:text-[#FF9E64] text-[11px] sm:text-xs font-bold tracking-[0.2em] uppercase mb-2.5">
              Event Gallery
            </span>

            <h2
              style={{ textWrap: 'balance' }}
              className="font-['Poppins'] font-black text-[clamp(1.75rem,4vw+0.6rem,3.6rem)] text-slate-900 dark:text-[#F4E8D2] tracking-tight leading-[1.12] uppercase"
            >
              Stories From <span className="text-gradient-orange">The Road</span>
            </h2>
          </div>

          <div className="max-w-md lg:text-right">
            <p className="text-slate-700 dark:text-[#F4E8D2]/80 text-xs sm:text-sm lg:text-base font-medium leading-relaxed">
              Wide-open routes, unforgettable stops, and real moments captured with the crew across Kenya.
            </p>
          </div>
        </div>

        {/* CATEGORY FILTER TABS */}
        <div className="flex items-center justify-start mb-4 sm:mb-6">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            {(['All', 'Events', 'Crowd', 'Moments', 'Backstage'] as FilterCategory[]).map((tab) => {
              const isActive = activeFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveFilter(tab)}
                  style={!isActive ? glassStyles.cardStyle : undefined}
                  className={`min-h-[40px] sm:min-h-[42px] px-2 sm:px-4 lg:px-5 py-2 rounded-xl text-[10px] sm:text-xs font-bold uppercase tracking-[0.03em] sm:tracking-wider transition-colors duration-200 whitespace-nowrap cursor-pointer shrink-0 select-none border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A] ${
                    isActive
                      ? 'bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white shadow-md shadow-[#E67A3A]/20 border-[#E67A3A]'
                      : 'text-slate-800 dark:text-white/90 hover:border-[#E67A3A]/60'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* LOADING / EMPTY / CAROUSEL TRACK */}
      {isLoading ? (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 py-12 sm:py-14 lg:py-16">
          <div className="flex items-center justify-center gap-[18px] sm:gap-[24px] lg:gap-[28px] overflow-hidden">
            {[0, 1, 2].map((skeletonIdx) => (
              <div
                key={skeletonIdx}
                className={`shrink-0 w-[228px] sm:w-[270px] lg:w-[300px] xl:w-[330px] h-[304px] sm:h-[360px] lg:h-[400px] xl:h-[440px] rounded-none bg-slate-200/60 dark:bg-white/5 animate-pulse ${
                  skeletonIdx === 1 ? 'scale-[1.22]' : 'scale-[0.78] opacity-75'
                }`}
              />
            ))}
          </div>
        </div>
      ) : filteredPhotos.length === 0 ? (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div
            style={glassStyles.cardStyle}
            className="rounded-2xl sm:rounded-3xl border p-10 text-center transition-all duration-300"
          >
            <ImageIcon className="w-10 h-10 text-[#E67A3A] mx-auto mb-3 opacity-85" />
            <p className="text-slate-900 dark:text-white font-bold text-base mb-1">
              {processedPhotos.length === 0
                ? 'No gallery photos published yet'
                : `No photos in ${activeFilter} right now`}
            </p>
            <p
              style={{ color: glassStyles.descriptionColor }}
              className="text-sm font-['Inter',sans-serif] mb-4"
            >
              {processedPhotos.length === 0
                ? 'Photos uploaded in the Admin Gallery Manager will appear right here.'
                : 'Switch filter tabs to view all uploaded event photos.'}
            </p>
            {processedPhotos.length > 0 && activeFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setActiveFilter('All')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white text-xs font-bold uppercase tracking-wider cursor-pointer border border-white/25 shadow-md"
              >
                Show All Photos
              </button>
            )}
          </div>
        </div>
      ) : (
        /* CENTER-FOCUSED AUTOMATIC INFINITE HORIZONTAL CAROUSEL */
        <div
          className="relative z-10 w-full"
          onMouseEnter={() => {
            isHoveredRef.current = true;
          }}
          onMouseLeave={() => {
            isHoveredRef.current = false;
          }}
        >
          <div
            ref={trackRef}
            onPointerDown={handleTrackPointerDown}
            onTouchStart={handleTrackTouchStart}
            onTouchEnd={handleTrackTouchEnd}
            onTouchCancel={handleTrackTouchEnd}
            onWheel={handleTrackWheel}
            role="region"
            aria-label="Event photographs horizontal carousel"
            className={`flex flex-nowrap items-center gap-[18px] sm:gap-[24px] lg:gap-[28px] overflow-x-auto overflow-y-hidden scrollbar-hide touch-pan-x py-12 sm:py-14 lg:py-16 ${
              !isLooped ? 'justify-center px-4' : 'px-4'
            } ${isDragging ? 'cursor-grabbing select-none' : 'cursor-grab'}`}
          >
            {trackItems.map((entry, idx) => {
              const { photo, originalIndex, cloneKey } = entry;
              const hasFailed = Boolean(failedImages[photo.id]);
              return (
                <article
                  key={cloneKey}
                  ref={(el) => {
                    cardElsRef.current[idx] = el;
                  }}
                  role="button"
                  tabIndex={
                    !isLooped || (idx >= cycleLen && idx < cycleLen + filteredPhotos.length)
                      ? 0
                      : -1
                  }
                  onClick={() => openLightboxAtIndex(originalIndex)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openLightboxAtIndex(originalIndex);
                    }
                  }}
                  aria-label={`View ${photo.title} in gallery lightbox`}
                  style={{ transformOrigin: 'center center', willChange: 'transform' }}
                  className="group relative shrink-0 w-[228px] sm:w-[270px] lg:w-[300px] xl:w-[330px] h-[304px] sm:h-[360px] lg:h-[400px] xl:h-[440px] rounded-none overflow-hidden bg-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
                >
                  {!hasFailed ? (
                    <>
                      <img
                        aria-hidden="true"
                        loading={idx < 8 ? 'eager' : 'lazy'}
                        draggable={false}
                        src={photo.image_url}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl brightness-[0.4] opacity-80 pointer-events-none select-none"
                      />
                      <img
                        loading={idx < 8 ? 'eager' : 'lazy'}
                        draggable={false}
                        src={photo.image_url}
                        alt={photo.title}
                        referrerPolicy="no-referrer"
                        onError={() => markImageFailed(photo.id)}
                        className="relative z-10 w-full h-full object-contain transition-transform duration-300 ease-out group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100 select-none"
                      />
                    </>
                  ) : (
                    <div className="relative z-10 w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0F1F2C] to-[#08121B] text-[#F4E8D2]/60 px-6 text-center">
                      <ImageIcon className="w-9 h-9 text-[#E67A3A]/75 mb-2" />
                      <span className="text-xs font-medium line-clamp-1">{photo.title}</span>
                    </div>
                  )}

                  {/* Subtle dark gradient scrim at bottom for text legibility */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 z-20 h-1/3 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none"
                  />

                  {/* Dynamic dark overlay for side previews so the center image remains the focal point */}
                  <div
                    ref={(el) => {
                      dimmerElsRef.current[idx] = el;
                    }}
                    aria-hidden="true"
                    style={{ willChange: 'opacity' }}
                    className="absolute inset-0 z-30 bg-black pointer-events-none"
                  />

                  {/* Event Title & Location / Date (when available) */}
                  <div className="absolute bottom-3 left-4 right-4 sm:bottom-3.5 sm:left-5 sm:right-5 z-20 pointer-events-none">
                    {(photo.location || photo.dateLabel) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-xs font-medium text-[#F4E8D2]/85 mb-1">
                        {photo.location && (
                          <span className="inline-flex items-center gap-1 min-w-0 max-w-[65%]">
                            <MapPin className="w-3 h-3 text-[#FF9E64] shrink-0" />
                            <span className="truncate">{photo.location}</span>
                          </span>
                        )}
                        {photo.location && photo.dateLabel && (
                          <span aria-hidden="true" className="text-white/40">
                            ·
                          </span>
                        )}
                        {photo.dateLabel && (
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <Calendar className="w-3 h-3 text-[#FF9E64] shrink-0" />
                            <span>{photo.dateLabel}</span>
                          </span>
                        )}
                      </div>
                    )}
                    <h3 className="text-white text-sm sm:text-base lg:text-lg font-bold tracking-tight leading-snug line-clamp-1">
                      {photo.title}
                    </h3>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Minimal Centered Pagination Dots */}
          {filteredPhotos.length > 1 && (
            <div
              role="tablist"
              aria-label="Gallery slide indicators"
              className="flex items-center justify-center gap-2 sm:gap-2.5 mt-4 sm:mt-5 px-4"
            >
              {filteredPhotos.map((photo, idx) => {
                const isDotActive = idx === activeOriginalIndex;
                return (
                  <button
                    key={photo.id}
                    type="button"
                    role="tab"
                    aria-selected={isDotActive}
                    aria-label={`View photo ${idx + 1} of ${filteredPhotos.length}`}
                    onClick={() => scrollToPhotoIndex(idx)}
                    className="p-1.5 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A] rounded-full"
                  >
                    <span
                      className={`block w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full transition-all duration-300 ${
                        isDotActive
                          ? 'bg-[#E67A3A] scale-125'
                          : 'bg-slate-400/50 dark:bg-[#F4E8D2]/30 hover:bg-slate-500/75 dark:hover:bg-[#F4E8D2]/55'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX (portaled to document.body so it sits above fixed navbar) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {lightboxIndex !== null && activePhoto && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                role="dialog"
                aria-modal="true"
                aria-label={activePhoto.title}
                className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 backdrop-blur-md p-3 sm:p-6"
                onClick={() => setLightboxIndex(null)}
                onTouchStart={handleLightboxTouchStart}
                onTouchMove={handleLightboxTouchMove}
                onTouchEnd={handleLightboxTouchEnd}
              >
                {/* Top Bar Controls */}
                <div
                  className="absolute top-3 left-3 right-3 sm:top-6 sm:left-6 sm:right-6 flex items-center justify-between z-50 pointer-events-auto"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-3 text-white/85">
                    <span className="text-xs sm:text-sm font-semibold tabular-nums tracking-wider">
                      {String(lightboxIndex + 1).padStart(2, '0')} /{' '}
                      {String(filteredPhotos.length).padStart(2, '0')}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setLightboxIndex(null)}
                    aria-label="Close fullscreen view"
                    className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white hover:text-black text-white flex items-center justify-center transition-colors duration-200 border border-white/20 hover:border-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Left Nav Button */}
                {filteredPhotos.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxIndex((prev) =>
                        prev !== null ? (prev - 1 + filteredPhotos.length) % filteredPhotos.length : 0
                      );
                    }}
                    aria-label="Previous image"
                    className="absolute left-2 sm:left-6 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white/10 hover:bg-white hover:text-black text-white flex items-center justify-center transition-colors duration-200 z-50 border border-white/20 hover:border-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A]"
                  >
                    <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
                  </button>
                )}

                {/* Right Nav Button */}
                {filteredPhotos.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxIndex((prev) =>
                        prev !== null ? (prev + 1) % filteredPhotos.length : 0
                      );
                    }}
                    aria-label="Next image"
                    className="absolute right-2 sm:right-6 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white/10 hover:bg-white hover:text-black text-white flex items-center justify-center transition-colors duration-200 z-50 border border-white/20 hover:border-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A]"
                  >
                    <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
                  </button>
                )}

                {/* Active Image Content */}
                <div
                  className="relative max-w-5xl max-h-[84vh] flex flex-col items-center justify-center w-full px-10 sm:px-16"
                  onClick={(e) => e.stopPropagation()}
                >
                  {!failedImages[activePhoto.id] ? (
                    <motion.img
                      key={activePhoto.id}
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={{ duration: 0.2 }}
                      src={activePhoto.image_url}
                      alt={activePhoto.title}
                      referrerPolicy="no-referrer"
                      onError={() => markImageFailed(activePhoto.id)}
                      className="max-w-full max-h-[68vh] sm:max-h-[74vh] object-contain rounded-2xl select-none"
                    />
                  ) : (
                    <div className="w-full max-w-xl h-72 rounded-2xl bg-[#0F1F2C] flex flex-col items-center justify-center text-[#F4E8D2]/70">
                      <ImageIcon className="w-10 h-10 text-[#E67A3A] mb-2" />
                      <p className="text-sm font-medium">{activePhoto.title}</p>
                    </div>
                  )}

                  {/* Bottom Caption */}
                  <div className="mt-4 text-center px-4">
                    <h4 className="text-white text-base sm:text-xl font-bold tracking-tight line-clamp-1">
                      {activePhoto.title}
                    </h4>
                    {(activePhoto.location || activePhoto.dateLabel) && (
                      <p className="text-[#F4E8D2]/75 text-xs sm:text-sm font-medium mt-1 flex items-center justify-center gap-2 flex-wrap">
                        {activePhoto.location && <span>{activePhoto.location}</span>}
                        {activePhoto.location && activePhoto.dateLabel && (
                          <span aria-hidden="true" className="text-white/40">
                            ·
                          </span>
                        )}
                        {activePhoto.dateLabel && <span>{activePhoto.dateLabel}</span>}
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </section>
  );
};
