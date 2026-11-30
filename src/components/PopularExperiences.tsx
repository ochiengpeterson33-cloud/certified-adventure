import React, { useState, useMemo } from 'react';
import { ExperienceItem, ExperienceCategory } from '../types';
import { usePackages } from '../hooks/useSupabaseData';
import { Star, Clock, MapPin, Users, Compass, Eye, CalendarCheck, ShieldCheck, Search, SlidersHorizontal } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface PopularExperiencesProps {
  onSelectExperience: (item: ExperienceItem) => void;
  onOpenBookingModal: (destination?: string, packageTitle?: string) => void;
  filterDestination?: string;
  filterType?: string;
}

export const PopularExperiences: React.FC<PopularExperiencesProps> = ({
  onSelectExperience,
  onOpenBookingModal,
  filterDestination = '',
  filterType = '',
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>(filterType || 'All');
  const [searchQuery, setSearchQuery] = useState<string>(filterDestination || '');
  const [sortBy, setSortBy] = useState<'popular' | 'price-low' | 'price-high'>('popular');

  const { data: dbPackages, isLoading } = usePackages();

  const combinedExperiences = useMemo(() => {
    let list: ExperienceItem[] = [];
    if (dbPackages && dbPackages.length > 0) {
       const mappedPackages: ExperienceItem[] = dbPackages.map(pkg => ({
         id: pkg.id,
         title: pkg.title,
         category: 'Tours',
         tagline: pkg.description || 'Discover this amazing package.',
         location: pkg.title,
         region: 'Kenya',
         duration: `${pkg.duration_days} Days`,
         price: pkg.price,
         rating: 5.0,
         reviewsCount: 12,
         seatsRemaining: 8,
         totalSeats: 15,
         nextDeparture: 'Flexible',
         image: pkg.featured_image || '',
         gallery: pkg.featured_image ? [pkg.featured_image] : [],
         description: pkg.description || '',
         highlights: [],
         difficulty: 'Moderate',
         included: [],
         notIncluded: [],
         itinerary: [],
         featured: pkg.is_featured
       }));
       list = [...mappedPackages, ...list];
    }
    return list;
  }, [dbPackages]);

  const categories: ExperienceCategory[] = [
    'All',
    'Road Trips',
    'Adventures',
    'Tours',
    'Travel Packages',
    'Weekend Escapes',
    'Camping',
    'Hiking',
  ];

  const filteredExperiences = combinedExperiences.filter((exp) => {
    const matchesCategory =
      selectedCategory === 'All' || exp.category === selectedCategory;
    const matchesSearch =
      searchQuery === '' ||
      exp.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      exp.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
      exp.tagline.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  }).sort((a, b) => {
    if (sortBy === 'price-low') return a.price - b.price;
    if (sortBy === 'price-high') return b.price - a.price;
    return b.rating - a.rating;
  });

  return (
    <section id="packages" className="relative py-24 bg-white/80 dark:bg-black/85 border-t border-neutral-200/80 dark:border-white/10 transition-colors duration-300 overflow-hidden">
      <div className="pointer-events-none absolute -top-24 right-0 w-[420px] h-[420px] rounded-full bg-black/[0.04] dark:bg-white/[0.05] blur-[130px]" />
      <div className="pointer-events-none absolute -bottom-24 left-0 w-[380px] h-[380px] rounded-full bg-black/[0.03] dark:bg-white/[0.04] blur-[120px]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-pill text-black dark:text-white text-xs font-bold uppercase tracking-widest mb-3">
              <Compass className="w-3.5 h-3.5" />
              <span>Unforgettable Journeys</span>
            </div>
            <h2 className="font-['Poppins'] font-black text-3xl sm:text-4xl md:text-5xl text-black dark:text-white tracking-tight">
              Popular <span className="text-gradient-orange">Adventures & Packages</span>
            </h2>
            <p className="text-sm sm:text-base text-neutral-600 dark:text-white/70 mt-2 max-w-xl">
              Handcrafted overland road trips, luxury wildlife safaris, and mountain trekking expeditions designed for comfort and style.
            </p>
          </div>

          {/* Search & Sort Controls */}
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-black dark:text-white absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none" />
              <input
                type="text"
                placeholder="Search trip or place..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl glass-input text-xs font-medium text-black dark:text-white placeholder-neutral-400 dark:placeholder-white/40"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <SlidersHorizontal className="w-4 h-4 text-black dark:text-white flex-shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'popular' | 'price-low' | 'price-high')}
                className="w-full sm:w-auto py-2.5 px-3.5 rounded-2xl glass-input text-xs font-medium text-black dark:text-white cursor-pointer"
              >
                <option value="popular" className="bg-white dark:bg-black">Most Popular</option>
                <option value="price-low" className="bg-white dark:bg-black">Price: Low to High</option>
                <option value="price-high" className="bg-white dark:bg-black">Price: High to Low</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-10 no-scrollbar scroll-smooth">
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`flex-shrink-0 px-4 py-2.5 rounded-2xl text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-black text-white dark:bg-white dark:text-black shadow-lg shadow-black/20 dark:shadow-white/15 scale-105 border border-black dark:border-white'
                    : 'glass-pill text-neutral-700 dark:text-white/75 hover:border-black/40 dark:hover:border-white/45 hover:text-black dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          <AnimatePresence>
            {filteredExperiences.map((exp) => (
              <motion.div
                key={exp.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.4 }}
                className="group relative rounded-3xl glass-card hover:-translate-y-1 overflow-hidden flex flex-col justify-between transition-all duration-300"
              >
                {/* Top Image Banner */}
                <div className="p-2.5 pb-0">
                  <div className="relative h-60 rounded-2xl overflow-hidden bg-black ring-1 ring-white/30 dark:ring-white/15">
                    {exp.image ? (
                      <img
                        src={exp.image}
                        alt={exp.title}
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700 filter brightness-95"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-black to-neutral-900 text-white/40">
                        <Compass className="w-12 h-12" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25 pointer-events-none" />

                    {/* Category Pill */}
                    <div className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/30 text-white text-[11px] font-bold uppercase tracking-wider">
                      {exp.category}
                    </div>

                    {/* Seats Remaining Badge */}
                    <div className="absolute top-3.5 right-3.5 px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/25 text-white text-[11px] font-bold flex items-center gap-1.5 shadow">
                      <Users className="w-3 h-3 text-white" />
                      <span>{exp.seatsRemaining} Seats Left</span>
                    </div>

                    {/* Rating Tag */}
                    <div className="absolute bottom-3.5 left-3.5 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/25 text-white text-xs font-bold">
                      <Star className="w-3.5 h-3.5 fill-white text-white" />
                      <span>{exp.rating}</span>
                      <span className="text-white/70 font-normal">({exp.reviewsCount})</span>
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    {/* Location & Duration */}
                    <div className="flex items-center justify-between text-xs text-neutral-600 dark:text-white/70 mb-2 font-medium">
                      <span className="flex items-center gap-1 text-black dark:text-white font-semibold">
                        <MapPin className="w-3.5 h-3.5" />
                        {exp.location}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-neutral-400 dark:text-white/50" />
                        {exp.duration}
                      </span>
                    </div>

                    {/* Title */}
                    <h3 className="font-['Poppins'] font-bold text-lg text-black dark:text-white group-hover:text-neutral-700 dark:group-hover:text-neutral-200 transition-colors line-clamp-2 mb-2">
                      {exp.title}
                    </h3>

                    {/* Tagline */}
                    <p className="text-xs text-neutral-600 dark:text-white/70 line-clamp-2 mb-4 leading-relaxed">
                      {exp.tagline}
                    </p>

                    {/* Highlights Badges */}
                    <div className="flex flex-wrap gap-1.5 mb-6">
                      {exp.highlights.slice(0, 2).map((h, i) => (
                        <span key={i} className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-white/70 dark:bg-white/[0.06] text-neutral-800 dark:text-white/80 border border-neutral-200 dark:border-white/15">
                          ✓ {h}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Pricing & Footer Actions */}
                  <div className="pt-4 border-t border-neutral-200/80 dark:border-white/10 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-white/50 block">Per Person</span>
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-['Poppins'] font-black text-2xl text-black dark:text-white">${exp.price}</span>
                        {exp.originalPrice && (
                          <span className="text-xs text-neutral-400 dark:text-white/40 line-through">${exp.originalPrice}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onSelectExperience(exp)}
                        className="p-2.5 rounded-xl bg-white/75 dark:bg-white/[0.07] border border-neutral-200 dark:border-white/15 text-neutral-800 dark:text-white hover:border-black dark:hover:border-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer"
                        title="View Itinerary & Details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => onOpenBookingModal(exp.location, exp.title)}
                        className="px-4 py-2.5 rounded-xl font-['Poppins'] text-xs font-bold bg-black text-white dark:bg-white dark:text-black hover:bg-neutral-800 dark:hover:bg-neutral-200 shadow-lg shadow-black/15 dark:shadow-white/10 border border-black dark:border-white transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <CalendarCheck className="w-3.5 h-3.5" />
                        <span>Book</span>
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {filteredExperiences.length === 0 && !isLoading && (
          <div className="text-center py-16 px-4 rounded-3xl glass-panel">
            <Compass className="w-12 h-12 text-black dark:text-white mx-auto mb-3 animate-bounce" />
            <h3 className="font-['Poppins'] font-bold text-lg text-black dark:text-white">No matching adventures found</h3>
            <p className="text-xs text-neutral-600 dark:text-white/60 mt-1 mb-4">Try adjusting your search terms or selecting 'All' categories.</p>
            <button
              onClick={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              className="px-5 py-2.5 rounded-xl bg-black text-white dark:bg-white dark:text-black text-xs font-bold border border-black dark:border-white shadow-lg shadow-black/20 dark:shadow-white/10 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
