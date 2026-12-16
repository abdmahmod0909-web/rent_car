import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import HeroArt from './HeroArt';
import Logo from './Logo';

/** Split-screen auth layout: branded illustration panel (desktop) + the form. */
export default function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  const { t } = useTranslation();
  const perks: [string, string][] = [['💸', t('auth.perk1', { defaultValue: 'Compare real prices from trusted local stores' })], ['📝', t('auth.perk2', { defaultValue: 'Sign your contract digitally, in minutes' })], ['🔒', t('auth.perk3', { defaultValue: 'Secure payments and a protected deposit' })]];
  return (
    <div className="grid min-h-[calc(100vh-4.5rem)] lg:grid-cols-2">
      <aside className="hero relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex">
        <div className="hero-glow absolute inset-0" />
        <div className="relative"><Logo size={36} /></div>
        <div className="relative space-y-5">
          <h2 className="text-4xl font-extrabold leading-tight">{t('auth.shellTitle', { defaultValue: 'Your next ride is a few taps away.' })}</h2>
          <ul className="space-y-3">{perks.map(([i, p]) => <li key={p} className="flex items-center gap-3 text-white/90"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-lg">{i}</span>{p}</li>)}</ul>
        </div>
        <HeroArt className="relative mx-auto w-4/5 max-w-md drop-shadow-2xl" />
      </aside>
      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden"><Logo size={34} className="text-brand-700 dark:text-white" /></div>
          <div><h1 className="text-3xl font-extrabold">{title}</h1><p className="mt-1 text-slate-500">{subtitle}</p></div>
          {children}
          <div className="text-center text-sm text-slate-500">{footer}</div>
        </div>
      </main>
    </div>
  );
}

/** Text input with a leading icon and optional trailing control. */
export function IconInput({ icon, trailing, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { icon: string; trailing?: ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-base opacity-60">{icon}</span>
      <input {...p} className="input h-12 ps-10 pe-12 text-base" />
      {trailing && <span className="absolute end-2 top-1/2 -translate-y-1/2">{trailing}</span>}
    </div>
  );
}
