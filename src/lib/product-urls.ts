// Product page addresses: /products/chottu-price-computing, from the product's slug in WordPress.
// The old /products/4214 addresses still open, and forward to the name (see app/products/[id]/page.tsx).

/** Letters, digits, - and _ only, and not just digits: those are read as a product number. */
const NAME = /^(?!\d+$)[a-z0-9_-]+$/i;

export const isProductName = (value: string) => NAME.test(value);

/** What comes after /products/. The number when the slug can't be used in a plain address. */
export const productSegment = (p: { id: number; slug?: string }) => (p.slug && isProductName(p.slug) ? p.slug : String(p.id));

export const productHref = (p: { id: number; slug?: string }) => `/products/${productSegment(p)}`;
