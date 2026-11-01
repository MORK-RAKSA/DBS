import * as Tooltip from '@radix-ui/react-tooltip';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { NavLink, useLocation } from 'react-router-dom';

import { useTranslation } from 'react-i18next';

import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Cloud,
  DoorOpen,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  School,
  ScrollText,
  Settings,
  Users,
  X,
} from 'lucide-react';

import { usePermissions } from '@/hooks/use-permissions';

import type { Permission } from '@/types/permissions';

import { cn } from '@/lib/utils';

interface NavItem {
  to: string;

  labelKey: string;

  icon: typeof LayoutDashboard;

  permission?: Permission;

  anyOf?: Permission[];
}

/** Nested menu structure: sub-groups inside a parent group, any depth. */

interface NavGroup {
  labelKey: string;

  items: NavItem[];

  groups?: NavGroup[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'nav.overview',
    items: [{ to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard }],
  },
  {
    labelKey: 'nav.people',
    items: [
      { to: '/students', labelKey: 'nav.students', icon: Users, permission: 'STUDENT_VIEW' },
      { to: '/teachers', labelKey: 'nav.teachers', icon: School, permission: 'TEACHER_VIEW' },
    ],
  },
  {
    labelKey: 'nav.academics',
    items: [
      { to: '/grades', labelKey: 'nav.grades', icon: GraduationCap, permission: 'GRADE_VIEW' },
      { to: '/classes', labelKey: 'nav.classes', icon: DoorOpen, permission: 'CLASS_VIEW' },
      { to: '/subjects', labelKey: 'nav.subjects', icon: BookOpen, permission: 'SUBJECT_VIEW' },
      {
        to: '/assignments',
        labelKey: 'nav.assignments',
        icon: ClipboardCheck,
        permission: 'ASSIGNMENT_VIEW',
      },
      {
        to: '/schedules',
        labelKey: 'nav.schedules',
        icon: CalendarDays,
        permission: 'SCHEDULE_VIEW',
      },
    ],
  },
  {
    labelKey: 'nav.dailyOperations',
    items: [
      {
        to: '/attendance',
        labelKey: 'nav.attendance',
        icon: ClipboardCheck,
        permission: 'ATTENDANCE_VIEW',
      },
      {
        to: '/sick-reports',
        labelKey: 'nav.sickReports',
        icon: ClipboardCheck,
        permission: 'SICK_REPORT_VIEW',
      },
      { to: '/leave', labelKey: 'nav.leave', icon: FileBarChart, permission: 'LEAVE_REQUEST_VIEW' },
      {
        to: '/calendar',
        labelKey: 'nav.calendar',
        icon: CalendarDays,
        permission: 'CALENDAR_VIEW',
      },
    ],
  },
  {
    labelKey: 'nav.administration',
    items: [
      {
        to: '/academic-years',
        labelKey: 'nav.academicYears',
        icon: CalendarDays,
        permission: 'ACADEMIC_YEAR_VIEW',
      },
      {
        to: '/year-end',
        labelKey: 'nav.yearEnd',
        icon: GraduationCap,
        permission: 'ACADEMIC_YEAR_VIEW',
      },
      { to: '/reports', labelKey: 'nav.reports', icon: FileBarChart, permission: 'REPORT_VIEW' },
    ],
  },
  {
    labelKey: 'nav.system',
    items: [
      { to: '/sync', labelKey: 'nav.sync', icon: Cloud, permission: 'SYNC_VIEW' },
      { to: '/audit', labelKey: 'nav.audit', icon: ScrollText, permission: 'AUDIT_VIEW' },
      {
        to: '/settings',
        labelKey: 'nav.settings',
        icon: Settings,
        anyOf: ['SETTINGS_MANAGE', 'STAFF_VIEW', 'USER_VIEW', 'PERMISSION_MANAGE'],
      },
    ],
  },
];

const OPEN_STORAGE_KEY = 'sms.sidebar.open.v1';

