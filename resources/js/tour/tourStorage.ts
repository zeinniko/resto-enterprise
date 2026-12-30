export type ModuleId =
  | 'entitas'
  | 'inventaris'
  | 'produk'
  | 'logistik'
  | 'pos'
  | 'keuangan';

export type TourId = 'welcome' | ModuleId;

export type TourPhase = 'sidebar_group' | 'sidebar_item' | 'navigating' | 'in_page';

export interface ActiveTourState {
  tourId: TourId;
  phase: TourPhase;
  currentDropdown: string | null;
  currentHref: string | null;
  itemQueueIndex: number;
  inPageStepIndex: number;
  updatedAt: string;
}

export interface TourProgressState {
  welcomeCompleted: boolean;
  completedModules: Record<ModuleId, boolean>;
  completedPagesByModule: Record<ModuleId, string[]>;
  lastActiveHrefByModule: Partial<Record<ModuleId, string>>;
  checklistMinimized: boolean;
  checklistDismissed: boolean;
  activeTour: ActiveTourState | null;
}

export const TOUR_STORAGE_KEY = 'resto_enterprise_tour_progress_v2';
const ACTIVE_TOUR_TTL_MS = 30 * 60 * 1000; // 30 menit

const EMPTY_MODULES: Record<ModuleId, boolean> = {
  entitas: false,
  inventaris: false,
  produk: false,
  logistik: false,
  pos: false,
  keuangan: false,
};

const EMPTY_PAGES: Record<ModuleId, string[]> = {
  entitas: [],
  inventaris: [],
  produk: [],
  logistik: [],
  pos: [],
  keuangan: [],
};

export const DEFAULT_TOUR_STATE: TourProgressState = {
  welcomeCompleted: false,
  completedModules: { ...EMPTY_MODULES },
  completedPagesByModule: { ...EMPTY_PAGES },
  lastActiveHrefByModule: {},
  checklistMinimized: true,
  checklistDismissed: false,
  activeTour: null,
};

const MODULE_IDS: ModuleId[] = [
  'entitas',
  'inventaris',
  'produk',
  'logistik',
  'pos',
  'keuangan',
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isActiveTourFresh(active: ActiveTourState | null): active is ActiveTourState {
  if (!active || !active.updatedAt) return false;
  const ts = Date.parse(active.updatedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= ACTIVE_TOUR_TTL_MS;
}

export function normalizePathname(path: string): string {
  const clean = path.split('?')[0].split('#')[0];
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean || '/';
}

function sanitizeStringArray(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item === 'string' && item.trim()) {
      const normalized = normalizePathname(item.trim());
      if (!seen.has(normalized)) {
        seen.add(normalized);
        out.push(normalized);
      }
    }
  }
  return out;
}

function createEmptyState(): TourProgressState {
  return {
    welcomeCompleted: false,
    completedModules: { ...EMPTY_MODULES },
    completedPagesByModule: {
      entitas: [],
      inventaris: [],
      produk: [],
      logistik: [],
      pos: [],
      keuangan: [],
    },
    lastActiveHrefByModule: {},
    checklistMinimized: true,
    checklistDismissed: false,
    activeTour: null,
  };
}

export function readTourProgress(): TourProgressState {
  if (typeof window === 'undefined') {
    return createEmptyState();
  }

  try {
    const raw = window.localStorage.getItem(TOUR_STORAGE_KEY);
    if (!raw) return createEmptyState();

    const parsed: unknown = JSON.parse(raw);
    if (!isObject(parsed)) return createEmptyState();

    const mods = isObject(parsed.completedModules) ? parsed.completedModules : {};
    const pagesRaw = isObject(parsed.completedPagesByModule)
      ? parsed.completedPagesByModule
      : {};
    const lastRaw = isObject(parsed.lastActiveHrefByModule)
      ? parsed.lastActiveHrefByModule
      : {};

    const completedPagesByModule: Record<ModuleId, string[]> = {
      entitas: sanitizeStringArray(pagesRaw.entitas),
      inventaris: sanitizeStringArray(pagesRaw.inventaris),
      produk: sanitizeStringArray(pagesRaw.produk),
      logistik: sanitizeStringArray(pagesRaw.logistik),
      pos: sanitizeStringArray(pagesRaw.pos),
      keuangan: sanitizeStringArray(pagesRaw.keuangan),
    };

    const lastActiveHrefByModule: Partial<Record<ModuleId, string>> = {};
    for (const id of MODULE_IDS) {
      const val = lastRaw[id];
      if (typeof val === 'string' && val.trim()) {
        lastActiveHrefByModule[id] = normalizePathname(val.trim());
      }
    }

    let activeTour: ActiveTourState | null = null;
    if (isObject(parsed.activeTour)) {
      const candidate: ActiveTourState = {
        tourId: parsed.activeTour.tourId as TourId,
        phase: parsed.activeTour.phase as TourPhase,
        currentDropdown:
          typeof parsed.activeTour.currentDropdown === 'string'
            ? parsed.activeTour.currentDropdown
            : null,
        currentHref:
          typeof parsed.activeTour.currentHref === 'string'
            ? parsed.activeTour.currentHref
            : null,
        itemQueueIndex:
          typeof parsed.activeTour.itemQueueIndex === 'number'
            ? parsed.activeTour.itemQueueIndex
            : 0,
        inPageStepIndex:
          typeof parsed.activeTour.inPageStepIndex === 'number'
            ? parsed.activeTour.inPageStepIndex
            : 0,
        updatedAt:
          typeof parsed.activeTour.updatedAt === 'string'
            ? parsed.activeTour.updatedAt
            : '',
      };

      if (isActiveTourFresh(candidate)) {
        activeTour = candidate;
      }
    }

    return {
      welcomeCompleted: Boolean(parsed.welcomeCompleted),
      completedModules: {
        entitas: Boolean(mods.entitas),
        inventaris: Boolean(mods.inventaris),
        produk: Boolean(mods.produk),
        logistik: Boolean(mods.logistik),
        pos: Boolean(mods.pos),
        keuangan: Boolean(mods.keuangan),
      },
      completedPagesByModule,
      lastActiveHrefByModule,
      checklistMinimized:
        typeof parsed.checklistMinimized === 'boolean'
          ? parsed.checklistMinimized
          : DEFAULT_TOUR_STATE.checklistMinimized,
      checklistDismissed: Boolean(parsed.checklistDismissed),
      activeTour,
    };
  } catch {
    return createEmptyState();
  }
}

