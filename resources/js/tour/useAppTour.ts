import { useCallback, useEffect, useRef } from 'react';
import { router } from '@inertiajs/react';
import { driver, type Driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import './driver-theme.css';
import { getModuleConfig, type TourPopoverStep } from './tourConfig';
import {
  markModuleCompleted,
  markPageCompleted,
  normalizePathname,
  readTourProgress,
  setActiveTourState,
  setLastActiveHref,
  type ActiveTourState,
  type ModuleId,
} from './tourStorage';

export interface TourCallbacks {
  ensureGroupsExpanded: (groupTitles: string[]) => void;
  setSidebarOpen: (open: boolean) => void;
  onProgressChange: () => void;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function waitForRaf(frames = 2): Promise<void> {
  return new Promise((resolve) => {
    let left = frames;
    const tick = () => {
      left -= 1;
      if (left <= 0) resolve();
      else window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);
  });
}

/**
 * Mengembalikan elemen pertama yang benar-benar terlihat di viewport
 * (mengabaikan elemen hidden desktop/mobile dengan rect 0x0 atau display:none).
 */
export function queryVisibleElement(selector: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const list = document.querySelectorAll(selector);
  for (let i = 0; i < list.length; i += 1) {
    const el = list[i] as HTMLElement;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
      continue;
    }
    return el;
  }
  return null;
}

/**
 * Mengecek apakah modal Tambah/Edit atau konfirmasi Hapus masih aktif di DOM.
 * Sengaja tidak menganggap modal tertutup hanya karena opacity transisi awal.
 */
export function isBlockingModalVisible(): boolean {
  return Boolean(
    queryVisibleElement('[data-tour="form-modal"]') ||
      queryVisibleElement('[data-tour="confirm-delete-modal"]')
  );
}

function waitForVisibleElement(
  selector: string,
  timeoutMs = 2200,
  settleMs = 340
): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const existing = queryVisibleElement(selector);
    if (existing) {
      window.setTimeout(() => resolve(queryVisibleElement(selector)), settleMs);
      return;
    }

    let settled = false;
    const done = (el: HTMLElement | null) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timer);
      if (el) {
        window.setTimeout(() => resolve(queryVisibleElement(selector)), settleMs);
      } else {
        resolve(null);
      }
    };

    const observer = new MutationObserver(() => {
      const found = queryVisibleElement(selector);
      if (found) done(found);
    });

    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const timer = window.setTimeout(() => done(null), timeoutMs);
  });
}

/**
 * Mengamati penutupan modal dengan konfirmasi `sawModalVisible` + debounce 200ms.
 * Tidak akan pernah fire sebelum modal benar-benar terkonfirmasi pernah terlihat.
 */
function observeModalHidden(
  onHidden: () => void,
  requireSawVisible = true,
  debounceMs = 200
): () => void {
  let fired = false;
  let sawModalVisible = isBlockingModalVisible();
  let hiddenTimer: number | null = null;

  const check = () => {
    if (fired) return;
    const visibleNow = isBlockingModalVisible();

    if (visibleNow) {
      sawModalVisible = true;
      if (hiddenTimer !== null) {
        window.clearTimeout(hiddenTimer);
        hiddenTimer = null;
      }
      return;
    }

    if (requireSawVisible && !sawModalVisible) {
      return;
    }

    if (hiddenTimer === null) {
      hiddenTimer = window.setTimeout(() => {
        hiddenTimer = null;
        if (!fired && !isBlockingModalVisible()) {
          fired = true;
          observer.disconnect();
          window.clearInterval(poller);
          onHidden();
        }
      }, debounceMs);
    }
  };

  const observer = new MutationObserver(check);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  const poller = window.setInterval(check, 160);

  return () => {
    fired = true;
    observer.disconnect();
    window.clearInterval(poller);
    if (hiddenTimer !== null) window.clearTimeout(hiddenTimer);
  };
}

