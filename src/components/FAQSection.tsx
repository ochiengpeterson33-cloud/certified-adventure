import React, { useState, useMemo } from 'react';
import { useFaqs } from '../hooks/useSupabaseData';
import { HelpCircle, ChevronDown, Search } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export const FAQSection: React.FC = () => {
  const { data: dbFaqs } = useFaqs();
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const faqs = useMemo(() => (Array.isArray(dbFaqs) ? dbFaqs : []), [dbFaqs]);
  const categories = useMemo(() => {
    const cats = new Set<string>(['All']);
    faqs.forEach((f: any) => {
      if (f.category) cats.add(f.category);
    });
    return Array.from(cats);
  }, [faqs]);

  if (faqs.length === 0) return null;

  const filteredFaqs = faqs.filter((faq: any) => {
    const matchesCategory = selectedCategory === 'All' || faq.category === selectedCategory;
    const matchesSearch =
      searchQuery === '' ||
      faq.question?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      faq.answer?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <section id="faqs" className="relative py-12 sm:py-16 lg:py-20 bg-transparent transition-colors duration-300">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
          <p className="text-xs font-bold uppercase tracking-widest text-[#E67A3A] mb-2 inline-flex items-center gap-2">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Got Questions?</span>
          </p>
          <h2 className="font-['Poppins'] font-black text-3xl sm:text-4xl md:text-5xl text-slate-900 dark:text-[#F4E8D2] tracking-tight">
            Frequently Asked <span className="text-gradient-orange">Questions</span>
          </h2>
          <p className="text-sm text-slate-600 dark:text-[#F4E8D2]/70 mt-2">
            Everything you need to know about preparing for your luxury road trip or safari with Certified Adventures.
          </p>
        </div>

        {/* Search Bar & Category Filters */}
        <div className="space-y-4 mb-10">
          <div className="relative max-w-md mx-auto">
            <Search className="w-4 h-4 text-[#E67A3A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search question or keyword..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white dark:bg-[#12212F] border border-slate-200 dark:border-[#F4E8D2]/20 text-xs text-slate-900 dark:text-[#F4E8D2] placeholder-slate-400 dark:placeholder-[#F4E8D2]/40 focus:outline-none focus:border-[#E67A3A] transition-colors"
            />
          </div>

          <div className="flex items-center justify-center gap-2 overflow-x-auto pb-2 no-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`flex-shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#E67A3A] text-white shadow-sm'
                    : 'bg-white dark:bg-[#12212F] border border-slate-200 dark:border-[#F4E8D2]/10 text-slate-600 dark:text-[#F4E8D2]/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Accordion Stack */}
        <div className="space-y-4">
          {filteredFaqs.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div
                key={faq.id}
                className="rounded-2xl bg-white/85 dark:bg-[rgba(12,20,30,0.72)] backdrop-blur-md border border-slate-200 dark:border-[#F4E8D2]/15 overflow-hidden transition-all duration-300"
              >
                <button
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  className="w-full p-5 text-left flex items-center justify-between gap-4 font-['Poppins'] font-bold text-sm sm:text-base text-slate-900 dark:text-[#F4E8D2] hover:text-[#E67A3A] transition-colors cursor-pointer"
                >
                  <span>{faq.question}</span>
                  <ChevronDown
                    className={`w-5 h-5 text-[#E67A3A] flex-shrink-0 transition-transform duration-300 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3 }}
                      className="px-5 pb-5 text-xs sm:text-sm text-slate-600 dark:text-[#F4E8D2]/80 leading-relaxed border-t border-slate-200 dark:border-[#F4E8D2]/10 pt-3"
                    >
                      {faq.answer}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
