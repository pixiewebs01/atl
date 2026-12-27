import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import PageHero from "@/components/layout/PageHero";
import { fetchAllWooCommerce } from "@/lib/woocommerce";
import { getWooCommerceCategories, resolveSlugsToIds } from "@/lib/woocommerce-categories";
import { getWooCommerceAttributes, WooAttribute, type FacetCounts } from "@/lib/woocommerce-attributes";
import { getDescendantSlugs } from "@/lib/category-data";
import { getCategoryTree } from "@/lib/category-tree";
import { decodeEntities } from "@/lib/html";
import { offerTagId } from "@/lib/offers";
import { getPriceNote, getPricing, normalizeTerm } from "@/lib/product-utils";
import { FilterSidebar } from "./FilterSidebar";
import { ProductGrid, MappedProduct } from "./ProductGrid";
import { productHref } from "@/lib/product-urls";
import { FilterProvider } from "./FilterProvider";
import { MobileFilterDrawer } from "./MobileFilterDrawer";
import { ActiveFiltersGrouped } from "./ActiveFiltersGrouped";
import { ProductPagination } from "./ProductPagination";
import { SearchFilter } from "./SearchFilter";
import { SortFilter } from "./SortFilter";

// Products per page. Rendering the whole catalogue at once made the page over 1 MB.
const PAGE_SIZE = 24;

type ListedProduct = MappedProduct & { termNames: Record<number, Set<string>> };

/**
 * The product list, shared by /products and the category pages (/weighing-scales, ...).
 * `filters` holds the query plus the category as `cat`, `sub` and `child` slugs.
 */
