import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import HeroArt from './HeroArt';
import Logo from './Logo';
import { Ico } from './Icon';

/** Split-screen auth layout: dark brand panel (desktop) + the form. Direction-aware: the panel sits at the inline start. */
export default function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  const { t } = useTranslation();
  const perks: [string, string][] = [['💸', t('auth.perk1', { defaultValue: 'Compare real prices from trusted local stores' })], ['📝', t('auth.perk2', { defaultValue: 'Sign your contract digitally, in minutes' })], ['🔒', t('auth.perk3', { defaultValue: 'Secure payments and a protected deposit' })]];
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-[1.05fr_1fr]">
      <aside className="hero hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex">
        <div className="hero-glow inset-0" />
        <Logo size={32} />
        <div className="space-y-8">
          <div className="space-y-3">
            <h2 className="max-w-md text-4xl font-bold leading-[1.15]">{t('auth.shellTitle', { defaultValue: 'Your next ride is a few taps away.' })}</h2>
          </div>
          <ul className="space-y-3.5">{perks.map(([i, p]) => <li key={p} className="flex items-center gap-3 text-sm text-white/80"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5"><Ico e={i} className="h-4 w-4" /></span>{p}</li>)}</ul>
        </div>
        <HeroArt className="mx-auto w-3/5 max-w-sm opacity-90" />
      </aside>
      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="w-full max-w-md space-y-6">
          <div className="lg:hidden"><Logo size={32} className="text-zinc-900 dark:text-white" /></div>
          <div><h1 className="text-3xl font-bold">{title}</h1><p className="mt-1.5 text-sm text-zinc-500">{subtitle}</p></div>
          {children}
          <div className="text-center text-sm text-zinc-500">{footer}</div>
        </motion.div>
      </main>
    </div>
  );
}

/** Text input with a leading icon and optional trailing control. Icons sit at the inline start/end, so RTL just works. */
export function IconInput({ icon, trailing, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { icon: string; trailing?: ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-400"><Ico e={icon} className="h-4 w-4" /></span>
      <input {...p} className="input h-11 ps-10 pe-12" />
      {trailing && <span className="absolute end-1.5 top-1/2 -translate-y-1/2">{trailing}</span>}
    </div>
  );
}
