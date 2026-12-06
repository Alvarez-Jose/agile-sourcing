import '../assets/cruzbuy-search.css';
import {
  SUPPLIER_LINK_SELECTOR,
  extractSupplierId,
  fetchSupplierLocality,
  renderLocalSupplierBadge,
  removeLocalSupplierBadge,
} from '../services/supplierAddress';

const MAX_CONCURRENT_REQUESTS = 3;
const SCAN_DEBOUNCE_MS = 150;
const RETRY_DELAY_MS = 60_000;

export default defineContentScript({
  matches: ['https://solutions.sciquest.com/apps/Router/*'],
  main() {
    const localityCache = new Map<string, boolean>();
    const retryAfter = new Map<string, number>();
    const queuedOrActive = new Set<string>();
    const requestQueue: string[] = [];
    let activeRequests = 0;
    let scanTimer: number | undefined;

    const drainQueue = () => {
      while (activeRequests < MAX_CONCURRENT_REQUESTS && requestQueue.length) {
        const supplierId = requestQueue.shift()!;
        activeRequests += 1;
        void fetchSupplierLocality(supplierId).then(isLocal => {
          if (isLocal === null) {
            retryAfter.set(supplierId, Date.now() + RETRY_DELAY_MS);
          } else {
            localityCache.set(supplierId, isLocal);
            retryAfter.delete(supplierId);
          }
        }).catch(() => {
          retryAfter.set(supplierId, Date.now() + RETRY_DELAY_MS);
        }).finally(() => {
          activeRequests -= 1;
          queuedOrActive.delete(supplierId);
          scan();
        });
      }
    };

    const scan = () => {
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>(SUPPLIER_LINK_SELECTOR)) {
        const supplierId = extractSupplierId(anchor.getAttribute('href'));
        if (!supplierId) {
          removeLocalSupplierBadge(anchor);
          continue;
        }

        if (localityCache.has(supplierId)) {
          if (localityCache.get(supplierId)) renderLocalSupplierBadge(anchor);
          else removeLocalSupplierBadge(anchor);
          continue;
        }

        if (queuedOrActive.has(supplierId)) {
          removeLocalSupplierBadge(anchor);
          continue;
        }

        if ((retryAfter.get(supplierId) ?? 0) > Date.now()) {
          removeLocalSupplierBadge(anchor);
          continue;
        }

        queuedOrActive.add(supplierId);
        requestQueue.push(supplierId);
        removeLocalSupplierBadge(anchor);
      }
      drainQueue();
    };

    const scheduleScan = () => {
      if (scanTimer !== undefined) window.clearTimeout(scanTimer);
      scanTimer = window.setTimeout(() => {
        scanTimer = undefined;
        scan();
      }, SCAN_DEBOUNCE_MS);
    };

    // Remove details injected by the earlier address display and keep the marker inline.
    document.querySelectorAll('.agile-sourcing-supplier-address').forEach(node => node.remove());

    // The result list wrapper changes across CruzBuy search views, so observe the page
    // and limit work to the supplier anchors used by the product results.
    const observer = new MutationObserver(scheduleScan);
    observer.observe(document.body ?? document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href'],
    });
    scan();
  },
});
