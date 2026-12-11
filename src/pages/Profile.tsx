import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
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
  Ticket
} from 'lucide-react';
import QRCode from 'qrcode';

export const Profile: React.FC = () => {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { openCart, totalCount, orders } = useCart();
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
    <div className="min-h-screen bg-[#08121B] text-[#F4E8D2] selection:bg-[#FF6A00] selection:text-white pb-16 font-['Inter',sans-serif] relative overflow-x-hidden">
      {/* Warm Sunset Orange & Deep Navy Ambient Blend */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none select-none overflow-hidden"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_85%_55%_at_18%_12%,rgba(230,122,58,0.22)_0%,transparent_65%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_85%_28%,rgba(255,106,0,0.16)_0%,transparent_62%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_92%,rgba(230,122,58,0.14)_0%,transparent_65%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#FF6A00]/[0.04] via-transparent to-[#050C12]/80" />
      </div>

      {/* Header Bar */}
      <header className="sticky top-0 z-40 bg-[#08121B]/82 backdrop-blur-xl border-b border-white/10 px-4 sm:px-8 py-3.5 font-['Poppins',sans-serif]">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group whitespace-nowrap shrink-0">
            <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-[#F4E8D2]/80 group-hover:text-[#FF9E64] group-hover:border-[#FF6A00]/45 group-hover:bg-[#FF6A00]/12 transition-colors">
              <ArrowLeft className="w-4 h-4" />
            </div>
            <span className="text-xs sm:text-sm font-semibold tracking-wide text-[#F4E8D2]/80 group-hover:text-[#FF9E64] hidden sm:inline transition-colors">
              Back to Site
            </span>
          </Link>

          <Link to="/" className="shrink-0">
            <Logo variant="compact" darkText={false} />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isAdmin && (
              <button
                onClick={() => navigate('/admin')}
                className="hidden sm:flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF6A00]/15 text-[#FF9E64] border border-[#FF6A00]/35 hover:bg-[#FF6A00] hover:text-white hover:border-[#FF6A00] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            )}

            <button
              onClick={handleSignOut}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/15 hover:bg-red-500/15 text-[#F4E8D2]/85 hover:text-red-300 hover:border-red-400/40 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 relative z-10">
        {/* User Hero Banner Card with Orange Gradient Blend */}
        <div className="rounded-2xl sm:rounded-3xl p-5 sm:p-8 relative overflow-hidden mb-6 sm:mb-8 bg-gradient-to-br from-[#FF6A00]/18 via-[#0D1E2C]/92 to-[#08121B]/95 border border-[#FF7A00]/30 shadow-[0_24px_60px_rgba(0,0,0,0.55)] backdrop-blur-xl">
          <div className="absolute -top-16 -right-12 w-72 h-72 bg-[#FF6A00]/20 rounded-full blur-[90px] pointer-events-none" />
          <div className="absolute -bottom-20 -left-16 w-64 h-64 bg-[#E67A3A]/14 rounded-full blur-[80px] pointer-events-none" />

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 sm:gap-6 text-center sm:text-left relative z-10">
            {/* Avatar with Sunset Orange Gradient Frame */}
            <div className="relative shrink-0">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-tr from-[#E67A3A] via-[#FF6A00] to-[#FF9800] p-[2.5px] shadow-[0_10px_30px_rgba(255,106,0,0.32)]">
                <div className="w-full h-full rounded-[13.5px] bg-[#08121B] flex items-center justify-center text-2xl sm:text-3xl font-['Poppins'] font-black text-white">
                  {userInitials}
                </div>
              </div>
            </div>

            {/* User Meta */}
            <div className="flex-1 min-w-0">
              <p className="text-[11px] sm:text-xs font-['Poppins'] font-bold uppercase tracking-[0.16em] text-[#FF9E64] mb-1">
                {isAdmin ? 'Super Admin' : (profile?.role || 'Adventurer')} &middot; Member Profile
              </p>

              <h1 className="font-['Poppins'] text-2xl sm:text-3xl font-black tracking-tight text-white break-words mb-2">
                {displayName}
              </h1>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 text-xs sm:text-sm text-[#F4E8D2]/80">
                <span className="inline-flex items-center gap-1.5 break-all">
                  <Mail className="w-3.5 h-3.5 text-[#FF9E64] flex-shrink-0" />
                  <span>{user?.email}</span>
                </span>

                {user?.created_at && (
                  <span className="inline-flex items-center gap-1.5 text-[#F4E8D2]/60 text-xs">
                    <Calendar className="w-3.5 h-3.5 text-[#E67A3A] flex-shrink-0" />
                    <span>
                      Member since{' '}
                      {new Date(user.created_at).toLocaleDateString('en-US', {
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Admin CTA */}
            {isAdmin && (
              <div className="w-full sm:w-auto pt-2 sm:pt-0 shrink-0">
                <button
                  onClick={() => navigate('/admin')}
                  className="w-full sm:w-auto min-h-[42px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white font-['Poppins'] font-bold text-xs uppercase tracking-wider shadow-lg shadow-[#FF6A00]/25 flex items-center justify-center gap-2 cursor-pointer transition-all whitespace-nowrap"
                >
                  <Shield className="w-4 h-4" />
                  <span>Admin Dashboard</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Profile Edit Form Card */}
        <div className="rounded-2xl sm:rounded-3xl p-5 sm:p-8 mb-6 sm:mb-8 bg-gradient-to-br from-[#0E1E2C]/92 via-[#0A1621]/95 to-[#08121B]/95 border border-white/12 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#FF7A00]/45 to-transparent pointer-events-none" />

          <div className="flex items-center justify-between gap-3 mb-6 pb-4 border-b border-white/10">
            <div>
              <h2 className="font-['Poppins'] text-base sm:text-lg font-bold text-white uppercase tracking-wider">
                Personal Information
              </h2>
              <p className="text-xs sm:text-sm text-[#F4E8D2]/65 mt-0.5">
                Keep your adventure profile details accurate and up to date.
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FF6A00]/12 border border-[#FF6A00]/28 flex items-center justify-center text-[#FF9E64] shrink-0">
              <User className="w-4 h-4" />
            </div>
          </div>

          {saveSuccess && (
            <div className="mb-6 p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-400/40 text-emerald-200 text-xs sm:text-sm flex items-center gap-2.5 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
              <span>Profile updated successfully!</span>
            </div>
          )}

          {saveError && (
            <div className="mb-6 p-3.5 rounded-xl bg-red-950/65 border border-red-400/40 text-red-200 text-xs sm:text-sm flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
              <span>{saveError}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4 sm:space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-['Poppins'] font-bold text-[#F4E8D2]/80 uppercase tracking-wider mb-1.5">
                  First Name
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                    <User className="h-4 w-4 text-[#F4E8D2]/45 group-focus-within:text-[#FF9E64] transition-colors" />
                  </div>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First Name"
                    className="block w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.05] border border-white/15 focus:border-[#FF6A00] focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/25 text-white placeholder-white/35 text-base sm:text-sm transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-['Poppins'] font-bold text-[#F4E8D2]/80 uppercase tracking-wider mb-1.5">
                  Last Name
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                    <User className="h-4 w-4 text-[#F4E8D2]/45 group-focus-within:text-[#FF9E64] transition-colors" />
                  </div>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last Name"
                    className="block w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.05] border border-white/15 focus:border-[#FF6A00] focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/25 text-white placeholder-white/35 text-base sm:text-sm transition-colors"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-['Poppins'] font-bold text-[#F4E8D2]/80 uppercase tracking-wider mb-1.5">
                Phone Number
              </label>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                  <Phone className="h-4 w-4 text-[#F4E8D2]/45 group-focus-within:text-[#FF9E64] transition-colors" />
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254 700 000 000"
                  className="block w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.05] border border-white/15 focus:border-[#FF6A00] focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/25 text-white placeholder-white/35 text-base sm:text-sm transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-['Poppins'] font-bold text-[#F4E8D2]/80 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10">
                  <Mail className="h-4 w-4 text-[#F4E8D2]/35" />
                </div>
                <input
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="block w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-[#F4E8D2]/55 text-base sm:text-sm cursor-not-allowed"
                />
              </div>
              <span className="text-[11px] text-[#F4E8D2]/50 mt-1.5 block">
                Email is tied to your primary authentication provider.
              </span>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-[#F4E8D2]/55 order-2 sm:order-1">
                All changes save directly to your account.
              </span>

              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white font-['Poppins'] font-bold text-xs sm:text-sm uppercase tracking-wider transition-all shadow-lg shadow-[#FF6A00]/25 hover:shadow-[#FF6A00]/40 flex items-center justify-center gap-2 active:scale-[0.985] disabled:opacity-50 order-1 sm:order-2 cursor-pointer whitespace-nowrap"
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
            className="p-5 rounded-2xl bg-[#0C1A26]/80 border border-white/12 hover:border-[#FF7A00]/45 hover:bg-gradient-to-br hover:from-[#FF6A00]/14 hover:to-[#0C1A26]/95 transition-all group flex items-center gap-4 shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
          >
            <div className="w-12 h-12 rounded-xl bg-[#FF6A00]/12 border border-[#FF6A00]/28 text-[#FF9E64] flex items-center justify-center group-hover:scale-105 group-hover:bg-[#FF6A00]/20 transition-all flex-shrink-0">
              <Compass className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-['Poppins'] font-bold text-sm text-white group-hover:text-[#FF9E64] transition-colors">
                Browse Experiences
              </h3>
              <p className="text-xs text-[#F4E8D2]/65 mt-0.5">
                Explore packages, road trips, and safari tours.
              </p>
            </div>
          </Link>

          <Link
            to="/#events"
            className="p-5 rounded-2xl bg-[#0C1A26]/80 border border-white/12 hover:border-[#FF7A00]/45 hover:bg-gradient-to-br hover:from-[#FF6A00]/14 hover:to-[#0C1A26]/95 transition-all group flex items-center gap-4 shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
          >
            <div className="w-12 h-12 rounded-xl bg-[#FF6A00]/12 border border-[#FF6A00]/28 text-[#FF9E64] flex items-center justify-center group-hover:scale-105 group-hover:bg-[#FF6A00]/20 transition-all flex-shrink-0">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-['Poppins'] font-bold text-sm text-white group-hover:text-[#FF9E64] transition-colors">
                Live Events & Tickets
              </h3>
              <p className="text-xs text-[#F4E8D2]/65 mt-0.5">
                Book your seats for upcoming adventure gatherings.
              </p>
            </div>
          </Link>

          <button
            onClick={openCart}
            className="p-5 rounded-2xl bg-[#0C1A26]/80 border border-white/12 hover:border-[#FF7A00]/45 hover:bg-gradient-to-br hover:from-[#FF6A00]/14 hover:to-[#0C1A26]/95 transition-all group flex items-center gap-4 text-left cursor-pointer shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
          >
            <div className="w-12 h-12 rounded-xl bg-[#FF6A00]/12 border border-[#FF6A00]/28 text-[#FF9E64] flex items-center justify-center group-hover:scale-105 group-hover:bg-[#FF6A00]/20 transition-all flex-shrink-0 relative">
              <ShoppingBag className="w-6 h-6" />
              {totalCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#FF6A00] text-white font-bold text-[10px] tabular-nums flex items-center justify-center shadow">
                  {totalCount}
                </span>
              )}
            </div>
            <div>
              <h3 className="font-['Poppins'] font-bold text-sm text-white group-hover:text-[#FF9E64] transition-colors">
                Your Shopping Cart
              </h3>
              <p className="text-xs text-[#F4E8D2]/65 mt-0.5">
                {totalCount > 0 ? `${totalCount} item(s) ready for checkout` : 'Browse official adventure merchandise'}
              </p>
            </div>
          </button>
        </div>

        {/* Event Bus Tickets & QR Passes */}
        {myTickets.length > 0 && (
          <div className="rounded-2xl sm:rounded-3xl p-5 sm:p-8 mb-6 bg-gradient-to-br from-[#FF6A00]/10 via-[#0C1A26]/92 to-[#08121B]/95 border border-[#FF6A00]/25 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <Ticket className="w-5 h-5 text-[#FF6A00]" />
                <div>
                  <h3 className="font-['Poppins'] text-sm sm:text-base font-bold text-white uppercase tracking-wider">
                    Your Live Event Bus Passes
                  </h3>
                  <p className="text-xs text-[#F4E8D2]/60 mt-0.5">
                    Confirmed bus seat reservations and scannable boarding QR codes.
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#FF9E64] tabular-nums whitespace-nowrap">
                {myTickets.length} {myTickets.length === 1 ? 'Ticket' : 'Tickets'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myTickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl bg-white/[0.04] border border-white/12 flex items-center gap-3.5 text-xs"
                >
                  {ticketQrUrls[t.ticket_code] && (
                    <img
                      src={ticketQrUrls[t.ticket_code]}
                      alt={`QR Ticket ${t.ticket_code}`}
                      className="w-20 h-20 rounded-lg bg-white p-1 border border-white/20 shrink-0"
                    />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="font-bold text-white truncate">
                      {t.events?.title || 'Live Event'}
                    </div>
                    <div className="text-[#F4E8D2]/75 truncate">
                      {t.event_buses?.display_name || 'Assigned Bus'} &middot; <strong>Seat {t.seat_number}</strong>
                    </div>
                    <div className="font-mono text-[11px] font-bold text-[#FF9E64]">{t.ticket_code}</div>
                    <div className="text-[10px] text-[#F4E8D2]/55 tabular-nums">
                      Ref: {t.bookings?.booking_reference || 'Confirmed'} &middot; KES {Number(t.unit_price || 0).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent Purchases & Orders */}
        {orders && orders.length > 0 && (
          <div className="rounded-2xl sm:rounded-3xl p-5 sm:p-8 mb-6 bg-gradient-to-br from-[#0E1E2C]/92 via-[#0A1621]/95 to-[#08121B]/95 border border-white/12 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
              <div>
                <h3 className="font-['Poppins'] text-sm sm:text-base font-bold text-white uppercase tracking-wider">
                  Recent Direct Purchases
                </h3>
                <p className="text-xs text-[#F4E8D2]/60 mt-0.5">
                  Track your official Certified Adventures gear deliveries.
                </p>
              </div>
              <span className="text-xs font-bold text-[#FF9E64] tabular-nums whitespace-nowrap">
                {orders.length} {orders.length === 1 ? 'Order' : 'Orders'}
              </span>
            </div>

            <div className="space-y-3">
              {orders.map((ord) => (
                <div key={ord.orderId} className="p-4 rounded-xl bg-white/[0.04] border border-white/12 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-white font-bold">{ord.orderId}</span>
                    <span className="text-emerald-300 font-semibold capitalize text-[11px]">
                      {ord.status}
                    </span>
                  </div>
                  <div className="text-[#F4E8D2]/85">
                    {ord.items.map((it, i) => (
                      <span key={i} className="mr-3">
                        {it.quantity}x {it.name} ({it.size || 'STD'})
                      </span>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-white/10 flex justify-between text-[#F4E8D2]/60 text-[11px] tabular-nums">
                    <span>{new Date(ord.date).toLocaleDateString()} &middot; {ord.paymentMethod}</span>
                    <strong className="text-[#FF9E64]">KES {ord.total.toLocaleString()}</strong>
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
