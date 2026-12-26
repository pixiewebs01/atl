import { wordpressUpload } from "@/lib/catalogue-links";
import { getProductDownloads } from "@/lib/product-downloads";
import { fetchWooCommerce } from "@/lib/woocommerce";

const message = (text: string, status: number) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/**
 * A product's catalogue or brochure: /catalogue/<product>, or /catalogue/<product>/2 for its second file.
 * Only files listed on the product's own page can be opened this way.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; number?: string[] }> }) {
  const { slug, number = [] } = await params;
  const missing = () => message("This catalogue isn't available. Please see the product page.", 404);
  if (!/^[a-z0-9_-]+$/i.test(slug) || number.length > 1 || !/^[1-9]\d?$/.test(number[0] ?? "1")) return missing();

  let file;
  try {
    const [product] = await fetchWooCommerce(
      `products?slug=${slug}&status=publish&_fields=id,sku,slug,description,short_description,downloads,meta_data`,
    );
    if (!product) return missing();
    const files = await getProductDownloads(product);
    file = wordpressUpload(files[Number(number[0] ?? 1) - 1]?.url ?? "");
    if (!file) return missing();

    // Not kept in Next's cache: files can be larger than it allows. Browsers keep them for an hour.
    const upload = await fetch(file.url, { cache: "no-store", redirect: "error" });
    if (upload.status === 404) return missing();
    if (!upload.ok || !upload.body) throw new Error(`Upload answered ${upload.status}`);

    const name = `${slug}${number[0] ? `-${number[0]}` : ""}.${file.ext}`;
    const size = upload.headers.get("content-encoding") ? null : upload.headers.get("content-length");
    return new Response(upload.body, {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "public, max-age=3600",
        ...(size && { "Content-Length": size }),
      },
    });
  } catch (err) {
    console.error("Catalogue could not be loaded:", slug, err);
    return message("The catalogue couldn't be loaded just now. Please try again in a minute.", 503);
  }
}
