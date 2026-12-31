import { describe, expect, it } from "vitest";
import {
  clampOverlayPosition,
  computeStudioWindowBounds,
  readNativeWindowHandle,
} from "../../electron/windowBounds";

describe("computeStudioWindowBounds", () => {
  it("opens as a centered floating window (never full-screen) on a 1280x800 laptop display", () => {
    const { bounds, minWidth, minHeight } = computeStudioWindowBounds({
      x: 0,
      y: 0,
      width: 1280,
      height: 800,
    });
    expect(bounds.width).toBeLessThan(1280);
    expect(bounds.height).toBeLessThan(800);
    expect(bounds.width).toBeGreaterThanOrEqual(minWidth);
    expect(bounds.height).toBeGreaterThanOrEqual(minHeight);
    expect(bounds.x).toBeGreaterThan(32);
    expect(bounds.y).toBeGreaterThan(32);
    expect(bounds.x + bounds.width).toBeLessThan(1280 - 32);
    expect(bounds.y + bounds.height).toBeLessThan(800 - 32);
  });

  it("caps dimensions on large 2560x1440 monitors instead of stretching edge-to-edge", () => {
    const { bounds } = computeStudioWindowBounds({
      x: 100,
      y: 40,
      width: 2560,
      height: 1440,
    });
    expect(bounds.width).toBe(1120);
    expect(bounds.height).toBe(700);
    expect(bounds.x).toBe(100 + (2560 - 1120) / 2);
    expect(bounds.y).toBe(40 + (1440 - 700) / 2);
  });

  it("clamps safely on tiny displays so the window never overflows off-screen", () => {
    const { bounds, minWidth, minHeight } = computeStudioWindowBounds({
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    });
    expect(bounds.width).toBeLessThanOrEqual(800 - 64);
    expect(bounds.height).toBeLessThanOrEqual(600 - 64);
    expect(minWidth).toBeLessThanOrEqual(bounds.width);
    expect(minHeight).toBeLessThanOrEqual(bounds.height);
  });
});

describe("readNativeWindowHandle", () => {
  it("reads 64-bit and 32-bit little-endian HWND buffers", () => {
    const buf64 = new Uint8Array(8);
    new DataView(buf64.buffer).setBigUint64(0, 0x001a084cn, true);
    expect(readNativeWindowHandle(buf64)).toBe(0x001a084c);

    const buf32 = new Uint8Array(4);
    new DataView(buf32.buffer).setUint32(0, 0x000b1234, true);
    expect(readNativeWindowHandle(buf32)).toBe(0x000b1234);

    expect(readNativeWindowHandle(new Uint8Array(0))).toBe(0);
  });
});

describe("clampOverlayPosition", () => {
  it("leaves an already-in-bounds fixed overlay untouched and clamps off-screen drags", () => {
    const workArea = { x: 0, y: 0, width: 1280, height: 800 };
    expect(clampOverlayPosition(322, 238, 636, 548, workArea)).toEqual({
      x: 322,
      y: 238,
      moved: false,
    });
    expect(clampOverlayPosition(-100, -240, 636, 548, workArea)).toEqual({
      x: 6,
      y: 6,
      moved: true,
    });
  });
});
