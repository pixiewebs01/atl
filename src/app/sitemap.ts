import type { MetadataRoute } from "next";
import type { CategoryNode } from "@/lib/category-data";
import { getCategoryTree } from "@/lib/category-tree";
import { categoryHref } from "@/lib/category-urls";
import { productHref } from "@/lib/product-urls";
import { SITE_URL } from "@/lib/site";
import { fetchAllWooCommerce } from "@/lib/woocommerce";

// Built when it's asked for, so new products show up without a new build. WordPress answers are
// cached for a few minutes (see lib/woocommerce.ts).
export const dynamic = "force-dynamic";

// The blog is left out until its articles are written.
const PAGES = ["", "/products", "/about", "/services", "/industries", "/brands", "/branches", "/support", "/contact"];

const categoryPaths = (nodes: CategoryNode[], above: string[] = []): string[] =>
  nodes.flatMap((n) => {
    const slugs = [...above, n.slug];
    return [categoryHref(...slugs), ...categoryPaths(n.children ?? [], slugs)];
  });

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [tree, products] = await Promise.all([
    getCategoryTree(),
    fetchAllWooCommerce("products?status=publish&_fields=id,slug,date_modified_gmt").catch((err) => {
      console.error("Sitemap: products could not be loaded:", err);
      return [];
    }),
  ]);

  return [
    ...[...PAGES, ...categoryPaths(tree)].map((path) => ({ url: `${SITE_URL}${path}` })),
    ...products.map((p: { id: number; slug: string; date_modified_gmt?: string }) => ({
      url: `${SITE_URL}${productHref(p)}`,
      ...(p.date_modified_gmt && { lastModified: `${p.date_modified_gmt}Z` }),
    })),
  ];
}