export function saveTourProgress(state: TourProgressState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan error quota / incognito
  }
}

export function setActiveTourState(
  active: Omit<ActiveTourState, 'updatedAt'> | null
): TourProgressState {
  const current = readTourProgress();
  const next: TourProgressState = {
    ...current,
    activeTour: active ? { ...active, updatedAt: new Date().toISOString() } : null,
  };
  saveTourProgress(next);
  return next;
}

export function setLastActiveHref(moduleId: ModuleId, href: string | null): TourProgressState {
  const current = readTourProgress();
  const nextLast = { ...current.lastActiveHrefByModule };
  if (href) {
    nextLast[moduleId] = normalizePathname(href);
  } else {
    delete nextLast[moduleId];
  }
  const next: TourProgressState = {
    ...current,
    lastActiveHrefByModule: nextLast,
  };
  saveTourProgress(next);
  return next;
}

export function markWelcomeCompleted(): TourProgressState {
  const current = readTourProgress();
  const next: TourProgressState = { ...current, welcomeCompleted: true };
  saveTourProgress(next);
  return next;
}

export function markPageCompleted(
  moduleId: ModuleId,
  href: string,
  allModuleHrefs: string[]
): TourProgressState {
  const current = readTourProgress();
  const normalized = normalizePathname(href);
  const existing = current.completedPagesByModule[moduleId] || [];
  const nextPages = existing.includes(normalized) ? existing : [...existing, normalized];

  const allNormalized = allModuleHrefs.map((h) => normalizePathname(h));
  const isModuleDone =
    allNormalized.length > 0 && allNormalized.every((h) => nextPages.includes(h));

  const nextLast = { ...current.lastActiveHrefByModule };
  if (nextLast[moduleId] === normalized || isModuleDone) {
    delete nextLast[moduleId];
  }

  const next: TourProgressState = {
    ...current,
    completedPagesByModule: {
      ...current.completedPagesByModule,
      [moduleId]: nextPages,
    },
    lastActiveHrefByModule: nextLast,
    completedModules: {
      ...current.completedModules,
      [moduleId]: isModuleDone,
    },
    activeTour: isModuleDone ? null : current.activeTour,
  };

  saveTourProgress(next);
  return next;
}

export function markModuleCompleted(moduleId: ModuleId): TourProgressState {
  const current = readTourProgress();
  const nextLast = { ...current.lastActiveHrefByModule };
  delete nextLast[moduleId];
  const next: TourProgressState = {
    ...current,
    completedModules: {
      ...current.completedModules,
      [moduleId]: true,
    },
    lastActiveHrefByModule: nextLast,
    activeTour: null,
  };
  saveTourProgress(next);
  return next;
}

export function resetModuleProgress(moduleId: ModuleId): TourProgressState {
  const current = readTourProgress();
  const nextLast = { ...current.lastActiveHrefByModule };
  delete nextLast[moduleId];
  const next: TourProgressState = {
    ...current,
    completedModules: {
      ...current.completedModules,
      [moduleId]: false,
    },
    completedPagesByModule: {
      ...current.completedPagesByModule,
      [moduleId]: [],
    },
    lastActiveHrefByModule: nextLast,
    activeTour: current.activeTour?.tourId === moduleId ? null : current.activeTour,
  };
  saveTourProgress(next);
  return next;
}

export function setChecklistMinimized(minimized: boolean): TourProgressState {
  const current = readTourProgress();
  const next: TourProgressState = { ...current, checklistMinimized: minimized };
  saveTourProgress(next);
  return next;
}

export function resetTourProgress(): TourProgressState {
  const next = createEmptyState();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(TOUR_STORAGE_KEY);
    } catch {
      // Abaikan error storage
    }
  }
  return next;
}
