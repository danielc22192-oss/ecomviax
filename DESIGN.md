# DESIGN.md — ECOMVIAX

Guía visual del producto. Solo describe estilos: no cambia textos, estructura, rutas ni lógica.

## Dirección
Minimalista y profesional. Obsidiana casi negra, un solo acento azul zafiro, vidrio oscuro con borde de luz y movimiento suave.
Se mantiene la marca actual (azul zafiro + fondo obsidiana + globo orbital).

## Colores (variables en `apps/web/app/globals.css`)
| Uso | Variable | Valor |
|---|---|---|
| Fondo | `--fondo` | `#050607` |
| Vidrio de tarjetas | `--vidrio` | `rgba(11,12,15,.6)` |
| Texto | `--texto` | `#f5f5fa` |
| Texto suave / tenue | `--suave` / `--tenue` | `#a7aab2` / `#8a8d96` |
| Acento (texto, enlaces) | `--acento` | `#9dbaff` |
| Botón | `--boton` / `--boton-hover` | `#2f55c8` / `#3a64e0` |
| Éxito / Ámbar / Error | `--ok` / `--ambar` / `--error` | `#5fd3a0` / `#f2b45a` / `#ff8a95` |
| Borde | `--borde` / `--borde-fuerte` | `rgba(255,255,255,.07)` / `.18` |

## Tipografía
Geist Variable (sistema como respaldo). Antialiasing activado, `text-wrap: balance` en títulos y `pretty` en párrafos, cifras con `tabular-nums`.
- h1 2.25rem / 600 / -0.032em (1.8rem en celular)
- h2 1.2rem / 700 · panel h2 .95rem / 600
- Cuerpo 1rem / 1.5 · apoyo .78–.9rem

## Espaciado y forma
- Rejilla de 4 px; huecos habituales 8, 12, 14, 16, 24.
- Radio de tarjetas 20 px · campos 14 px · botones 11 px · píldoras 99 px.
- Contenido máximo 1060 px (1440 px en el panel).

## Movimiento
- Curvas: `--suave-curva` (.22,.8,.24,1) para entradas; `--ease-sale` (.23,1,.32,1) para respuesta al toque.
- Duraciones: hover/color 150–200 ms · botón al presionar 160 ms (escala .97) · entradas 600–900 ms.
- Solo `transform`/`opacity`/color; nada de `transition: all`.
- Hover solo en dispositivos con puntero (`@media (hover: hover)`).
- `prefers-reduced-motion` y el interruptor "menos movimiento" lo apagan todo.

## Accesibilidad
Áreas táctiles ≥ 44 px, campos de 16 px en celular (sin zoom en iOS), foco visible con anillo azul.

## Estado del refinamiento
1. Base: tipografía, botones, campos, login/registro ✅ (en revisión)
2. Menú y navegación ✅ (en revisión) · 3. Dashboard ✅ (en revisión) · 4. Pedidos y tablas ✅ (en revisión) · 5. Resto de páginas
