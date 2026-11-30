import React, { useState, useMemo, useEffect } from 'react';
import { useTestimonials } from '../hooks/useSupabaseData';
import { Testimonial } from '../types';
import { Star, Quote, ChevronLeft, ChevronRight, CheckCircle2, MessageSquare } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export const TestimonialsCarousel: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const { data: dbTestimonials } = useTestimonials();
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);

  const combinedTestimonials = useMemo(() => {
    if (dbTestimonials && dbTestimonials.length > 0) {
       return dbTestimonials.map(t => ({
         id: t.id,
         name: t.client_name,
         location: t.client_role || '',
         avatar: t.avatar_url || '',
         trip: t.package_title || '',
         rating: t.rating || 5,
         reviewText: t.content,
         date: new Date().toISOString(),
         verified: true
       }));
    }
    // Fallback to local data only if db is empty
    return [];
  }, [dbTestimonials]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isAutoPlaying && combinedTestimonials.length > 0) {
      interval = setInterval(() => {
        setCurrentIndex((prev) => (prev + 1) % combinedTestimonials.length);
      }, 5000);
    }
    return () => clearInterval(interval);
  }, [isAutoPlaying, combinedTestimonials.length]);

  const prevSlide = () => {
    setIsAutoPlaying(false);
    setCurrentIndex((prev) => (prev === 0 ? combinedTestimonials.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    setIsAutoPlaying(false);
    setCurrentIndex((prev) => (prev + 1) % combinedTestimonials.length);
  };

  if (!combinedTestimonials || combinedTestimonials.length === 0) return null;

  const current = combinedTestimonials[currentIndex] || combinedTestimonials[0];

  return (
    <section id="testimonials" className="relative py-12 sm:py-16 lg:py-20 bg-transparent overflow-hidden transition-colors duration-300">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full sm:w-[800px] h-[300px] sm:h-[400px] bg-[#E67A3A]/14 dark:bg-[#E67A3A]/12 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute -bottom-16 right-1/4 w-[360px] h-[360px] bg-[#29492F]/10 dark:bg-[#29492F]/22 blur-[120px] rounded-full pointer-events-none" />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        <div className="text-center mb-8 sm:mb-12">
          <div className="glass-pill inline-flex items-center justify-center w-12 h-12 sm:w-16 sm:h-16 rounded-full mb-4 sm:mb-6 text-[#E67A3A]">
            <MessageSquare className="w-6 h-6 sm:w-8 sm:h-8" />
          </div>
          <h2 className="font-['Poppins'] font-black text-[clamp(1.75rem,4vw+0.75rem,3.75rem)] text-slate-900 dark:text-[#F4E8D2] uppercase tracking-tight leading-none mb-2.5 sm:mb-4">
            Certified <span className="text-gradient-orange">Stories</span>
          </h2>
          <p className="text-slate-600 dark:text-[#F4E8D2]/75 text-sm sm:text-base lg:text-lg max-w-2xl mx-auto">
            Real experiences from travelers who trusted us with their ultimate adventure.
          </p>
        </div>

        <div className="max-w-4xl mx-auto relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentIndex}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.5, ease: "easeInOut" }}
              className="glass-panel rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-12 relative"
            >
              <Quote className="absolute top-5 right-5 sm:top-8 sm:right-8 w-10 h-10 sm:w-16 sm:h-16 text-black/10 dark:text-white/[0.08]" />
              
              <div className="flex gap-1 mb-4 sm:mb-6">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className={`w-4 h-4 sm:w-5 sm:h-5 ${i < current.rating ? 'fill-black text-black dark:fill-white dark:text-white' : 'text-neutral-200 dark:text-white/20'}`} />
                ))}
              </div>

              <p className="text-neutral-900 dark:text-neutral-100 text-sm sm:text-base md:text-xl leading-relaxed font-['Poppins'] italic mb-6 sm:mb-8 relative z-10">
                "{current.reviewText}"
              </p>

              <div className="flex items-center gap-3.5 sm:gap-4">
                {current.avatar ? (
                  <img loading="lazy" src={current.avatar} alt={current.name} className="w-11 h-11 sm:w-14 sm:h-14 rounded-full object-cover border-2 border-black/15 dark:border-white/25 shadow-sm" />
                ) : (
                  <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full bg-black text-white dark:bg-white dark:text-black border-2 border-black/20 dark:border-white/25 flex items-center justify-center font-black text-base sm:text-lg shrink-0">
                    {(current.name?.[0] || 'C').toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="text-black dark:text-white text-sm sm:text-base font-bold tracking-wide flex items-center gap-2">
                    <span className="truncate">{current.name}</span>
                    {current.verified && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </h4>
                  {(current.location || current.trip) && (
                    <div className="text-neutral-500 dark:text-neutral-400 text-xs sm:text-sm flex flex-wrap items-center gap-2">
                      {current.location && <span>{current.location}</span>}
                      {current.location && current.trip && <span className="w-1 h-1 rounded-full bg-neutral-300 dark:bg-white/25" />}
                      {current.trip && <span className="text-black dark:text-white font-semibold">{current.trip}</span>}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          <div className="flex items-center justify-between mt-7 sm:mt-10 lg:mt-12 gap-3">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap flex-1">
              {combinedTestimonials.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => { setIsAutoPlaying(false); setCurrentIndex(idx); }}
                  className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center cursor-pointer" aria-label="Slide dot">
                  <span className={`h-2 rounded-full transition-all ${currentIndex === idx ? 'w-8 sm:w-12 bg-black dark:bg-white' : 'w-2.5 sm:w-3 bg-neutral-300 hover:bg-neutral-500 dark:bg-white/25 dark:hover:bg-white/60'}`}></span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
              <button onClick={prevSlide} aria-label="Previous testimonial" className="glass-pill w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-all cursor-pointer">
                <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
              <button onClick={nextSlide} aria-label="Next testimonial" className="glass-pill w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-all cursor-pointer">
                <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>
          </div>
          
        </div>
      </div>
    </section>
  );
};
