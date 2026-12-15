---
title: Documento de prueba
tags: [markdown, prueba]
---

# Markdown Viewer — documento de prueba

Este archivo sirve para comprobar que **todo** se renderiza bien: *cursiva*, ~~tachado~~, `código en línea`, [enlace externo](https://commonmark.org) y [enlace interno](#tablas).

## Listas

- Elemento uno
- Elemento dos
  - Anidado con **negrita**
  - Otro anidado
- Elemento tres

1. Primero
2. Segundo
3. Tercero

### Lista de tareas

- [x] Renderizar Markdown
- [x] Resaltar código
- [ ] Conquistar el mundo

## Código

```javascript
// Saludo
function saludar(nombre) {
  const mensaje = `Hola, ${nombre}!`;
  console.log(mensaje);
  return mensaje.length;
}
```

```python
def fib(n: int) -> int:
    """Devuelve el n-ésimo número de Fibonacci."""
    return n if n < 2 else fib(n - 1) + fib(n - 2)
```

```diff
- línea eliminada
+ línea añadida
```

```
Bloque sin lenguaje
```

## Tablas

| Característica | Soportada | Notas |
| :------------- | :-------: | ----: |
| GFM            | ✅        | tablas, tareas |
| Modo oscuro    | ✅        | auto/claro/oscuro |
| Índice         | ✅        | con resaltado |

## Citas

> Una cita de ejemplo.
>
> > Y una cita anidada.

---

## HTML incrustado

<details>
<summary>Haz clic para expandir</summary>

Contenido oculto con <kbd>Ctrl</kbd> + <kbd>C</kbd>.

</details>

<img src="x" onerror="document.title='XSS'"> ← esta imagen no debe ejecutar JavaScript.

## Encabezado repetido

### Sección

### Sección

#### Nivel cuatro

Fin del documento.
