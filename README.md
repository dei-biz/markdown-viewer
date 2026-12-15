# Markdown Viewer para Chrome

Extensión de Chrome que renderiza archivos Markdown (`.md`, `.markdown`…) directamente en el navegador, tanto locales (`file:///…`) como remotos servidos como texto plano (por ejemplo `raw.githubusercontent.com`).

![Captura](docs/screenshot.jpg)

## Características

- Markdown estilo GitHub (GFM): tablas, listas de tareas, tachado, autolinks, HTML incrustado.
- Resaltado de sintaxis para más de 30 lenguajes, con botón **Copiar** en cada bloque.
- Diagramas **Mermaid** (bloques ```` ```mermaid ````): diagramas de flujo, secuencia, clases, Gantt, etc. Siguen el tema claro/oscuro y Mermaid solo se carga en los documentos que tienen diagramas.
  - Si un diagrama de secuencia falla por un `;` en el texto de un mensaje o nota (Mermaid lo interpreta como separador), el visor reintenta escapándolo como `#59;` y lo muestra con un aviso, porque en GitHub o VS Code ese diagrama seguiría fallando. Los diagramas que ya funcionan no se tocan.
- **Índice** lateral con la sección actual resaltada.
- Tema **automático / claro / oscuro**.
- Vista de **código fuente** con un clic.
- Front matter YAML plegable.
- Enlaces y anclas a encabezados; los enlaces relativos a otros `.md` e imágenes funcionan.
- El HTML se sanea con DOMPurify: un `.md` no puede ejecutar JavaScript.
- Sin conexiones externas: todas las librerías van dentro de la extensión.

### Atajos de teclado

| Tecla | Acción |
| ----- | ------ |
| `t`   | Mostrar/ocultar índice |
| `w`   | Ancho completo |
| `d`   | Cambiar tema |
| `r`   | Alternar fuente / renderizado |

## Instalación

Chrome solo permite instalar con un clic las extensiones de la Chrome Web Store, así que la instalación desde GitHub tiene un paso manual (una sola vez).

### Opción A: instalador para Windows

En PowerShell:

```powershell
irm https://raw.githubusercontent.com/dei-biz/markdown-viewer/main/install.ps1 | iex
```

Descarga la última versión en `%LOCALAPPDATA%\MarkdownViewer`, copia esa ruta al portapapeles y abre `chrome://extensions`. Después:

1. Activa **Modo de desarrollador** (arriba a la derecha).
2. Pulsa **Cargar extensión sin empaquetar** y pega la ruta.
3. En **Detalles** de la extensión, activa **Permitir el acceso a URLs de archivo** (necesario para abrir `.md` locales).

Para actualizar, vuelve a ejecutar el comando y pulsa recargar en la tarjeta de la extensión.

### Opción B: manual (cualquier sistema)

1. Descarga `markdown-viewer.zip` de la [última release](https://github.com/dei-biz/markdown-viewer/releases/latest) y descomprímelo en una carpeta que no vayas a borrar.
2. Abre `chrome://extensions`, activa **Modo de desarrollador** y pulsa **Cargar extensión sin empaquetar**.
3. Selecciona la carpeta descomprimida.
4. En **Detalles**, activa **Permitir el acceso a URLs de archivo**.

También sirve clonar el repo y cargar la carpeta `extension/`.

Funciona igual en Edge, Brave y otros navegadores basados en Chromium.

## Uso

Arrastra un `.md` a Chrome o abre su ruta (`file:///C:/ruta/al/archivo.md`). Para recargar tras editar el archivo, pulsa `F5`.

> Si Chrome descarga el `.md` en lugar de mostrarlo, es porque Windows tiene asociado `.md` a un tipo MIME que no es texto. Ábrelo arrastrándolo a una pestaña o comprueba en el registro que `HKEY_CLASSES_ROOT\.md` tenga `Content Type` = `text/plain`.

## Desarrollo

```
extension/
  manifest.json   Manifest V3
  content.js      Detección y render
  background.js   Carga Mermaid bajo demanda
  viewer.css      Estilos (todo bajo html.mdv)
  lib/            marked, DOMPurify, highlight.js, Mermaid (con sus licencias)
test/sample.md          Documento de prueba con todos los elementos
test/build-harness.js   Genera test/harness.html para probar sin instalar la extensión
```

Tras cambiar algo, pulsa recargar en `chrome://extensions` y refresca la pestaña del `.md`.

### Publicar una versión

1. Sube `version` en `extension/manifest.json`.
2. Crea y empuja el tag: `git tag v1.0.1 && git push origin v1.0.1`.
3. GitHub Actions genera `markdown-viewer.zip` y crea la release.

## Licencia

MIT. Incluye [marked](https://github.com/markedjs/marked) (MIT), [DOMPurify](https://github.com/cure53/DOMPurify) (Apache-2.0 / MPL-2.0), [highlight.js](https://github.com/highlightjs/highlight.js) (BSD-3-Clause) y [Mermaid](https://github.com/mermaid-js/mermaid) (MIT).
