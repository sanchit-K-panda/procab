export interface RectSize {
  readonly width: number;
  readonly height: number;
}

export interface WindowBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface WorkArea extends RectSize {
  readonly x: number;
  readonly y: number;
}

const STUDIO_IDEAL_WIDTH = 1120;
const STUDIO_IDEAL_HEIGHT = 700;
const STUDIO_WIDTH_RATIO = 0.84;
const STUDIO_HEIGHT_RATIO = 0.8;
const STUDIO_MIN_WIDTH = 860;
const STUDIO_MIN_HEIGHT = 540;
const STUDIO_MARGIN = 32;

/**
 * Computes centered, comfortably framed (never full-screen) initial bounds
 * for the Procab Studio window inside the primary display work area.
 */
export function computeStudioWindowBounds(workArea: WorkArea): {
  bounds: WindowBounds;
  minWidth: number;
  minHeight: number;
} {
  const maxWidth = Math.max(480, workArea.width - STUDIO_MARGIN * 2);
  const maxHeight = Math.max(360, workArea.height - STUDIO_MARGIN * 2);
  const minWidth = Math.min(STUDIO_MIN_WIDTH, maxWidth);
  const minHeight = Math.min(STUDIO_MIN_HEIGHT, maxHeight);

  const targetWidth = Math.min(STUDIO_IDEAL_WIDTH, Math.round(workArea.width * STUDIO_WIDTH_RATIO));
  const targetHeight = Math.min(STUDIO_IDEAL_HEIGHT, Math.round(workArea.height * STUDIO_HEIGHT_RATIO));

  const width = Math.max(minWidth, Math.min(maxWidth, targetWidth));
  const height = Math.max(minHeight, Math.min(maxHeight, targetHeight));

  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = Math.round(workArea.y + (workArea.height - height) / 2);

  return {
    bounds: { x, y, width, height },
    minWidth,
    minHeight,
  };
}

/**
 * Decodes an Electron native window handle buffer into a numeric Win32 HWND.
 */
export function readNativeWindowHandle(handle: Uint8Array): number {
  const view = new DataView(handle.buffer, handle.byteOffset, handle.byteLength);
  if (handle.byteLength >= 8) {
    return Number(view.getBigUint64(0, true));
  }
  if (handle.byteLength >= 4) {
    return view.getUint32(0, true);
  }
  return 0;
}

/**
 * Clamps a fixed-size overlay window position inside a display work area
 * without altering width or height.
 */
export function clampOverlayPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  workArea: WorkArea,
  edgeMargin = 6,
): { x: number; y: number; moved: boolean } {
  const minX = workArea.x + edgeMargin;
  const maxX = Math.max(minX, workArea.x + workArea.width - width - edgeMargin);
  const minY = workArea.y + edgeMargin;
  const maxY = Math.max(minY, workArea.y + workArea.height - height - edgeMargin);
  const nextX = Math.round(Math.max(minX, Math.min(maxX, x)));
  const nextY = Math.round(Math.max(minY, Math.min(maxY, y)));
  return {
    x: nextX,
    y: nextY,
    moved: nextX !== Math.round(x) || nextY !== Math.round(y),
  };
}

export type OverlayDockAlign = "left" | "center" | "right";

export interface TargetRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Computes where to anchor the fixed-size overlay window directly above
 * a focused prompt text box, plus which horizontal edge the compact pill
 * and inline fix pop-up should hug so they never cover unrelated screen content.
 */
export function computeAnchoredOverlayPosition(
  target: TargetRect,
  overlayWidth: number,
  overlayHeight: number,
  workArea: WorkArea,
  gapPx = 6,
  edgeMargin = 8,
): { x: number; y: number; align: OverlayDockAlign } {
  const centerX = target.x + target.width / 2;
  const maxRight = workArea.x + workArea.width - edgeMargin;
  const minLeft = workArea.x + edgeMargin;

  let align: OverlayDockAlign = "center";
  let rawX = centerX - overlayWidth / 2;

  if (centerX + overlayWidth / 2 > maxRight) {
    align = "right";
    rawX = target.x + target.width - overlayWidth;
  } else if (centerX - overlayWidth / 2 < minLeft) {
    align = "left";
    rawX = target.x;
  }

  const x = Math.round(Math.max(minLeft, Math.min(Math.max(minLeft, maxRight - overlayWidth), rawX)));

  // Prefer sitting directly above the focused box; fall back to just below if near top of screen.
  const minTop = workArea.y + edgeMargin;
  const maxTop = Math.max(minTop, workArea.y + workArea.height - overlayHeight - edgeMargin);
  const aboveY = target.y - gapPx - overlayHeight;
  const y = Math.round(Math.max(minTop, Math.min(maxTop, aboveY)));

  return { x, y, align };
}
