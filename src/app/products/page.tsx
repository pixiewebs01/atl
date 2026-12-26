import type { Metadata } from "next";
import { permanentRedirect, redirect } from "next/navigation";
import ProductListing from "@/components/products/ProductListing";
import { getCategoryTree } from "@/lib/category-tree";
import { categoryTrail, productsHref } from "@/lib/category-urls";
import { listingMetadata, toFilters } from "@/lib/listing-metadata";

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return listingMetadata(toFilters(await searchParams), null);
}

// Every product, offers (?offers=1) and search results (?q=). Categories have their own pages.
export default async function ProductsPage({ searchParams }: Props) {
  const filters = toFilters(await searchParams);
  const { cat, sub, child, ...query } = filters;
  const asked = [child, sub, cat].filter((slug): slug is string => !!slug);

  // Old links (?cat=weighing&sub=retail-scales) move to the category's own page. If the category isn't
  // in WordPress any more, they go to the closest level that is, or to all products.
  // Skipped when the list is empty: WordPress couldn't be reached, so nothing is known to be gone.
  const tree = asked.length ? await getCategoryTree() : [];
  if (tree.length) {
    for (const slug of asked) {
      const trail = categoryTrail(tree, slug);
      if (!trail) continue;
      const [main, range, type] = trail.map((c) => c.slug);
      const href = productsHref({ cat: main, ...(range && { sub: range }), ...(type && { child: type }), ...query });
      // Permanent only for the category that was asked for, not for a stand-in.
      if (slug === asked[0]) permanentRedirect(href);
      redirect(href);
    }
    redirect(productsHref(query));
  }

  return <ProductListing filters={filters} />;
}
