import React from 'react';
import { Clock, Users, ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { usePackages } from '../hooks/useSupabaseData';

export const AdventuresSection: React.FC<{ onOpenBookingModal: () => void }> = ({ onOpenBookingModal }) => {
  const { data: dbPackages, isLoading } = usePackages();

  if (isLoading) {
    return (
      <section id="packages" className="py-12 sm:py-16 lg:py-20 bg-transparent relative flex justify-center transition-colors duration-300">
        <div className="w-12 h-12 border-4 border-[#E67A3A] border-t-transparent rounded-full animate-spin"></div>
      </section>
    );
  }

  const packages = dbPackages || [];

  if (packages.length === 0) return null;

  return (
    <section id="packages" className="py-12 sm:py-16 lg:py-20 bg-transparent relative transition-colors duration-300 overflow-hidden">
      <div className="pointer-events-none absolute -top-24 right-0 w-[420px] h-[420px] rounded-full bg-[#E67A3A]/14 dark:bg-[#E67A3A]/12 blur-[130px]" />
      <div className="pointer-events-none absolute -bottom-24 left-0 w-[380px] h-[380px] rounded-full bg-[#29492F]/10 dark:bg-[#29492F]/22 blur-[120px]" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        <div className="flex flex-row items-end justify-between mb-8 sm:mb-12 gap-4">
          <div className="max-w-2xl min-w-0">
            <h2 className="font-['Poppins'] font-black text-[clamp(1.75rem,4vw+0.75rem,3.75rem)] text-slate-900 dark:text-[#F4E8D2] uppercase tracking-tight leading-none mb-2.5 sm:mb-4">
              Choose Your <br/><span className="text-gradient-orange">Next Adventure</span>
            </h2>
            <p className="text-slate-600 dark:text-[#F4E8D2]/75 text-sm sm:text-base lg:text-lg">Curated premium experiences designed for thrill-seekers and luxury travelers.</p>
          </div>
          <button
            type="button"
            onClick={onOpenBookingModal}
            className="min-h-[40px] px-4 py-2 rounded-full glass-pill inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-slate-900 dark:text-[#F4E8D2] hover:border-[#E67A3A]/60 font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>View All</span>
            <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 text-[#E67A3A]" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-8">
          {packages.map((adv, idx) => (
            <motion.div
              key={adv.id}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: idx * 0.1 }}
              className="group relative rounded-2xl sm:rounded-3xl overflow-hidden glass-card hover:-translate-y-1 flex flex-col"
            >
              {/* Image */}
              <div className="p-2.5 sm:p-3 pb-0">
                <div className="relative h-52 sm:h-60 lg:h-64 rounded-xl sm:rounded-2xl overflow-hidden bg-black ring-1 ring-black/15 dark:ring-white/15">
                  {(adv.featured_image || adv.image_url) ? (
                    <img loading="lazy" 
                      src={adv.featured_image || adv.image_url} 
                      alt={adv.title}
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700 filter brightness-95 dark:brightness-90"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-black via-neutral-900 to-neutral-800 text-white/50">
                      <ArrowRight className="w-12 h-12" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />
                  <div className="absolute top-3 right-3 sm:top-3.5 sm:right-3.5 bg-black/80 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/30 shadow-lg">
                    <span className="text-white font-bold font-['Poppins'] text-xs sm:text-sm">${adv.price}</span>
                  </div>
                </div>
              </div>
              
              {/* Content */}
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-['Poppins'] font-bold text-xl sm:text-2xl text-black dark:text-white mb-2 uppercase group-hover:opacity-75 transition-opacity">{adv.title}</h3>
                  <p className="text-neutral-600 dark:text-neutral-300 text-xs sm:text-sm mb-5 sm:mb-6 line-clamp-2">{adv.description}</p>
                  
                  <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-5 sm:mb-6">
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/10 dark:border-white/15 text-neutral-800 dark:text-neutral-200 text-xs font-medium">
                      <Clock className="w-3.5 h-3.5 text-black dark:text-white" />
                      <span>{adv.duration}</span>
                    </div>
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/10 dark:border-white/15 text-neutral-800 dark:text-neutral-200 text-xs font-medium">
                      <Users className="w-3.5 h-3.5 text-black dark:text-white" />
                      <span>{adv.total_seats} Seats</span>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={onOpenBookingModal}
                  className="w-full py-3 sm:py-3.5 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-wider text-white dark:text-black bg-black dark:bg-white hover:opacity-85 flex items-center justify-center gap-2 group/btn cursor-pointer transition-opacity"
                >
                  <span>Book Now</span>
                  <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};
