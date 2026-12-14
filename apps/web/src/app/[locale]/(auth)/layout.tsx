import { useTranslations } from 'next-intl';
import { Logo } from '@/components/layout/logo';
import { Link } from '@/i18n/navigation';
import { routes } from '@/lib/routes';

export default function AuthLayout({ children }: LayoutProps<'/[locale]'>) {
  const t = useTranslations('footer');
  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="flex h-14 items-center px-6">
        <Link href={routes.home} className="rounded-md">
          <Logo />
        </Link>
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
        {children}
      </main>
      <footer className="flex justify-center gap-4 px-6 py-6 text-xs text-muted-foreground">
        <Link href={routes.legal('privacidad')} className="hover:underline">
          {t('privacy')}
        </Link>
        <Link href={routes.legal('terminos')} className="hover:underline">
          {t('terms')}
        </Link>
      </footer>
    </div>
  );
}
