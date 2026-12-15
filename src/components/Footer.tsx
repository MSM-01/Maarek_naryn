import { Clock, ExternalLink, Instagram, LockKeyhole, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import Logo from './Logo';
import { INFO } from '../data/info';
import { useI18n } from '../i18n/useI18n';

export default function Footer() {
  const { t, tr } = useI18n();
  const rows = [
    INFO.phone && { icon: Phone, label: t('contacts.phone'), value: INFO.phone, href: `tel:${INFO.phone.replace(/\s/g, '')}` },
    (INFO.address.ru || INFO.address.en) && {
      icon: MapPin,
      label: t('contacts.address'),
      value: tr(INFO.address),
    },
    INFO.twoGis && { icon: ExternalLink, label: t('contacts.address'), value: t('contacts.map'), href: INFO.twoGis, external: true },
    (INFO.hours.ru || INFO.hours.en) && { icon: Clock, label: t('contacts.hours'), value: tr(INFO.hours) },
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href?: string; external?: boolean }[];

  return (
    <footer className="mt-12 bg-surface/90 pb-28 print:hidden">
      <div className="ornament mb-10" aria-hidden />
      <div className="mx-auto grid max-w-6xl gap-8 px-5 md:grid-cols-2">
        <section id="about">
          <Logo height={80} />
          <h2 className="mt-5 font-display text-lg">{t('about.title')}</h2>
          <p className="mt-2 max-w-md leading-relaxed text-mute">{t('about.text')}</p>
        </section>

        <section id="contacts">
          <h2 className="font-display text-lg">{t('contacts.title')}</h2>
          <ul className="mt-3 space-y-3">
            {INFO.instagram && (
            <li>
              <a
                href={INFO.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 font-semibold transition hover:text-brand"
              >
                <Instagram size={20} className="text-brand" />
                <span>
                  <span className="block text-xs font-medium text-mute">{t('contacts.instagram')}</span>
                  {INFO.instagramHandle}
                </span>
              </a>
            </li>
            )}
            {rows.map(({ icon: Icon, label, value, href, external }) => (
              <li key={`${label}-${value}`} className="flex items-center gap-3 font-semibold">
                <Icon size={20} className="text-brand" />
                <span>
                  <span className="block text-xs font-medium text-mute">{label}</span>
                  {href ? (
                    <a href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="hover:text-brand">
                      {value}
                    </a>
                  ) : (
                    value
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="mx-auto mt-10 max-w-6xl px-5 text-xs text-mute">
        © {new Date().getFullYear()} {INFO.name}. {t('footer.rights')}
      </p>
      <div className="mx-auto mt-4 max-w-6xl px-5">
        <Link
          to="/login"
          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold text-mute transition hover:border-brand hover:text-brand"
        >
          <LockKeyhole size={16} />
          {t('nav.login')}
        </Link>
      </div>
    </footer>
  );
}
