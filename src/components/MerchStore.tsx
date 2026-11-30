import React, { useState } from 'react';
import { ShoppingCart, Heart, ArrowRight, Check, Sparkles, ShoppingBag } from 'lucide-react';
import { motion } from 'motion/react';
import {
  useMerch,
  useMerchTheme,
  parseExperiencesGlassConfig,
  computeExperiencesGlassStyles,
} from '../hooks/useSupabaseData';
import { useCart } from '../contexts/CartContext';
import { useTheme } from '../contexts/ThemeContext';

interface ProductItem {
  id: string;
  name: string;
  price: string;
  image_url: string;
  is_active?: boolean;
  category?: string;
  sizes?: string[];
}

const formatPriceToKES = (priceStr: string | number): string => {
  if (typeof priceStr === 'number') return `KES ${Math.round(priceStr).toLocaleString()}`;
  if (!priceStr) return '';
  if (priceStr.toUpperCase().includes('KES') || priceStr.toUpperCase().includes('KSH')) return priceStr;
  const num = parseFloat(priceStr.replace(/[^0-9.]/g, ''));
  if (isNaN(num)) return priceStr;
  if (priceStr.includes('$') || num < 500) {
    return `KES ${Math.round(num * 130).toLocaleString()}`;
  }
  return `KES ${Math.round(num).toLocaleString()}`;
};

