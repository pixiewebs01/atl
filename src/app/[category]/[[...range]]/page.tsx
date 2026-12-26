import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import ProductListing from "@/components/products/ProductListing";
import { getCategoryTree } from "@/lib/category-tree";
import { categoryAtPath, categoryHref, categoryTrail, productsHref, slugsAtPath } from "@/lib/category-urls";
import { listingMetadata, toFilters } from "@/lib/listing-metadata";

// Category pages: /weighing-scales and /weighing-scales/retail-scales (names in lib/category-urls.ts).
// The site's own pages (/about, /services, ...) come first, so this only gets what they don't match.
type Props = {
  params: Promise<{ category: string; range?: string[] }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

async function resolve({ params, searchParams }: Props) {
  const { category, range = [] } = await params;
  const segments = [category, ...range];
  const { cat: _cat, sub: _sub, child: _child, ...query } = toFilters(await searchParams);

  const tree = await getCategoryTree();
  const trail = categoryAtPath(tree, segments);
  // An empty list means WordPress couldn't be reached.
  const slugs = trail?.map((c) => c.slug) ?? (tree.length ? null : slugsAtPath(segments));
  if (!slugs) return null;

  const [cat, sub, child] = slugs;
  const filters: Record<string, string> = { cat, ...(sub && { sub }), ...(child && { child }), ...query };
  const moved = trail !== null && categoryHref(...slugs) !== `/${segments.join("/")}`;
  // Whether the last part of the address is a category at all, or the closest one is standing in for it.
  const found = categoryTrail(tree, segments[segments.length - 1].toLowerCase()) !== null;
  return { filters, trail, moved, found };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await resolve(props);
  return page?.trail && !page.moved ? listingMetadata(page.filters, page.trail) : {};
}

export default async function CategoryPage(props: Props) {
  const page = await resolve(props);
  if (!page) notFound();
  // An old spelling, the WordPress slug, or a subcategory without its main category.
  if (page.moved) {
    const href = productsHref(page.filters);
    if (page.found) permanentRedirect(href);
    redirect(href);
  }
  return <ProductListing filters={page.filters} />;
}
