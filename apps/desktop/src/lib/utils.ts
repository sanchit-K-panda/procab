import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { createElement, Fragment, type ReactNode } from "react";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Safely render inline `code` and **bold** tokens as brutalist stamp elements.
 */
export function renderRichNodes(text: string): ReactNode {
  if (!text) return null;
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return createElement(
        "code",
        {
          key: i,
          className:
            "whitespace-nowrap border border-[var(--ink)] bg-[var(--paper-dim)] px-1 py-0 font-mono text-[0.86em] font-bold text-[var(--ink)]",
        },
        part.slice(1, -1),
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return createElement("strong", { key: i, className: "font-extrabold text-[var(--ink)]" }, part.slice(2, -2));
    }
    return createElement(Fragment, { key: i }, part);
  });
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}
