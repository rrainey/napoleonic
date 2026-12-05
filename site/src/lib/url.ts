export const REPO_URL = "https://github.com/rrainey/napoleonic";
export const REPO_BLOB = `${REPO_URL}/blob/main`;

/**
 * Joins an internal site path with Astro's configured BASE_URL,
 * handling both root ("/") and subpath ("/napoleonic/") deployments cleanly.
 */
export function withBase(path: string): string {
  const rawBase = import.meta.env.BASE_URL || "/";
  const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  const clean = path.replace(/^\/+/, "");
  return `${base}${clean}`;
}

export function docUrl(repoRelPath: string): string {
  return `${REPO_BLOB}/${repoRelPath.replace(/^\/+/, "")}`;
}

export const NAV_ITEMS = [
  { href: "", label: "Overview" },
  { href: "rsi-methodology/", label: "RSI Methodology" },
  { href: "evolution/", label: "Evolution (00–07)" },
  { href: "historical-research/", label: "Historical Research" },
  { href: "play/", label: "Play & Walkthrough" },
  { href: "future-directions/", label: "Future Directions" },
  { href: "references/", label: "References" },
] as const;
