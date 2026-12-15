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

  // ---------- Mermaid ----------

  // Sustituye los bloques ```mermaid por contenedores; se dibujan más tarde.
  function extractMermaidBlocks(article) {
    return Array.from(article.querySelectorAll('pre > code.language-mermaid')).map((code) => {
      const source = code.textContent;
      const fig = el('figure', { class: 'mdv-mermaid', 'data-state': 'loading', text: 'Cargando diagrama…' });
      code.parentElement.replaceWith(fig);
      return { fig, source };
    });
  }

  // No basta con `typeof mermaid`: un encabezado "# Mermaid" crea un elemento
  // con id="mermaid", que el navegador expone como window.mermaid.
  function getMermaid() {
    const m = globalThis.mermaid;
    return m && typeof m.render === 'function' ? m : null;
  }

  let mermaidReady = null;
  function loadMermaid() {
    if (!mermaidReady) {
      mermaidReady = (async () => {
        if (getMermaid()) return;
        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
          throw new Error('Mermaid no está disponible');
        }
        const res = await chrome.runtime.sendMessage({ type: 'mdv:load-mermaid' });
        if (!res || !res.ok) throw new Error((res && res.error) || 'No se pudo cargar Mermaid');
        if (!getMermaid()) throw new Error('Mermaid no se inicializó');
      })();
      mermaidReady.catch(() => { mermaidReady = null; });
    }
    return mermaidReady;
  }

  // --- Reintento para «;» en diagramas de secuencia ---
  // En Mermaid «;» separa instrucciones, así que `A->>B: x; y` falla porque
  // trata «y» como otra instrucción. Solo si el diagrama original falla, se
  // reintenta escapando como #59; los «;» del texto de mensajes y notas, salvo
  // cuando lo que sigue parece otra instrucción (`B->>A: …`, `end`, `Note`…).
  const SEQ_ARROW = String.raw`(?:<<)?-{1,2}(?:>>|>|x|\)|\|[\\/]|[\\/]{2})`;
  const SEQ_MESSAGE = new RegExp(String.raw`^(\s*[^:;\n%]*?${SEQ_ARROW}[+-]?[^:;\n]*?:)(.*)$`);
  const SEQ_NOTE = /^(\s*note\s+(?:left of|right of|over)\s+[^:;\n]+:)(.*)$/i;
  const SEQ_STATEMENT = new RegExp(
    String.raw`^\s*(?:(?:note|end|loop|alt|else|opt|par|and|rect|critical|option|break|activate|deactivate|participant|actor|autonumber|box|create|destroy|links?|properties|details)\b|[^:;\n]*?${SEQ_ARROW})`,
    'i'
  );

  function isSequenceDiagram(src) {
    const body = src.replace(/^\s*---\r?\n[\s\S]*?\r?\n---\s*\r?\n/, ''); // front matter de Mermaid
    const first = body.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith('%%'));
    return !!first && /^\s*sequenceDiagram\b/.test(first);
  }

  function escapeStatementSemicolons(stmt) {
    const m = SEQ_MESSAGE.exec(stmt) || SEQ_NOTE.exec(stmt);
    if (!m) return stmt;
    const parts = m[2].split(';');
    let text = parts[0];
    for (let i = 1; i < parts.length; i++) {
      const rest = parts.slice(i).join(';');
      if (!rest.trim() || SEQ_STATEMENT.test(rest)) {
        return m[1] + text + ';' + escapeStatementSemicolons(rest);
      }
      text += '#59;' + parts[i];
    }
    return m[1] + text;
  }

  function fixSequenceSemicolons(src) {
    if (!isSequenceDiagram(src) || !src.includes(';')) return src;
    return src
      .split('\n')
      .map((line) => (line.trim().startsWith('%%') ? line : escapeStatementSemicolons(line)))
      .join('\n');
  }

  function showMermaidError(block, err) {
    const msg = String((err && (err.message || err.str)) || err).trim();
    block.fig.dataset.state = 'error';
    block.fig.replaceChildren(
      el('div', { class: 'mdv-mermaid-error', text: `Error en el diagrama Mermaid: ${msg}` }),
      el('pre', {}, [el('code', { text: block.source })])
    );
  }

  let mermaidSeq = 0;
  let mermaidGen = 0;
  async function renderMermaid(blocks, dark) {
    const gen = ++mermaidGen;
    try {
      await loadMermaid();
    } catch (err) {
      if (gen === mermaidGen) blocks.forEach((b) => showMermaidError(b, err));
      return;
    }
    const m = getMermaid();
    m.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'default' });
    for (const b of blocks) {
      if (gen !== mermaidGen) return; // cambió el tema a mitad: hay otro render en curso
      let svg = null;
      let fixed = false;
      let error = null;
      try {
        svg = await tryRender(m, b.source);
      } catch (err) {
        error = err;
        const alt = fixSequenceSemicolons(b.source);
        if (alt !== b.source) {
          try {
            svg = await tryRender(m, alt);
            fixed = true;
          } catch (_) { /* se muestra el error original */ }
        }
      }
      if (gen !== mermaidGen) return;
      if (!svg) {
        showMermaidError(b, error);
        continue;
      }
      b.fig.innerHTML = svg;
      b.fig.dataset.state = 'done';
      if (fixed) {
        b.fig.append(
          el('figcaption', {
            class: 'mdv-mermaid-note',
            title: String((error && error.message) || error),
            text:
              '⚠ Corregido automáticamente: se escaparon los «;» del texto de los mensajes. ' +
              'Con Mermaid estándar (GitHub, VS Code…) este diagrama da error: escríbelos como #59; en el archivo.',
          })
        );
      }
    }
  }

  async function tryRender(m, source) {
    const id = `mdv-mermaid-${++mermaidSeq}`;
    try {
      return (await m.render(id, source)).svg;
    } catch (err) {
      document.getElementById(`d${id}`)?.remove(); // restos que deja Mermaid al fallar
      throw err;
    }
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
    const mermaidBlocks = extractMermaidBlocks(article);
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
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const isDark = () => state.theme === 'dark' || (state.theme === 'auto' && darkQuery.matches);
    let mermaidDark = null;

    function apply() {
      if (mermaidBlocks.length && isDark() !== mermaidDark) {
        mermaidDark = isDark();
        renderMermaid(mermaidBlocks, mermaidDark);
      }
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
    darkQuery.addEventListener('change', apply);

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
