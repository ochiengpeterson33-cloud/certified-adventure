import React, { useState } from 'react';
import { ExperienceItem } from '../types';
import { X, CheckCircle, XCircle, Clock, MapPin, Users, Calendar, Star, ShieldCheck, ChevronRight, Award, Compass, MessageSquare } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ExperienceModalProps {
  experience: ExperienceItem | null;
  onClose: () => void;
  onOpenBookingModal: (destination: string, packageTitle: string) => void;
}

export const ExperienceModal: React.FC<ExperienceModalProps> = ({
  experience,
  onClose,
  onOpenBookingModal,
}) => {
  const [activeTab, setActiveTab] = useState<'itinerary' | 'gallery' | 'inclusions'>('itinerary');
  const [selectedImage, setSelectedImage] = useState<string>('');

  

  
  const [cachedExperience, setCachedExperience] = React.useState<ExperienceItem | null>(null);
  React.useEffect(() => {
    if (experience) {
      setCachedExperience(experience);
    }
  }, [experience]);

  const displayExp = experience || cachedExperience;
  const currentHeroImage = selectedImage || displayExp?.image;


  return (
    <AnimatePresence>
      {displayExp && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 dark:bg-black/85 backdrop-blur-xl"
        />

        {/* Modal Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="glass-modal relative w-full max-w-4xl rounded-3xl overflow-hidden z-10 my-2 sm:my-8 max-h-[95vh] sm:max-h-[90vh] flex flex-col"
        >
          {/* Top Header Banner */}
          <div className="relative h-48 sm:h-64 md:h-80 flex-shrink-0 bg-black">
            {currentHeroImage ? (
              <img
                src={currentHeroImage}
                alt={displayExp.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-black to-neutral-900 text-white/40">
                <Compass className="w-16 h-16" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

            {/* Close Button */}
            <button
              onClick={onClose}
              aria-label="Close modal"
              className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 backdrop-blur-md text-white hover:bg-white hover:text-black transition-colors border border-white/25 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Title & Metadata Overlay */}
            <div className="absolute bottom-6 left-6 right-6">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="px-3 py-1 rounded-full bg-white text-black backdrop-blur-sm border border-white/25 text-[10px] font-bold uppercase tracking-wider">
                  {displayExp.category}
                </span>
                <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-sm border border-white/25 text-white text-[10px] font-bold">
                  {displayExp.difficulty} Level
                </span>
                <div className="flex items-center gap-1 text-white text-xs font-bold bg-black/65 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/30">
                  <Star className="w-3.5 h-3.5 fill-white text-white" />
                  <span>{displayExp.rating} ({displayExp.reviewsCount} reviews)</span>
                </div>
              </div>

              <h2 className="font-['Poppins'] font-black text-2xl sm:text-3xl text-white tracking-tight">
                {displayExp.title}
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs text-white/85 mt-1 font-medium">
                <span className="flex items-center gap-1 text-white">
                  <MapPin className="w-3.5 h-3.5" />
                  {displayExp.location}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-white/80" />
                  {displayExp.duration}
                </span>
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-white/80" />
                  Next Departure: {displayExp.nextDeparture}
                </span>
              </div>
            </div>
          </div>

          {/* Modal Tab Controls */}
          <div className="flex items-center gap-2 px-6 py-3 border-b border-neutral-200/70 dark:border-white/10 bg-white/55 dark:bg-white/[0.04] flex-shrink-0 overflow-x-auto whitespace-nowrap scrollbar-hide">
            <button
              onClick={() => setActiveTab('itinerary')}
              className={`px-4 py-2.5 sm:py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'itinerary'
                  ? 'bg-black text-white dark:bg-white dark:text-black shadow-md border border-black dark:border-white'
                  : 'glass-pill text-neutral-700 hover:text-black dark:text-white/75 dark:hover:text-white'
              }`}
            >
              Day-by-Day Itinerary
            </button>

            <button
              onClick={() => setActiveTab('inclusions')}
              className={`px-4 py-2.5 sm:py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'inclusions'
                  ? 'bg-black text-white dark:bg-white dark:text-black shadow-md border border-black dark:border-white'
                  : 'glass-pill text-neutral-700 hover:text-black dark:text-white/75 dark:hover:text-white'
              }`}
            >
              What's Included
            </button>

            <button
              onClick={() => setActiveTab('gallery')}
              className={`px-4 py-2.5 sm:py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'gallery'
                  ? 'bg-black text-white dark:bg-white dark:text-black shadow-md border border-black dark:border-white'
                  : 'glass-pill text-neutral-700 hover:text-black dark:text-white/75 dark:hover:text-white'
              }`}
            >
              Photo Gallery ({displayExp.gallery?.length || 0})
            </button>
          </div>

          {/* Modal Scrollable Body */}
          <div className="p-6 overflow-y-auto flex-1 space-y-6">
            {activeTab === 'itinerary' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-black dark:text-white mb-2">Trip Overview</h4>
                  <p className="text-sm text-neutral-700 dark:text-white/90 leading-relaxed font-normal">
                    {displayExp.description}
                  </p>
                </div>

                {/* Highlights List */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-black dark:text-white mb-3">Key Highlights</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {displayExp.highlights?.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-2 p-3 rounded-2xl bg-neutral-50/85 dark:bg-white/[0.05] border border-neutral-200 dark:border-white/15 text-xs text-neutral-800 dark:text-white">
                        <Award className="w-4 h-4 text-black dark:text-white flex-shrink-0" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Timeline Days */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-black dark:text-white mb-4">Detailed Daily Schedule</h4>
                  <div className="space-y-4">
                    {displayExp.itinerary?.map((day) => (
                      <div key={day.day} className="p-4 rounded-2xl bg-neutral-50/85 dark:bg-white/[0.05] border border-neutral-200 dark:border-white/15 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="px-3 py-1 rounded-full bg-black/10 dark:bg-white/15 border border-black/25 dark:border-white/30 text-black dark:text-white text-xs font-bold">
                            Day {day.day}
                          </span>
                          <span className="text-[11px] font-medium text-neutral-500 dark:text-white/60">
                            Meals: {day.mealsIncluded}
                          </span>
                        </div>
                        <h5 className="font-['Poppins'] font-bold text-sm text-black dark:text-white">
                          {day.title}
                        </h5>
                        <p className="text-xs text-neutral-600 dark:text-white/75 leading-relaxed">
                          {day.description}
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {day.activities?.map((act, i) => (
                            <span key={i} className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-black/70 text-black dark:text-white border border-neutral-300 dark:border-white/25">
                              • {act}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'inclusions' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Included */}
                <div className="p-5 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/[0.08] border border-emerald-500/35 space-y-3">
                  <h4 className="text-sm font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4" />
                    <span>Included in Price</span>
                  </h4>
                  <ul className="space-y-2 text-xs text-neutral-700 dark:text-white/90">
                    {displayExp.included?.map((inc, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                        <span>{inc}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Not Included */}
                <div className="p-5 rounded-2xl bg-rose-500/10 dark:bg-rose-500/[0.08] border border-rose-500/35 space-y-3">
                  <h4 className="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                    <XCircle className="w-4 h-4" />
                    <span>Not Included</span>
                  </h4>
                  <ul className="space-y-2 text-xs text-neutral-600 dark:text-white/75">
                    {displayExp.notIncluded?.map((exc, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-rose-600 dark:text-rose-400 font-bold">✕</span>
                        <span>{exc}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {activeTab === 'gallery' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {displayExp.gallery?.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedImage(img)}
                    className={`relative rounded-2xl overflow-hidden h-36 border-2 transition-all cursor-pointer ${
                      currentHeroImage === img ? 'border-black dark:border-white scale-95 shadow-lg' : 'border-neutral-200 dark:border-white/15 hover:opacity-85'
                    }`}
                  >
                    <img loading="lazy" src={img} alt="Gallery view" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Footer Sticky Reservation Bar */}
          <div className="p-4 sm:p-6 bg-white/65 dark:bg-white/[0.04] border-t border-neutral-200/70 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 flex-shrink-0">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-white/55 block">Investment Per Person</span>
              <div className="flex items-baseline gap-2">
                <span className="font-['Poppins'] font-black text-3xl text-black dark:text-white">${displayExp.price}</span>
                <span className="text-xs text-neutral-600 dark:text-white/65">All taxes & permits included</span>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <a
                href={`https://wa.me/254700000000?text=Hi!%20I'm%20interested%20in%20booking%20the%20${encodeURIComponent(displayExp.title)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-3 rounded-2xl bg-neutral-900 hover:bg-black dark:bg-white/15 dark:hover:bg-white/25 border border-black/20 dark:border-white/25 text-xs font-semibold text-white transition-colors flex items-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-white" />
                <span className="hidden sm:inline">Inquire on</span> WhatsApp
              </a>

              <button
                onClick={() => {
                  onClose();
                  onOpenBookingModal(displayExp.location, displayExp.title);
                }}
                className="glass-btn flex-1 sm:flex-none px-6 py-3 rounded-2xl font-['Poppins'] text-xs font-bold bg-black text-white dark:bg-white dark:text-black hover:bg-neutral-800 dark:hover:bg-neutral-200 border border-black dark:border-white shadow-lg shadow-black/20 dark:shadow-white/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>Reserve Seat Now</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
      )}
    </AnimatePresence>
  );
};
