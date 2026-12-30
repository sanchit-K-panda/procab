/**
 * Hand-drawn crayon cursor mark directly inspired by the user's custom
 * white/black/red crayon arrow. Uses pre-baked jagged vector geometry + stipple
 * dots (instead of runtime feTurbulence displacement) so animations stay locked at 60+ FPS.
 */
export function CrayonFilters() {
  return (
    <svg width="0" height="0" className="pointer-events-none fixed" aria-hidden="true">
      <defs>
        <filter id="procab-crayon-soft" x="-4%" y="-4%" width="108%" height="108%">
          <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="1" result="noise" seed="3" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.2" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

/**
 * Procab cursor mark: the user's own hand-drawn crayon cursor (rotated to point up-left like a real OS cursor),
 * encoded as lossless WebP (42% smaller than PNG with identical alpha crispness and zero per-frame SVG filter cost).
 */
import { CURSOR_LOGO_URI } from "@/lib/cursorLogo";

export function CrayonCursorMark({ size = 34, className = "" }: { size?: number; className?: string }) {
  return (
    <img
      src={CURSOR_LOGO_URI}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`pointer-events-none select-none object-contain ${className}`}
    />
  );
}

export function CrayonRule({ color = "#0D0D0D", className = "" }: { color?: string; className?: string }) {
  return (
    <svg viewBox="0 0 300 10" preserveAspectRatio="none" className={`h-2.5 w-full ${className}`} aria-hidden="true">
      <path
        d="M2 5 Q 40 2, 85 6 T 175 4 T 260 6 L 298 4"
        fill="none"
        stroke={color}
        strokeWidth="3.5"
        strokeLinecap="round"
        filter="url(#procab-crayon-soft)"
      />
    </svg>
  );
}
