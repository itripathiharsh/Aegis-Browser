import { describe, expect, it } from 'vitest';
import {
  findSpatialNextIndex,
  shouldForwardKeyToIframe,
  shouldLetInputHandleDirection,
  type RectBox,
} from './useDpadNavigation';

describe('findSpatialNextIndex (D-Pad TV Remote spatial nav)', () => {
  const layout: RectBox[] = [
    { left: 20, top: 20, width: 100, height: 48 },   // 0: Back
    { left: 140, top: 20, width: 320, height: 48 },  // 1: Omnibox
    { left: 480, top: 20, width: 120, height: 48 },  // 2: Shields
    { left: 20, top: 140, width: 220, height: 96 },  // 3: Bookmark 1
    { left: 260, top: 140, width: 220, height: 96 }, // 4: Bookmark 2
  ];

  it('navigates horizontally and vertically to the nearest aligned focusable control', () => {
    expect(findSpatialNextIndex(0, layout, 'right')).toBe(1);
    expect(findSpatialNextIndex(1, layout, 'right')).toBe(2);
    expect(findSpatialNextIndex(2, layout, 'left')).toBe(1);
    expect(findSpatialNextIndex(0, layout, 'down')).toBe(3);
    expect(findSpatialNextIndex(1, layout, 'down')).toBe(4);
    expect(findSpatialNextIndex(4, layout, 'up')).toBe(1);
  });

  it('stays on boundary control when no control exists in direction', () => {
    expect(findSpatialNextIndex(0, layout, 'left')).toBe(0);
    expect(findSpatialNextIndex(3, layout, 'down')).toBe(3);
  });

  it('forwards D-Pad keys and Enter to web iframe only when no blocking overlay is open', () => {
    expect(shouldForwardKeyToIframe('IFRAME', false, 'ArrowDown', 40)).toBe(true);
    expect(shouldForwardKeyToIframe('IFRAME', false, 'ArrowRight', 39)).toBe(true);
    expect(shouldForwardKeyToIframe('IFRAME', false, 'Enter', 13)).toBe(true);
    expect(shouldForwardKeyToIframe('IFRAME', true, 'ArrowDown', 40)).toBe(false);
    expect(shouldForwardKeyToIframe('BUTTON', false, 'ArrowDown', 40)).toBe(false);
    expect(shouldForwardKeyToIframe('IFRAME', false, 'Escape', 27)).toBe(false);
  });

  it('lets range sliders adjust on Left/Right while allowing Up/Down to exit', () => {
    expect(shouldLetInputHandleDirection('INPUT', 'range', 0, 0, 3, 'left')).toBe(true);
    expect(shouldLetInputHandleDirection('INPUT', 'range', 0, 0, 3, 'right')).toBe(true);
    expect(shouldLetInputHandleDirection('INPUT', 'range', 0, 0, 3, 'up')).toBe(false);
    expect(shouldLetInputHandleDirection('INPUT', 'range', 0, 0, 3, 'down')).toBe(false);
    expect(shouldLetInputHandleDirection('INPUT', 'text', 2, 2, 5, 'left')).toBe(true);
    expect(shouldLetInputHandleDirection('INPUT', 'text', 0, 0, 5, 'left')).toBe(false);
    expect(shouldLetInputHandleDirection('TEXTAREA', undefined, 0, 0, 0, 'down')).toBe(true);
  });
});
