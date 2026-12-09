(function () {
  'use strict';

  let root = null;
  let navigationSequence = 0;
  let renderSequence = 0;
  let supabaseRuntimePromise = null;

  function loadScript(source) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = source;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load ' + source));
      document.head.appendChild(script);
    });
  }

  async function ensureSupabaseRuntime(url) {
    if (!/\/(student|teacher|admin)-/i.test(url.pathname) || window.PortalSync) return;
    if (!supabaseRuntimePromise) {
      supabaseRuntimePromise = (async () => {
        await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
        await loadScript(new URL('supabase-config.js', url.href).href);
        await loadScript(new URL('supabase-sync.js', url.href).href);
      })();
    }
    await supabaseRuntimePromise;
  }

  function serializeNode(node) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.tagName === 'SCRIPT') return '';
      return node.outerHTML;
    }
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    return '';
  }

  function bodyMarkup(body) {
    return [...body.childNodes].map(serializeNode).join('');
  }

  function renderMarkup(markup) {
    ReactDOM.flushSync(() => {
      root.render(React.createElement('div', {
        key: ++renderSequence,
        className: 'portal-react-page',
        style: { display: 'contents' },
        dangerouslySetInnerHTML: { __html: markup }
      }));
    });
  }

  function renderDocument(documentToRender) {
    document.title = documentToRender.title;
    document.body.className = documentToRender.body.className;
    document.body.dataset.page = documentToRender.body.dataset.page || 'landing';
    renderMarkup(bodyMarkup(documentToRender.body));
  }

  async function renderLocation(url, sequence) {
    const response = await fetch(url.href, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Could not load ${url.pathname}: HTTP ${response.status}`);
    const html = await response.text();
    const pageDocument = new DOMParser().parseFromString(html, 'text/html');
    await ensureSupabaseRuntime(url);
    if (sequence !== navigationSequence) return;

    renderDocument(pageDocument);
    await window.startPortalApp({ isNavigation: true });
    if (sequence !== navigationSequence) return;
    if (url.hash) {
      document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }

  async function navigate(destination, options) {
    const settings = options || {};
    const url = new URL(destination, window.location.href);
    if (url.origin !== window.location.origin) {
      window.location.assign(url.href);
      return;
    }
    if (!/\.html$/i.test(url.pathname)) {
      window.location.assign(url.href);
      return;
    }
    if (!settings.force && url.pathname === window.location.pathname
      && url.search === window.location.search && url.hash === window.location.hash) return;

    const sequence = ++navigationSequence;
    if (!settings.fromHistory) {
      const method = settings.replace ? 'replaceState' : 'pushState';
      window.history[method]({}, '', url.pathname + url.search + url.hash);
    }
    try {
      await renderLocation(url, sequence);
    } catch (error) {
      console.error('React navigation failed; loading the requested page normally:', error);
      window.location.assign(url.href);
    }
  }

  function handleLinkClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin || !/\.html$/i.test(url.pathname)) return;
    if (url.pathname === window.location.pathname && url.search === window.location.search) return;
    event.preventDefault();
    if (/logout/i.test(link.getAttribute('onclick') || '')) return;
    navigate(url.href);
  }

  function mount() {
    if (!window.React || !window.ReactDOM || !window.ReactDOM.createRoot) {
      throw new Error('React 18 could not be initialized.');
    }

    const container = document.createElement('div');
    container.id = 'react-portal-root';
    container.style.display = 'contents';
    const markup = bodyMarkup(document.body);
    const scriptNodes = [...document.body.children].filter((element) => element.tagName === 'SCRIPT');
    const firstScript = scriptNodes[0] || null;
    [...document.body.childNodes].forEach((node) => {
      if (node !== firstScript && !(node.nodeType === Node.ELEMENT_NODE && node.tagName === 'SCRIPT')) {
        node.remove();
      }
    });
    document.body.insertBefore(container, firstScript);
    root = ReactDOM.createRoot(container);
    renderMarkup(markup);

    window.PortalRouter = { navigate };
    document.addEventListener('click', handleLinkClick, true);
    window.addEventListener('popstate', () => {
      navigate(window.location.href, { fromHistory: true, force: true });
    });
  }

  window.PortalRouter = { mount, navigate };
})();
