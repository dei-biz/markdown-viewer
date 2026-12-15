// Genera test/harness.html: simula la página de texto plano que Chrome muestra
// para un .md y carga los scripts de la extensión, para probar sin instalarla.
// Uso: node test/build-harness.js  y servir la raíz del repo por HTTP.
const fs = require('fs');
const path = require('path');

const md = fs.readFileSync(path.join(__dirname, 'sample.md'), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const scripts = ['lib/marked.min.js', 'lib/purify.min.js', 'lib/highlight.min.js', 'lib/mermaid.min.js', 'content.js']
  .map((s) => `<script src="../extension/${s}"></script>`)
  .join('\n');

fs.writeFileSync(
  path.join(__dirname, 'harness.html'),
  `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="../extension/viewer.css">\n${scripts}\n</head>` +
    `<body><pre style="word-wrap: break-word; white-space: pre-wrap;">${esc(md)}</pre></body></html>`
);
console.log('test/harness.html generado');
