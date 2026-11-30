import React from 'react';

interface GoogleAuthButtonProps {
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  label?: string;
}

export const GoogleAuthButton: React.FC<GoogleAuthButtonProps> = ({
  onClick,
  loading = false,
  disabled = false,
  label = 'Continue with Google',
}) => {
  return (
    <div className="pb-1">
      <button
        type="button"
        onClick={onClick}
        disabled={loading || disabled}
        className="w-full min-h-[46px] px-4 rounded-xl bg-white/85 dark:bg-white/[0.07] border border-slate-900/15 dark:border-white/18 hover:border-[#E67A3A]/70 hover:bg-white dark:hover:bg-white/[0.12] active:scale-[0.99] text-slate-900 dark:text-white font-['Poppins'] font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E67A3A]"
      >
        {loading ? (
          <div className="w-4 h-4 border-2 border-[#E67A3A]/30 border-t-[#E67A3A] rounded-full animate-spin shrink-0" />
        ) : (
          <svg
            aria-hidden="true"
            className="w-[17px] h-[17px] shrink-0"
            viewBox="0 0 24 24"
          >
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
        )}
        <span className="whitespace-nowrap">{loading ? 'Connecting to Google...' : label}</span>
      </button>

      <div className="mt-4 mb-1 flex items-center gap-3" aria-hidden="true">
        <div className="h-px flex-1 bg-slate-900/12 dark:bg-white/15" />
        <span className="text-xs font-medium text-slate-500 dark:text-[#F4E8D2]/55">
          or with email
        </span>
        <div className="h-px flex-1 bg-slate-900/12 dark:bg-white/15" />
      </div>
    </div>
  );
};
