import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { useTheme } from '../contexts/ThemeContext';
import { supabase } from '../lib/supabase';
import { Logo } from '../components/Logo';
import { 
  User, 
  Mail, 
  Phone, 
  Shield, 
  ArrowLeft, 
  Save, 
  LogOut, 
  Compass, 
  Calendar, 
  CheckCircle2, 
  AlertCircle,
  Loader2,
  ShoppingBag,
  Sun,
  Moon,
  Ticket
} from 'lucide-react';
import QRCode from 'qrcode';

export const Profile: React.FC = () => {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { openCart, totalCount, orders } = useCart();
  const { isDark, isLight, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [myTickets, setMyTickets] = useState<any[]>([]);
  const [ticketQrUrls, setTicketQrUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (profile) {
      setFirstName(profile.first_name || '');
      setLastName(profile.last_name || '');
      setPhone(profile.phone || '');
    } else if (user?.user_metadata) {
      const meta = user.user_metadata;
      setFirstName(meta.first_name || meta.full_name?.split(' ')[0] || '');
      setLastName(meta.last_name || meta.full_name?.split(' ').slice(1).join(' ') || '');
      setPhone(meta.phone || '');
    }
  }, [profile, user]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    (async () => {
      try {
        const { data } = await supabase
          .from('event_tickets')
          .select('*, events(title, event_date, location), event_buses(display_name), bookings(booking_reference)')
          .order('created_at', { ascending: false });
        if (!active || !Array.isArray(data)) return;
        setMyTickets(data);
        const qrMap: Record<string, string> = {};
        for (const t of data) {
          try {
            qrMap[t.ticket_code] = await QRCode.toDataURL(t.qr_payload || t.ticket_code, { width: 140, margin: 1 });
          } catch {
            // ignore
          }
        }
        if (active) setTicketQrUrls(qrMap);
      } catch {
        // Table not migrated yet
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    try {
      // 1. Update profiles table (with base-column fallback if phone column is absent)
      let { error: profileError } = await supabase
        .from('profiles')
        .upsert({
          id: user.id,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim(),
          updated_at: new Date().toISOString(),
        });

      if (
        profileError &&
        (profileError.code === 'PGRST204' ||
          profileError.code === '42703' ||
          /column/i.test(profileError.message || ''))
      ) {
        const retry = await supabase.from('profiles').upsert({
          id: user.id,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          updated_at: new Date().toISOString(),
        });
        profileError = retry.error;
      }

      if (profileError) throw profileError;

      // 2. Also update auth user metadata
      await supabase.auth.updateUser({
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
          phone: phone.trim(),
        }
      });

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err: any) {
      console.error('Failed to update profile:', err);
      setSaveError(err.message || 'Failed to save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const displayName = `${firstName} ${lastName}`.trim() || user?.email?.split('@')[0] || 'Adventurer';
  const userInitials = (firstName ? firstName[0] : '') + (lastName ? lastName[0] : '') || user?.email?.[0]?.toUpperCase() || 'U';

  return (
    <div className="min-h-screen bg-white dark:bg-black text-black dark:text-white selection:bg-black selection:text-white dark:selection:bg-white dark:selection:text-black pb-16 font-['Poppins',sans-serif] transition-colors duration-300 relative overflow-hidden">
      {/* Global Monochrome Ambient Glow */}
      <div className="fixed inset-0 bg-ambient-glow opacity-75 pointer-events-none" />
      <div className="fixed top-0 left-1/3 -translate-x-1/2 w-full max-w-4xl h-72 bg-black/5 dark:bg-white/10 blur-[140px] pointer-events-none rounded-full" />
      <div className="fixed bottom-0 right-1/4 w-96 h-96 bg-black/5 dark:bg-white/5 blur-[140px] pointer-events-none rounded-full" />

      {/* Header Bar */}
      <header className="sticky top-0 z-40 glass-nav px-4 sm:px-8 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 group">
            <div className="glass-pill w-9 h-9 rounded-xl flex items-center justify-center text-neutral-700 dark:text-white/80 group-hover:text-black dark:group-hover:text-white group-hover:border-black/40 dark:group-hover:border-white/50 transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </div>
            <span className="text-xs sm:text-sm font-semibold tracking-wide text-neutral-700 dark:text-white/80 group-hover:text-black dark:group-hover:text-white hidden xs:inline transition-colors">
              Back to Site
            </span>
          </Link>

          <Link to="/">
            <Logo variant="compact" darkText={isLight} />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="glass-pill w-9 h-9 rounded-xl hover:border-black/40 dark:hover:border-white/50 flex items-center justify-center text-black dark:text-white transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-white" /> : <Moon className="w-4 h-4 text-black" />}
            </button>

            {isAdmin && (
              <button
                onClick={() => navigate('/admin')}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/10 dark:bg-white/15 text-black dark:text-white border border-black/25 dark:border-white/30 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            )}

            <button
              onClick={handleSignOut}
              className="glass-pill flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-red-500/12 text-neutral-700 dark:text-white/80 hover:text-red-600 dark:hover:text-red-400 hover:border-red-400/40 text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 relative z-10">
        {/* User Hero Banner Card */}
        <div className="glass-panel rounded-2xl sm:rounded-3xl p-5 sm:p-8 relative overflow-hidden mb-6 sm:mb-8">
          <div className="absolute top-0 right-0 w-64 h-64 bg-black/5 dark:bg-white/10 rounded-full blur-3xl pointer-events-none" />

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 sm:gap-6 text-center sm:text-left relative z-10">
            {/* Avatar */}
            <div className="relative">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-tr from-black to-neutral-600 dark:from-white dark:to-neutral-400 p-0.5 shadow-xl">
                <div className="w-full h-full rounded-2xl bg-white dark:bg-black flex items-center justify-center text-2xl sm:text-3xl font-black text-black dark:text-white">
                  {userInitials}
                </div>
              </div>
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-white dark:border-black flex items-center justify-center">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              </span>
            </div>

            {/* User Meta */}
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-black dark:text-white break-words">
                  {displayName}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-black text-white dark:bg-white dark:text-black">
                  {isAdmin ? 'Super Admin' : (profile?.role || 'Adventurer')}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-neutral-600 dark:text-white/70 flex items-center justify-center sm:justify-start gap-1.5 break-all">
                <Mail className="w-3.5 h-3.5 text-black dark:text-white flex-shrink-0" />
                <span>{user?.email}</span>
              </p>

              {user?.created_at && (
                <p className="text-[11px] sm:text-xs text-neutral-500 dark:text-white/50 mt-2 flex items-center justify-center sm:justify-start gap-1.5">
                  <Calendar className="w-3 h-3 flex-shrink-0" />
                  <span>Member since {new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</span>
                </p>
              )}
            </div>

            {/* Actions on Mobile/Desktop */}
            {isAdmin && (
              <div className="w-full sm:w-auto pt-2 sm:pt-0">
                <button
                  onClick={() => navigate('/admin')}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-bold text-xs uppercase tracking-wider border border-black/20 dark:border-white/25 shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Shield className="w-4 h-4" />
                  <span>Admin Dashboard</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Profile Edit Form Card */}
        <div className="glass-panel rounded-2xl sm:rounded-3xl p-5 sm:p-8 mb-6 sm:mb-8">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-black/10 dark:border-white/10">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-black dark:text-white uppercase tracking-wider">
                Personal Information
              </h2>
              <p className="text-xs text-neutral-500 dark:text-white/60 mt-0.5">
                Keep your adventure profile details accurate and up to date.
              </p>
            </div>
            <div className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-white/[0.08] border border-black/10 dark:border-white/15 flex items-center justify-center text-black dark:text-white">
              <User className="w-4 h-4" />
            </div>
          </div>

          {saveSuccess && (
            <div className="mb-6 p-3.5 rounded-xl bg-green-500/12 dark:bg-green-500/15 border border-green-400/40 text-green-700 dark:text-green-400 text-xs sm:text-sm flex items-center gap-2.5 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>Profile updated successfully!</span>
            </div>
          )}

          {saveError && (
            <div className="mb-6 p-3.5 rounded-xl bg-red-500/12 dark:bg-red-500/15 border border-red-400/40 text-red-600 dark:text-red-400 text-xs sm:text-sm flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4 sm:space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-neutral-700 dark:text-white/80 uppercase tracking-wider mb-2">
                  First Name
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                    <User className="h-4 w-4 text-neutral-400 dark:text-white/40" />
                  </div>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First Name"
                    className="glass-input block w-full pl-10 pr-4 py-3 rounded-xl text-black dark:text-white placeholder-neutral-400 dark:placeholder-white/35 text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-700 dark:text-white/80 uppercase tracking-wider mb-2">
                  Last Name
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                    <User className="h-4 w-4 text-neutral-400 dark:text-white/40" />
                  </div>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last Name"
                    className="glass-input block w-full pl-10 pr-4 py-3 rounded-xl text-black dark:text-white placeholder-neutral-400 dark:placeholder-white/35 text-base sm:text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-white/80 uppercase tracking-wider mb-2">
                Phone Number
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                  <Phone className="h-4 w-4 text-neutral-400 dark:text-white/40" />
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254 700 000 000"
                  className="glass-input block w-full pl-10 pr-4 py-3 rounded-xl text-black dark:text-white placeholder-neutral-400 dark:placeholder-white/35 text-base sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-white/80 uppercase tracking-wider mb-2">
                Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                  <Mail className="h-4 w-4 text-neutral-400 dark:text-white/30" />
                </div>
                <input
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="glass-input block w-full pl-10 pr-4 py-3 rounded-xl text-neutral-500 dark:text-white/50 text-base sm:text-sm cursor-not-allowed"
                />
              </div>
              <span className="text-[11px] text-neutral-500 dark:text-white/45 mt-1.5 block">
                Email is tied to your primary authentication provider.
              </span>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-neutral-500 dark:text-white/55 order-2 sm:order-1">
                All changes save directly to your account.
              </span>

              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-bold text-xs sm:text-sm uppercase tracking-wider transition-all shadow-lg border border-black/20 dark:border-white/25 flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 order-1 sm:order-2 cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save Profile</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Quick Adventures & Merch Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <Link
            to="/#packages"
            className="glass-card p-5 rounded-2xl hover:border-black/45 dark:hover:border-white/45 transition-all group flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-xl bg-black/8 dark:bg-white/10 border border-black/15 dark:border-white/20 text-black dark:text-white flex items-center justify-center group-hover:scale-105 transition-transform flex-shrink-0">
              <Compass className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-black dark:text-white group-hover:opacity-75 transition-opacity">
                Browse Experiences
              </h3>
              <p className="text-xs text-neutral-600 dark:text-white/65 mt-0.5">
                Explore packages, road trips, and safari tours.
              </p>
            </div>
          </Link>

          <Link
            to="/#events"
            className="glass-card p-5 rounded-2xl hover:border-black/45 dark:hover:border-white/45 transition-all group flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-xl bg-black/8 dark:bg-white/10 border border-black/15 dark:border-white/20 text-black dark:text-white flex items-center justify-center group-hover:scale-105 transition-transform flex-shrink-0">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-black dark:text-white group-hover:opacity-75 transition-opacity">
                Live Events & Tickets
              </h3>
              <p className="text-xs text-neutral-600 dark:text-white/65 mt-0.5">
                Book your seats for upcoming adventure gatherings.
              </p>
            </div>
          </Link>

          <button
            onClick={openCart}
            className="glass-card p-5 rounded-2xl hover:border-black/45 dark:hover:border-white/45 transition-all group flex items-center gap-4 text-left cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-black/8 dark:bg-white/10 border border-black/15 dark:border-white/20 text-black dark:text-white flex items-center justify-center group-hover:scale-105 transition-transform flex-shrink-0 relative">
              <ShoppingBag className="w-6 h-6" />
              {totalCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-black dark:bg-white text-white dark:text-black font-bold text-[10px] flex items-center justify-center">
                  {totalCount}
                </span>
              )}
            </div>
            <div>
              <h3 className="font-bold text-sm text-black dark:text-white group-hover:opacity-75 transition-opacity">
                Your Shopping Cart
              </h3>
              <p className="text-xs text-neutral-600 dark:text-white/65 mt-0.5">
                {totalCount > 0 ? `${totalCount} item(s) ready for checkout` : 'Browse official adventure merchandise'}
              </p>
            </div>
          </button>
        </div>

        {/* Event Bus Tickets & QR Passes */}
        {myTickets.length > 0 && (
          <div className="glass-panel rounded-2xl sm:rounded-3xl p-5 sm:p-8 mb-6">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-black/10 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <Ticket className="w-5 h-5 text-[#FF6A00]" />
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-black dark:text-white uppercase tracking-wider">
                    Your Live Event Bus Passes
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-white/55 mt-0.5">
                    Confirmed bus seat reservations and scannable boarding QR codes.
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#FF6A00] px-2.5 py-1 rounded-full bg-[#FF6A00]/12 border border-[#FF6A00]/30">
                {myTickets.length} {myTickets.length === 1 ? 'Ticket' : 'Tickets'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myTickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl bg-neutral-50 dark:bg-white/[0.05] border border-black/10 dark:border-white/15 flex items-center gap-3.5 text-xs"
                >
                  {ticketQrUrls[t.ticket_code] && (
                    <img
                      src={ticketQrUrls[t.ticket_code]}
                      alt={`QR Ticket ${t.ticket_code}`}
                      className="w-20 h-20 rounded-lg bg-white p-1 border border-black/10 shrink-0"
                    />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="font-bold text-black dark:text-white truncate">
                      {t.events?.title || 'Live Event'}
                    </div>
                    <div className="text-neutral-600 dark:text-white/70 truncate">
                      {t.event_buses?.display_name || 'Assigned Bus'} · <strong>Seat {t.seat_number}</strong>
                    </div>
                    <div className="font-mono text-[11px] font-bold text-[#FF6A00]">{t.ticket_code}</div>
                    <div className="text-[10px] text-neutral-500 dark:text-white/50">
                      Ref: {t.bookings?.booking_reference || 'Confirmed'} · KES {Number(t.unit_price || 0).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent Purchases & Orders */}
        {orders && orders.length > 0 && (
          <div className="glass-panel rounded-2xl sm:rounded-3xl p-5 sm:p-8 mb-6">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-black/10 dark:border-white/10">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-black dark:text-white uppercase tracking-wider">
                  Recent Direct Purchases
                </h3>
                <p className="text-xs text-neutral-500 dark:text-white/55 mt-0.5">
                  Track your official Certified Adventures gear deliveries.
                </p>
              </div>
              <span className="text-xs font-bold text-black dark:text-white px-2.5 py-1 rounded-full bg-black/8 dark:bg-white/12 border border-black/15 dark:border-white/25">
                {orders.length} {orders.length === 1 ? 'Order' : 'Orders'}
              </span>
            </div>

            <div className="space-y-3">
              {orders.map((ord) => (
                <div key={ord.orderId} className="p-4 rounded-xl bg-neutral-50 dark:bg-white/[0.05] border border-black/10 dark:border-white/15 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-black dark:text-white font-bold">{ord.orderId}</span>
                    <span className="text-green-600 dark:text-green-400 font-bold capitalize bg-green-500/12 px-2 py-0.5 rounded-full text-[10px] border border-green-500/25">
                      {ord.status}
                    </span>
                  </div>
                  <div className="text-neutral-800 dark:text-white/85">
                    {ord.items.map((it, i) => (
                      <span key={i} className="mr-3">
                        {it.quantity}x {it.name} ({it.size || 'STD'})
                      </span>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-black/10 dark:border-white/10 flex justify-between text-neutral-500 dark:text-white/55 text-[11px]">
                    <span>{new Date(ord.date).toLocaleDateString()} • {ord.paymentMethod}</span>
                    <strong className="text-black dark:text-white">KES {ord.total.toLocaleString()}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
