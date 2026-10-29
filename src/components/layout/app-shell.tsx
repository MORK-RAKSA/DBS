import { NotificationCenter } from '@/components/notifications/notification-center';
import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  LogOut,
  Lock,
  Menu,
  Moon,
  Search,
  PanelLeft,
  School,
  SlidersHorizontal,
  Sun,
  Trash2,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { useAppStore } from '@/stores/app-store';
import { useAcademicYears, useCurrentAcademicYear, useSchool } from '@/hooks/use-data';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/primitives';
import { Avatar } from '@/components/ui/primitives';
import {
  lock,
  setLanguagePreference,
  setThemePreference,
  signOut,
  touchActivity,
  updateUserAvatar,
} from '@/services/runtime';
import { resizeImageToDataUrl } from '@/lib/image';
import { SyncIndicator } from '@/components/layout/sync-indicator';
import { GlobalSearch } from '@/components/layout/global-search';
import { AppSidebar } from '@/components/layout/app-sidebar';
export function AppShell() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, left: 0 });
  }, [pathname]);

  // Two-finger trackpad horizontal swipe gesture & mouse back navigation
  useEffect(() => {
    let accumulatedDeltaX = 0;
    let isLocked = false;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const handleWheel = (e: WheelEvent) => {
      // If we already navigated during this swipe gesture, suppress all inertia/momentum events
      if (isLocked) {
        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          isLocked = false;
          accumulatedDeltaX = 0;
        }, 500);
        return;
      }

      // Check if user is scrolling inside a table or container that has horizontal scrollable content
      const target = e.target as HTMLElement | null;
      const scrollableParent = target?.closest('.overflow-x-auto, [data-scrollable="true"]');
      if (scrollableParent && scrollableParent.scrollWidth > scrollableParent.clientWidth + 10) {
        return;
      }

      // Must be a predominantly horizontal swipe (not diagonal/vertical scrolling)
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5 && Math.abs(e.deltaX) > 8) {
        accumulatedDeltaX += e.deltaX;

        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          accumulatedDeltaX = 0;
          isLocked = false;
        }, 300);

        // Deliberate left-to-right swipe (deltaX < 0) = Back exactly 1 page
        if (accumulatedDeltaX < -180) {
          isLocked = true;
          accumulatedDeltaX = 0;
          navigate(-1);
        }
        // Deliberate right-to-left swipe (deltaX > 0) = Forward exactly 1 page
        else if (accumulatedDeltaX > 180) {
          isLocked = true;
          accumulatedDeltaX = 0;
          window.history.forward();
        }
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      // Windows / standard mouse side buttons (Button 3 = Back, Button 4 = Forward)
      if (e.button === 3) {
        navigate(-1);
      } else if (e.button === 4) {
        window.history.forward();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Standard Windows shortcut: Alt + Left Arrow (Back), Alt + Right Arrow (Forward)
      if (e.altKey && e.key === 'ArrowLeft') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
        e.preventDefault();
        navigate(-1);
      } else if (e.altKey && e.key === 'ArrowRight') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
        e.preventDefault();
        window.history.forward();
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('keydown', handleKeyDown);
      if (resetTimer) clearTimeout(resetTimer);
    };
  }, [navigate]);
  const school = useSchool();
  const years = useAcademicYears();
  const currentYear = useCurrentAcademicYear();
  const actor = useAppStore((state) => state.actor);
  const settings = useAppStore((state) => state.settings);
  const previewState = useAppStore((state) => state.previewState);
  const selectedYearId = useAppStore((state) => state.selectedYearId);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [dark, setDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );

  async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file (JPG, PNG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image is too large. Please select an image under 5 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 320, 320, 0.88);
      await updateUserAvatar(dataUrl);
      toast.success(t('auth.avatarUpdated', 'Profile photo updated!'));
    } catch {
      toast.error('Failed to update profile photo.');
    } finally {
      setUploadingAvatar(false);
      if (e.target) e.target.value = '';
    }
  }
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setDark(root.classList.contains('dark')));
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const handler = () => touchActivity();
    window.addEventListener('pointerdown', handler);
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
    };
  }, []);
  const schoolName = school
    ? i18n.resolvedLanguage?.startsWith('en')
      ? school.nameEn
      : school.nameKm
    : t('app.name');
  const isEnglish = (i18n.resolvedLanguage ?? i18n.language).startsWith('en');
  async function changeLanguage(language: 'km' | 'en') {
    await setLanguagePreference(language);
  }
  return (
    <div className="h-dvh overflow-hidden bg-shell-canvas p-1.5 text-shell-ink print:h-auto print:overflow-visible print:bg-white print:p-0 print:text-black">
      <div className="flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] bg-shell-frame px-2 pt-2 pb-2 max-md:rounded-[22px] max-md:px-2 max-md:pt-2.5 max-md:pb-2 print:h-auto print:overflow-visible print:rounded-none print:border-none print:bg-white print:p-0 print:shadow-none">
        <header className="no-print flex min-w-0 shrink-0 items-center gap-2 px-1 pb-2 max-md:flex-wrap max-md:gap-2 max-md:px-0.5 max-md:pb-3">
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 shrink-0 rounded-[16px] bg-shell-tile text-shell-ink max-md:h-[42px] lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label={t('nav.expand')}
          >
            <Menu className="size-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 shrink-0 rounded-[16px] bg-shell-tile text-shell-ink max-md:h-[42px] hidden lg:inline-flex"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            aria-expanded={!collapsed}
          >
            <PanelLeft className="size-5" />
          </Button>
          <Button
            variant="ghost"
            className="h-10 gap-2 rounded-[16px] bg-shell-tile px-[18px] py-0 font-normal text-shell-ink max-md:h-[42px]"
            onClick={() => setSearchOpen(true)}
            title={t('common.keyboardHint')}
          >
            <Search className="size-5 shrink-0" />
            <span>{t('common.search')}</span>
            <kbd className="ml-5 hidden text-xs text-muted-foreground xl:inline">⌘ / Ctrl K</kbd>
          </Button>
          <span className="mx-[3px] h-[30px] w-px bg-shell-line hidden sm:block" />
          <div
            className="h-10 min-w-0 max-w-[320px] items-center gap-3 rounded-[16px] border border-shell-line bg-shell-paper px-5 text-[15px] shadow-[0_5px_12px_rgb(0_0_0/0.025)] hidden sm:flex"
            title={schoolName}
          >
            <School className="size-5 shrink-0" />
            <span className="truncate">{schoolName}</span>
          </div>
          <div className="min-w-0 flex-1" />
          <div className="[&>button]:rounded-[12px] max-md:flex-wrap max-md:justify-end max-[480px]:w-full max-[480px]:justify-between flex shrink-0 items-center gap-1.5 sm:gap-2">
            {years.length > 0 ? (
              <Select
                value={selectedYearId ?? currentYear?.id ?? ''}
                onValueChange={(value) => {
                  useAppStore.getState().patch({ selectedYearId: value });
                }}
              >
                <SelectTrigger className="h-8 w-[122px] text-xs sm:w-[148px]">
                  <SelectValue placeholder={t('dashboard.selectYear')} />
                </SelectTrigger>
                <SelectContent>
                  {years.map((year) => (
                    <SelectItem key={year.id} value={year.id}>
                      {year.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}

            <SyncIndicator />
            <NotificationCenter />
            <Button
              variant="ghost"
              size="icon"
              className="rounded-xl transition-colors hover:bg-muted"
              aria-label={`Switch to ${isEnglish ? 'Khmer' : 'English'}`}
              title={isEnglish ? 'ប្តូរទៅភាសាខ្មែរ' : 'Switch to English'}
              onClick={() => void changeLanguage(isEnglish ? 'km' : 'en')}
            >
              <span aria-hidden="true" className="text-2xl leading-none">
                {isEnglish ? '🇬🇧' : '🇰🇭'}
              </span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('settings.appearance')}
              onClick={() => void setThemePreference(dark ? 'light' : 'dark')}
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleAvatarSelect(e)}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-full p-0.5 transition-colors hover:bg-muted"
                  aria-label={t('auth.profile')}
                >
                  <Avatar
                    name={actor?.displayName ?? '?'}
                    src={actor?.avatarUrl}
                    className="size-8"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <span className="block truncate text-sm text-foreground">
                    {actor?.displayName}
                  </span>
                  <span className="block truncate font-normal">{actor?.email}</span>
                </DropdownMenuLabel>
                <div className="px-2 pb-1">
                  <Badge variant={actor?.role === 'ADMIN' ? 'default' : 'secondary'}>
                    {actor?.role ? t(`roles.${actor.role}`) : ''}
                  </Badge>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={uploadingAvatar}
                >
                  <Camera className="size-4" />
                  {uploadingAvatar
                    ? t('common.loading')
                    : actor?.avatarUrl
                      ? t('auth.changeAvatar', 'Change profile photo')
                      : t('auth.uploadAvatar', 'Upload profile photo')}
                </DropdownMenuItem>
                {actor?.avatarUrl ? (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={async () => {
                      try {
                        await updateUserAvatar(null);
                        toast.success(t('auth.avatarRemoved', 'Profile photo removed'));
                      } catch {
                        toast.error('Failed to remove photo.');
                      }
                    }}
                  >
                    <Trash2 className="size-4" />
                    {t('auth.removeAvatar', 'Remove photo')}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/settings')}>
                  <SlidersHorizontal className="size-4" />
                  {t('nav.settings')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => lock()}>
                  <Lock className="size-4" />
                  {t('auth.lock')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => {
                    void signOut();
                  }}
                >
                  <LogOut className="size-4" />
                  {t('auth.signOut')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <div className="flex min-h-0 min-w-0 flex-1 rounded-3xl bg-shell-sidebar pt-2.5 max-md:rounded-[18px] max-md:pt-0 print:h-auto print:overflow-visible print:rounded-none print:border-none print:bg-white print:p-0 print:shadow-none">
          {mobileOpen ? (
            <button
              type="button"
              aria-label={t('common.close')}
              className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm lg:hidden no-print"
              onClick={() => setMobileOpen(false)}
            />
          ) : null}
          <div className="no-print contents lg:flex lg:min-h-0 lg:shrink-0 lg:px-2 lg:pt-2 lg:pb-2 lg:[&>*]:relative! lg:[&>*]:inset-auto! lg:[&>*]:h-full! lg:[&>*]:max-h-full lg:[&>*]:bg-transparent! lg:[&>*]:border-0! lg:[&>*]:rounded-none! lg:[&>*]:shadow-none! lg:[&_a[aria-current=page]]:bg-shell-paper lg:[&_a[aria-current=page]]:text-shell-ink lg:[&_a[aria-current=page]]:rounded-[16px] lg:[&_a[aria-current=page]]:shadow-[0_6px_14px_rgb(0_0_0/0.035)]">
            <AppSidebar
              collapsed={collapsed}
              onToggleCollapsed={() => setCollapsed((value) => !value)}
              mobileOpen={mobileOpen}
              onCloseMobile={() => setMobileOpen(false)}
              schoolName={schoolName}
            />
          </div>
          <div
            ref={contentRef}
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto overscroll-y-contain rounded-t-3xl rounded-b-[16px] bg-shell-paper max-md:rounded-[18px] scrollbar-thin print:h-auto print:overflow-visible print:rounded-none print:border-none print:bg-white print:p-0 print:shadow-none"
          >
            <main
              id="main-content"
              className="w-full flex-1 p-4 xl:p-5 max-md:px-3.5 max-md:py-[18px] print:p-0 print:m-0"
            >
              {['loading', 'active', 'error'].includes(previewState) ? (
                <div
                  role="status"
                  className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs"
                >
                  <span>
                    {t(
                      previewState === 'loading'
                        ? 'preview.loading'
                        : previewState === 'error'
                          ? 'preview.failed'
                          : 'preview.active',
                    )}
                  </span>
                  {actor?.role === 'ADMIN' ? (
                    <button
                      type="button"
                      className="font-medium underline"
                      onClick={() => navigate('/settings')}
                    >
                      {t('preview.title')}
                    </button>
                  ) : null}
                </div>
              ) : null}
              <Outlet />
            </main>
            <footer className="no-print px-4 py-2 text-center text-[11px] text-muted-foreground">
              {t('app.name')} · {settings?.language === 'en' ? 'English' : 'ខ្មែរ'} ·{' '}
              {t('common.timezone')}
            </footer>
          </div>
        </div>
      </div>
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
