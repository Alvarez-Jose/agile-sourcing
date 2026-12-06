const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const {parseHTML} = require('linkedom');

const source = readFileSync(join(__dirname, '../services/supplierAddress.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText;
const contentSource = readFileSync(join(__dirname, '../entrypoints/cruzbuy-search.content.ts'), 'utf8');
const contentCode = ts.transpileModule(contentSource, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText;
const popup = readFileSync(join(__dirname, 'fixtures/cruzbuy-supplier-popup.html'), 'utf8');
const nonlocalPopup = popup.replace('95060-1234', '60133-5491');

function helpers(fetchImpl = async () => { throw new Error('Unexpected fetch'); }) {
  const module = {exports: {}};
  class FixtureDOMParser {
    parseFromString(markup) {
      return parseHTML(markup).document;
    }
  }
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    URL,
    DOMParser: FixtureDOMParser,
    fetch: fetchImpl,
    AbortSignal,
  });
  return module.exports;
}

function contentHarness(markup, fetchImpl) {
  const api = helpers(fetchImpl);
  const {document} = parseHTML(markup);
  const timers = new Map();
  let timerId = 0;
  let observe;
  class FixtureMutationObserver {
    constructor(callback) { observe = callback; }
    observe() {}
  }
  const module = {exports: {}};
  vm.runInNewContext(contentCode, {
    module,
    exports: module.exports,
    require: name => {
      if (name === '../services/supplierAddress') return api;
      if (name === '../assets/cruzbuy-search.css') return {};
      throw new Error(`Unexpected import: ${name}`);
    },
    defineContentScript: definition => definition,
    document,
    MutationObserver: FixtureMutationObserver,
    window: {
      setTimeout: callback => { const id = ++timerId; timers.set(id, callback); return id; },
      clearTimeout: id => timers.delete(id),
    },
  });
  return {
    document,
    main: module.exports.default.main,
    notifyMutation: () => observe?.(),
    flushTimers: () => {
      const callbacks = [...timers.values()];
      timers.clear();
      callbacks.forEach(callback => callback());
    },
  };
}

function supplierLink(id, name = `Vendor ${id}`) {
  return `<a class="btn-link list__cell__content__supplierandattributes__supplier" href="javascript:openSupplierInfo(${id}, 1)">${name}</a>`;
}

function supplierCardLink(id, name = `Supplier ${id}`) {
  return `<strong><a class="btn-link grid__cell__quickview__desc" href="javascript:openSupplierInfo(${id},'','','1','SearchResults');">${name}</a></strong>`;
}

async function flushPromises() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
}

test('supplier IDs are extracted only from the supplier info call', () => {
  const api = helpers();
  assert.equal(api.extractSupplierId('javascript:openSupplierInfo(3901, 1)'), '3901');
  assert.equal(api.extractSupplierId("javascript:openSupplierInfo(4074746,'','','1','SearchResults');"), '4074746');
  assert.equal(api.extractSupplierId('/supplier/3901'), null);
  assert.equal(api.extractSupplierId(null), null);
});

test('supplier detail URL uses the verified route and encoded query parameters', () => {
  const api = helpers();
  const url = api.buildSupplierDetailsUrl('3901');
  assert.equal(url.origin, 'https://solutions.sciquest.com');
  assert.equal(url.pathname, '/apps/Router/SupplierPopupSummary');
  assert.equal(url.searchParams.get('SupNum'), '3901');
  assert.equal(url.searchParams.get('SelectedTab'), '1');
  assert.throws(() => api.buildSupplierDetailsUrl('3901&other=value'), /digits only/);
});

test('popup locality parser recognizes local ZIP+4 codes and leaves nonlocal or missing ZIPs unmarked', () => {
  const api = helpers();
  assert.equal(api.parseSupplierLocality(popup), true);
  assert.equal(api.parseSupplierLocality(nonlocalPopup), false);
  assert.equal(api.parseSupplierLocality('<html><body>Sign in</body></html>'), null);
});

test('fetch uses the signed-in same-origin session and rejects a cross-origin redirect', async () => {
  const calls = [];
  const api = helpers(async (url, options) => {
    calls.push({url, options});
    return {ok: true, url, text: async () => popup};
  });
  assert.equal(await api.fetchSupplierLocality('3901'), true);
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.match(calls[0].url, /SupplierPopupSummary\?SupNum=3901&SelectedTab=1/);

  const redirected = helpers(async () => ({
    ok: true,
    url: 'https://login.ucsc.edu/sso',
    text: async () => popup,
  }));
  assert.equal(await redirected.fetchSupplierLocality('3901'), null);
});

test('local supplier badge renders inline and is idempotent across rescans', () => {
  const api = helpers();
  const {document} = parseHTML('<a class="supplier">Supplier</a>');
  const anchor = document.querySelector('a');
  api.renderLocalSupplierBadge(anchor);
  api.renderLocalSupplierBadge(anchor);
  const badge = document.querySelector('.agile-sourcing-local-supplier-badge');
  assert.equal(document.querySelectorAll('.agile-sourcing-local-supplier-badge').length, 1);
  assert.equal(badge.tagName, 'STRONG');
  assert.equal(badge.textContent, '(Local Supplier)');
  api.removeLocalSupplierBadge(anchor);
  assert.equal(document.querySelector('.agile-sourcing-local-supplier-badge'), null);
});

test('search page scan deduplicates suppliers and enriches rows added by AJAX', async () => {
  const calls = [];
  const response = url => ({ok: true, url, text: async () => popup});
  const page = contentHarness(`<html><body><div class="agile-sourcing-supplier-address">Old address text</div>${supplierLink('3901', 'Product result')}${supplierCardLink('3901', 'Supplier result')}</body></html>`, async url => {
    calls.push(url);
    return response(url);
  });

  page.main();
  await flushPromises();
  assert.equal(calls.length, 1);
  assert.equal(page.document.querySelectorAll('.agile-sourcing-local-supplier-badge').length, 2);
  assert.equal(page.document.querySelector('.agile-sourcing-local-supplier-badge').textContent, '(Local Supplier)');
  assert.equal(page.document.querySelector('.agile-sourcing-supplier-address'), null);
  assert.equal(page.document.querySelector('a.grid__cell__quickview__desc').nextElementSibling.textContent, '(Local Supplier)');

  const newResult = page.document.createElement('div');
  newResult.innerHTML = supplierCardLink('3902');
  page.document.body.append(newResult);
  page.notifyMutation();
  page.flushTimers();
  await flushPromises();
  assert.equal(calls.length, 2);
  assert.equal(page.document.querySelectorAll('.agile-sourcing-local-supplier-badge').length, 3);
});

test('nonlocal supplier results keep the supplier name without a locality badge', async () => {
  const page = contentHarness(`<html><body>${supplierLink('3901')}</body></html>`, async url => ({
    ok: true,
    url,
    text: async () => nonlocalPopup,
  }));
  page.main();
  await flushPromises();
  assert.equal(page.document.querySelectorAll('.agile-sourcing-local-supplier-badge').length, 0);
});

test('search page request queue caps concurrent supplier lookups at three', async () => {
  const requests = [];
  const page = contentHarness(`<html><body>${[3901, 3902, 3903, 3904, 3905].map(id => supplierLink(String(id))).join('')}</body></html>`, url => new Promise(resolve => {
    requests.push({url, resolve});
  }));

  page.main();
  assert.equal(requests.length, 3);
  requests[0].resolve({ok: true, url: requests[0].url, text: async () => popup});
  await flushPromises();
  assert.equal(requests.length, 4);
});
