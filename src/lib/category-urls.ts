import { canonicalSlug, slugSpellings } from "./category-aliases";
import type { CategoryNode } from "./category-data";

// Category page addresses: /weighing-scales, /weighing-scales/retail-scales. Filters, sort and page
// stay in the query: /weighing-scales?sort=price-asc.
//
// Main categories have fixed names here, so the address stays the same if a WordPress slug is
// edited. `title` is for the browser tab and Google. A main category that isn't listed uses its
// WordPress slug and name.
//
// To change a `path` after launch, also add the old one to category-aliases.ts so it redirects.
const MAIN: Record<string, { path: string; title: string }> = {
  weighing: { path: "weighing-scales", title: "Weighing Scales" },
  "billing-solutions": { path: "billing-machines", title: "Billing Machines" },
  "printing-scales": { path: "printing-scales", title: "Printing Scales" },
  counting: { path: "counting-machines", title: "Counting Machines" },
  sealing: { path: "sealing-machines", title: "Sealing Machines" },
  labelling: { path: "labelling-machines", title: "Labelling Machines" },
  filling: { path: "filling-machines", title: "Filling Machines" },
};

// The site's own top-level addresses. A WordPress category with one of these slugs gets
// "-products" added, so it can't be hidden behind the page.
const SITE_PAGES = new Set([
  "about", "api", "blog", "branches", "brands", "catalogue", "contact", "engineer", "images", "industries", "offers", "products",
  "services", "support",
]);

const LEVELS = ["cat", "sub", "child"] as const;

function segment(slug: string, level: number): string {
  const known = canonicalSlug(slug);
  const name = MAIN[known]?.path ?? known;
  return level === 0 && SITE_PAGES.has(name) ? `${name}-products` : name;
}

/** The address of a category page, from the main category's slug down. */
export function categoryHref(...slugs: string[]): string {
  return `/${slugs.map(segment).join("/")}`;
}

/** The product list's address for a set of filters; `cat`, `sub` and `child` become the path. */
export function productsHref(filters: URLSearchParams | Record<string, string>): string {
  const query = new URLSearchParams(filters);
  const slugs = LEVELS.map((level) => query.get(level)).filter((s): s is string => !!s);
  LEVELS.forEach((level) => query.delete(level));
  const qs = query.toString();
  return `${slugs.length ? categoryHref(...slugs) : "/products"}${qs ? `?${qs}` : ""}`;
}

/** A category and everything above it, main category first, given any known spelling of its slug. */
export function categoryTrail(tree: CategoryNode[], slug: string): CategoryNode[] | null {
  const find = (nodes: CategoryNode[], wanted: string): CategoryNode[] | null => {
    for (const node of nodes) {
      if (node.slug === wanted) return [node];
      const below = find(node.children ?? [], wanted);
      if (below) return [node, ...below];
    }
    return null;
  };
  for (const spelling of [slug, ...slugSpellings(slug)]) {
    const trail = find(tree, spelling);
    if (trail) return trail;
  }
  return null;
}

/** A category's address when only its own slug is known. */
export function categoryHrefIn(tree: CategoryNode[], slug: string): string {
  const trail = categoryTrail(tree, slug);
  // Not in the list (WordPress was unreachable): the old-style link, which redirects.
  return trail ? categoryHref(...trail.map((c) => c.slug)) : `/products?cat=${encodeURIComponent(slug)}`;
}

/**
 * The category at an address. When the address isn't exactly right (an old spelling, the WordPress
 * slug, a subcategory on its own) this is the closest one, and its `categoryHref` differs.
 */
export function categoryAtPath(tree: CategoryNode[], segments: string[]): CategoryNode[] | null {
  const trail: CategoryNode[] = [];
  let nodes = tree;
  for (const [level, wanted] of segments.entries()) {
    const node = nodes.find((n) => segment(n.slug, level) === wanted);
    if (!node) break;
    trail.push(node);
    nodes = node.children ?? [];
  }
  if (trail.length === segments.length) return trail;
  for (const wanted of [...segments].reverse()) {
    const closest = categoryTrail(tree, wanted.toLowerCase());
    if (closest) return closest;
  }
  return null;
}

/** The slugs at an address when the WordPress list can't be loaded. Only knows the main categories above. */
export function slugsAtPath(segments: string[]): string[] | null {
  const main = canonicalSlug(segments[0]);
  return MAIN[main] && segments.length <= LEVELS.length ? [main, ...segments.slice(1)] : null;
}

/** Whether an address is a category page (its exact address, not one that redirects). */
export function isCategoryPath(tree: CategoryNode[], pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  if (!segments.length) return false;
  const slugs = categoryAtPath(tree, segments)?.map((c) => c.slug) ?? (tree.length ? null : slugsAtPath(segments));
  return slugs !== null && categoryHref(...slugs) === `/${segments.join("/")}`;
}

/** "Weighing Scales", or "Retail Scales – Weighing Scales" for a subcategory. */
export function categoryTitle(trail: CategoryNode[]): string {
  const main = MAIN[canonicalSlug(trail[0].slug)]?.title ?? trail[0].title;
  return trail.length > 1 ? `${trail[trail.length - 1].title} – ${main}` : main;
}
