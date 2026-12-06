// frontend/services/supplierAddress.ts
// identify CruzBuy suppliers by ZIP code

export const CRUZBUY_ORIGIN = 'https://solutions.sciquest.com';
export const SUPPLIER_LINK_SELECTOR = [
  'a.btn-link.list__cell__content__supplierandattributes__supplier',
  'a.btn-link.grid__cell__quickview__desc',
].join(', ');
const SUPPLIER_ADDRESS_SELECTOR = '#SupplierInfo_Address_Ctrls';
const LOCAL_SUPPLIER_BADGE_CLASS = 'agile-sourcing-local-supplier-badge';

const LOCAL_SUPPLIER_ZIP_CODES = new Set([
  '95001', '95003', '95005', '95060', '95006', '95007', '95010', '95076',
  '95017', '95018', '95019', '95033', '95041', '95061', '95062', '95063',
  '95064', '95065', '95066', '95067', '95073', '95077',
]);

const SUPPLIER_ID_PATTERN = /openSupplierInfo\((\d+)/i;

export function extractSupplierId(href: string | null): string | null {
  if (!href) return null;
  return href.match(SUPPLIER_ID_PATTERN)?.[1] ?? null;
}

export function buildSupplierDetailsUrl(supplierId: string): URL {
  if (!/^\d+$/.test(supplierId)) throw new Error('Supplier ID must contain digits only.');
  const url = new URL('/apps/Router/SupplierPopupSummary', CRUZBUY_ORIGIN);
  url.searchParams.set('SupNum', supplierId);
  url.searchParams.set('SelectedTab', '1');
  return url;
}

export function parseSupplierLocality(html: string): boolean | null {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const container = document.querySelector(SUPPLIER_ADDRESS_SELECTOR);
  if (!container) return null;
  const address = container.textContent?.replace(/\s+/g, ' ').trim();
  if (!address) return null;

  const zipMatches = Array.from(address.matchAll(/(?:^|[^\d])(\d{5})(?:-\d{4})?(?![\d-])/g));
  if (!zipMatches.length) return null;
  return zipMatches.some(match => LOCAL_SUPPLIER_ZIP_CODES.has(match[1]));
}

export async function fetchSupplierLocality(supplierId: string): Promise<boolean | null> {
  const url = buildSupplierDetailsUrl(supplierId);
  const response = await fetch(url.href, {
    credentials: 'same-origin',
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return null;

  const finalUrl = new URL(response.url);
  if (finalUrl.origin !== CRUZBUY_ORIGIN) return null;
  return parseSupplierLocality(await response.text());
}

export function renderLocalSupplierBadge(anchor: HTMLAnchorElement): void {
  let node = anchor.nextElementSibling as HTMLElement | null;
  if (!node?.classList.contains(LOCAL_SUPPLIER_BADGE_CLASS)) {
    node = anchor.ownerDocument.createElement('strong');
    node.className = LOCAL_SUPPLIER_BADGE_CLASS;
    anchor.parentNode?.insertBefore(node, anchor.nextSibling);
  }

  if (node.textContent !== '(Local Supplier)') node.textContent = '(Local Supplier)';
}

export function removeLocalSupplierBadge(anchor: HTMLAnchorElement): void {
  const node = anchor.nextElementSibling as HTMLElement | null;
  if (node?.classList.contains(LOCAL_SUPPLIER_BADGE_CLASS)) node.remove();
}