async function waitForPageReady(maxWaitMs = 2000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (
      queryVisibleElement('[data-tour="page-header"]') ||
      queryVisibleElement('[data-tour="page-table"]') ||
      queryVisibleElement('[data-tour="page-search"]') ||
      queryVisibleElement('[data-tour="page-toolbar"]')
    ) {
      await waitMs(350);
      return;
    }
    await waitMs(120);
  }
  await waitMs(350);
}

function findNextIncompleteIndex(moduleId: ModuleId, startFromIndex: number): number {
  const mod = getModuleConfig(moduleId);
  if (!mod) return -1;

  const progress = readTourProgress();
  const completed = new Set(progress.completedPagesByModule[moduleId] || []);

  for (let i = Math.max(0, startFromIndex); i < mod.items.length; i += 1) {
    if (!completed.has(normalizePathname(mod.items[i].href))) {
      return i;
    }
  }
  for (let i = 0; i < Math.min(startFromIndex, mod.items.length); i += 1) {
    if (!completed.has(normalizePathname(mod.items[i].href))) {
      return i;
    }
  }
  return -1;
}

export function useAppTour(callbacks: TourCallbacks) {
  const driverRef = useRef<Driver | null>(null);
  const runTokenRef = useRef(0);
  const isResumingRef = useRef(false);
  const cleanupRef = useRef<Array<() => void>>([]);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const cleanupPendingWatchers = useCallback(() => {
    while (cleanupRef.current.length > 0) {
      const fn = cleanupRef.current.pop();
      fn?.();
    }
  }, []);

  /**
   * Menaikkan `runTokenRef` agar seluruh callback `onDestroyed`, observer,
   * dan timer dari instance lama diabaikan secara deterministik.
   */
  const destroyDriverOnly = useCallback((): number => {
    runTokenRef.current += 1;
    const nextToken = runTokenRef.current;
    cleanupPendingWatchers();
    if (driverRef.current) {
      const old = driverRef.current;
      driverRef.current = null;
      try {
        old.destroy();
      } catch {
        // Abaikan jika sudah dihancurkan
      }
    }
    return nextToken;
  }, [cleanupPendingWatchers]);

  const stopTour = useCallback(() => {
    const active = readTourProgress().activeTour;
    if (active && active.tourId !== 'welcome' && active.currentHref) {
      setLastActiveHref(active.tourId, active.currentHref);
    }
    destroyDriverOnly();
    setActiveTourState(null);
    cbRef.current.onProgressChange();
  }, [destroyDriverOnly]);

  useEffect(() => {
    return () => {
      destroyDriverOnly();
    };
  }, [destroyDriverOnly]);

  /**
   * Mini-tour di dalam modal Tambah / Edit (non-destruktif).
   * Menggunakan `runTokenRef` + `sawModalVisible` agar tidak pernah tertutup prematur.
   */
  const runFormMiniTour = useCallback(
    async (mode: 'create' | 'edit', onAfterModalClosed: () => void) => {
      const myToken = destroyDriverOnly();

      const modal = await waitForVisibleElement('[data-tour="form-modal"]', 2200, 340);
      if (myToken !== runTokenRef.current) return;

      if (!modal) {
        onAfterModalClosed();
        return;
      }

      let resumed = false;

      const resumeListSafely = () => {
        if (resumed || myToken !== runTokenRef.current) return;
        resumed = true;
        destroyDriverOnly();
        onAfterModalClosed();
      };

      const formSteps: DriveStep[] = [];
      const fieldsEl = queryVisibleElement('[data-tour="form-fields"]');
      const submitEl = queryVisibleElement('[data-tour="form-submit"]');
      const cancelEl = queryVisibleElement('[data-tour="form-cancel"]');

      if (fieldsEl) {
        formSteps.push({
          element: '[data-tour="form-fields"]',
          disableActiveInteraction: false,
          popover: {
            title: mode === 'create' ? 'Isi Data Baru' : 'Ubah Data Terpilih',
            description:
              mode === 'create'
                ? 'Tinjau field wajib dan aturan pengisian di form ini. Selama panduan, tidak perlu menyimpan data percobaan.'
                : 'Perhatikan field yang dapat diubah dan hati-hati terhadap data sensitif seperti kode unik atau status final.',
            side: 'left',
            align: 'center',
          },
        });
      }

      if (submitEl) {
        formSteps.push({
          element: '[data-tour="form-submit"]',
          disableActiveInteraction: true,
          popover: {
            title: 'Tombol Simpan',
            description:
              'Tombol ini memvalidasi input dan menyimpan perubahan ke server. Jangan tekan Simpan selama mode panduan.',
            side: 'top',
            align: 'end',
          },
        });
      }

      const showWaitingClosePopover = () => {
        if (resumed || myToken !== runTokenRef.current) return;
        if (!isBlockingModalVisible()) {
          resumeListSafely();
          return;
        }

        const waitToken = ++runTokenRef.current;
        if (driverRef.current) {
          const old = driverRef.current;
          driverRef.current = null;
          try {
            old.destroy();
          } catch {
            // Abaikan
          }
        }

        const cancelTarget = queryVisibleElement('[data-tour="form-cancel"]');
        const stopObs = observeModalHidden(() => {
          if (waitToken !== runTokenRef.current) return;
          if (!resumed) {
            resumed = true;
            destroyDriverOnly();
            onAfterModalClosed();
          }
        }, true, 200);
        cleanupRef.current.push(stopObs);

        const waitInstance = driver({
          animate: true,
          showProgress: false,
          allowClose: true,
          stagePadding: 6,
          stageRadius: 10,
          doneBtnText: 'Selesai',
          popoverClass: 'resto-driver-popover',
          disableActiveInteraction: false,
          steps: [
            {
              element: cancelTarget ? '[data-tour="form-cancel"]' : undefined,
              popover: {
                title: 'Tutup Form Terlebih Dahulu',
                description:
                  'Tutup form ini terlebih dahulu (klik tombol Batal atau ×) sebelum melanjutkan ke aksi berikutnya.',
                side: 'top',
                align: 'end',
                onDoneClick: () => {
                  if (!isBlockingModalVisible() && waitToken === runTokenRef.current && !resumed) {
                    resumed = true;
                    destroyDriverOnly();
                    onAfterModalClosed();
                  }
                },
              },
            },
          ],
          onDestroyed: (_el, _step, h) => {
            if (waitToken !== runTokenRef.current) return;
            if (driverRef.current === h.driver) driverRef.current = null;
            if (!resumed && h.reason !== 'api') {
              window.setTimeout(() => {
                if (waitToken !== runTokenRef.current || resumed) return;
                if (!isBlockingModalVisible()) {
                  resumed = true;
                  destroyDriverOnly();
                  onAfterModalClosed();
                } else {
                  setActiveTourState(null);
                  cbRef.current.onProgressChange();
                }
              }, 160);
            }
          },
        });
        driverRef.current = waitInstance;
        waitInstance.drive(0);
      };

      if (cancelEl) {
        formSteps.push({
          element: '[data-tour="form-cancel"]',
          disableActiveInteraction: false,
          popover: {
            title: 'Batal / Tutup Form',
            description:
              'Klik tombol Batal ini untuk menutup form dengan aman tanpa menyimpan data percobaan.',
            side: 'top',
            align: 'end',
            onDoneClick: () => {
              if (myToken !== runTokenRef.current) return;
              if (isBlockingModalVisible()) {
                showWaitingClosePopover();
              } else {
                resumeListSafely();
              }
            },
          },
        });
      }

      // Fallback bila form-fields/submit/cancel tidak tersedia
      if (formSteps.length === 0) {
        formSteps.push({
          element: '[data-tour="form-modal"]',
          disableActiveInteraction: false,
          popover: {
            title: mode === 'create' ? 'Form Tambah Data' : 'Form Edit Data',
            description:
              'Tinjau isi form ini lalu tutup kembali tanpa menyimpan data percobaan selama mode panduan.',
            side: 'left',
            align: 'center',
            onDoneClick: () => {
              if (myToken !== runTokenRef.current) return;
              if (isBlockingModalVisible()) {
                showWaitingClosePopover();
              } else {
                resumeListSafely();
              }
            },
          },
        });
      }

      const instance = driver({
        animate: true,
        showProgress: true,
        allowClose: true,
        stagePadding: 6,
        stageRadius: 10,
        progressText: 'Form {{current}} dari {{total}}',
        nextBtnText: 'Selanjutnya',
        prevBtnText: 'Kembali',
        doneBtnText: 'Selesai',
        popoverClass: 'resto-driver-popover',
        steps: formSteps,
        onDestroyed: (_el, _step, h) => {
          if (myToken !== runTokenRef.current) return;
          if (driverRef.current === h.driver) driverRef.current = null;
          if (!resumed && h.reason !== 'api') {
            window.setTimeout(() => {
              if (myToken !== runTokenRef.current || resumed) return;
              if (!isBlockingModalVisible()) {
                resumeListSafely();
              } else {
                setActiveTourState(null);
                cbRef.current.onProgressChange();
              }
            }, 160);
          }
        },
      });

      driverRef.current = instance;
      instance.drive(0);

      // Baru pasang observer penutupan modal SETELAH drive(0) terpanggil & sawModalVisible terkonfirmasi
      const stopHiddenObserver = observeModalHidden(() => {
        if (myToken !== runTokenRef.current) return;
        resumeListSafely();
      }, true, 200);
      cleanupRef.current.push(stopHiddenObserver);
    },
    [destroyDriverOnly]
  );

  // Tour satu kali (mis. Welcome Tour)
  const startSimpleTour = useCallback(
    async (
      steps: TourPopoverStep[],
      opts?: { onCompleted?: () => void; onClosed?: () => void }
    ) => {
      if (typeof window === 'undefined' || steps.length === 0) return;

      const myToken = destroyDriverOnly();

      const needsMobile = steps.some((s) => s.requiresSidebar);
      if (needsMobile && window.innerWidth < 1024) {
        cbRef.current.setSidebarOpen(true);
        await waitMs(250);
      } else {
        await waitForRaf(2);
      }

      if (myToken !== runTokenRef.current) return;

      const filtered = steps.filter((s) => !s.element || queryVisibleElement(s.element));
      if (filtered.length === 0) {
        opts?.onClosed?.();
        return;
      }

      let doneFlag = false;

      const driveSteps: DriveStep[] = filtered.map((step, idx) => ({
        element: step.element,
        disableActiveInteraction: step.interactive ? false : step.disableActiveInteraction,
        popover: {
          ...step.popover,
          onNextClick: (_el, _step, h) => {
            if (myToken !== runTokenRef.current) return;
            if (idx >= filtered.length - 1) {
              doneFlag = true;
              h.driver.destroy();
              return;
            }
            const nextStep = filtered[idx + 1];
            if (nextStep?.requiresSidebar && window.innerWidth < 1024) {
              cbRef.current.setSidebarOpen(true);
            }
            h.driver.moveNext();
          },
          onPrevClick: (_el, _step, h) => {
            if (myToken !== runTokenRef.current || idx <= 0) return;
            h.driver.movePrevious();
          },
          onDoneClick: (_el, _step, h) => {
            if (myToken !== runTokenRef.current) return;
            doneFlag = true;
            h.driver.destroy();
          },
        },
      }));

      const instance = driver({
        animate: true,
        showProgress: true,
        allowClose: true,
        smoothScroll: true,
        skipMissingElement: true,
        stagePadding: 6,
        stageRadius: 10,
        progressText: '{{current}} dari {{total}}',
        nextBtnText: 'Selanjutnya',
        prevBtnText: 'Kembali',
        doneBtnText: 'Selesai',
        popoverClass: 'resto-driver-popover',
        steps: driveSteps,
        onDestroyed: (_el, _step, h) => {
          if (myToken !== runTokenRef.current) return;
          if (driverRef.current === h.driver) driverRef.current = null;
          if (doneFlag || h.reason === 'done') opts?.onCompleted?.();
          opts?.onClosed?.();
        },
      });

      driverRef.current = instance;
      instance.drive(0);
    },
    [destroyDriverOnly]
  );

  // Langkah A & B: Buka dropdown sidebar, jeda 380ms, sorot item menu & arahkan klik / "Pindah"
  const runSidebarStep = useCallback(
    async (moduleId: ModuleId, itemIndex: number) => {
      const mod = getModuleConfig(moduleId);
      if (!mod) return;

      const nextIdx = findNextIncompleteIndex(moduleId, itemIndex);
      if (nextIdx === -1) {
        markModuleCompleted(moduleId);
        cbRef.current.onProgressChange();
        await startSimpleTour([
          {
            popover: {
              title: `Modul ${mod.title} Selesai`,
              description:
                'Seluruh menu pada modul ini telah selesai Anda pelajari. Gunakan tombol Reset Modul pada widget Panduan jika ingin mengulang.',
            },
          },
        ]);
        return;
      }

      const item = mod.items[nextIdx];
      const myToken = destroyDriverOnly();

      setLastActiveHref(moduleId, item.href);
      setActiveTourState({
        tourId: moduleId,
        phase: 'sidebar_item',
        currentDropdown: item.dropdown,
        currentHref: item.href,
        itemQueueIndex: nextIdx,
        inPageStepIndex: 0,
      });
      cbRef.current.onProgressChange();

      if (window.innerWidth < 1024) {
        cbRef.current.setSidebarOpen(true);
      }
      cbRef.current.ensureGroupsExpanded([item.dropdown]);

      await waitMs(380);
      await waitForRaf(2);
      if (myToken !== runTokenRef.current) return;

      const selector = `[data-tour="nav-${item.href}"]`;
      const targetEl = queryVisibleElement(selector);
      if (targetEl) {
        targetEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        await waitMs(120);
      }

      if (myToken !== runTokenRef.current) return;

      let navigating = false;

      const goToPage = () => {
        if (navigating || myToken !== runTokenRef.current) return;
        navigating = true;
        setActiveTourState({
          tourId: moduleId,
          phase: 'in_page',
          currentDropdown: item.dropdown,
          currentHref: item.href,
          itemQueueIndex: nextIdx,
          inPageStepIndex: 0,
        });
        destroyDriverOnly();
        const currentPath = normalizePathname(window.location.pathname);
        if (currentPath === normalizePathname(item.href)) {
          void runInPageTour(moduleId, nextIdx);
        } else {
          router.visit(item.href);
        }
      };

      const onDirectClick = () => {
        if (myToken !== runTokenRef.current) return;
        navigating = true;
        setActiveTourState({
          tourId: moduleId,
          phase: 'in_page',
          currentDropdown: item.dropdown,
          currentHref: item.href,
          itemQueueIndex: nextIdx,
          inPageStepIndex: 0,
        });
        destroyDriverOnly();
      };

      if (targetEl) {
        targetEl.addEventListener('click', onDirectClick, { once: true });
        cleanupRef.current.push(() => targetEl.removeEventListener('click', onDirectClick));
      }

      const instance = driver({
        animate: true,
        showProgress: true,
        allowClose: true,
        smoothScroll: true,
        stagePadding: 6,
        stageRadius: 8,
        progressText: `Menu ${nextIdx + 1} dari ${mod.items.length}`,
        nextBtnText: 'Pindah',
        doneBtnText: 'Pindah',
        popoverClass: 'resto-driver-popover',
        disableActiveInteraction: false,
        steps: [
          {
            element: targetEl ? selector : undefined,
            popover: {
              title: `${item.dropdown} — ${item.title}`,
              description: `${item.sidebarDesc} Klik menu ini atau tekan Pindah untuk membuka halamannya.`,
              side: 'right',
              align: 'center',
              onNextClick: () => goToPage(),
              onDoneClick: () => goToPage(),
            },
          },
        ],
        onDestroyed: (_el, _step, h) => {
          if (myToken !== runTokenRef.current) return;
          if (driverRef.current === h.driver) driverRef.current = null;
          if (!navigating && h.reason !== 'api') {
            setActiveTourState(null);
            cbRef.current.onProgressChange();
          }
        },
      });

      driverRef.current = instance;
      instance.drive(0);
    },
    [destroyDriverOnly, startSimpleTour]
  );

  // Langkah C & D: Tour interaktif di dalam halaman aktif
  const runInPageTour = useCallback(
    async (moduleId: ModuleId, itemIndex: number, startAtIndex = 0) => {
      const mod = getModuleConfig(moduleId);
      if (!mod) return;

      const item = mod.items[itemIndex];
      if (!item) return;

      const myToken = destroyDriverOnly();

      if (window.innerWidth < 1024) {
        cbRef.current.setSidebarOpen(false);
      }

      await waitForPageReady(2000);
      if (myToken !== runTokenRef.current) return;

      if (isBlockingModalVisible()) {
        await new Promise<void>((resolve) => {
          const stop = observeModalHidden(resolve, false, 240);
          cleanupRef.current.push(stop);
        });
        if (myToken !== runTokenRef.current) return;
      }

      const resolvedSteps: TourPopoverStep[] = [];
      for (const step of item.inPageSteps) {
        if (!step.element || queryVisibleElement(step.element)) {
          resolvedSteps.push(step);
        }
      }

      const allHrefs = mod.items.map((x) => x.href);
      const completeAndAdvance = () => {
        markPageCompleted(moduleId, item.href, allHrefs);
        cbRef.current.onProgressChange();
        void runSidebarStep(moduleId, itemIndex + 1);
      };

      if (resolvedSteps.length === 0) {
        completeAndAdvance();
        return;
      }

      const remainingAfterThis = findNextIncompleteIndex(moduleId, itemIndex + 1);
      const willFinishModule =
        remainingAfterThis === -1 || remainingAfterThis === itemIndex;
      const finishLabel = willFinishModule ? 'Selesai' : 'Pindah';

      const safeStartIndex = Math.min(Math.max(startAtIndex, 0), resolvedSteps.length - 1);

      let advancing = false;
      let openingMiniTour = false;

      const advanceToNextMenu = () => {
        if (advancing || myToken !== runTokenRef.current) return;
        advancing = true;
        destroyDriverOnly();
        completeAndAdvance();
      };

      // Listener pasif pada btn-add & btn-edit untuk membuka mini-tour di dalam modal form
      const addBtn = queryVisibleElement('[data-tour="btn-add"]');
      if (addBtn) {
        const onAddClick = () => {
          if (openingMiniTour || myToken !== runTokenRef.current) return;
          openingMiniTour = true;
          const resumeIdx = resolvedSteps.findIndex((s) => s.element === '[data-tour="btn-add"]');
          void runFormMiniTour('create', () => {
            void runInPageTour(moduleId, itemIndex, resumeIdx >= 0 ? resumeIdx + 1 : 0);
          });
        };
        addBtn.addEventListener('click', onAddClick, { once: true });
        cleanupRef.current.push(() => addBtn.removeEventListener('click', onAddClick));
      }

      const editBtn = queryVisibleElement('[data-tour="btn-edit"]');
      if (editBtn) {
        const onEditClick = () => {
          if (openingMiniTour || myToken !== runTokenRef.current) return;
          openingMiniTour = true;
          const resumeIdx = resolvedSteps.findIndex((s) => s.element === '[data-tour="btn-edit"]');
          void runFormMiniTour('edit', () => {
            void runInPageTour(moduleId, itemIndex, resumeIdx >= 0 ? resumeIdx + 1 : 0);
          });
        };
        editBtn.addEventListener('click', onEditClick, { once: true });
        cleanupRef.current.push(() => editBtn.removeEventListener('click', onEditClick));
      }

      const driveSteps: DriveStep[] = resolvedSteps.map((step, idx) => ({
        element: step.element,
        disableActiveInteraction: step.interactive ? false : step.disableActiveInteraction,
        popover: {
          ...step.popover,
          onNextClick: (_el, _step, h) => {
            if (myToken !== runTokenRef.current || isBlockingModalVisible()) return;
            if (idx >= resolvedSteps.length - 1) {
              advanceToNextMenu();
              return;
            }
            h.driver.moveNext();
          },
          onPrevClick: (_el, _step, h) => {
            if (myToken !== runTokenRef.current || isBlockingModalVisible() || idx <= 0) return;
            h.driver.movePrevious();
          },
          onDoneClick: () => {
            if (myToken !== runTokenRef.current || isBlockingModalVisible()) return;
            advanceToNextMenu();
          },
        },
      }));

      const instance = driver({
        animate: true,
        showProgress: true,
        allowClose: true,
        smoothScroll: true,
        skipMissingElement: true,
        stagePadding: 6,
        stageRadius: 10,
        progressText: '{{current}} dari {{total}}',
        nextBtnText: 'Selanjutnya',
        prevBtnText: 'Kembali',
        doneBtnText: finishLabel,
        popoverClass: 'resto-driver-popover',
        steps: driveSteps,
        onDestroyed: (_el, _step, h) => {
          if (myToken !== runTokenRef.current) return;
          if (driverRef.current === h.driver) driverRef.current = null;
          if (!advancing && !openingMiniTour && h.reason !== 'api') {
            setLastActiveHref(moduleId, item.href);
            setActiveTourState(null);
            cbRef.current.onProgressChange();
          }
        },
      });

      driverRef.current = instance;
      instance.drive(safeStartIndex);
    },
    [destroyDriverOnly, runFormMiniTour, runSidebarStep]
  );

  // Resume otomatis setelah perpindahan halaman Inertia
  const tryResumeActiveTour = useCallback(
    (currentUrl: string) => {
      if (isResumingRef.current) return;
      const progress = readTourProgress();
      const active: ActiveTourState | null = progress.activeTour;
      if (!active || active.tourId === 'welcome') return;

      if (active.phase === 'in_page' && active.currentHref) {
        const currentPath = normalizePathname(currentUrl);
        const targetPath = normalizePathname(active.currentHref);

        if (currentPath === targetPath) {
          isResumingRef.current = true;
          void runInPageTour(active.tourId, active.itemQueueIndex, active.inPageStepIndex).finally(
            () => {
              isResumingRef.current = false;
            }
          );
        } else {
          setLastActiveHref(active.tourId, active.currentHref);
          setActiveTourState(null);
          cbRef.current.onProgressChange();
        }
      }
    },
    [runInPageTour]
  );

  const startModuleTour = useCallback(
    (moduleId: ModuleId) => {
      const mod = getModuleConfig(moduleId);
      if (!mod) return;

      const progress = readTourProgress();
      const completed = new Set(progress.completedPagesByModule[moduleId] || []);

      const allDone =
        mod.items.length > 0 &&
        mod.items.every((it) => completed.has(normalizePathname(it.href)));
      if (allDone) return;

      const lastHref = progress.lastActiveHrefByModule[moduleId];
      if (lastHref && !completed.has(normalizePathname(lastHref))) {
        const idx = mod.items.findIndex(
          (it) => normalizePathname(it.href) === normalizePathname(lastHref)
        );
        if (idx >= 0) {
          void runSidebarStep(moduleId, idx);
          return;
        }
      }

      const firstIncomplete = findNextIncompleteIndex(moduleId, 0);
      if (firstIncomplete >= 0) {
        void runSidebarStep(moduleId, firstIncomplete);
      }
    },
    [runSidebarStep]
  );

  return {
    startSimpleTour,
    startModuleTour,
    tryResumeActiveTour,
    stopTour,
    destroyDriverOnly,
  };
}
