import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { ensureProfileForAuthenticatedUser } from '../lib/bookingUser';
import { CaptchaField, isCaptchaConfigured } from '../components/CaptchaField';
import { AuthSpotlightShell } from '../components/AuthSpotlightShell';
import { GoogleAuthButton } from '../components/GoogleAuthButton';
import {
  Mail,
  User,
  Phone,
  Lock,
  Eye,
  EyeOff,
  ChevronRight,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  X,
  Compass,
} from 'lucide-react';

function formatRegisterAuthError(message?: string): string {
  if (!message) return 'Failed to create account. Please check your details and try again.';
  if (/captcha/i.test(message)) {
    return isCaptchaConfigured
      ? 'Security verification failed or expired. Please complete the CAPTCHA challenge and try again.'
      : 'Supabase CAPTCHA protection is enabled on the authentication server, but no CAPTCHA site key is configured. Disable CAPTCHA protection in Supabase Dashboard (Authentication -> Attack Protection) or set VITE_TURNSTILE_SITE_KEY / VITE_HCAPTCHA_SITE_KEY.';
  }
  return message;
}

export const Register: React.FC = () => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);

  const navigate = useNavigate();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();

    if (!cleanFirst) {
      setError('Please enter your first name.');
      return;
    }

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (!agreedToTerms) {
      setError('Please accept the Terms and Privacy Policy to continue.');
      return;
    }

    if (isCaptchaConfigured && !captchaToken) {
      setError('Please complete the security verification before creating your account.');
      return;
    }

    setLoading(true);

    try {
      const fullName = `${cleanFirst} ${cleanLast}`.trim();

      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          ...(captchaToken ? { captchaToken } : {}),
          data: {
            full_name: fullName,
            first_name: cleanFirst,
            last_name: cleanLast,
            phone: phone.trim(),
          },
        },
      });

      if (authError) {
        setError(formatRegisterAuthError(authError.message));
        if (isCaptchaConfigured) {
          setCaptchaResetSignal((prev) => prev + 1);
        }
        return;
      }

      if (data.user && data.session) {
        try {
          await ensureProfileForAuthenticatedUser(data.user, {
            firstName: cleanFirst,
            lastName: cleanLast,
            fullName,
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
          });
        } catch (profileErr) {
          console.warn('Profile sync fallback caught:', profileErr);
        }
      }

      const activeSession = !!data.session;
      setHasSession(activeSession);
      setSuccess(true);

      if (activeSession) {
        setTimeout(() => navigate('/profile'), 2500);
      }
    } catch (err: any) {
      setError(formatRegisterAuthError(err?.message));
      if (isCaptchaConfigured) {
        setCaptchaResetSignal((prev) => prev + 1);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
        },
      });
      if (oauthError) {
        setError(oauthError.message || 'Unable to continue with Google right now.');
        setGoogleLoading(false);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to Google sign-in. Please try again.');
      setGoogleLoading(false);
    }
  };

  const displayName = `${firstName.trim()} ${lastName.trim()}`.trim();

  return (
    <>
      <AuthSpotlightShell
        leftTitle="Join the Adventure"
        leftDescription="Register to access all the features of Certified Adventures. Book safaris, manage itineraries, and join events in one place."
        formTitle={success ? (hasSession ? 'Welcome Aboard' : 'Check Your Email') : 'Create Account'}
      >
        {success ? (
          <div className="py-2">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4 border bg-[#E67A3A]/15 text-[#E67A3A] dark:text-[#FF9E64] border-[#E67A3A]/35">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>

            {hasSession ? (
              <>
                <p className="text-sm mb-6 leading-relaxed text-slate-700 dark:text-[#F4E8D2]/85">
                  Your account has been created and you are now signed in as{' '}
                  <strong className="text-slate-900 dark:text-white">{displayName || email}</strong>.
                </p>
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/profile')}
                    className="w-full min-h-[48px] rounded-xl font-['Poppins'] font-bold text-sm uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white shadow-lg shadow-[#E67A3A]/25"
                  >
                    <User className="w-4 h-4" aria-hidden="true" />
                    <span>Go to My Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="w-full min-h-[46px] rounded-xl font-['Poppins'] font-semibold text-sm border border-slate-900/15 dark:border-white/20 hover:border-[#E67A3A]/60 transition-colors flex items-center justify-center gap-2 cursor-pointer text-slate-800 dark:text-white bg-slate-900/[0.04] dark:bg-white/[0.06]"
                  >
                    <Compass className="w-4 h-4 text-[#E67A3A]" aria-hidden="true" />
                    <span>Explore Adventures</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm mb-6 leading-relaxed text-slate-700 dark:text-[#F4E8D2]/85">
                  We&apos;ve sent a verification link to <strong className="text-slate-900 dark:text-white">{email}</strong>. Please check your
                  inbox or spam folder to complete registration.
                </p>
                <Link
                  to="/login"
                  className="inline-flex w-full min-h-[48px] rounded-xl items-center justify-center gap-2 font-['Poppins'] font-bold text-sm uppercase tracking-wider transition-all bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white shadow-lg shadow-[#E67A3A]/25"
                >
                  <span>Proceed to Sign In</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        ) : (
          <form className="space-y-3.5" onSubmit={handleRegister} noValidate>
            {error && (
              <div
                role="alert"
                className="px-3.5 py-3 rounded-xl text-xs sm:text-sm flex items-start gap-2.5 border bg-red-50/90 dark:bg-red-950/70 border-red-300 dark:border-red-400/40 text-red-800 dark:text-red-100"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-300" aria-hidden="true" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            <GoogleAuthButton
              onClick={handleGoogleSignUp}
              loading={googleLoading}
              disabled={loading}
              label="Continue with Google"
            />

            {/* Email */}
            <div>
              <label
                htmlFor="register-email"
                className="block text-[11px] font-['Poppins'] font-bold uppercase tracking-wider text-slate-700 dark:text-[#F4E8D2]/80 mb-1"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#F4E8D2]/50 pointer-events-none" aria-hidden="true" />
                <input
                  id="register-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-900/15 dark:border-white/15 focus:border-[#E67A3A] dark:focus:border-[#FF9E64] focus:outline-none focus:ring-2 focus:ring-[#E67A3A]/20 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/40 transition-colors"
                />
              </div>
            </div>

            {/* First & Last Name Row */}
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="register-firstname"
                  className="block text-[11px] font-['Poppins'] font-bold uppercase tracking-wider text-slate-700 dark:text-[#F4E8D2]/80 mb-1"
                >
                  First Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#F4E8D2]/50 pointer-events-none" aria-hidden="true" />
                  <input
                    id="register-firstname"
                    type="text"
                    autoComplete="given-name"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First"
                    className="w-full min-w-0 min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-900/15 dark:border-white/15 focus:border-[#E67A3A] dark:focus:border-[#FF9E64] focus:outline-none focus:ring-2 focus:ring-[#E67A3A]/20 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/40 transition-colors"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="register-lastname"
                  className="block text-[11px] font-['Poppins'] font-bold uppercase tracking-wider text-slate-700 dark:text-[#F4E8D2]/80 mb-1"
                >
                  Last Name
                </label>
                <input
                  id="register-lastname"
                  type="text"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last"
                  className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-900/15 dark:border-white/15 focus:border-[#E67A3A] dark:focus:border-[#FF9E64] focus:outline-none focus:ring-2 focus:ring-[#E67A3A]/20 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/40 transition-colors"
                />
              </div>
            </div>

            {/* Phone (Optional) */}
            <div>
              <label
                htmlFor="register-phone"
                className="block text-[11px] font-['Poppins'] font-bold uppercase tracking-wider text-slate-700 dark:text-[#F4E8D2]/80 mb-1"
              >
                Phone Number (Optional)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#F4E8D2]/50 pointer-events-none" aria-hidden="true" />
                <input
                  id="register-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254 700 000 000"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-900/15 dark:border-white/15 focus:border-[#E67A3A] dark:focus:border-[#FF9E64] focus:outline-none focus:ring-2 focus:ring-[#E67A3A]/20 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/40 transition-colors"
                />
              </div>
            </div>

            {/* Password & Confirm Password */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="register-password"
                  className="block text-[11px] font-['Poppins'] font-bold uppercase tracking-wider text-slate-700 dark:text-[#F4E8D2]/80 mb-1"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#F4E8D2]/50 pointer-events-none" aria-hidden="true" />
                  <input
                    id="register-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full min-h-[44px] pl-9 pr-10 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-900/15 dark:border-white/15 focus:border-[#E67A3A] dark:focus:border-[#FF9E64] focus:outline-none focus:ring-2 focus:ring-[#E67A3A]/20 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/40 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center justify-center text-slate-500 dark:text-[#F4E8D2]/60 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] transition-colors cursor-pointer focus:outline-none"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="register-confirm-password"
                  className="block text-[11px] font-['Poppins'] font-bold uppercase tracking-wider text-slate-700 dark:text-[#F4E8D2]/80 mb-1"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#F4E8D2]/50 pointer-events-none" aria-hidden="true" />
                  <input
                    id="register-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-900/15 dark:border-white/15 focus:border-[#E67A3A] dark:focus:border-[#FF9E64] focus:outline-none focus:ring-2 focus:ring-[#E67A3A]/20 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/40 transition-colors"
                  />
                </div>
              </div>
            </div>

            {/* Terms Checkbox */}
            <div className="flex items-start gap-2.5 pt-1 text-xs leading-relaxed text-slate-600 dark:text-[#F4E8D2]/80">
              <input
                id="register-terms"
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded cursor-pointer shrink-0 accent-[#E67A3A]"
              />
              <label htmlFor="register-terms" className="cursor-pointer select-none">
                I agree to the{' '}
                <button
                  type="button"
                  onClick={() => setShowTermsModal(true)}
                  className="font-semibold text-[#D85A17] dark:text-[#FF9E64] hover:underline underline-offset-2 cursor-pointer"
                >
                  Terms
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => setShowTermsModal(true)}
                  className="font-semibold text-[#D85A17] dark:text-[#FF9E64] hover:underline underline-offset-2 cursor-pointer"
                >
                  Privacy Policy
                </button>
              </label>
            </div>

            <CaptchaField
              onTokenChange={setCaptchaToken}
              resetSignal={captchaResetSignal}
            />

            {/* Primary Orange CTA */}
            <button
              type="submit"
              disabled={loading || (isCaptchaConfigured && !captchaToken)}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl font-['Poppins'] font-bold text-sm uppercase tracking-wider bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white shadow-lg shadow-[#E67A3A]/25 hover:shadow-[#FF6A00]/40 transition-all active:scale-[0.985] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Create Account</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>

            <p className="text-center text-xs sm:text-sm text-slate-600 dark:text-[#F4E8D2]/75 pt-0.5">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-semibold text-[#D85A17] dark:text-[#FF9E64] hover:underline underline-offset-4 transition-colors"
              >
                Sign in
              </Link>
            </p>
          </form>
        )}
      </AuthSpotlightShell>

      {/* Terms & Privacy Info Modal */}
      {showTermsModal && (
        <div className="fixed inset-0 z-50 bg-[#08121B]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white/95 dark:bg-[#08121B]/95 backdrop-blur-2xl border border-slate-200 dark:border-white/20 rounded-3xl max-w-lg w-full p-6 text-slate-900 dark:text-white max-h-[80vh] overflow-y-auto shadow-[0_24px_70px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-white/15 mb-4">
              <h3 className="font-['Poppins'] font-bold text-lg">Terms &amp; Privacy</h3>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                aria-label="Close terms modal"
                className="w-10 h-10 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/20 flex items-center justify-center text-slate-700 dark:text-white/80 hover:text-white hover:bg-[#E67A3A] hover:border-[#E67A3A] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-[#F4E8D2]/85 leading-relaxed">
              <p>
                <strong>Welcome to Certified Adventures.</strong> By registering an account, you gain
                access to booking luxury safaris, community events, road trips, and personalized
                adventure itineraries.
              </p>
              <p>
                <strong>Data Protection:</strong> Your personal contact information is securely stored
                and used exclusively for your bookings, confirmations, and account security. We never
                sell your personal data.
              </p>
              <p>
                <strong>Account Guidelines:</strong> You are responsible for maintaining the
                confidentiality of your account password and all activities under your profile.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-white/15 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setAgreedToTerms(true);
                  setShowTermsModal(false);
                }}
                className="px-6 min-h-[44px] rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white font-['Poppins'] font-bold text-xs uppercase tracking-wider cursor-pointer transition-all shadow-lg shadow-[#E67A3A]/25"
              >
                Accept &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
