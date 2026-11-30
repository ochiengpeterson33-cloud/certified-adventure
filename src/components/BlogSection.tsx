import React from 'react';
import { Calendar, User, ArrowRight, BookOpen } from 'lucide-react';
import { motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

export const BlogSection: React.FC = () => {
  const { data: dbPosts } = useQuery({
    queryKey: ['blog_posts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('blog_posts').select('*').eq('status', 'published').order('published_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
  });

  if (!dbPosts || dbPosts.length === 0) return null;

  return (
    <section id="blog" className="relative py-12 sm:py-16 lg:py-20 bg-transparent transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
          <p className="text-xs font-bold uppercase tracking-widest text-[#E67A3A] mb-2 inline-flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Travel Stories</span>
          </p>
          <h2 className="font-['Poppins'] font-black text-3xl sm:text-4xl md:text-5xl text-slate-900 dark:text-[#F4E8D2] tracking-tight">
            Latest from the <span className="text-gradient-orange">Blog</span>
          </h2>
          <p className="text-sm text-slate-600 dark:text-[#F4E8D2]/70 mt-2">
            Read our latest guides, travel tips, and stories from the wild.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {dbPosts.map((post, idx) => (
            <motion.div
              key={post.id}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: idx * 0.1 }}
              className="group rounded-3xl overflow-hidden border border-slate-200 dark:border-[#F4E8D2]/15 hover:border-[#E67A3A]/40 transition-all shadow-sm hover:shadow-xl flex flex-col h-full bg-white/85 dark:bg-[rgba(12,20,30,0.72)] backdrop-blur-md"
            >
              {/* Featured Image */}
              <div className="relative h-48 overflow-hidden bg-[#08121B]">
                {post.featured_image ? (
                  <img
                    src={post.featured_image}
                    alt={post.title}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 filter brightness-95 dark:brightness-90"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#08121B] to-[#13293d] text-[#E67A3A]/40">
                    <BookOpen className="w-12 h-12" />
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="p-6 flex flex-col flex-grow relative z-10">
                <h3 className="font-['Poppins'] font-bold text-xl text-slate-900 dark:text-white mb-3 group-hover:text-[#E67A3A] transition-colors line-clamp-2">
                  {post.title}
                </h3>
                
                <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-[#F4E8D2]/50 mb-4">
                  <div className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#E67A3A]" />
                    <span>{post.author_name || 'Admin'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#E67A3A]" />
                    <span>{new Date(post.published_at || post.created_at).toLocaleDateString()}</span>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-[#F4E8D2]/70 leading-relaxed mb-6 line-clamp-3">
                  {post.excerpt}
                </p>

                <div className="mt-auto pt-4 border-t border-slate-200 dark:border-[#F4E8D2]/10">
                  <button className="text-sm font-bold text-[#E67A3A] hover:text-[#ff843d] flex items-center gap-2 transition-colors">
                    <span>Read Article</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};
