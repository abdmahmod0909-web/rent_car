import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Logo from './Logo';
import { useAuth } from '../store/auth';

export default function Footer() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  return (
    <footer className="hero mt-16 pb-16 text-white md:pb-0">
      <div className="container-x flex flex-col items-center justify-between gap-4 py-8 text-center text-sm sm:flex-row sm:text-start">
        <div className="space-y-1"><Logo size={30} /><p className="text-white/80">{t('landing.foot.tag')}</p></div>
        <nav className="flex gap-4 text-white/90"><Link to="/">{t('nav.home')}</Link><Link to="/browse">{t('nav.browse')}</Link>{!user && <><Link to="/register">{t('nav.register')}</Link><Link to="/login">{t('nav.login')}</Link></>}</nav>
        <p className="text-white/70">© {new Date().getFullYear()} Rentee. {t('landing.foot.rights')}</p>
      </div>
    </footer>
  );
}
