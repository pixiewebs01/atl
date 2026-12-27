import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import ProductDetailClient, { type RelatedProduct } from "./ProductDetailClient";
import { fetchWooCommerce } from "@/lib/woocommerce";
import { decodeEntities } from "@/lib/html";
import { getPriceNote, getPricing } from "@/lib/product-utils";
import { isProductName, productHref, productSegment } from "@/lib/product-urls";
import { withCatalogueLinks } from "@/lib/catalogue-links";
import { getProductDownloads, stripDescriptionFiles } from "@/lib/product-downloads";
import { getWooCommerceCategories } from "@/lib/woocommerce-categories";
import { getDescendantSlugs } from "@/lib/category-data";

function extractSpecs(metaData: any[] = []) {
  const specMeta = metaData.find((m: any) => m.key === "technical_specifications");
  return specMeta ? specMeta.value : null;
}

/**
 * A published product by its name in the address (WordPress slug) or its number, or null.
 * The store key can also read drafts and private products, so check here.
 */
async function getPublishedProduct(id: string): Promise<any | null> {
  // Anything else could steer the request to another WooCommerce endpoint.
  const byNumber = /^\d+$/.test(id);
  if (!byNumber && !isProductName(id)) return null;
  const product = byNumber
    ? await fetchWooCommerce(`products/${id}`)
    : (await fetchWooCommerce(`products?slug=${id}&status=publish`))[0];
  return product?.status === "publish" ? product : null;
}

/**
 * Only what the page shows. Whatever is passed to ProductDetailClient can be read in the page source,
 * so WooCommerce's other fields stay on the server, and so do prices that are given on request.
 */
function forPage(p: any, hidePrice: boolean) {
  return {
    ...(!hidePrice && { price: p.price, regular_price: p.regular_price, price_html: p.price_html }),
    technical_specifications: extractSpecs(p.meta_data),
  };
}

async function getRelatedProducts(product: any): Promise<RelatedProduct[]> {
  const category = product.categories?.[0];
  if (!category?.id) return [];
  try {
    const fetchFor = (catId: number): Promise<any[]> =>
      fetchWooCommerce(`products?category=${catId}&exclude=${product.id}&per_page=4&status=publish&orderby=menu_order&order=asc`);

    let items = await fetchFor(category.id);
    // Too few siblings in a narrow sub-category: widen to its parent category.
    if (items.length < 2) {
      const cat = await fetchWooCommerce(`products/categories/${category.id}`).catch(() => null);
      if (cat?.parent) {
        const wider = await fetchFor(cat.parent);
        const seen = new Set(items.map((p) => p.id));
        items = [...items, ...wider.filter((p) => !seen.has(p.id))].slice(0, 4);
      }
    }
    return items.map((p) => {
      const capacity = p.attributes?.find((a: any) => /capacity/i.test(a.name));
      const priceNote = getPriceNote(p.short_description);
      return {
        id: p.id,
        href: productHref(p),
        name: decodeEntities(p.name),
        ...(priceNote === "request" ? { price: null, mrp: null } : getPricing(p)),
        priceNote,
        image: p.images?.[0]?.src ?? null,
        spec: capacity ? capacity.options.map(decodeEntities).join(" / ") : null,
      };
    });
  } catch (err) {
    console.error("Error fetching related products:", err);
    return [];
  }
}

// The Weighing Scales category (WordPress slug "weighing", formerly "weighing-scale") and every category below it.
const WEIGHING_ROOTS = ["weighing", "weighing-scale"];

async function inWeighingScales(product: any): Promise<boolean> {
  const slugs: string[] = (product.categories ?? []).map((c: any) => c.slug);
  if (!slugs.length) return false;
  const categories = await getWooCommerceCategories();
  const weighing = new Set(WEIGHING_ROOTS.flatMap((root) => [root, ...getDescendantSlugs(categories, root)]));
  return slugs.some((s) => weighing.has(s));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // Same request as the page below, so it's only made once.
  const product = await getPublishedProduct(id).catch(() => null);
  if (!product?.name) return {};
  const name = decodeEntities(product.name);
  const category = decodeEntities(product.categories?.[0]?.name);
  return {
    title: `${name} | Accurate Trade Links`,
    description: `${name}${category ? ` (${category})` : ""}: price, specifications and enquiry. Supplied, installed and serviced by Accurate Trade Links, Kerala.`,
  };
}

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let product = null;
  try {
    product = await getPublishedProduct(id);
  } catch (err) {
    // A missing product is expected (old links); only log real failures.
    if (!String(err).includes("(404)")) console.error("Error fetching product:", err);
  }

  // A missing or unpublished product answers with a real 404 (see not-found.tsx beside this file).
  if (!product) notFound();

  // Each product has one address. Old number links, and names in capitals, forward to it.
  if (id !== productSegment(product)) permanentRedirect(productHref(product));

  const variationsPromise =
    product.type === "variable" || (product.variations && product.variations.length > 0)
      ? fetchWooCommerce(`products/${product.id}/variations?per_page=100`).catch((err: unknown) => {
          console.error("Error fetching variations:", err);
          return [];
        })
      : Promise.resolve([]);

  const [wcVariations, related, downloads, isWeighingScale] = await Promise.all([
    variationsPromise,
    getRelatedProducts(product),
    getProductDownloads(product),
    inWeighingScales(product),
  ]);

  const hidePrice = getPriceNote(product.short_description) === "request";
  const variations = (wcVariations as any[]).map((v: any) => ({
    ...forPage(v, hidePrice),
    attributes: (v.attributes ?? []).map((a: any) => ({ name: a.name, option: a.option })),
    image: v.image?.src ? { src: v.image.src } : null,
  }));

  return (
    <main className="min-h-screen bg-muted/30">
      <Navbar />
      {/* File links in the description are listed under "Brochures & downloads" instead. */}
      <ProductDetailClient
        product={{
          ...forPage(product, hidePrice),
          name: product.name,
          sku: product.sku,
          categories: (product.categories ?? []).map((c: any) => ({ name: c.name, slug: c.slug })),
          brands: (product.brands ?? []).map((b: any) => ({ name: b.name })),
          attributes: (product.attributes ?? []).map((a: any) => ({
            id: a.id,
            name: a.name,
            variation: a.variation,
            options: a.options,
          })),
          images: (product.images ?? []).map((img: any) => ({ src: img.src })),
          description: stripDescriptionFiles(product.description),
          short_description: stripDescriptionFiles(product.short_description),
        }}
        variations={variations}
        related={related}
        downloads={withCatalogueLinks(product, downloads)}
        isWeighingScale={isWeighingScale}
      />
      <Footer />
    </main>
  );
}
