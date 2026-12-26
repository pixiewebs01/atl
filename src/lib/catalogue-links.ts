import type { ProductDownload } from "./product-downloads";

// Catalogues and brochures open at /catalogue/<product> (then /catalogue/<product>/2, ...) instead of
// the WordPress address, which shows the uploaded file's name ("WhatsApp-Image-2026-...jpeg").
// The page at that address (app/catalogue) fetches the file from WordPress.

// Only these types are passed through, always labelled as what they are.
const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  // Office files download instead of opening in the browser.
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Where an upload really is, or null if it isn't a catalogue file in the WordPress uploads folder. */
export function wordpressUpload(url: string): { url: string; ext: string; contentType: string } | null {
  const base = process.env.NEXT_PUBLIC_WOOCOMMERCE_URL;
  if (!base || !URL.canParse(url, base)) return null;
  const site = new URL(base);
  const file = new URL(url, base);
  if (file.host !== site.host || !file.pathname.startsWith("/wp-content/uploads/")) return null;
  const ext = file.pathname.split(".").pop()?.toLowerCase() ?? "";
  const contentType = CONTENT_TYPES[ext];
  return contentType ? { url: `${site.origin}${file.pathname}`, ext, contentType } : null;
}

/** The same files with their addresses on this site. Files kept elsewhere keep their own address. */
export function withCatalogueLinks(product: { slug?: string; status?: string }, files: ProductDownload[]): ProductDownload[] {
  if (!product.slug || product.status !== "publish") return files;
  return files.map((file, i) =>
    wordpressUpload(file.url) ? { ...file, url: `/catalogue/${product.slug}${i > 0 ? `/${i + 1}` : ""}` } : file,
  );
}
