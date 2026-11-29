import { Download, Smartphone } from 'lucide-react';

const APK_URL = (import.meta.env.VITE_APK_URL || '').trim();

/**
 * "Get App (APK)" — renders NOTHING until VITE_APK_URL is configured, so neither the navbar
 * nor the profile page shows a dead button.
 * variant="compact" for the navbar, "card" for the profile page.
 */
export default function GetAppButton({ variant = 'compact', className = '' }) {
  if (!APK_URL) return null;

  const linkProps = { target: '_blank', rel: 'noopener noreferrer', download: true };

  if (variant === 'card') {
    return (
      <a
        href={APK_URL}
        {...linkProps}
        className={
          'flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-indigo-500 ' +
          className
        }
      >
        <div className="flex items-center gap-3">
          <div className="rounded-full bg-indigo-600/20 p-2.5">
            <Smartphone className="h-5 w-5 text-indigo-400" />
          </div>
          <div>
            <p className="text-sm font-semibold">Get the Android app</p>
            <p className="text-xs text-slate-500">LocoNet is also available as a native app (APK).</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white">
          <Download className="h-3.5 w-3.5" />
          Get App
        </span>
      </a>
    );
  }

  return (
    <a
      href={APK_URL}
      {...linkProps}
      className={
        'inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-indigo-500 hover:text-indigo-300 ' +
        className
      }
    >
      <Smartphone className="h-3.5 w-3.5" />
      Get App (APK)
    </a>
  );
}
