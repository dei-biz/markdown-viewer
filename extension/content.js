/* Markdown Viewer — content script
 * Detecta páginas que Chrome muestra como texto plano (<body><pre>…</pre></body>)
 * con extensión Markdown y las sustituye por una vista renderizada.
 */
(() => {
  'use strict';

  if (window.__mdvLoaded) return;
  window.__mdvLoaded = true;

  const STORAGE_DEFAULTS = { theme: 'auto', toc: true, wide: false };

  // ---------- Detección ----------

  function findSourcePre() {
    const body = document.body;
    if (!body) return null;
    const pres = Array.from(body.children).filter((el) => el.tagName === 'PRE');
    if (pres.length !== 1) return null;
    // Cualquier otro hijo con contenido significa que es una página HTML real.
    const others = Array.from(body.children).filter((el) => el !== pres[0]);
    if (others.some((el) => (el.textContent || '').trim() !== '' || el.tagName === 'DIV' && el.children.length > 0)) {
      return null;
    }
    return pres[0];
  }

  // ---------- Ajustes persistentes ----------

  const settings = {
    async load() {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          return await chrome.storage.local.get(STORAGE_DEFAULTS);
        }
      } catch (_) { /* contexto sin chrome.storage (p. ej. pruebas) */ }
      try {
        return { ...STORAGE_DEFAULTS, ...JSON.parse(localStorage.getItem('mdv-settings') || '{}') };
      } catch (_) {
        return { ...STORAGE_DEFAULTS };
      }
    },
    async save(values) {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          await chrome.storage.local.set(values);
          return;
        }
      } catch (_) { /* ignorar */ }
      try {
        const cur = JSON.parse(localStorage.getItem('mdv-settings') || '{}');
        localStorage.setItem('mdv-settings', JSON.stringify({ ...cur, ...values }));
      } catch (_) { /* ignorar */ }
    },
  };

  // ---------- Utilidades ----------

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (const c of children) node.append(c);
    return node;
  }

  function slugify(text) {
    return text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'seccion';
  }

  function fileNameFromUrl() {
    try {
      const parts = decodeURIComponent(location.pathname).split('/');
      return parts[parts.length - 1] || 'Markdown';
    } catch (_) {
      return 'Markdown';
    }
  }

  function splitFrontMatter(src) {
    const m = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)\r?\n?/.exec(src);
    if (!m) return { frontMatter: null, body: src };
    return { frontMatter: m[1], body: src.slice(m[0].length) };
  }

  // ---------- Render ----------

  function renderMarkdown(src) {
    marked.use({ gfm: true, breaks: false });
    const raw = marked.parse(src);
    return DOMPurify.sanitize(raw, {
      ADD_ATTR: ['target'],
      // Las imágenes y enlaces relativos se resuelven contra la URL del archivo.
    });
  }

  function addHeadingIds(article) {
    const used = new Map();
    article.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
      const base = h.id || slugify(h.textContent);
      const n = used.get(base) || 0;
      used.set(base, n + 1);
      h.id = n ? `${base}-${n}` : base;
      const anchor = el('a', { class: 'mdv-anchor', href: `#${h.id}`, 'aria-label': 'Enlace a esta sección', text: '#' });
      h.prepend(anchor);
    });
  }

  function highlightCode(article) {
    if (typeof hljs === 'undefined') return;
    hljs.configure({ ignoreUnescapedHTML: true });
    article.querySelectorAll('pre > code').forEach((code) => {
      const lang = (code.className.match(/language-([\w+#-]+)/) || [])[1];
      if (lang && hljs.getLanguage(lang)) hljs.highlightElement(code);
      else code.classList.add('hljs');
      const pre = code.parentElement;
      const btn = el('button', {
        class: 'mdv-copy',
        type: 'button',
        title: 'Copiar',
        text: 'Copiar',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(code.textContent);
            btn.textContent = '¡Copiado!';
          } catch (_) {
            btn.textContent = 'Error';
          }
          setTimeout(() => (btn.textContent = 'Copiar'), 1500);
        },
      });
      if (lang) pre.dataset.lang = lang;
      pre.classList.add('mdv-code');
      pre.append(btn);
    });
  }

  function fixLinks(article) {
    article.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href');
      if (/^https?:/i.test(href)) {
        try {
          if (new URL(href).origin !== location.origin) {
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
          }
        } catch (_) { /* URL inválida */ }
      }
    });
  }

  function buildToc(article) {
    const headings = Array.from(article.querySelectorAll('h1, h2, h3, h4'));
    if (headings.length < 2) return null;
    const minLevel = Math.min(...headings.map((h) => +h.tagName[1]));
    const list = el('ul', { class: 'mdv-toc-list' });
    const links = new Map();
    for (const h of headings) {
      const level = +h.tagName[1] - minLevel;
      const text = Array.from(h.childNodes)
        .filter((n) => !(n.nodeType === 1 && n.classList.contains('mdv-anchor')))
        .map((n) => n.textContent)
        .join('')
        .trim();
      const a = el('a', { href: `#${h.id}`, text });
      const li = el('li', { class: `mdv-toc-l${level}` }, [a]);
      list.append(li);
      links.set(h, a);
    }

    // Resalta la sección visible.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).map((e) => e.target);
        if (!visible.length) return;
        links.forEach((a) => a.classList.remove('mdv-active'));
        const a = links.get(visible[0]);
        if (a) {
          a.classList.add('mdv-active');
          a.scrollIntoView({ block: 'nearest' });
        }
      },
      { rootMargin: '0px 0px -70% 0px' }
    );
    headings.forEach((h) => observer.observe(h));

    return el('nav', { class: 'mdv-toc', 'aria-label': 'Tabla de contenidos' }, [
      el('div', { class: 'mdv-toc-title', text: 'Contenido' }),
      list,
    ]);
  }

  // ---------- Página ----------

  async function main() {
    const pre = findSourcePre();
    if (!pre) return;

    const source = pre.textContent;
    const prefs = await settings.load();
    const { frontMatter, body } = splitFrontMatter(source);

    const article = el('article', { class: 'mdv-content' });
    article.innerHTML = renderMarkdown(body);

    if (frontMatter) {
      const fm = el('details', { class: 'mdv-frontmatter' }, [
        el('summary', { text: 'Front matter' }),
        el('pre', {}, [el('code', { class: 'language-yaml', text: frontMatter })]),
      ]);
      article.prepend(fm);
    }

    addHeadingIds(article);
    highlightCode(article);
    fixLinks(article);

    const firstH1 = article.querySelector('h1');
    const fileName = fileNameFromUrl();
    document.title = firstH1
      ? `${Array.from(firstH1.childNodes).filter((n) => !(n.nodeType === 1 && n.classList.contains('mdv-anchor'))).map((n) => n.textContent).join('').trim()} — ${fileName}`
      : fileName;

    const toc = buildToc(article);

    // Vista de código fuente
    const rawView = el('pre', { class: 'mdv-raw', hidden: '' });
    rawView.textContent = source;

    // Barra de herramientas
    const themeLabels = { auto: 'Auto', light: 'Claro', dark: 'Oscuro' };
    const themeOrder = ['auto', 'light', 'dark'];

    const btnToc = el('button', { type: 'button', class: 'mdv-btn', title: 'Mostrar/ocultar índice (t)', text: '☰ Índice' });
    const btnRaw = el('button', { type: 'button', class: 'mdv-btn', title: 'Ver código fuente (r)', text: 'Fuente' });
    const btnWide = el('button', { type: 'button', class: 'mdv-btn', title: 'Ancho completo (w)', text: '↔ Ancho' });
    const btnTheme = el('button', { type: 'button', class: 'mdv-btn', title: 'Cambiar tema (d)' });

    const toolbar = el('header', { class: 'mdv-toolbar' }, [
      el('span', { class: 'mdv-filename', title: decodeURIComponent(location.href), text: fileName }),
      el('span', { class: 'mdv-spacer' }),
      ...(toc ? [btnToc] : []),
      btnWide,
      btnTheme,
      btnRaw,
    ]);

    const main = el('main', { class: 'mdv-main' }, [article, rawView]);
    const layout = el('div', { class: 'mdv-layout' }, [...(toc ? [toc] : []), main]);

    // Sustituye la página de texto plano.
    document.body.replaceChildren(toolbar, layout);
    document.body.classList.add('mdv-body');
    document.documentElement.classList.add('mdv');
    if (!document.querySelector('meta[name="viewport"]')) {
      document.head.append(el('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }));
    }

    // Estado
    let state = { ...prefs, raw: false };

    function apply() {
      document.documentElement.dataset.mdvTheme = state.theme;
      btnTheme.textContent = `◐ ${themeLabels[state.theme]}`;
      document.body.classList.toggle('mdv-toc-hidden', !state.toc || !toc);
      document.body.classList.toggle('mdv-wide', !!state.wide);
      btnToc.setAttribute('aria-pressed', String(!!state.toc));
      btnWide.setAttribute('aria-pressed', String(!!state.wide));
      btnRaw.setAttribute('aria-pressed', String(state.raw));
      btnRaw.textContent = state.raw ? 'Renderizado' : 'Fuente';
      article.hidden = state.raw;
      rawView.hidden = !state.raw;
    }

    const actions = {
      toc: () => { state.toc = !state.toc; settings.save({ toc: state.toc }); apply(); },
      wide: () => { state.wide = !state.wide; settings.save({ wide: state.wide }); apply(); },
      theme: () => {
        state.theme = themeOrder[(themeOrder.indexOf(state.theme) + 1) % themeOrder.length];
        settings.save({ theme: state.theme });
        apply();
      },
      raw: () => { state.raw = !state.raw; apply(); },
    };

    btnToc.addEventListener('click', actions.toc);
    btnWide.addEventListener('click', actions.wide);
    btnTheme.addEventListener('click', actions.theme);
    btnRaw.addEventListener('click', actions.raw);

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const map = { t: actions.toc, w: actions.wide, d: actions.theme, r: actions.raw };
      const fn = map[e.key.toLowerCase()];
      if (fn) { e.preventDefault(); fn(); }
    });

    apply();

    // Salta al ancla de la URL ahora que los encabezados tienen id.
    if (location.hash) {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', main, { once: true });
  } else {
    main();
  }
})();