export default async function ProductListing({ filters }: { filters: Record<string, string> }) {
  const str = (k: string): string | undefined => filters[k];

  const catParam = str("cat");
  const subParam = str("sub");
  const childParam = str("child");
  const searchParam = str("q");
  const minPriceParam = Number(str("min_price")) || null;
  const maxPriceParam = Number(str("max_price")) || null;
  const sortParam = str("sort");
  // ?offers=1: only products tagged "Offer" in WooCommerce (see lib/offers.ts)
  const offersOnly = str("offers") !== undefined;

  // 1. Attributes & categories
  const [attributes, wooCategories, dynamicCategoryTree] = await Promise.all([
    getWooCommerceAttributes(),
    getWooCommerceCategories(),
    getCategoryTree(),
  ]);

  // 2. Category filter (selected category + all of its descendants)
  const activeSlug = childParam ?? subParam ?? catParam;
  const activeCategoryName = activeSlug
    ? decodeEntities(wooCategories.find((c) => c.slug === activeSlug)?.name) ||
      activeSlug
    : null;

  // Only the fields the listing uses: full product objects (descriptions etc.) are ~10x larger.
  let categoryMissing = false;
  let wcQuery = "status=publish&_fields=id,slug,name,type,price,regular_price,sale_price,price_html,short_description,images,categories,attributes";
  if (activeSlug) {
    const slugsToLookup = Array.from(new Set([activeSlug, ...getDescendantSlugs(wooCategories, activeSlug)]));
    const categoryIds = await resolveSlugsToIds(slugsToLookup);
    // WordPress couldn't be reached for its categories: show no products rather than all of them.
    if (categoryIds.length > 0) wcQuery += `&category=${categoryIds.join(",")}`;
    else categoryMissing = true;
  }
  if (offersOnly) {
    // No offer tag yet (or WordPress unreachable): show no products rather than all of them.
    const tagId = await offerTagId().catch(() => null);
    if (tagId) wcQuery += `&tag=${tagId}`;
    else categoryMissing = true;
  }
  if (searchParam) wcQuery += `&search=${encodeURIComponent(searchParam)}`;
  if (sortParam === "price-asc") wcQuery += `&orderby=price&order=asc`;
  else if (sortParam === "price-desc") wcQuery += `&orderby=price&order=desc`;
  else if (sortParam === "date-desc") wcQuery += `&orderby=date&order=desc`;
  else if (sortParam === "title-asc") wcQuery += `&orderby=title&order=asc`;
  // Default: the order saved in WooCommerce (each product's menu order, set from the catalogue sheet).
  else wcQuery += `&orderby=menu_order&order=asc`;

  // 3. Fetch every matching product (not just the first 100)
  let products: any[] = [];
  try {
    if (!categoryMissing) products = await fetchAllWooCommerce(`products?${wcQuery}`);
  } catch (err) {
    console.error("Failed fetching products:", err);
  }

  // 4. Map products, indexing their global-attribute term names for filtering
  const listed: ListedProduct[] = products.map((p: any) => {
    const priceNote = getPriceNote(p.short_description);
    // "Price on request" products show no price, and the price filter treats them as unpriced.
    const { price, mrp } = priceNote === "request" ? { price: null, mrp: null } : getPricing(p);
    const brandAttr = p.attributes?.find((a: any) => a.name?.toLowerCase() === "brand");
    const termNames: Record<number, Set<string>> = {};
    (p.attributes ?? []).forEach((a: any) => {
      const attr = attributes.find((g) => g.id === a.id || (a.id === 0 && normalizeTerm(g.name) === normalizeTerm(a.name)));
      if (attr) termNames[attr.id] = new Set((a.options ?? []).map(normalizeTerm));
    });
    return {
      id: p.id,
      href: productHref(p),
      name: decodeEntities(p.name),
      category: decodeEntities(p.categories?.[0]?.name) || "Uncategorized",
      sub: "Store Item",
      brand: decodeEntities(brandAttr?.options?.[0]) || decodeEntities(p.brands?.[0]?.name) || "Generic",
      price: price ?? 0,
      mrp,
      priceNote,
      image: p.images?.[0]?.src || "",
      capacity: "-",
      accuracy: "-",
      termNames,
    };
  });

  // 5. Local filtering: price + attributes (AND across attributes, OR within one)
  const activeTerms = new Map<WooAttribute, Set<string>>();
  attributes.forEach((attr) => {
    const slugs = str(attr.slug)?.split(",").filter(Boolean) ?? [];
    const names = slugs
      .map((slug) => attr.terms.find((t) => t.slug === slug)?.name)
      .filter((n): n is string => !!n)
      .map(normalizeTerm);
    if (names.length) activeTerms.set(attr, new Set(names));
  });

  const matchesPrice = (p: ListedProduct) =>
    (minPriceParam === null || p.price >= minPriceParam) && (maxPriceParam === null || p.price <= maxPriceParam);

  const matchesAttr = (p: ListedProduct, attr: WooAttribute, wanted: Set<string>) => {
    const has = p.termNames[attr.id];
    return !!has && [...wanted].some((n) => has.has(n));
  };

  const matchesAll = (p: ListedProduct, skip?: WooAttribute) =>
    matchesPrice(p) && [...activeTerms].every(([attr, wanted]) => attr === skip || matchesAttr(p, attr, wanted));

  const filtered = listed.filter((p) => matchesAll(p));

  // 6. Facet counts: for each attribute, count products matching every *other* active filter,
  //    so options show how many results selecting them would give.
  const facets: FacetCounts = {};
  attributes.forEach((attr) => {
    const pool = listed.filter((p) => matchesAll(p, attr));
    const counts: Record<string, number> = {};
    attr.terms.forEach((t) => {
      const n = normalizeTerm(t.name);
      counts[t.slug] = pool.filter((p) => p.termNames[attr.id]?.has(n)).length;
    });
    facets[attr.slug] = counts;
  });

  // 7. Price bounds from the category/search result set (before price filtering)
  const prices = listed.map((p) => p.price).filter((n) => n > 0);
  const priceBounds = {
    min: 0,
    max: prices.length ? Math.ceil(Math.max(...prices) / 1000) * 1000 : 0,
  };

  // 8. Pagination
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, Math.floor(Number(str("page")) || 1)), totalPages);
  const firstIndex = (currentPage - 1) * PAGE_SIZE;
  const mappedProducts: MappedProduct[] = filtered
    .slice(firstIndex, firstIndex + PAGE_SIZE)
    .map(({ termNames, ...rest }) => rest);

  const category = { cat: catParam, sub: subParam, child: childParam };

  return (
    <FilterProvider category={category}>
      <main className="min-h-screen bg-muted">
        <Navbar />

        <PageHero
          crumbs={
            activeCategoryName || offersOnly
              ? [{ label: "Products", href: "/products" }, { label: activeCategoryName ?? "Offers" }]
              : [{ label: "Products" }]
          }
          title={
            searchParam ? `Results for “${searchParam}”` : activeCategoryName ?? (offersOnly ? "Offers on" : "Every machine we sell,")
          }
          accent={searchParam || activeCategoryName ? undefined : offersOnly ? "selected machines." : "in one place."}
          intro={
            offersOnly
              ? "Machines at offer prices right now, from weighing scales to billing and packing machines."
              : "Weighing, billing, printing, counting, sealing, labelling and filling equipment from 50+ brands."
          }
        />

        <div className="container mx-auto py-10 lg:py-14">
          <div className="flex flex-col gap-8 lg:flex-row">
            {/* Desktop filters: pinned under the navbar, scrolling on their own */}
            <aside className="hidden w-72 flex-shrink-0 lg:block">
              <div className="sticky top-[104px]">
                <FilterSidebar
                  categoryTree={dynamicCategoryTree}
                  attributes={attributes}
                  facets={facets}
                  priceBounds={priceBounds}
                />
              </div>
            </aside>

            <div className="min-w-0 flex-1">
              {/* Toolbar: search, filters (phones), sort and the result count. Pinned from tablet up. */}
              <div className="relative z-30 mb-5 sm:sticky sm:top-[104px]">
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-secondary/10 bg-white/85 p-2 shadow-[0_10px_30px_-18px_rgba(18,26,43,0.3)] backdrop-blur-xl">
                  <div className="w-full sm:w-auto sm:flex-1">
                    <SearchFilter />
                  </div>
                  <MobileFilterDrawer resultCount={totalCount}>
                    <FilterSidebar
                      categoryTree={dynamicCategoryTree}
                      attributes={attributes}
                      facets={facets}
                      priceBounds={priceBounds}
                      bare
                    />
                  </MobileFilterDrawer>
                  <SortFilter />
                  <p className="ml-auto whitespace-nowrap px-2 text-sm text-muted-foreground tabular-nums">
                    {totalPages > 1 ? (
                      <>
                        <span className="font-semibold text-secondary">
                          {firstIndex + 1}–{firstIndex + mappedProducts.length}
                        </span>{" "}
                        of {totalCount}
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-secondary">{totalCount}</span> {totalCount === 1 ? "product" : "products"}
                      </>
                    )}
                  </p>
                </div>
              </div>

              <ActiveFiltersGrouped attributes={attributes} categoryLabel={activeCategoryName} />

              <ProductGrid products={mappedProducts} />

              <ProductPagination currentPage={currentPage} totalPages={totalPages} filters={filters} />
            </div>
          </div>
        </div>
        <Footer />
      </main>
    </FilterProvider>
  );
}
