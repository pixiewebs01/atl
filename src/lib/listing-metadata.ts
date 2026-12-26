import type { Metadata } from "next";
import type { CategoryNode } from "./category-data";
import { categoryTitle, productsHref } from "./category-urls";

/** Keeps the text filters of a query (repeated ones like ?a=1&a=2 are dropped). */
export function toFilters(query: { [key: string]: string | string[] | undefined }): Record<string, string> {
  return Object.fromEntries(Object.entries(query).filter((e): e is [string, string] => typeof e[1] === "string"));
}

/** Title, description and main address for a product list, for the browser tab and Google. */
export function listingMetadata(filters: Record<string, string>, trail: CategoryNode[] | null): Metadata {
  const { cat, sub, child, page, q, offers, ...others } = filters;

  // Search results are endless variations of the same products, so Google shouldn't list them.
  if (q) return { title: `Results for “${q}” | Accurate Trade Links`, robots: { index: false }, alternates: { canonical: null } };

  const name = trail ? categoryTitle(trail) : offers !== undefined ? "Offers" : "Products";
  const ranges = trail?.[trail.length - 1].children?.map((c) => c.title) ?? [];
  const description = trail
    ? `${name}${ranges.length ? `: ${ranges.join(", ")}` : ""}. Models and prices from Accurate Trade Links, with installation and service across Kerala.`
    : offers !== undefined
      ? "Weighing scales, billing and packing machines at offer prices from Accurate Trade Links, Kerala."
      : "Weighing, billing, printing, counting, sealing, labelling and filling machines from 50+ brands, with installation and service across Kerala.";

  // Sorted and filtered lists point to the plain list; its further pages count as pages of their own.
  const main: Record<string, string> = {};
  Object.entries({ cat, sub, child, offers }).forEach(([k, v]) => {
    if (v !== undefined) main[k] = v;
  });
  const isFiltered = Object.keys(others).some((k) => k === "sort" || k.endsWith("_price") || k.startsWith("pa_"));
  const pageNo = isFiltered ? 1 : Math.floor(Number(page)) || 1;
  if (pageNo > 1) main.page = String(pageNo);

  return {
    title: `${name}${pageNo > 1 ? ` – Page ${pageNo}` : ""} | Accurate Trade Links`,
    description,
    alternates: { canonical: productsHref(main) },
  };
}
