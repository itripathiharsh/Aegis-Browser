import { useEffect } from 'react';

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const DPAD_DIRECTION_MAP: Record<string, Direction | undefined> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export function shouldForwardKeyToIframe(
  activeTagName: string | undefined,
  hasBlockingOverlay: boolean,
  key: string,
  keyCode: number
): boolean {
  if (activeTagName !== 'IFRAME' || hasBlockingOverlay) return false;
  return Boolean(DPAD_DIRECTION_MAP[key]) || key === 'Enter' || keyCode === 13;
}

export function shouldLetInputHandleDirection(
  tagName: string | undefined,
  inputType: string | undefined,
  selectionStart: number | null,
  selectionEnd: number | null,
  valueLength: number,
  dir: Direction
): boolean {
  if (tagName === 'TEXTAREA') return true;
  if (tagName !== 'INPUT') return false;
  if (inputType === 'range') {
    return dir === 'left' || dir === 'right';
  }
  if (dir === 'left' && (selectionStart ?? 0) > 0) return true;
  if (dir === 'right' && (selectionEnd ?? 0) < valueLength) return true;
  return false;
}

export function findSpatialNextIndex(
  currentIndex: number,
  rects: RectBox[],
  dir: Direction
): number {
  const cur = rects[currentIndex];
  if (!cur) return currentIndex;
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;

  let bestIdx = -1;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < rects.length; i++) {
    if (i === currentIndex) continue;
    const r = rects[i];
    const rx = r.left + r.width / 2;
    const ry = r.top + r.height / 2;
    const dx = rx - cx;
    const dy = ry - cy;

    let primary = 0;
    let secondary = 0;
    if (dir === 'right') {
      if (dx <= 4) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (dir === 'left') {
      if (dx >= -4) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (dir === 'down') {
      if (dy <= 4) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else {
      if (dy >= -4) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Strongly prefer items aligned along the navigation axis for predictable TV remote movement
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx >= 0 ? bestIdx : currentIndex;
}

interface UseDpadOptions {
  onBack: () => void;
  onExitDownToWebContent?: () => void;
  onForwardKeyToWebContent?: (key: string, keyCode: number) => boolean;
}

export function useDpadNavigation({
  onBack,
  onExitDownToWebContent,
  onForwardKeyToWebContent,
}: UseDpadOptions) {
  useEffect(() => {
    const clearDpadMarker = () => {
      document
        .querySelectorAll('[data-dpad-focused="true"]')
        .forEach((el) => el.removeAttribute('data-dpad-focused'));
    };

    const getActiveDialog = (): HTMLElement | null => {
      const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
      return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
    };

    const getNavigableElements = (): HTMLElement[] => {
      const overlayRoot =
        getActiveDialog() ??
        document.querySelector<HTMLElement>('.overflow-menu') ??
        document.querySelector<HTMLElement>('.omnibox-suggestions-sheet');
      const scopeRoot: ParentNode = overlayRoot ?? document;
      const raw = Array.from(
        scopeRoot.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]'
        )
      );
      return raw.filter((el) => {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return (
          style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          rect.width > 0 &&
          rect.height > 0
        );
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const inEditable = Boolean(
        activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.tagName === 'SELECT' ||
            activeEl.isContentEditable)
      );
      if (
        e.key === 'Escape' ||
        e.key === 'GoBack' ||
        e.key === 'BrowserBack' ||
        e.keyCode === 461 ||
        (e.key === 'Backspace' && !inEditable)
      ) {
        e.preventDefault();
        onBack();
        return;
      }

      if (
        onForwardKeyToWebContent &&
        shouldForwardKeyToIframe(
          activeEl?.tagName,
          Boolean(document.querySelector('[role="dialog"], .overflow-menu, .omnibox-suggestions-sheet')),
          e.key,
          e.keyCode
        )
      ) {
        if (onForwardKeyToWebContent(e.key, e.keyCode)) {
          e.preventDefault();
          return;
        }
      }
      const dir = DPAD_DIRECTION_MAP[e.key];
      if (!dir) return;

      const active = document.activeElement as HTMLElement | null;
      if (active && active.getAttribute('data-dpad-scroll') === 'true' && (dir === 'down' || dir === 'up')) {
        const stepPx = Math.max(96, Math.round(active.clientHeight * 0.45));
        const maxScroll = Math.max(0, active.scrollHeight - active.clientHeight);
        if (dir === 'down' && active.scrollTop < maxScroll - 2) {
          e.preventDefault();
          active.scrollTop = Math.min(maxScroll, active.scrollTop + stepPx);
          return;
        }
        if (dir === 'up' && active.scrollTop > 2) {
          e.preventDefault();
          active.scrollTop = Math.max(0, active.scrollTop - stepPx);
          return;
        }
      }
      const inputEl = active as HTMLInputElement | null;
      if (
        shouldLetInputHandleDirection(
          active?.tagName,
          inputEl?.type,
          inputEl?.selectionStart ?? null,
          inputEl?.selectionEnd ?? null,
          inputEl?.value?.length ?? 0,
          dir
        )
      ) {
        return;
      }

      const items = getNavigableElements();
      if (items.length === 0) return;

      const curIndex = active ? items.indexOf(active) : -1;
      if (curIndex === -1) {
        e.preventDefault();
        items[0].focus();
        clearDpadMarker();
        items[0].setAttribute('data-dpad-focused', 'true');
        return;
      }

      const rects = items.map((el) => el.getBoundingClientRect());
      const nextIndex = findSpatialNextIndex(curIndex, rects, dir);

      if (
        nextIndex === curIndex &&
        dir === 'down' &&
        !document.querySelector('[role="dialog"], .overflow-menu, .omnibox-suggestions-sheet') &&
        onExitDownToWebContent
      ) {
        onExitDownToWebContent();
        return;
      }

      if (nextIndex !== curIndex) {
        e.preventDefault();
        clearDpadMarker();
        const target = items[nextIndex];
        target.focus();
        target.setAttribute('data-dpad-focused', 'true');
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };

    const onPointerDown = () => clearDpadMarker();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onBack, onExitDownToWebContent, onForwardKeyToWebContent]);
}