function matches(to: string, pathname: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

function containsPath(group: NavGroup, pathname: string): boolean {
  return (
    group.items.some((item) => matches(item.to, pathname)) ||
    (group.groups?.some((child) => containsPath(child, pathname)) ?? false)
  );
}

/** Keys (path-based, so duplicate labels stay unique) of every group on the way to the active route. */

function activeAncestorKeys(groups: NavGroup[], pathname: string, prefix = ''): string[] {
  const keys: string[] = [];

  for (const group of groups) {
    const key = `${prefix}/${group.labelKey}`;

    if (containsPath(group, pathname)) {
      keys.push(key);

      if (group.groups) keys.push(...activeAncestorKeys(group.groups, pathname, key));
    }
  }

  return keys;
}

function readOpenState(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(OPEN_STORAGE_KEY);

    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

interface AppSidebarProps {
  collapsed: boolean;

  onToggleCollapsed: () => void;

  mobileOpen: boolean;

  onCloseMobile: () => void;

  schoolName: string;
}

export function AppSidebar({
  collapsed,

  mobileOpen,

  onCloseMobile,

  schoolName,
}: AppSidebarProps) {
  const { t } = useTranslation();

  const { pathname } = useLocation();

  const { can, canAny } = usePermissions();

  const [openState, setOpenState] = useState<Record<string, boolean>>(readOpenState);

  const visibleGroups = useMemo(() => {
    const walk = (groups: NavGroup[]): NavGroup[] =>
      groups

        .map((group) => {
          const items = group.items.filter((item) =>
            item.permission ? can(item.permission) : item.anyOf ? canAny(item.anyOf) : true,
          );

          const childGroups = group.groups?.length ? walk(group.groups) : [];

          return { ...group, items, groups: childGroups.length > 0 ? childGroups : undefined };
        })

        .filter((group) => group.items.length > 0 || (group.groups?.length ?? 0) > 0);

    return walk(NAV_GROUPS);
  }, [can, canAny]);

  // Navigating (or deep-linking) to a page always reveals it inside its menus.

  useEffect(() => {
    const keys = activeAncestorKeys(visibleGroups, pathname);

    setOpenState((current) => {
      const missing = keys.filter((key) => current[key] !== true);

      if (missing.length === 0) return current;

      const next = { ...current };

      for (const key of missing) next[key] = true;

      return next;
    });
  }, [pathname, visibleGroups]);

  useEffect(() => {
    try {
      localStorage.setItem(OPEN_STORAGE_KEY, JSON.stringify(openState));
    } catch {
      /* storage unavailable: menus simply reset next launch */
    }
  }, [openState]);

  const isOpen = useCallback(
    (key: string, depth: number) => openState[key] ?? depth === 0,

    [openState],
  );

  const toggle = useCallback((key: string, depth: number) => {
    setOpenState((current) => ({ ...current, [key]: !(current[key] ?? depth === 0) }));
  }, []);

  /** Icon rail: every reachable page, grouped only by a divider. */

  const flatSections = useMemo(() => {
    const collect = (group: NavGroup): NavItem[] => [
      ...group.items,

      ...(group.groups?.flatMap(collect) ?? []),
    ];

    return visibleGroups.map((group) => collect(group));
  }, [visibleGroups]);

  const renderItem = (item: NavItem, depth: number) => {
    const Icon = item.icon;

    return (
      <li key={item.to}>
        <NavLink
          to={item.to}
          end={item.to === '/'}
          onClick={onCloseMobile}
          className={({ isActive }) =>
            cn(
              'group flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-all duration-200',
              depth > 0 && 'pl-7 text-[13.5px]',
              isActive
                ? 'bg-white text-primary shadow-[0_4px_12px_rgba(0,0,0,0.06)] dark:bg-card dark:text-primary'
                : 'text-muted-foreground hover:bg-white/70 hover:text-foreground dark:hover:bg-muted/60',
            )
          }
        >
          <Icon className="size-4 shrink-0" />
          <span className="truncate">{t(item.labelKey)}</span>
        </NavLink>
      </li>
    );
  };

  const renderGroup = (group: NavGroup, depth: number, parentKey: string) => {
    if (group.items.length === 1 && group.items[0]?.to === '/') {
      return (
        <ul key="dashboard" className="mb-2">
          {renderItem(group.items[0], 0)}
        </ul>
      );
    }

    const key = `${parentKey}/${group.labelKey}`;

    const open = isOpen(key, depth);

    const hasActive = containsPath(group, pathname);

    const regionId = `nav-${key.replace(/[^a-z0-9]+/gi, '-')}`;

    return (
      <div key={key} className={cn(depth === 0 ? 'mt-3 first:mt-0' : 'mt-1')}>
        <button
          type="button"
          onClick={() => toggle(key, depth)}
          aria-expanded={open}
          aria-controls={regionId}
          className={cn(
            'group/header flex w-full items-center justify-between rounded-xl px-3 text-left transition-colors hover:bg-white/60 dark:hover:bg-muted/40',
            depth === 0
              ? 'py-2 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground/80'
              : 'py-2 text-[13.5px] font-medium text-foreground/85',
          )}
        >
          <span className="min-w-0 flex-1 truncate">{t(group.labelKey)}</span>

          <div className="flex items-center gap-1.5 shrink-0">
            {!open && hasActive ? <span className="size-1.5 rounded-full bg-primary" /> : null}
            <ChevronDown
              className={cn(
                'size-4 text-muted-foreground/70 transition-transform duration-200',
                open && 'rotate-180',
              )}
            />
          </div>
        </button>

        <div id={regionId} className="collapse-grid" data-open={open}>
          <div className="collapse-inner">
            <div inert={!open} className={cn(depth > 0 && 'ml-4 border-l border-[#dfdddf] pl-2')}>
              {group.items.length > 0 ? (
                <ul className="space-y-0.5 pt-0.5">
                  {group.items.map((item) => renderItem(item, depth))}
                </ul>
              ) : null}

              {group.groups?.map((child) => renderGroup(child, depth + 1, key))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Main navigation"

      className={cn(
        // Pinned to the viewport: it never scrolls with the page, only its menu does.

        'fixed inset-y-3 left-3 z-50 flex w-[248px] flex-col overflow-hidden rounded-[28px] border border-[#e9e7e9] bg-[#f2f1f2] text-[#242225] shadow-[0_16px_44px_rgba(31,28,35,0.06)] transition-[width,transform] duration-300 ease-out',

        'lg:static lg:inset-auto lg:h-full lg:shrink-0 lg:translate-x-0',

        collapsed ? 'lg:w-[76px]' : 'lg:w-[248px]',

        mobileOpen ? 'translate-x-0' : '-translate-x-[110%]',
      )}
    >
      <div
        className={cn(
          'relative flex shrink-0 flex-col items-center gap-2 border-b border-[#e3e1e3] px-3 pb-4 pt-5 text-center',

          collapsed && 'lg:px-2 lg:pb-5 lg:pt-6',
        )}
      >
        <div
          className={cn(
            'flex h-28 w-28 shrink-0 items-center justify-center rounded-3xl bg-white p-2 shadow-[0_3px_12px_rgba(0,0,0,0.05)]',
            collapsed && 'lg:size-12 lg:rounded-2xl lg:p-1',
          )}
        >
          <img
            src="/school-crest.png"
            alt="School crest"
            className="size-full object-contain"
          />
        </div>

        <div className={cn('min-w-0 w-full', collapsed && 'lg:hidden')}>
          <p className="text-[15px] font-semibold leading-snug tracking-[-0.015em] text-[#242225] line-clamp-2">
            {schoolName}
          </p>

          <p className="mt-1 text-[11px] text-[#858287]">{t('app.tagline')}</p>
        </div>

        <button
          type="button"

          className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden"

          onClick={onCloseMobile}

          aria-label={t('common.close')}
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Only this region scrolls when the menu is taller than the window. Scrollbar is hidden per user request. */}

      <nav
        className={cn(
          'min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2 scrollbar-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          collapsed && 'lg:px-3.5 lg:py-4',
        )}
      >
        {collapsed ? (
          <div className="hidden lg:block">
            {flatSections.map((items, index) => (
              <ul
                key={items[0]?.to ?? index}

                className={cn('space-y-1', index > 0 && 'mt-3 border-t border-[#e0dee0] pt-3')}
              >
                {items.map((item) => {
                  const Icon = item.icon;
                  // Slot-based tooltip triggers require a concrete className.
                  const isActive =
                    item.to === '/'
                      ? pathname === '/'
                      : pathname === item.to || pathname.startsWith(`${item.to}/`);

                  return (
                    <li key={item.to}>
                      <Tooltip.Provider delayDuration={120}>
                        <Tooltip.Root>
                          <Tooltip.Trigger asChild>
                            <NavLink
                              to={item.to}

                              end={item.to === '/'}

                              aria-label={t(item.labelKey)}

                              className={cn(
                                'flex h-11 items-center justify-center rounded-2xl transition-colors',

                                isActive
                                  ? 'bg-white text-[#222124] shadow-[0_5px_14px_rgba(31,28,35,0.06)]'
                                  : 'text-[#555358] hover:bg-white/70 hover:text-[#222124]',
                              )}
                            >
                              <Icon className="size-[18px]" />
                            </NavLink>
                          </Tooltip.Trigger>
                          <Tooltip.Portal>
                            <Tooltip.Content
                              side="right"
                              sideOffset={12}
                              className="z-[100] rounded-lg border bg-popover px-3 py-2 text-xs font-medium text-popover-foreground shadow-lg"
                            >
                              {t(item.labelKey)}
                              <Tooltip.Arrow className="fill-popover" />
                            </Tooltip.Content>
                          </Tooltip.Portal>
                        </Tooltip.Root>
                      </Tooltip.Provider>
                    </li>
                  );
                })}
              </ul>
            ))}
          </div>
        ) : null}

        <div className={cn(collapsed && 'lg:hidden')}>
          {visibleGroups.map((group) => renderGroup(group, 0, ''))}
        </div>
      </nav>
    </aside>
  );
}