export const MerchStore: React.FC = () => {
  const { data: dbProducts, isLoading } = useMerch();
  const { data: merchTheme } = useMerchTheme();
  const { addToCart } = useCart();
  const { isDark } = useTheme();

  const glassConfig = parseExperiencesGlassConfig(merchTheme);
  const glassStyles = computeExperiencesGlassStyles(glassConfig, isDark);

  const [selectedSizes, setSelectedSizes] = useState<{ [id: string]: string }>({});
  const [addedIds, setAddedIds] = useState<{ [id: string]: boolean }>({});
  const [likedIds, setLikedIds] = useState<{ [id: string]: boolean }>({});
  const [activeCategory, setActiveCategory] = useState<string>('All');

  const products: ProductItem[] =
    dbProducts && dbProducts.length > 0
      ? dbProducts
          .filter((p: any) => p.is_active !== false)
          .map((p: any) => ({
            ...p,
            price: formatPriceToKES(p.price),
            sizes:
              p.sizes ||
              (p.name?.toLowerCase().includes('bottle') || p.name?.toLowerCase().includes('cap')
                ? ['Standard']
                : ['S', 'M', 'L', 'XL']),
          }))
      : [];

  const handleSizeChange = (productId: string, size: string) => {
    setSelectedSizes((prev) => ({ ...prev, [productId]: size }));
  };

  const handleAddToCart = (product: ProductItem) => {
    const defaultSize = product.sizes?.[0] || 'Standard';
    const chosenSize = selectedSizes[product.id] || defaultSize;

    addToCart(
      {
        id: product.id,
        name: product.name,
        price: product.price,
        image_url: product.image_url,
        size: chosenSize,
      },
      1
    );

    // Visual button confirmation
    setAddedIds((prev) => ({ ...prev, [product.id]: true }));
    setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [product.id]: false }));
    }, 1800);
  };

  const toggleLike = (productId: string) => {
    setLikedIds((prev) => ({ ...prev, [productId]: !prev[productId] }));
  };

  const categories = ['All'];
  const filteredProducts = products;

  if (isLoading) {
    return (
      <section className="py-12 sm:py-16 lg:py-20 bg-transparent relative flex justify-center items-center transition-colors duration-300">
        <div className="w-12 h-12 border-4 border-[#E67A3A] border-t-transparent rounded-full animate-spin"></div>
      </section>
    );
  }

  return (
    <section
      id="merch"
      className="py-12 sm:py-16 lg:py-20 bg-transparent relative font-['Poppins',sans-serif] transition-colors duration-300 overflow-hidden"
    >
      {/* Subtle atmospheric accent glow */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-1/2 left-1/4 -translate-y-1/2 w-96 h-96 bg-[#E67A3A]/10 dark:bg-[#E67A3A]/8 blur-[120px] rounded-full" />
      </div>

      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 sm:mb-12 gap-5 px-0.5 sm:px-0">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[#D85A17] dark:text-[#FF9E64] text-xs font-bold uppercase tracking-widest mb-2.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Official Merch Store</span>
            </div>
            <h2 className="font-['Poppins'] font-black text-2xl sm:text-4xl md:text-5xl text-slate-900 dark:text-[#F4E8D2] uppercase tracking-tight leading-none mb-2.5 sm:mb-3">
              Rep The <span className="text-gradient-orange">Vibe</span>
            </h2>
            <p className="text-slate-700 dark:text-[#F4E8D2]/85 text-sm sm:text-base font-medium">
              Premium Certified Adventures gear designed for mountain trails, game drives, and street culture.
            </p>
          </div>

          {/* Category Filter Buttons */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                style={activeCategory !== cat ? glassStyles.cardStyle : undefined}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap active:scale-95 cursor-pointer border ${
                  activeCategory === cat
                    ? 'bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white shadow-md shadow-[#E67A3A]/25 border-[#E67A3A]'
                    : 'text-slate-800 dark:text-white/90 hover:border-[#E67A3A]/60'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Cards Grid */}
        {filteredProducts.length === 0 ? (
          <div style={glassStyles.cardStyle} className="rounded-2xl border p-10 text-center transition-all duration-300">
            <ShoppingBag className="w-10 h-10 text-[#E67A3A] mx-auto mb-3 opacity-85" />
            <p className="text-slate-900 dark:text-white font-bold text-base mb-1">
              No official merch products listed yet
            </p>
            <p style={{ color: glassStyles.descriptionColor }} className="text-sm font-['Inter',sans-serif]">
              Products added in the Admin Merch Manager will appear here.
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6 lg:gap-7">
          {filteredProducts.map((prod, idx) => {
            const isAdded = addedIds[prod.id];
            const isLiked = likedIds[prod.id];
            const availableSizes = prod.sizes || ['Standard'];
            const currentSize = selectedSizes[prod.id] || availableSizes[0];

            return (
              <motion.div
                key={prod.id || idx.toString()}
                initial={{ opacity: 0, y: 25 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: idx * 0.08 }}
                style={glassStyles.cardStyle}
                className="group relative rounded-2xl sm:rounded-3xl border overflow-hidden hover:border-[#E67A3A]/60 transition-all duration-300 flex flex-col justify-between min-w-0"
              >
                {/* Image Section inside Frosted Card Bezel */}
                <div className="p-2 pb-0">
                  <div className="relative aspect-square rounded-xl sm:rounded-2xl overflow-hidden bg-neutral-100 dark:bg-[#08121B] ring-1 ring-inset ring-black/10 dark:ring-white/15">
                  {prod.image_url ? (
                    <img
                      loading="lazy"
                      src={prod.image_url}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-black via-neutral-900 to-neutral-800 text-white/50">
                      <ShoppingBag className="w-12 h-12" />
                    </div>
                  )}

                  {/* Like Button */}
                  <button
                    type="button"
                    onClick={() => toggleLike(prod.id)}
                    aria-label="Save to Wishlist"
                    className={`absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl backdrop-blur-md flex items-center justify-center transition-all z-10 active:scale-90 border cursor-pointer ${
                      isLiked
                        ? 'bg-red-500/90 text-white border-red-300/40'
                        : 'bg-black/60 text-white/90 hover:text-white hover:bg-black/80 border-white/25'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isLiked ? 'fill-current' : ''}`} />
                  </button>

                  {/* Desktop Hover Quick Overlay */}
                  <div className="hidden lg:flex absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/50 to-transparent backdrop-blur-[4px] translate-y-full group-hover:translate-y-0 transition-transform duration-300">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(prod)}
                      className={`w-full min-h-[42px] py-2.5 px-3 rounded-xl font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer border ${
                        isAdded
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white border-white/25 shadow-[#E67A3A]/30'
                      }`}
                    >
                      {isAdded ? (
                        <>
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Added to Cart!</span>
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="w-4 h-4" />
                          <span>Quick Add</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                </div>

                {/* Content Details */}
                <div className="p-3 sm:p-5 flex-1 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-0.5 sm:gap-2 mb-1.5">
                      <h3 className="text-slate-900 dark:text-white font-bold text-xs sm:text-sm tracking-wide group-hover:text-[#D85A17] dark:group-hover:text-[#FF9E64] transition-colors line-clamp-2 sm:line-clamp-1 leading-snug">
                        {prod.name}
                      </h3>
                      <span className="font-bold tabular-nums text-[#D85A17] dark:text-[#FF9E64] text-xs sm:text-sm whitespace-nowrap">
                        {prod.price}
                      </span>
                    </div>

                    {/* Sizes Selection */}
                    {availableSizes.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mt-2 mb-2 sm:mt-2.5 sm:mb-3">
                        <span
                          style={{ color: glassStyles.descriptionColor }}
                          className="text-[9px] sm:text-[10px] uppercase font-bold mr-0.5 sm:mr-1"
                        >
                          Size:
                        </span>
                        {availableSizes.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => handleSizeChange(prod.id, s)}
                            className={`px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-bold transition-all cursor-pointer ${
                              currentSize === s
                                ? 'bg-[#E67A3A] text-white border border-[#E67A3A] ring-1 ring-[#E67A3A]'
                                : 'bg-black/[0.05] text-slate-800 hover:text-black hover:border-[#E67A3A]/50 border border-slate-900/15 dark:bg-white/[0.08] dark:text-white/85 dark:hover:text-white dark:border-white/20'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Mobile & Tablet Visible Add to Cart Button */}
                  <div
                    style={{ borderColor: glassStyles.dividerColor }}
                    className="mt-2.5 sm:mt-3 pt-2.5 sm:pt-3 border-t flex lg:hidden"
                  >
                    <button
                      type="button"
                      onClick={() => handleAddToCart(prod)}
                      className={`w-full min-h-[44px] py-2 px-2 sm:py-2.5 sm:px-3 rounded-xl font-bold uppercase tracking-wider text-[10px] sm:text-xs flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-95 cursor-pointer border ${
                        isAdded
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/20'
                          : 'bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white border-[#E67A3A] shadow-md shadow-[#E67A3A]/25'
                      }`}
                    >
                      {isAdded ? (
                        <>
                          <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                          <span>Added!</span>
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          <span className="truncate">Add to Cart</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
        )}
      </div>
    </section>
  );
};
