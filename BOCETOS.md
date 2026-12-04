# Bocetos de adaptación visual · Notas Utalca

Documento de diseño. No modifica código. El objetivo es llevar Inicio, listas, Agregar Ramo, detalle de asistencia, Mi Cuenta y la vista completa de ramo al mismo lenguaje visual que ya usa `renderCourseGradesDetail`: tarjetas, KPIs, badges píldora, menús 2×2, inputs sin caja y botón flotante.

## 0. Reglas transversales

- **Tipografía:** se mantiene el stack actual (`-apple-system`, `BlinkMacSystemFont`, `Inter`, `SF Pro Text`, `Segoe UI`, etc.). No se proponen fuentes nuevas.
- **Color:** solo tokens de `:root`. El rojo Utalca se usa como acento, no como fondo de bloques grandes salvo en el avatar de cuenta y el FAB. En oscuro, para rellenos y barras usar `--red-fill` (rojo intenso) y reservar `--red` para texto/iconos pequeños. Si el `--red` oscuro actual (`#ff4d5e`) se percibe salmón, ajustar solo el token en `:root[data-theme="dark"]` a un rojo más saturado (por ejemplo `#ff2f45`) y actualizar `--red-soft`/`--red-border`; nunca hardcodear el rojo en un componente. Los `style="--pct:…"` de los bocetos son datos de ancho, no colores.
- **Radios:** contenedor principal 12–14 px; tarjeta interna 10 px; inputs 8–10 px; badges y FAB 999 px.
- **Espaciado:** base 4/8/12/16 px. Separación entre secciones `0.9rem`; padding interno de tarjeta `0.75–1rem`; gap de grillas `0.5–0.65rem`.
- **Jerarquía:** etiqueta superior `.66–.7rem` mayúsculas 700 con `letter-spacing`; título `.9–1rem` 600/700; valor `1.15–1.6rem` 700/800; texto secundario `.7–.78rem`; cuerpo `.8–.85rem`.
- **Táctil:** en `@media (pointer: coarse)` todo botón/input interactivo debe medir al menos 44 px de alto. Los inputs numéricos mantienen `font-size: 16px` en móvil para evitar zoom de Safari.
- **Animación:** reutilizar `view-enter`, `itemIn`, `edFabIn` y `--ease-out`/`--ease-spring`. En móvil la entrada puede ser más notoria (10–14 px y escala 0.98); en desktop, más corta (4–8 px). Todo desactivado en `prefers-reduced-motion: reduce`.
- **Sin emojis en la UI:** todos los iconos son SVG inline con `stroke="currentColor"`, `stroke-width` 1.8–2, sin relleno, 20–24 px, dentro de una caja de 28–32 px con `background:var(--red-soft)` y `color:var(--red)`. Incluso “Pegar Texto” usa un SVG de portapapeles; no se conserva ningún emoji.
- **No romper JS:** conservar clases y `data-action` actuales (`.ro-eval-card`, `.course-kpi-row`, `.ed-menu-grid`, `.ed-done-fab`, `.att-btn`, `.acum-box`, `.account-section`, etc.). Las clases nuevas son envoltorios o modificadores.

---

## 1. Inicio (home)

### a) Qué existe hoy

`renderHomeView()` muestra un `.section-nav-header` (“Servicios Académicos”) y un `.circle-grid` con 6 `.circle-item` (sin `.circle-tile-container`). El resumen académico vive solo en el sidebar de PC (`#summary-avg`, `#summary-count`, `#summary-risk`) y no aparece en el flujo móvil.

### b) Boceto

```html
<div class="section-nav-header">
  <div>
    <h2 class="section-nav-title">Inicio</h2>
    <div class="section-nav-sub">Semestre en curso · resumen rápido</div>
  </div>
  <div class="section-nav-actions">
    <button type="button" class="btn btn-sm" data-nav="cuenta">Mi Cuenta</button>
  </div>
</div>

<div class="home-hero">
  <div class="home-hero-copy">
    <span class="home-eyebrow">Semestre en curso</span>
    <h2 class="home-hero-title">Tu semestre, en orden</h2>
    <p class="home-hero-sub">Notas, asistencia y alertas en una sola vista.</p>
  </div>
  <div class="home-hero-stat">
    <span class="home-hero-value">5.8</span>
    <span class="home-hero-label">promedio</span>
  </div>
</div>

<div class="home-summary-grid">
  <div class="home-summary-card">
    <span class="kpi-label">Ramos</span>
    <span class="kpi-val">6</span>
    <span class="kpi-note">activos</span>
  </div>
  <div class="home-summary-card">
    <span class="kpi-label">Asistencias</span>
    <span class="kpi-val">4</span>
    <span class="kpi-note">con control</span>
  </div>
  <div class="home-summary-card is-danger">
    <span class="kpi-label">Alertas</span>
    <span class="kpi-val">1</span>
    <span class="kpi-note">requiere atención</span>
  </div>
</div>

<div class="home-section-head">
  <h3 class="home-section-title">Accesos rápidos</h3>
  <span class="home-section-hint">6 opciones</span>
</div>

<div class="circle-grid home-grid">
  <div class="circle-tile-container home-tile">
    <button type="button" class="circle-item" data-nav="promedios">
      <div class="circle-icon-wrap"><!-- SVG actual --></div>
      <span class="circle-label">Promedios y Notas</span>
      <span class="circle-sub-meta">6 ramos inscritos</span>
    </button>
  </div>

  <div class="circle-tile-container home-tile">
    <button type="button" class="circle-item" data-nav="asistencias">
      <div class="circle-icon-wrap"><!-- SVG actual --></div>
      <span class="circle-label">Control de Asistencias</span>
      <span class="circle-sub-meta">4 ramos con asistencia</span>
    </button>
  </div>

  <!-- Repetir .home-tile para Importar Ramo, Crear Ramo Manual,
       Mi Cuenta y Respaldo de Datos -->
</div>
```

El `home-hero-value` se calcula con la misma lógica de `renderSidebarAndNav()`: promedio de ramos completos con nota final; si no hay notas, `—` y nota “Sin notas aún”. Las 3 tarjetas usan `state.courses.length`, ramos con `attendance.enabled` y el mismo contador de riesgo del sidebar.

El acceso “Crear Ramo Manual” se conserva en Inicio como atajo existente (usa el `prompt()` actual) y queda fuera del rediseño de Agregar Ramo, que en esta ronda es solo importación.

### c) Notas de estilo

- `.home-hero`: `display:flex`, `justify-content:space-between`, `align-items:flex-end`, `gap:0.75rem`; `padding:1rem`; `border-radius:14px`; `border:1px solid var(--border)`; fondo `radial-gradient(circle at 100% 0%, var(--red-soft), transparent 58%), var(--surface)`; una línea superior de 3 px con `var(--red-fill)` o un pseudo-elemento decorativo suave. Altura objetivo 92–104 px.
- `.home-eyebrow`: `.64rem`, 700, mayúsculas, `letter-spacing:0.06em`, `color:var(--text-muted)`.
- `.home-hero-title`: `.98rem`, 700, `color:var(--text)`, `letter-spacing:-0.01em`, máx. 2 líneas.
- `.home-hero-sub`: `.75rem`, `color:var(--text-soft)`, `line-height:1.4`.
- `.home-hero-value`: `1.8–2rem`, 800, `color:var(--red)`; `.home-hero-label`: `.66rem`, mayúsculas, `color:var(--text-muted)`.
- `.home-summary-grid`: `grid-template-columns:repeat(3,minmax(0,1fr))`, `gap:0.5rem`, `margin:0.75rem 0 1rem`.
- `.home-summary-card`: `background:var(--surface)`, `border:1px solid var(--border)`, `border-radius:12px`, `padding:0.6rem 0.65rem`, `min-width:0`, `box-shadow:var(--shadow)`. Reutiliza `.kpi-label`, `.kpi-val`, `.kpi-note`; el valor baja a `1.15rem` para que quepan 3 columnas en iPhone. `.is-danger` usa `border-color:var(--danger-border)` y `background:var(--danger-soft)`; el valor hereda `var(--danger)`.
- `.home-grid`: gap `0.9rem 0.55rem`; en móvil 3 columnas; bajo 360 px, 2 columnas.
- `.home-tile .circle-item`: convertir el acceso en tarjeta: `background:var(--surface)`, `border:1px solid var(--border)`, `border-radius:14px`, `padding:0.75rem 0.45rem`, `min-height:118px`, `box-shadow:var(--shadow)`. El icono baja a 54–58 px y conserva el círculo. En desktop, 4 columnas y `min-height:132px`.
- Sin scroll vertical extra: hero + 3 KPIs + 2 filas de tarjetas deben caber en un iPhone estándar. No agregar una cuarta fila ni textos largos.

### d) Animación sugerida

- `#main-view-container.view-enter` conserva `viewEnterMobile`/`viewEnterDesktop`.
- `.home-hero` y `.home-summary-card` entran con `itemIn`; las tarjetas usan `--i` 0–2.
- Los 6 `.home-tile` usan `tileIn` (nueva) con `--i` 3–8, tope de retardo 140 ms. En móvil `0.3s` y desplazamiento 12 px + `scale(0.985)`; en desktop `0.2s` y 6 px.
- `:active` en `.home-tile .circle-item`: `scale(0.97)` con `--motion-fast`. En `(hover:hover) and (pointer:fine)`, `translateY(-2px)` y `box-shadow:var(--shadow-hover)`.
- `prefers-reduced-motion`: sin animación; el contenedor queda visible.

### e) Riesgos / consideraciones

- **Sin ramos:** el hero debe mostrar `—`, no `0.0`; las tarjetas muestran 0 y la grilla mantiene los accesos. Añadir CTA “Crear o importar ramo” solo si no hay ramos.
- **1 ramo vs N ramos:** Inicio no cambia de estructura; solo cambian los números.
- **Duplicación de IDs:** no reutilizar `#summary-avg`, `#summary-count` ni `#summary-risk` en Inicio; son del sidebar.
- **Etiquetas largas:** “Control de Asistencias” puede ocupar 2 líneas; `text-wrap:balance` y `min-width:0`.
- **Safe area:** el fondo del hero no debe invadir el notch; el padding superior ya lo maneja `body`.

---

## 2. Listas de ramos (Promedios y Asistencias)

### a) Qué existe hoy

`renderPromediosCourseList()` y `renderAsistenciasCourseList()` usan `.circle-grid` con `.circle-tile-container` + `.circle-item`: un círculo grande con la nota o el porcentaje. En modo edición aparece `.circle-badge-delete` sobre el círculo. Asistencias agrega acciones OCR en el header y solo lista ramos con `attendance.enabled`.

### b) Boceto

```html
<div class="section-nav-header">
  <div>
    <h2 class="section-nav-title">Promedios y Notas</h2>
    <div class="section-nav-sub">Selecciona un ramo para revisar sus notas</div>
  </div>
  <div class="section-nav-actions">
    <button type="button" class="btn btn-sm" data-action="toggle-delete-promedios">
      Editar lista
    </button>
    <button type="button" class="btn btn-red btn-sm" data-nav="agregar">
      + Agregar Ramo
    </button>
  </div>
</div>

<div class="ramo-list" data-list="promedios">
  <div class="ramo-tile is-ok">
    <button type="button" class="ramo-tile-main" data-action="open-course-grades" data-course-id="...">
      <span class="ramo-grade grade-pass">5.8</span>
      <span class="ramo-tile-body">
        <span class="ramo-tile-name">Cálculo II</span>
        <span class="ramo-tile-meta">78% evaluado · Necesitas 4.2</span>
        <span class="ramo-progress" style="--pct:78%"><span></span></span>
        <span class="ramo-tile-badges">
          <span class="badge badge-ok">100%</span>
          <span class="badge badge-neutral">Oficial: 5.7</span>
        </span>
        <span class="ramo-room"><!-- SVG door --> Sala 802</span>
      </span>
      <span class="ramo-chevron" aria-hidden="true"><!-- SVG chevron-right --></span>
    </button>

    <button type="button" class="ramo-delete-btn" data-action="delete-course" data-course-id="..."
      aria-label="Eliminar ramo" title="Eliminar ramo"><!-- SVG x --></button>
  </div>

  <div class="ramo-tile is-danger">
    <button type="button" class="ramo-tile-main" data-action="open-course-grades" data-course-id="...">
      <span class="ramo-grade grade-fail">3.2</span>
      <span class="ramo-tile-body">
        <span class="ramo-tile-name">Álgebra Lineal</span>
        <span class="ramo-tile-meta">62% evaluado · Reprobado (unidad exigible)</span>
        <span class="ramo-progress is-fail" style="--pct:62%"><span></span></span>
        <span class="ramo-tile-badges">
          <span class="badge badge-danger">Exigible</span>
        </span>
      </span>
      <span class="ramo-chevron" aria-hidden="true"><!-- SVG chevron-right --></span>
    </button>
  </div>
</div>
```

Variante Asistencias: mismo esqueleto con `data-action="open-course-attendance"`, `.ramo-tile--att` y porcentaje en `.ramo-grade--att`:

```html
<div class="ramo-tile ramo-tile--att is-ok">
  <button type="button" class="ramo-tile-main" data-action="open-course-attendance" data-course-id="...">
    <span class="ramo-grade ramo-grade--att">85%</span>
    <span class="ramo-tile-body">
      <span class="ramo-tile-name">Cálculo II</span>
      <span class="ramo-tile-meta">17/20 sesiones · Mínimo 80%</span>
      <span class="ramo-progress is-att" style="--pct:85%"><span></span></span>
      <span class="ramo-tile-badges">
        <span class="badge badge-ok">Al día</span>
      </span>
      <span class="ramo-room"><!-- SVG door --> Sala 802</span>
    </span>
    <span class="ramo-chevron" aria-hidden="true"><!-- SVG chevron-right --></span>
  </button>
</div>
```

En Asistencias, las acciones OCR bajan a una fila secundaria para no saturar el header:

```html
<div class="list-tools">
  <label class="tool-pill" for="att-screenshot-input">
    <!-- SVG --> <span>Subir captura o PDF</span>
    <input type="file" id="att-screenshot-input" accept="image/*,application/pdf" hidden />
  </label>
  <button type="button" class="tool-pill" data-action="paste-attendance-text">
    <!-- SVG clipboard --> <span>Pegar Texto</span>
  </button>
</div>
```

Vacío:

```html
<div class="empty-state">
  <div class="empty-state-icon"><!-- SVG --></div>
  <h3 class="empty-state-title">Aún no tienes ramos</h3>
  <p class="empty-state-text">Importa una captura o crea tu primer ramo.</p>
  <button type="button" class="btn btn-red btn-sm" data-nav="agregar">+ Agregar Ramo</button>
</div>
```

### c) Notas de estilo

- `.ramo-list`: `display:flex; flex-direction:column; gap:0.65rem`.
- `.ramo-tile`: `position:relative`, `overflow:hidden`, `background:var(--surface)`, `border:1px solid var(--border)`, `border-radius:14px`, `box-shadow:var(--shadow)`, `transition:border-color,transform,box-shadow`. `.is-danger` puede usar `border-color:var(--danger-border)` y una barra izquierda de 3 px con `var(--danger)`; `.is-ok` una barra con `var(--ok)` o sin barra.
- `.ramo-tile-main`: reset de botón (`border:0;background:transparent;color:inherit;font:inherit;text-align:left`), `display:flex;align-items:center;gap:0.75rem;width:100%;min-height:72px;padding:0.8rem 0.9rem;cursor:pointer`.
- `.ramo-grade`: `54×54px`, `border-radius:12px`, `display:flex;align-items:center;justify-content:center`, `font-size:1.05rem;font-weight:800`, `background:var(--surface-subtle)`, `border:1px solid var(--border)`. `.grade-pass` → `color:var(--ok);background:var(--ok-soft);border-color:var(--ok-border)`; `.grade-fail` → `color:var(--danger);background:var(--danger-soft);border-color:var(--danger-border)`.
- `.ramo-tile-name`: `.88rem`, 600, `color:var(--text)`, `overflow-wrap:anywhere`. `.ramo-tile-meta`: `.71rem`, `color:var(--text-muted)`, `margin-top:0.1rem`.
- `.ramo-progress`: `height:4px`, `border-radius:999px`, `background:var(--surface-muted)`, `overflow:hidden`, `margin:0.4rem 0 0.3rem`. Su `span` interno: `display:block;height:100%;width:var(--pct,0%);background:var(--red-fill);transform-origin:left`. `.is-fail span` → `var(--danger)`; `.is-ok span` → `var(--ok)`; `.is-att span` → `var(--red-fill)`.
- `.ramo-tile-badges`: `display:flex;flex-wrap:wrap;gap:0.3rem`. Los badges existentes (`.badge-ok`, `.badge-warn`, `.badge-danger`, `.badge-neutral`) ya sirven.
- `.ramo-room`: `display:inline-flex`, `align-items:center`, `gap:.25rem`, `margin-top:.2rem`, `.68rem`, `color:var(--text-muted)`; icono SVG de 12 px. Sala opcional; `999` se muestra tal cual.
- `.ramo-chevron`: `.ramo` 1.1rem, `color:var(--text-muted)`, `flex-shrink:0`.
- `.ramo-delete-btn`: `34×34px` visuales, `border-radius:50%`, `background:var(--surface-raised)`, `border:1px solid var(--border-strong)`, `color:var(--danger)`, `position:absolute;right:0.55rem;top:50%;translateY(-50%)`. Añadir `::after { inset:-6px }` para 44 px táctiles. Solo visible con `.ramo-list.is-editing`.
- `.list-tools`: `display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.75rem`. `.tool-pill`: `min-height:40px`, `padding:0.35rem 0.7rem`, `border-radius:999px`, `border:1px solid var(--border-strong)`, `background:var(--surface)`, `font-size:0.74rem`, `color:var(--text-soft)`; el label funciona como botón.
- `.section-nav-actions`: `display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center`. En móvil puede ocupar todo el ancho y repartir botones.
- `.empty-state`: tarjeta centrada, `border:1px dashed var(--border-strong)`, `border-radius:14px`, `padding:2rem 1rem`, `background:var(--surface-subtle)`.

### d) Animación sugerida

- `.ramo-tile` con `tileIn` y `--i` incremental (20 ms móvil, 24 ms desktop), tope 6.
- La barra `.ramo-progress > span` entra con `barGrow` (`scaleX(0) → scaleX(1)`, `transform-origin:left`, `0.45s var(--ease-out)`), después de 80 ms. Al cambiar de dato, `transition: width 0.35s var(--ease-out)`.
- Modo edición: `.ramo-delete-btn` aparece con `edFabIn` o `scale(0.8) → 1`; el contenido del tile gana `padding-right:2.7rem` con transición.
- `:active` en `.ramo-tile-main`: `scale(0.985)`. Hover fino: `translateY(-2px)`, `border-color:var(--red-border)`.
- `prefers-reduced-motion`: sin `tileIn`/`barGrow`; barras al ancho final.

### e) Riesgos / consideraciones

- **0 ramos:** mostrar `.empty-state`, no una grilla vacía. En Asistencias, el CTA debe llevar a Promedios o a activar asistencia.
- **1 ramo:** la tarjeta ocupa todo el ancho; no estirar el contenido ni centrar en exceso.
- **Nombres largos:** `min-width:0`, `overflow-wrap:anywhere`; el chevron y el badge no deben comprimirse.
- **Modo edición:** el botón de eliminar no debe activarse al tocar la tarjeta; usar `stopPropagation` en JS. Confirmar eliminación como hoy.
- **Asistencias:** solo hay ramos con asistencia activa; el vacío es distinto al de Promedios.
- **Acciones OCR:** si se mantienen en el header, en iPhone se apilan y empujan el contenido; por eso se propone `.list-tools` debajo del título.
- **Safe area:** la lista no necesita padding inferior extra, pero el último tile no debe quedar tapado por la barra inferior.

---

## 3. Agregar Ramo

### a) Qué existe hoy

`renderAgregarRamoView()` muestra header con “+ Ramo Manual” (abre `prompt()`), dos `.upload-tile` (pantallazo / pegar texto), un `.paste-textarea`, botones de ejemplo y las cajas `#ocr-status` / `#import-preview-area`. El input de captura acepta solo imágenes, no PDF.

**Decisión de esta ronda:** se retira el botón “+ Ramo Manual” de la vista Agregar Ramo y no se propone formulario manual. El handler `new-course` no se modifica y el atajo “Crear Ramo Manual” de Inicio se conserva tal como existe hoy. El segmented queda con dos métodos: captura/PDF y texto.

### b) Boceto

```html
<div class="section-nav-header">
  <div>
    <h2 class="section-nav-title">Agregar o Importar Ramo</h2>
    <div class="section-nav-sub">Elige cómo quieres cargar tus datos</div>
  </div>
</div>

<div class="segmented import-segmented" role="tablist" aria-label="Método de importación">
  <button type="button" class="segmented-btn active" role="tab" aria-selected="true">
    Captura / PDF
  </button>
  <button type="button" class="segmented-btn" role="tab" aria-selected="false">
    Pegar texto
  </button>
</div>

<section class="import-panel" data-panel="captura">
  <div class="import-actions-grid">
    <label class="upload-tile upload-tile--primary" for="screenshot-file-input">
      <span class="upload-icon"><!-- SVG cámara --></span>
      <span class="upload-title">Subir captura o PDF</span>
      <span class="upload-sub">Fotos, archivos o PDF de la intranet</span>
      <input type="file" id="screenshot-file-input" accept="image/*,application/pdf" hidden />
    </label>

    <button type="button" class="upload-tile" data-action="paste-clipboard">
      <span class="upload-icon"><!-- SVG portapapeles --></span>
      <span class="upload-title">Pegar texto copiado</span>
      <span class="upload-sub">Desde el portapapeles</span>
    </button>
  </div>
  <p class="import-hint">La imagen se procesa en tu dispositivo. Revisa la vista previa antes de guardar.</p>
</section>

<section class="import-panel" data-panel="texto" hidden>
  <div class="paste-panel">
    <label class="field-label" for="import-textarea">Texto de la intranet</label>
    <textarea
      id="import-textarea"
      class="paste-textarea"
      placeholder="Pega las filas de la intranet:&#10;Informe 25%&#10;Laboratorio 10% 6.5&#10;Presentación 35%"
    ></textarea>

    <div class="sample-actions">
      <button type="button" class="btn btn-sm" data-action="load-sample-1">Ejemplo 1</button>
      <button type="button" class="btn btn-sm" data-action="load-sample-2">Ejemplo 2</button>
    </div>
  </div>
</section>

<div id="ocr-status" class="ocr-status-box" hidden></div>
<div id="import-preview-area" class="ocr-preview-box" hidden></div>
```

No hay panel “Manual”, ni `.form-card`, ni inputs de nombre/mínimo/unidades. `new-course` sigue intacto para el acceso existente de Inicio.

### c) Notas de estilo

- `.segmented`: `display:grid`, `grid-template-columns:repeat(2,1fr)`, `gap:4px`, `padding:4px`, `background:var(--surface-subtle)`, `border:1px solid var(--border)`, `border-radius:12px`, `margin-bottom:0.9rem`. Para tema, `.segmented.theme-options` usa 3 columnas.
- `.segmented-btn`: `min-height:44px`, `border:0`, `border-radius:8px`, `background:transparent`, `color:var(--text-muted)`, `font-size:0.75rem`, `font-weight:600`, `font-family:inherit`. `.active`: `background:var(--surface)`, `color:var(--red)`, `box-shadow:var(--shadow)`.
- `.import-actions-grid`: 2 columnas, gap 12 px; en pantallas menores a 340 px puede pasar a 1 columna.
- `.upload-tile`: `min-height:128px`, radio 12 px, padding `1rem 0.75rem`; `.upload-tile--primary`: borde sólido `var(--red-border)`, fondo `var(--red-soft)`, texto `var(--red)`.
- `.upload-icon`: caja de 32×32 px, radio 9 px, `background:var(--surface)`, borde `var(--border)`, color `var(--red)`, icono SVG de 20 px. No usar emoji ni círculo de 28 px.
- `.upload-title`: `.82rem`, 600, `line-height:1.3`; `.upload-sub`: `.68rem`, `color:var(--text-muted)`, `font-weight:400`, `line-height:1.35`.
- `.paste-panel`: `background:var(--surface-subtle)`, borde `var(--border)`, radio 12 px, padding `0.85rem`. `.field-label`: `.64rem`, 700, mayúsculas, `letter-spacing:0.05em`, `color:var(--text-muted)`.
- `.paste-textarea`: `min-height:150px`, `font-size:16px` en móvil; fondo `var(--surface)`. `.sample-actions` conserva sus botones pequeños.
- `#ocr-status` y `#import-preview-area` no cambian de posición: siempre debajo de las pestañas para que el resultado se vea sin importar el método.

### d) Animación sugerida

- Al cambiar de pestaña, `.import-panel:not([hidden])` entra con `panelIn` (`opacity 0 → 1`, `translateY(8px) → 0`, `0.22s var(--ease-out)`).
- `.upload-tile` entra con `itemIn` y `--i` 0–1; en hover fino, `translateY(-2px)` y borde `var(--red)`.
- `#import-preview-area` aparece con `panelIn` y un borde izquierdo de acento; no animar su contenido interno.
- El `.segmented-btn.active` cambia con transición de fondo/color `var(--motion-fast)`, y `:active` usa `scale(0.97)`.
- `prefers-reduced-motion`: sin `panelIn` ni desplazamientos; solo cambio de color.

### e) Riesgos / consideraciones

- **Flujo OCR:** `#ocr-status`, `#import-preview-area`, `#screenshot-file-input` e `#import-textarea` son usados por JS; no cambiar sus IDs.
- **Pestañas y re-render:** el estado de la pestaña activa debe vivir fuera del HTML reemplazable o re-aplicarse después de `renderAll()`.
- **PDF:** si se acepta PDF, validar que el flujo OCR sepa procesarlo; si no, mantener el texto “captura” y no prometer PDF.
- **Sin manual:** no crear `.form-card` ni modificar `new-course` en esta ronda; el acceso de Inicio usa el `prompt()` actual.
- **Teclado iOS:** label asociado al textarea y `font-size:16px`; el textarea no debe quedar tapado por el teclado.
- **Accesibilidad:** el input file dentro del label mantiene el patrón actual; `aria-selected` en las pestañas.
- **Safe area:** el contenido puede quedar bajo la barra inferior; el padding de `body` ya lo cubre, pero el último bloque debe tener margen inferior.
- **Acceso cruzado:** si el usuario solo quiere actualizar el horario de un ramo existente, Agregar Ramo puede mostrar un enlace discreto “¿Solo actualizar horario? Ve a Asistencia → Importar horario (PDF)”. No duplicar el flujo de importación de horario dentro de Agregar Ramo.

---

## 4. Detalle de asistencia de un ramo

### a) Qué existe hoy

`renderCourseAttendanceDetail()` muestra header con volver, actualizar por captura, ver notas y quitar asistencia; título; y `.attendance-box` con `renderAttendanceBoxInner()`: título + badge, dos `.att-btn`, tres `.att-mini-field` (Asistidas, Realizadas, Total semestre), texto de consejo y footer de acciones destructivas. Hoy no existe importación de horario ni un editor simple por rango.

### b) Flujo principal: Importar horario (PDF)

La acción principal deja de ser configurar bloques a mano. En la vista de asistencia se agrega una tarjeta destacada **“Importar horario (PDF)”**. También se documenta un acceso secundario desde Agregar Ramo: “¿Solo actualizar horario? Ve a Asistencia → Importar horario (PDF)”.

**Pasos del flujo:**

1. El usuario toca la tarjeta y elige el PDF de horario de Utalmático (`input type="file" accept="application/pdf,image/*"`).
2. Se extrae el texto con `pdf.js`. Si el PDF es un escaneo sin capa de texto, se usa el OCR de respaldo que ya existe para capturas (Tesseract).
3. El parser agrupa celdas por **columna = día** y **fila = bloque estándar**.
4. Se muestra una **vista previa de lo detectado** antes de tocar nada:
   - “Detectamos para este ramo: Martes 08:30–10:40 · Jueves 08:30–10:40 · 2 bloques · Sala 802”.
   - Checkbox por ramo/día para confirmar.
   - Si el PDF es el horario completo del alumno, lista **“Aplicar a”** con todos los ramos reconocidos y checkboxes.
5. El botón **Aplicar** rellena `schedule` (rangos por día) y `course.room` del ramo seleccionado. No se aplica nada sin confirmación.

**Vista previa de detección, ejemplo:**

```html
<label class="import-card" for="schedule-pdf-input">
  <span class="icon-box icon-box--lg"><!-- SVG file-text --></span>
  <span class="import-copy">
    <span class="import-title">Importar horario (PDF)</span>
    <span class="import-sub">Sube el PDF de Utalmático y detectamos días, bloques y sala.</span>
  </span>
  <span class="btn btn-red btn-sm import-action">Subir PDF</span>
  <input type="file" id="schedule-pdf-input" accept="application/pdf,image/*" hidden />
</label>

<div class="detected-card">
  <div class="detected-head">
    <span class="detected-title">Detectado en horario_2026.pdf</span>
    <span class="badge badge-ok">2 ramos</span>
  </div>

  <div class="detected-row">
    <input type="checkbox" checked />
    <span class="detected-copy">
      <b>Fundamentos de Psicoterapia I</b>
      <small>Martes 08:30–10:40 · Jueves 08:30–10:40 · Sala 802</small>
    </span>
    <button type="button" class="detected-edit">Editar</button>
  </div>

  <div class="detected-row">
    <input type="checkbox" checked />
    <span class="detected-copy">
      <b>Cálculo II</b>
      <small>Lunes 08:30–11:50 (3 bloques) · Sala 806</small>
    </span>
    <button type="button" class="detected-edit">Editar</button>
  </div>

  <div class="detected-actions">
    <span class="detected-count">Se aplicará a 2 ramos</span>
    <button type="button" class="btn btn-red btn-sm">Aplicar</button>
  </div>
</div>
```

**Heurísticas del parser:**

- **Nombre de ramo:** normalizar a `matchKey`: minúsculas, quitar tildes/diacríticos (`NFD` + `\p{Diacritic}`), quitar `(TALCA)`, puntuación, sección/código y espacios repetidos. Comparar contra los ramos existentes por `matchKey`; si no hay match exacto, usar coincidencia por tokens y mostrar candidatos.
- **Día:** la columna `LUNES`…`SÁBADO` define `schedule[day]`. Ignorar `SÁBADO` completo.
- **Bloque:** cada fila `#1`…`#12` mapea a su rango estándar de 60 min. Si la celda tiene texto, se marca ese bloque para el ramo.
- **Celdas:** una celda puede contener nombre en 2–3 líneas, tipo, sección, código y sala. Separar por líneas y patrones (`CATEDRA`, `LABORATORIO`, `PRACTICA`, `AYUDANTIA`).
- **Ayudantías:** ignorar celdas de tipo `AYUDANTIA` y todo Sábado. Si una celda mezcla cátedra y ayudantía, ignorar solo la línea de ayudantía.
- **Sala:** buscar un número de 3 dígitos en la celda (`\b\d{3}\b`); preferir el último. `999` se acepta como “sin sala física”. Si no hay número, `course.room` queda vacío. No confundir códigos como `3441C227` con salas: el código tiene letras o más de 3 dígitos.
- **Unión:** los bloques consecutivos del mismo ramo/día se unen en un rango si el hueco es ≤20 min. `08:30`, `09:40`, `10:50` → un solo rango `08:30–11:50`.
- **Múltiples ramos:** agrupar celdas por `matchKey`; mostrar una fila por ramo. Si dos ramos tienen el mismo nombre, mostrar sección/código para desambiguar.
- **Aplicar:** solo a los ramos marcados; actualizar `schedule` y `course.room`; conservar `attended`, `held`, `minPct`, `startDate` y `endDate`.

**Riesgos específicos de importación:**

- **PDF escaneado:** el OCR puede confundir `0/O`, `1/I`, `8/B` y nombres con tildes. La vista previa es obligatoria; nunca auto-aplicar.
- **Nombres con acentos o abreviaturas:** `matchKey` puede no encontrar el ramo. Mostrar “No encontrado” y permitir elegir un ramo existente o crear uno después.
- **Múltiples ramos o celdas compartidas:** una celda puede tener más de un ramo; separar por bloques de texto y pedir confirmación si hay ambigüedad.
- **Salas 999:** se muestran tal cual; no son error. No mapear a “Gimnasio” todavía.
- **Falsos positivos de sala:** códigos, secciones y horas pueden parecer números de 3 dígitos. Validar que la sala esté en la misma celda que el nombre/tipo, no en el encabezado.
- **Orden del texto del PDF:** `pdf.js` puede entregar líneas desordenadas; usar coordenadas de texto cuando estén disponibles y, si no, heurísticas por proximidad.
- **Duplicados:** si el PDF trae el mismo ramo en dos filas, unir rangos y no duplicar `schedule`.

### c) Editor manual simplificado (respaldo)

El editor manual queda oculto tras **“Configurar manualmente”**. No usa quick-pick de 12 bloques, ni `#1–#12`, ni filas de recreo, ni salas dentro del horario.

- Chips **L M X J V** para elegir días.
- Por cada día seleccionado, **un solo rango** “Hora de inicio – Hora de fin” (dos inputs compactos).
- Botón discreto **“+ Otra hora”** para agregar un segundo rango (por ejemplo, mañana y tarde).
- Los recreos se derivan automáticamente de los huecos internos del rango; no se editan a mano.
- El resultado **“≈ N clases · X bloques/semana”** y las fechas del período quedan siempre visibles.
- Estado vacío: **“Importa tu horario en PDF o configúralo manualmente”**.

```html
<button type="button" class="manual-toggle">
  <span class="icon-box icon-box--sm"><!-- SVG sliders --></span>
  Configurar manualmente
  <span class="manual-summary-text">Lun 1 · Mar 2 · Jue 2</span>
  <!-- SVG chevron -->
</button>

<div class="period-card manual-period-card">
  <div class="period-dates">
    <label class="date-pill"><span>Inicio</span><input type="date" value="2026-03-09" /></label>
    <label class="date-pill"><span>Fin</span><input type="date" value="2026-07-03" /></label>
  </div>
  <div class="period-result">
    <strong class="period-result-value">≈ 85 clases</strong>
    <span class="badge badge-neutral">5 bloques/semana</span>
    <span class="period-result-hours">≈ 85 h</span>
  </div>
</div>

<div class="weekday-chips">
  <button type="button" class="weekday-chip active" data-day="lun">L</button>
  <button type="button" class="weekday-chip active" data-day="mar">M</button>
  <button type="button" class="weekday-chip" data-day="mie">X</button>
  <button type="button" class="weekday-chip active" data-day="jue">J</button>
  <button type="button" class="weekday-chip" data-day="vie">V</button>
</div>

<div class="manual-day" data-day="mar">
  <div class="manual-day-head">
    <span>Martes</span>
    <span class="badge badge-neutral">2 bloques</span>
  </div>
  <div class="manual-range">
    <label class="time-field"><span>Inicio</span><input type="time" value="08:30" /></label>
    <span class="time-sep">–</span>
    <label class="time-field"><span>Fin</span><input type="time" value="10:40" /></label>
  </div>
  <span class="manual-break">Recreo 09:30 · automático</span>
  <button type="button" class="manual-add"><!-- SVG plus --> Otra hora</button>
</div>

```

El editor manual se puede mostrar como una vista secundaria o un panel expandido; en la preview se muestra en un segundo teléfono para no cargar el flujo principal.

### d) Modelo de datos y fórmula

La sala sale de `schedule` y pasa a `course.room`. El horario se guarda como **rangos por día**; los recreos y la cantidad de bloques se derivan.

```js
course: {
  room: '802', // opcional; '999' = sin sala física
  attendance: {
    enabled: true,
    minPct: 80,
    attended: 17,
    held: 20,
    totalEstimated: 85, // derivado, opcional para uso offline
    startDate: '2026-03-09',
    endDate: '2026-07-03',
    schedule: {
      lun: [{ start: '08:30', end: '09:30' }],
      mar: [{ start: '08:30', end: '10:40' }],
      jue: [{ start: '08:30', end: '10:40' }]
    }
  }
}
```

- **Rango:** `{ start: 'HH:MM', end: 'HH:MM' }`. Un rango puede abarcar 1, 2 o 3 bloques consecutivos.
- **Sin `breakAfter`:** el recreo no se guarda como dato obligatorio; se deriva de los huecos internos del rango (o de los slots estándar).
- **Sin `room` en `schedule`:** la sala es `course.room`, opcional e informativa. `999` se muestra tal cual.
- **Bloques por rango:** se derivan contando los inicios estándar de 60 min que caen dentro del rango. Si no coincide con la grilla, usar `Math.max(1, Math.round((end - start) / 60))` como fallback.
- **Compatibilidad:** si llegan bloques viejos `{ start, end, breakAfter }`, agrupar consecutivos (hueco ≤20) en rangos y descartar `breakAfter`; si hay `room` dentro de un bloque, usarlo como fallback de `course.room`.

**Bloques estándar Utalca** (60 min de clase; 10 min entre bloques; Sábado se ignora):

| # | Horario | # | Horario |
|---|---|---|---|
| 1 | 08:30–09:30 | 7 | 15:30–16:30 |
| 2 | 09:40–10:40 | 8 | 16:40–17:40 |
| 3 | 10:50–11:50 | 9 | 17:50–18:50 |
| 4 | 12:00–13:00 | 10 | 19:00–20:00 |
| 5 | 13:10–14:10 | 11 | 20:10–21:10 |
| 6 | 14:20–15:20 | 12 | 21:20–22:20 |

Fórmula:

```js
const DAY = 24 * 60 * 60 * 1000;
const STARTS = ['08:30','09:40','10:50','12:00','13:10','14:20','15:30','16:40','17:50','19:00','20:10','21:20'];
const keys = ['dom','lun','mar','mie','jue','vie','sab'];

const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

function blocksInRange(range) {
  const start = toMin(range.start);
  const end = toMin(range.end);
  const matched = STARTS.filter((s) => toMin(s) >= start && toMin(s) < end).length;
  return matched || Math.max(1, Math.round((end - start) / 60));
}

function countEstimatedClasses(startISO, endISO, schedule) {
  if (!startISO || !endISO) return null;
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  let t = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  if (end < t) return null;

  let total = 0;
  while (t <= end) {
    const key = keys[new Date(t).getUTCDay()];
    if (key !== 'sab' && key !== 'dom') {
      total += (schedule[key] || []).reduce((n, range) => n + blocksInRange(range), 0);
    }
    t += DAY;
  }
  return total;
}
```

**Ejemplo 68:** 09/03/2026 a 03/07/2026, martes y jueves con rango `08:30–10:40` (2 bloques cada día). Martes y jueves aparecen 17 veces cada uno: `17 × 2 + 17 × 2 = 68` clases. Son 4 bloques/semana.

**Ejemplo preview:** lunes `08:30–09:30` (1 bloque), martes y jueves `08:30–10:40` (2 bloques cada uno): `17 + 34 + 34 = 85` clases; 5 bloques/semana.

**Recreos derivados:** para `08:30–10:40` se muestra “recreo 09:30”; para `08:30–11:50`, “recreos 09:30 y 10:40”. No se guardan ni se editan como filas.

**Porcentaje:** se calcula sobre sesiones (`held` si existe; si no, `totalEstimated` estimado), no sobre horas. Las horas son informativas.

### e) Notas de estilo

- **Importación:** `.import-card` es la acción principal: borde `var(--red-border)`, fondo `var(--red-soft)`, icon-box de 32 px, copy y botón `btn btn-red btn-sm`. Debe verse claramente como lo primero que puede hacer el usuario.
- `.detected-card`: fondo `var(--surface)`, borde `var(--border)`, radio 10 px, padding 10 px. `.detected-row` con checkbox nativo `accent-color:var(--red)`, nombre `.74rem` 600 y meta `.61rem` gris. `.detected-actions` separa el conteo del botón Aplicar.
- `.current-schedule`: resumen compacto del horario aplicado; filas con día, rango y nota de recreo. No es un editor.
- `.manual-toggle`: fila colapsada de 44 px, icono, texto y resumen a la derecha; al abrir, muestra el editor simplificado.
- `.manual-period-card`: reutiliza `.period-card` y `.date-pill`, pero más compacto.
- `.manual-day`: tarjeta de día, borde `var(--border)`, radio 10 px, padding 10 px. `.manual-day-head` con nombre y badge de bloques.
- `.manual-range`: grid `1fr auto 1fr` con dos `.time-field` de 44 px y separador.
- `.manual-break`: nota `.6rem` `var(--text-muted)` (“Recreo 09:30 · automático”).
- `.manual-add`: enlace discreto “+ Otra hora”, no botón primario.
- `.manual-actions`: dos botones; Guardar horario es el primario. El resultado vive en `.period-result` del período, siempre visible.
- `.time-field input` y fechas: `min-height:44px`, `font-size:14px` (16 px en táctil).
- `.weekday-chips`: 5 columnas L M X J V, chip 44 px; sin S/D.
- No se usan `.quick-pick`, `.quick-block`, `.block-number`, `.break-field` ni `.room-field`; el editor es solo rangos.

### f) Animación sugerida

- `.import-card` con `itemIn` y `:active` `scale(0.99)`; al elegir PDF, el botón puede mostrar un estado “Procesando…” sin bloquear el resto.
- `.detected-card` aparece con `panelIn` (`opacity 0 → 1`, `translateY(6px) → 0`); no animar mientras se procesa.
- `.manual-toggle` rota el chevron al abrir; `.manual-day` entra con `panelIn` y `--i` incremental.
- El `.period-result-value` hace `estimatePulse` solo cuando cambia el número.
- `prefers-reduced-motion`: sin `panelIn`, `estimatePulse` ni escalas.

### g) Riesgos / consideraciones

- **TimeZone/Date:** contar con `Date.UTC` y `getUTCDay`; no usar `new Date('YYYY-MM-DD')` local. El rango es inclusivo.
- **Sábado:** se ignora completo (ayudantías). No agregar S/D a los chips ni al cálculo.
- **Feriados/cancelaciones:** no se detectan; el usuario corrige `held` (Realizadas). El estimado es aproximado.
- **Cambio de horario a mitad de semestre:** un solo `schedule` por ramo; si cambia, se corrige Realizadas. Los períodos con vigencia quedan para una fase futura.
- **PDF escaneado:** OCR puede fallar; vista previa obligatoria y edición manual como respaldo.
- **Nombres con acentos/abreviaturas:** `matchKey` puede no encontrar el ramo; mostrar no encontrados y permitir elegir otro ramo.
- **Múltiples ramos:** no aplicar todo automáticamente; checkboxes por ramo y confirmación.
- **Salas:** `999` se muestra tal cual; no mapear a “Gimnasio” todavía. Los números de 3 dígitos pueden ser falsos positivos; validar contexto.
- **Horas:** el total de horas es informativo; las horas asistidas no se derivan de `attended` agregado.
- **Datos viejos:** normalizar bloques con `breakAfter` a rangos; usar `room` de bloque como fallback de `course.room`; no perder datos.
- **Re-render y foco:** al editar fechas/rangos se reemplaza el innerHTML de `[data-att-box]`; preservar foco o actualizar solo resultados.
- **Safe area:** el footer de acciones debe quedar por encima de la barra inferior; no usar `position:fixed`.

### h) Componente: horario del día (B1 ultra-minimal)

El usuario eligió la dirección **B1** (segmentos sólidos con nodos), pero pide más minimalismo. El componente vive sobre el fondo normal de la vista: **sin gradientes, sin sombras y sin tarjeta envolvente**. Barra de 3–4 px, acento plano, horas pequeñas y aireadas, micro-etiquetas de recreo. Ejemplo base:

`Martes · 08:30–09:30 · recreo 09:30–09:40 · 09:40–10:40 · recreo 10:40–10:50 · 10:50–11:50`

Todas las variantes deben medir **≤40 px** de alto, funcionar a 360 px y en claro/oscuro. En oscuro se usa `--red-fill` plano (no `--red` como fondo grande) para que el acento sea intenso pero discreto.

**B1a · Línea continua con puntos de pausa (recomendada)**

- Una sola línea de 3 px; tramos de clase `--red-fill`; recreos como cortes del mismo track `--surface-muted` con un micro-punto central `--text-muted`; horas debajo de cada borde (inicio/fin) y `10'` bajo cada corte.
- Pros: la más pura y cercana a B1; conserva la secuencia visual, ocupa muy poco alto, no compite con las tarjetas y escala bien a 360.
- Contras: los tiempos quedan apretados si el ancho baja de 360; el recreo no muestra la hora exacta, solo `10'` (se resuelve con `title`/`aria-label`).
- Clases: `.tl-caption`, `.tl1a`, `.tl1a-track`, `.tl1a-seg`, `.tl1a-gap`, `.tl1a-dot`, `.tl1a-times`, `.tl1a-time-group`, `.tl1a-break`, `.tl1a--compact`.

**B1b · Segmentos finos con pausa tipográfica**

- Segmentos separados de 4 px con esquinas de 2 px; entre ellos dos rayitas verticales mínimas y `10 min` debajo; las horas van centradas bajo cada segmento.
- Pros: más aire entre bloques, la pausa se lee como pausa tipográfica, buena legibilidad.
- Contras: los segmentos separados pierden la lectura de “línea continua”; `10 min` ocupa más ancho.
- Clases: `.tl1b`, `.tl1b-track`, `.tl1b-seg`, `.tl1b-pause`, `.tl1b-times`, `.tl1b-time`, `.tl1b-break`.

**B1c · Texto primero, línea de apoyo**

- Las horas son el elemento principal (`.72rem`, `--text`); debajo de cada rango hay un subrayado-segmento de 3 px `--red-fill`; los recreos son huecos con `·10·` en `--text-muted`.
- Pros: máxima legibilidad y tono editorial; no hay barra que compita con el texto; muy alineado con la jerarquía tipográfica de la app.
- Contras: es menos “timeline” y más “lista con subrayado”; el recreo se ve como texto, no como pausa física.
- Clases: `.tl1c`, `.tl1c-flow`, `.tl1c-block`, `.tl1c-time`, `.tl1c-underline`, `.tl1c-gap`.

**B1d · Ghost / quiet**

- Segmentos de 4 px con `--red-soft` + hairline `--red-border`; recreos sin relleno, solo hueco y punto de 4 px `--text-muted`; `10'` mínimo.
- Pros: la variante más silenciosa; casi no ocupa color y se integra al fondo.
- Contras: en claro puede quedar demasiado tenue; el acento pierde presencia y cuesta escanear los bloques.
- Clases: `.tl1d`, `.tl1d-row`, `.tl1d-block`, `.tl1d-seg`, `.tl1d-time`, `.tl1d-gap`, `.tl1d-dot`, `.tl1d-break`.

**Recomendación:** implementar **B1a**. Es la que mejor conserva la idea elegida (línea + nodos) con el mínimo de adornos: sin sombra, sin tarjeta, una línea de 3 px y micro-puntos. A 360 px mantiene los tres bloques y los dos recreos en una sola línea; en oscuro el acento es intenso y plano. B1c queda como alternativa si se prioriza lectura pura; B1d si se busca aún más silencio visual; B1b si se necesita más separación entre bloques.

**Integración en “Horario actual”:** usar B1a en modo compacto (`.tl1a--compact`) dentro de `.current-row`. El nombre del día va a la izquierda y la línea ocupa el resto; para 2 bloques se muestran dos segmentos, un corte con punto y `10'`; para 1 bloque, un solo segmento. Ya no se usa la línea de texto “2 bloques · recreo 09:30”.

**Animación de B1a:** solo los segmentos de clase crecen con `scaleX(0) → scaleX(1)`, `transform-origin:left`, `0.4s var(--ease-out)` y `animation-delay: calc(var(--i, 0) * 60ms)` en cascada. Los micro-puntos de recreo aparecen con fade (`opacity 0 → 1`). Nada más: sin desplazamientos, sin rebotes. En `prefers-reduced-motion: reduce`, sin animación ni delays.

**Accesibilidad:** cada segmento debe exponer “clase de 08:30 a 09:30” y cada recreo “recreo de 10 minutos” con texto visible o `aria-label`/`title`; no depender del color ni del micro-punto. Las horas son texto real, con `font-variant-numeric:tabular-nums`. El componente no es interactivo, así que no necesita foco propio.

**Clases de la recomendada (B1a):**

- `.tl-caption`: “Martes · 3 bloques” en `.62rem`, `--text-soft`.
- `.tl1a`: wrapper columna, gap 4 px.
- `.tl1a-track`: línea de 3 px, radio 999, fondo `--surface-muted`.
- `.tl1a-seg`: tramo de clase `--red-fill`, 3 px.
- `.tl1a-gap`: corte de recreo, 20 px, fondo `--surface-muted`.
- `.tl1a-dot`: micro-punto de 3 px `--text-muted` centrado en el corte.
- `.tl1a-times`: fila de tiempos bajo la línea.
- `.tl1a-time-group`: inicio/fin a los bordes de cada segmento, `.68rem`, `--text-soft`.
- `.tl1a-break`: `10'` `.6rem`, `--text-muted`.
- `.tl1a--compact`: versión para “Horario actual” (gap 18 px, tipografía 0.6/0.54).
- `.current-row .tl1a`: ocupa el espacio restante a la derecha del día.

**Alternativas:** B1b usa `.tl1b-*`; B1c `.tl1c-*`; B1d `.tl1d-*`. Se documentan para implementación, pero no se recomiendan como resumen principal.


---

## 5. Mi Cuenta

### a) Qué existe hoy

`renderAccountView()` muestra header con cerrar sesión, `.account-card` con filas RUT/Modo/Ramos/Versión, banner `.account-warning` o `.account-ok`, secciones `.account-section` (Apariencia y copia local condicional), `.account-actions` con botones planos y un `.account-help` final.

### b) Boceto

```html
<div class="section-nav-header">
  <div>
    <h2 class="section-nav-title">Mi Cuenta</h2>
    <div class="section-nav-sub">Sesión, respaldo y datos personales</div>
  </div>
  <button type="button" class="btn btn-sm" data-action="logout">Cerrar sesión</button>
</div>

<div class="account-hero">
  <div class="account-avatar"><!-- SVG usuario --></div>
  <div class="account-hero-copy">
    <span class="account-eyebrow">Sesión activa</span>
    <h2 class="account-hero-name">Cuenta Utalca</h2>
    <span class="account-hero-sub">12.345.***-*</span>
  </div>
  <span class="badge badge-warn">Modo demo</span>
</div>

<!-- En modo demo usar .account-warning; en modo nube usar .account-ok y el badge correspondiente -->
<div class="account-warning">
  <strong>Modo demo local.</strong> Las cuentas y los ramos se guardan solo en este navegador.
</div>

<section class="account-section is-card">
  <h3 class="account-section-title">Datos de la cuenta</h3>
  <div class="account-card account-list">
    <div class="account-row"><span>RUT</span><strong>12.345.***-*</strong></div>
    <div class="account-row"><span>Modo</span><strong>Demo local</strong></div>
    <div class="account-row"><span>Ramos</span><strong>6</strong></div>
    <div class="account-row"><span>Versión</span><strong>2.119.0</strong></div>
  </div>
</section>

<section class="account-section is-card">
  <h3 class="account-section-title">Apariencia</h3>
  <div class="segmented theme-options" role="group" aria-label="Tema de la aplicación">
    <button type="button" class="segmented-btn active" data-action="set-theme" data-theme-pref="system">Automático</button>
    <button type="button" class="segmented-btn" data-action="set-theme" data-theme-pref="light">Claro</button>
    <button type="button" class="segmented-btn" data-action="set-theme" data-theme-pref="dark">Oscuro</button>
  </div>
  <p class="account-help">Automático sigue el modo claro u oscuro del dispositivo.</p>
</section>

<section class="account-section is-card">
  <h3 class="account-section-title">Respaldo</h3>

  <div class="account-restore-card">
    <div>
      <strong>Hay una copia local de 8 ramos</strong>
      <span>Guardada el 4/12/2026, 10:32</span>
    </div>
    <button type="button" class="btn btn-sm" data-action="restore-backup">Restaurar</button>
  </div>

  <div class="account-actions">
    <button type="button" class="account-action-tile" data-action="export-data">
      <span class="account-action-icon"><!-- SVG --></span>
      <span><b>Exportar respaldo</b><small>Archivo JSON</small></span>
    </button>

    <label class="account-action-tile" for="import-json-input">
      <span class="account-action-icon"><!-- SVG --></span>
      <span><b>Importar respaldo</b><small>Desde un archivo JSON</small></span>
      <input type="file" id="import-json-input" accept="application/json,.json" hidden />
    </label>

    <button type="button" class="account-action-tile" data-action="import-clipboard">
      <span class="account-action-icon"><!-- SVG --></span>
      <span><b>Pegar respaldo</b><small>Desde el portapapeles</small></span>
    </button>

    <button type="button" class="account-action-tile" data-action="reload-cloud">
      <span class="account-action-icon"><!-- SVG --></span>
      <span><b>Recargar desde la nube</b><small>Sincronizar cambios</small></span>
    </button>
  </div>

  <p class="account-help">El respaldo JSON incluye todos tus ramos y notas. Guárdalo antes de cambiar de dispositivo.</p>
</section>

<div class="account-danger-zone">
  <button type="button" class="btn btn-danger-outline btn-block" data-action="delete-all-courses">
    Borrar todos mis ramos
  </button>
</div>
```

En modo demo, el botón final sería “Cargar ramos de ejemplo” (acción actual) y el banner sería `.account-warning`; en modo nube, `.account-ok` y “Recargar desde la nube”.

### c) Notas de estilo

- `.account-hero`: flex, `gap:0.8rem`, `align-items:center`, `padding:1rem`, `border-radius:14px`, `border:1px solid var(--border)`, `background:radial-gradient(circle at 100% 0%, var(--red-soft), transparent 55%), var(--surface)`, `margin-bottom:0.9rem`.
- `.account-avatar`: `52×52px`, `border-radius:16px`, `background:var(--red-fill)`, `color:var(--on-accent)`, icono SVG de 24 px; `flex-shrink:0`.
- `.account-eyebrow`: `.62rem`, 700, mayúsculas, `color:var(--text-muted)`. `.account-hero-name`: `.95rem`, 700. `.account-hero-sub`: `.74rem`, `color:var(--text-soft)`.
- `.account-section.is-card`: `border:1px solid var(--border)`, `border-top:1px solid var(--border)`, `border-radius:12px`, `padding:1rem`, `background:var(--surface)`, `margin-bottom:0.75rem`. El modificador evita el `border-top` suelto actual.
- `.account-section-title`: `.68rem`, 700, mayúsculas, `letter-spacing:0.06em`, `color:var(--red)`, `margin-bottom:0.6rem`.
- `.account-card.account-list`: `padding:0.15rem 0.85rem`, `background:var(--surface-subtle)`, `border-radius:10px`; las filas conservan `.account-row`.
- `.segmented.theme-options`: 3 columnas, mismas reglas que el segmented de importación; `margin-bottom:0.5rem`. `.segmented-btn.active` con `background:var(--surface)`, `color:var(--red)`, `box-shadow:var(--shadow)`.
- `.account-restore-card`: `display:flex`, `justify-content:space-between`, `align-items:center`, `gap:0.6rem`, `padding:0.65rem 0.75rem`, `border:1px solid var(--warn-border)`, `background:var(--warn-soft)`, `border-radius:10px`, `margin-bottom:0.75rem`; `strong` a `.78rem`, `span` a `.7rem` con `color:var(--warn-text)`.
- `.account-actions`: grid 1 columna en móvil, 2 en desktop (ya existe); gap `.5rem`.
- `.account-action-tile`: `display:flex`, `align-items:center`, `gap:0.6rem`, `min-height:58px`, `padding:0.65rem 0.75rem`, `text-align:left`, `border:1px solid var(--border)`, `border-radius:10px`, `background:var(--surface-subtle)`, `color:var(--text-soft)`, `font-family:inherit`, `width:100%`, `cursor:pointer`. `b` a `.8rem` 600 `var(--text)`; `small` a `.69rem` `var(--text-muted)`.
- `.account-action-icon`: `30×30px`, `border-radius:8px`, `background:var(--red-soft)`, `color:var(--red)`, `display:flex;align-items:center;justify-content:center;flex-shrink:0`.
- `.account-danger-zone`: `margin-top:0.5rem`, `padding-top:0.85rem`, `border-top:1px solid var(--border)`.
- `.account-help`: se mantiene; máximo ancho de lectura y `line-height:1.45`.

### d) Animación sugerida

- `.account-hero` con `itemIn`; las `.account-section` con `itemIn` y `--i` 1–3; `.account-actions` y `.account-danger-zone` con `--i` 4–5.
- `.account-action-tile:active`: `scale(0.98)`; hover fino: `border-color:var(--red-border)` y `background:var(--surface)`.
- `.account-restore-card` puede entrar con un `itemIn` más un borde que pasa de `var(--warn-border)` a `var(--warn)` durante 300 ms, solo al montar.
- `.segmented-btn.active` transiciona color/fondo con `var(--motion-fast)`; `prefers-reduced-motion` desactiva entradas y escalas.

### e) Riesgos / consideraciones

- **Modo demo vs nube:** el hero y el banner cambian de texto y color; no hardcodear “Supabase” en el badge, usar `modeLabel`.
- **Copia local condicional:** `.account-restore-card` solo aparece si `canRestoreBackup`; no dejar un hueco reservado.
- **Etiquetas largas:** “Recargar desde la nube” y “Pegar respaldo desde portapapeles” deben envolver; `min-width:0`.
- **Acción destructiva:** “Borrar todos mis ramos” separada al final y con confirmación actual; no mezclarla con las acciones de respaldo.
- **Inputs file:** el `label` debe seguir funcionando como botón; conservar `for` e IDs.
- **Safe area:** el último botón no debe quedar debajo de la barra inferior; el padding de `body` ayuda, pero agregar margen inferior a `.account-danger-zone`.

---

## 6. Ramo completo en contexto: piezas existentes reestilizadas

**No son funciones nuevas.** El footer de unidad, la caja Acumulativa, los botones globales de Unidad / Acumulativa / Asistencia / Mínimo y el FAB ya existen. Aquí se muestran dentro de la vista completa de un ramo, en lectura y en edición, para comprobar que el reestilizado convive con el título, los KPIs, las tarjetas `.ro-eval-card` y las sub-notas. No se agrega una tarjeta de asistencia nueva ni se duplica el menú de acciones.

### a) Qué existe hoy

- `renderAcumBoxInner()` usa varios estilos inline; el wrapper `.acum-box` solo aparece si `acumOpcional.enabled`.
- La fila de acciones de unidad existe solo en edición: `.ed-unit-footer` con “+ Evaluación” y “Eliminar Unidad”. En lectura no hay footer.
- Las acciones globales (“+ Agregar Unidad”, “Acumulativa”, “Asistencia”, “Mínimo”) están en un `div` con estilos inline.
- `renderAttendanceBoxInner()` pertenece al detalle de asistencia; no se propone insertarlo aquí.

### b) Boceto en contexto

Vista de lectura, estructura completa:

```html
<div class="course-detail-view">
  <div class="section-nav-header">
    <button type="button" class="btn btn-sm" data-action="back-to-promedios">
      <!-- SVG arrow-left --> Volver
    </button>
    <div class="section-nav-actions">
      <button type="button" class="btn btn-sm" data-action="open-course-attendance" data-course-id="...">
        <!-- SVG calendar --> Asistencia
      </button>
      <button type="button" class="btn btn-sm btn-red" data-action="toggle-course-edit" data-course-id="...">
        <!-- SVG pencil --> Editar
      </button>
    </div>
  </div>

  <h2 class="course-detail-title">Fundamentos de Psicoterapia I</h2>
  <div class="course-room"><!-- SVG door --> <span>Sala 802</span></div>

  <div class="course-kpi-row">
    <div class="kpi-item">
      <span class="kpi-label">Nota actual</span>
      <span class="kpi-val is-ok">5.8</span>
      <span class="kpi-note">Meta 3.95 · 70% evaluado</span>
    </div>
    <div class="kpi-item">
      <span class="kpi-label">Nota necesaria</span>
      <span class="kpi-val is-ok">3.2</span>
      <span class="kpi-note">En el 30% pendiente</span>
    </div>
  </div>

  <div class="ro-unit">
    <div class="ro-unit-head">
      <div class="ro-unit-title-row">
        <span>Módulo I: Investigación</span>
        <span class="ro-unit-weight">Peso: 50%</span>
      </div>
      <div class="ro-unit-badges">
        <span class="badge badge-ok">100%</span>
        <span class="badge badge-neutral">Exigible ≥ 3.95</span>
        <span>Ponderado: <strong>29.0</strong></span>
      </div>
    </div>

    <div class="ro-cards">
      <div class="ro-eval-card">
        <div class="ro-eval-top">
          <div class="ro-eval-title">
            <div class="ro-eval-name">Informe de investigación</div>
            <div class="ro-eval-date">12 abr</div>
          </div>
        </div>
        <div class="ro-stats">
          <div class="ro-stat"><small>Peso</small><b>50%</b></div>
          <div class="ro-stat pass"><small>Nota</small><b>6.0</b></div>
        </div>
      </div>

      <div class="ro-eval-card">
        <div class="ro-eval-top">
          <div class="ro-eval-title">
            <div class="ro-eval-name">Presentación</div>
            <div class="ro-eval-date">26 abr</div>
          </div>
          <button type="button" class="ro-plus" aria-label="Ocultar sub-notas">
            <!-- SVG minus -->
          </button>
        </div>
        <div class="ro-stats">
          <div class="ro-stat"><small>Peso</small><b>50%</b></div>
          <div class="ro-stat pass"><small>Nota</small><b>5.7</b></div>
        </div>
        <div class="ro-subnotes">
          <div class="ro-subrow">
            <span class="ro-subname">Avance 1</span>
            <span class="ro-subpct">16.7%</span>
            <span class="ro-subgrade grade-pass">6.2</span>
            <span></span>
          </div>
          <!-- Avance 2 y Avance 3 -->
        </div>
      </div>
    </div>

    <div class="ro-unit-footer is-read">
      <div class="ro-unit-actions">
        <button type="button" class="ro-unit-action ro-unit-action--accent" data-action="add-eval" data-course-id="..." data-unit-id="...">
          <!-- SVG plus --> Evaluación
        </button>
        <button type="button" class="ro-unit-action" data-action="toggle-unit-menu" data-target="...">
          <!-- SVG dots --> Acciones
        </button>
      </div>
      <span class="ro-unit-foot-meta">Peso: 50%</span>
    </div>
  </div>

  <div class="ro-unit">
    <!-- Módulo II: Clínica, con Examen final pendiente y Control de lectura -->
  </div>

  <div class="acum-box is-active" data-acum-box="...">
    <div class="acum-head">
      <span class="acum-icon"><!-- SVG file-text --></span>
      <div class="acum-head-copy">
        <span class="acum-title">Acumulativa opcional</span>
        <span class="acum-sub">70% presentación + 30% examen</span>
      </div>
      <span class="badge badge-neutral">30%</span>
    </div>
    <div class="acum-body">
      <div class="acum-grade-row">
        <span class="acum-grade-label">Nota examen</span>
        <span class="grade-ro grade-pass">5.5</span>
      </div>
      <p class="acum-msg">Con la presentación en <strong>5.8</strong>, la Acumulativa te deja en <strong>5.7</strong> final.</p>
    </div>
  </div>

  <div class="course-tools">
    <button type="button" class="course-tool" data-action="add-unit"><!-- SVG layers --> Unidad</button>
    <button type="button" class="course-tool is-active" data-action="toggle-acum"><!-- SVG percent --> Acumulativa</button>
    <button type="button" class="course-tool" data-action="toggle-attendance"><!-- SVG calendar --> Asistencia</button>
    <button type="button" class="course-tool" data-action="toggle-passmark"><!-- SVG sliders --> Mínimo 3.95</button>
  </div>
</div>
```

Vista de edición: mismo esqueleto y contenido, con estos cambios:

- Sala: bajo el título, `.course-room` muestra “Sala 802”; en edición pasa a `.course-room.is-editing` con `.course-room-input` (borde inferior dashed, 44 px táctil). `999` se muestra tal cual y no se mapea todavía.
- Título de unidad: `.unit-title-edit.ed-unit-title` contenteditable + `.unit-weight-box` con input de peso.
- Tarjetas: `.ro-eval-card.ed-eval-card`; nombre `.ed-eval-name` contenteditable + `.ed-pencil`; peso y nota con `.ed-input` / `.ed-input-wrap`; menú `.ed-menu` 2×2 reutilizado con “Subdividir %” y “Borrar”.
- Sub-notas: `.sub-evals-container` con `.sub-eval-row`; nombres editables y `.grade-input.sub-grade-input` por sub-nota.
- Footer de unidad: “+ Evaluación” visible y “Eliminar Unidad” en danger.
- Acumulativa: el valor `.grade-ro` se reemplaza por `.ed-input` dentro de `.ed-input-wrap`; misma tarjeta.
- Acciones globales `.course-tools` y FAB `.ed-done-fab` (“Listo” con SVG check). El FAB solo aparece en edición.
- El menú de lectura “Acciones” reutiliza el `.ed-menu-grid` existente; no se crea un menú nuevo.

### c) Notas de estilo

- **No se rediseñan** `.ro-unit`, `.ro-unit-head`, `.ro-cards`, `.ro-eval-card`, `.ro-stats`, `.ro-subnotes` ni `.sub-evals-container`: ya son el lenguaje nuevo. Este apartado solo confirma que las piezas de abajo conviven con ellos.
- `.course-room`: línea sutil bajo el título, `inline-flex`, gap 6 px, `min-height:32px` (44 px en edición), `.7rem`, `var(--text-muted)`; icono SVG de puerta de 14 px. En edición, `.course-room-input` de 52 px con borde inferior dashed y `font-size:.7rem`; `999` se muestra igual.
- `.ro-unit-footer`: flex space-between, wrap, gap 8 px, padding 10–14 px, borde superior `var(--border)`, fondo `var(--surface-subtle)`. `.is-read`: fondo transparente y borde superior simple; sin caja extra.
- `.ro-unit-actions`: flex wrap, gap 6 px. `.ro-unit-action`: `min-height:44px`, padding `0.3rem 0.55rem`, sin borde, radio 8 px, fondo transparente, texto `.72rem` 600, icono SVG 16 px. `.ro-unit-action--accent` `var(--red)`; `--danger` `var(--danger)`.
- `.ro-unit-add`: conserva `.btn .btn-sm`; borde `var(--red-border)` y texto `var(--red)`.
- `.ro-unit-foot-meta`: `.68rem`, `var(--text-muted)`.
- `.acum-box`: fondo `var(--surface-subtle)`, borde `var(--red-border)`, borde izquierdo 3 px `var(--red-fill)`, radio 12 px, padding 14–16 px, `margin-bottom:0.9rem`.
- `.acum-head`: flex, gap 8 px, align center; `.acum-icon` 30×30 px, radio 9 px, `var(--red-soft)`/`var(--red)`, SVG 20 px. `.acum-title` `.82rem` 600 `var(--red)`; `.acum-sub` `.68rem` `var(--text-muted)`.
- `.acum-body`: columna gap 6 px. `.acum-grade-row` flex space-between; `.acum-grade-label` `.75rem` 600 `var(--text-soft)`. `.acum-grade-row .ed-input-wrap`: `min-height:44px`, `min-width:64px`, borde inferior dashed `var(--border-strong)` para indicar edición sin caja. `.acum-msg` `.76rem`, `line-height:1.45`, `var(--text-soft)`.
- `.course-tools`: grid 2 columnas en móvil, 4 en desktop; gap 6 px; borde superior y padding-top 12 px.
- `.course-tool`: `min-height:44px`, borde `var(--border)`, radio 10 px, fondo `var(--surface-subtle)`, texto `.72rem` 600, icono SVG 16 px, flex centrado. `.is-active`: borde `var(--red-border)`, fondo `var(--red-soft)`, texto `var(--red)`.
- `.ed-input` táctil: en `@media (pointer: coarse)`, `.ro-stat`/`.ed-input-wrap` deben dar `min-height:44px`; el input sigue sin caja pero con área de toque amplia.
- Mantener `.ed-menu-grid` 2×2 y `.ed-done-fab`; corregir `--card-2` en `.ed-menu-tile` por `var(--surface-raised)`.
- El mockup de la preview usa contenido realista de 2 unidades, una evaluación subdividida en 3 sub-notas y una evaluación pendiente, para probar el alto y la jerarquía reales.

### d) Animación sugerida

- `.ro-unit`, `.acum-box` y `.course-tools` entran con `itemIn`/`tileIn` y `--i` incremental; tope 6.
- `.ed-menu:not([hidden])` entra con `menuIn` (`opacity 0 → 1`, `translateY(-4px)`, `scale(0.99)`, `.18s var(--ease-out)`).
- El FAB conserva `edFabIn` y el offset móvil `bottom: calc(74px + env(safe-area-inset-bottom))`; respeta `prefers-reduced-motion`.
- `:active` en `.course-tool` y `.ro-unit-action` con `scale(0.97)`.
- No reanimar `.ro-unit` ni `.acum-box` en cada `refreshCourseComputedUI`; solo al entrar a la vista o al abrir/cerrar un menú.

### e) Riesgos / consideraciones

- **Lectura vs edición:** hoy “+ Evaluación” y “Eliminar Unidad” solo existen en edición. En lectura se deja “+ Evaluación” visible y lo demás dentro de “Acciones”; las acciones destructivas se confirman.
- **Unidad única:** “Eliminar Unidad” solo aplica con más de una unidad; ocultar o deshabilitar en caso contrario.
- **Acumulativa pendiente:** el mensaje cambia según `isComplete`, `neededInAcum` y `finalWithAcum`; soportar 3 estados sin cambiar el alto de la caja.
- **Sala en `course.room`:** no volver a guardar `room` dentro de cada bloque. Si existen datos de una ronda anterior con `room` en `schedule`, leerlos como fallback y mostrar `course.room` cuando exista; no romper la vista.
- **Sin tarjeta de asistencia nueva:** no agregar `.att-inline` en el detalle de notas; el acceso sigue en el header. Esto evita prometer una función que no existe.
- **Contenido largo:** dos unidades con varias evaluaciones y sub-notas hacen la vista larga; el mockup de la preview debe mantener el orden título → KPI → unidades → Acumulativa → acciones, sin mover piezas.
- **Re-render y foco:** `data-acum-box` se reemplaza por innerHTML; evitar animaciones en cada refresco y preservar el foco del input.
- **Token faltante:** `.ed-menu-tile` usa `var(--card-2)`, no definido en `:root`; corregir a `var(--surface-raised)`.
- **Safe area:** el FAB y el último `.course-tool` deben quedar libres de la barra inferior y del home indicator.

---

## 7. Cambios CSS nuevos propuestos

### Layout y navegación

- `.section-nav-actions`: agrupa botones del header con wrap y alineación; reemplaza `div` con `style="display:flex..."`.
- `.home-hero`: contenedor del bloque de bienvenida/resumen de Inicio.
- `.home-hero-copy`, `.home-eyebrow`, `.home-hero-title`, `.home-hero-sub`: jerarquía tipográfica del hero.
- `.home-hero-stat`, `.home-hero-value`, `.home-hero-label`: promedio destacado del hero.
- `.home-summary-grid`, `.home-summary-card`: tres KPIs compactos de Inicio; `.is-danger` para alertas.
- `.home-section-head`, `.home-section-title`, `.home-section-hint`: separador de “Accesos rápidos”.
- `.home-grid`, `.home-tile`: grilla y tarjeta de acceso de Inicio.
- `.segmented`, `.segmented-btn`: control segmentado reutilizable para importación (2 columnas) y tema (3 columnas); `.active` para la opción seleccionada.
- `.icon-box`: caja de 30×30 px, radio 9 px, fondo `var(--red-soft)`, color `var(--red)`; contiene SVG de 20 px. `.icon-box--sm` 28×28 px con SVG de 20 px; `.icon-box--lg` 32×32 px con SVG de 22 px.
- `.btn-icon`: SVG de 18 px dentro de `.btn`, alineado con el texto; reemplaza flechas, check, X, dots y demás símbolos.
- `.field-label`: etiqueta superior de formularios y paneles, `.64rem`, 700, mayúsculas, `var(--text-muted)`.
- `.btn-block`: botón de ancho completo con altura táctil.
- `.course-detail-view`: wrapper opcional de la vista completa de ramo; agrupa header, título, KPIs, unidades y piezas inferiores sin cambiar estilos.

### Listas

- `.ramo-list`: contenedor vertical de tarjetas de ramo.
- `.ramo-tile`: tarjeta de ramo; `.is-ok`/`.is-danger` para estado; `.ramo-tile--att` para asistencias.
- `.ramo-tile-main`: área táctil principal de la tarjeta (reset de botón).
- `.ramo-grade`, `.ramo-grade--att`: bloque de nota/porcentaje; usa `.grade-pass`/`.grade-fail` con colores token.
- `.ramo-tile-body`, `.ramo-tile-name`, `.ramo-tile-meta`, `.ramo-tile-badges`, `.ramo-tile-official`: contenido y metadatos.
- `.ramo-room`: línea sutil de sala en la tarjeta (`Sala 802` o `999`), icono SVG de 12 px, `.68rem` `var(--text-muted)`; no participa del cálculo.
- `.ramo-progress`, `.ramo-progress > span`: barra de avance; `.is-ok`, `.is-fail`, `.is-att`.
- `.ramo-chevron`: indicador de navegación.
- `.ramo-delete-btn`: eliminar en modo edición, con área táctil de 44 px.
- `.list-tools`, `.tool-pill`: acciones secundarias de Asistencias (captura/PDF y pegar texto).
- `.empty-state`, `.empty-state-icon`, `.empty-state-title`, `.empty-state-text`, `.empty-state-actions`: estados vacíos de ambas listas.
- `.ramo-list.is-editing`: activa la visibilidad de `.ramo-delete-btn` y el padding derecho.

### Agregar Ramo

- `.import-segmented`: modificador del segmented para 2 métodos: Captura / PDF y Pegar texto.
- `.import-panel`: panel de método; se muestra/oculta con `hidden`.
- `.upload-tile--primary`: variante acentuada del tile de captura.
- `.upload-icon`, `.upload-title`, `.upload-sub`: caja de icono de 32×32 px con SVG de 20 px, título y subtítulo del upload tile.
- `.paste-panel`: tarjeta del método “Pegar texto”, fondo `var(--surface-subtle)`, radio 12 px, padding 12–14 px.
- `.paste-textarea`: área de texto del método pegar, `min-height:150px`, fondo `var(--surface)`, `font-size:16px` en móvil.
- `.import-hint`: texto auxiliar bajo las acciones de importación.
- **No se proponen** `.form-card`, `.form-field`, `.form-row` ni cambios al handler `new-course`.

### Asistencia

- `.att-summary`: variante de `.course-kpi-row` para el detalle de asistencia.
- `.att-state`: estado textual (“Al día”/“En riesgo”).
- `.att-card`: modificador de `.attendance-box`; `.is-ok`/`.is-risk` para borde y color.
- `.att-head`, `.att-title`, `.att-sub`: cabecera interna de la caja.
- `.att-progress`, `.att-progress > span`: barra de asistencia.
- `.att-setup`: contenedor sin caja propia, columna gap 12–14 px; agrupa período, importación y resumen.
- `.period-card`, `.period-head`, `.period-copy`, `.period-eyebrow`, `.period-range`: tarjeta compacta de período con icono de calendario, resumen “9 mar 2026 – 3 jul 2026” y badge de semanas.
- `.period-dates`, `.date-pill`: fila de dos date-pills con label “Inicio”/“Fin”; input date sin borde, `min-height:48px`, `font-size:14px` (16 px táctil).
- `.period-result`, `.period-result-value`, `.period-result-hours`: resultado destacado “≈ N clases”, badge de bloques/semana y horas; `font-variant-numeric:tabular-nums`.
- `.weekday-chips`, `.weekday-chip`: grilla de **5 columnas** para L M X J V; chip `min-height:44px`, radio 8 px; `.active` con `var(--red-soft)`, `var(--red-border)` y `var(--red)`. Sábado y domingo no se renderizan.
- `.import-card`, `.import-copy`, `.import-title`, `.import-sub`, `.import-action`: tarjeta principal “Importar horario (PDF)” con icon-box de 32 px, copy y botón.
- `.detected-card`, `.detected-head`, `.detected-title`, `.detected-row`, `.detected-copy`, `.detected-edit`, `.detected-actions`, `.detected-count`: vista previa de detección; checkbox por ramo, nombre y meta, botón Editar para ajustar días y acción Aplicar.
- `.current-schedule`, `.current-head`, `.current-title`, `.current-row`: resumen compacto del horario ya aplicado; día, rango y recreo derivado.
- `.manual-toggle`, `.manual-summary-text`: fila colapsada “Configurar manualmente” con resumen a la derecha y chevron.
- `.manual-period-card`, `.manual-day`, `.manual-day-head`, `.manual-range`, `.time-field`, `.time-sep`, `.manual-break`, `.manual-add`, `.manual-actions`: editor simplificado; un rango por día, “+ Otra hora”, recreo automático y resultado dentro del período.
- `.att-basis`: fila con badge “Base: realizadas” o “Base: estimación” y texto de apoyo.
- `.att-hint`: nota auxiliar sobre 60 min, recreos, importación, feriados, cancelaciones y “Realizadas”.
- `.attendance-controls`, `.att-btn`, `.att-mini-field`: se conservan; `.attendance-inputs-row` pasa a 2 columnas (Asistidas, Realizadas).
- `.att-advice`: bloque de consejo; `.is-ok`/`.is-risk`.
- `.att-actions`: footer de acciones secundarias.
- **No se propone** `.att-inline` en el detalle de notas: la asistencia se consulta desde el botón del header o desde su vista propia.

### Componente horario del día

- **Recomendada B1a:** `.tl-caption`, `.tl1a`, `.tl1a-track`, `.tl1a-seg`, `.tl1a-gap`, `.tl1a-dot`, `.tl1a-times`, `.tl1a-time-group`, `.tl1a-break`, `.tl1a--compact`. Reemplaza la nota de texto del día en `.current-row`.
- **Alternativa B1b:** `.tl1b`, `.tl1b-track`, `.tl1b-seg`, `.tl1b-pause`, `.tl1b-times`, `.tl1b-time`, `.tl1b-break`.
- **Alternativa B1c:** `.tl1c`, `.tl1c-flow`, `.tl1c-block`, `.tl1c-time`, `.tl1c-underline`, `.tl1c-gap`.
- **Alternativa B1d:** `.tl1d`, `.tl1d-row`, `.tl1d-block`, `.tl1d-seg`, `.tl1d-time`, `.tl1d-gap`, `.tl1d-dot`, `.tl1d-break`.
- `.current-row .tl1a`: ocupa el espacio restante a la derecha del día en “Horario actual”.
- Las horas son texto real con `font-variant-numeric:tabular-nums`; los recreos deben llevar `title`/`aria-label` “Recreo de 10 minutos”. En 360 px, B1a debe caber en una línea con 3 bloques; si no, reducir tipografía o mover horas debajo.

### Mi Cuenta

- `.account-hero`, `.account-avatar`, `.account-hero-copy`, `.account-eyebrow`, `.account-hero-name`, `.account-hero-sub`: cabecera de cuenta.
- `.account-section.is-card`: sección con tarjeta propia en lugar de solo `border-top`.
- `.account-list`: variante de `.account-card` para las filas.
- `.account-restore-card`: aviso de copia local con acción de restaurar.
- `.account-action-tile`, `.account-action-icon`: botones de respaldo con icono y descripción.
- `.account-danger-zone`: separación de la acción destructiva.

### Detalle de ramo en contexto

- `.course-room`: línea sutil bajo el título del ramo (`Sala 802` o `999`), icono SVG de 14 px, `.7rem` `var(--text-muted)`; en edición `.is-editing` y `.course-room-input` con borde inferior dashed.
- `.ro-unit-footer`: fila de acciones de unidad; `.is-read` para lectura. Se usa dentro del `.ro-unit` real, después de `.ro-cards`.
- `.ro-unit-actions`, `.ro-unit-action`, `.ro-unit-action--accent`, `.ro-unit-action--danger`: botones de unidad.
- `.ro-unit-foot-meta`: peso/estado a la derecha del footer.
- `.acum-head`, `.acum-icon`, `.acum-head-copy`, `.acum-title`, `.acum-sub`, `.acum-body`, `.acum-grade-row`, `.acum-grade-label`, `.acum-msg`: estructura interna de la caja acumulativa; en lectura usa `.grade-ro`, en edición `.ed-input-wrap`.
- `.course-tools`, `.course-tool`: acciones globales del ramo en grilla 2×2 móvil / 4 desktop, al final de la vista completa.
- No se agregan clases para `.ro-unit`, `.ro-eval-card`, `.ro-stats` ni `.ro-subnotes`: ya existen y se mantienen; el contexto se arma con esos bloques + footer + Acumulativa + `.course-tools` + `.ed-done-fab`.

### Utilidades y correcciones

- `.text-danger`, `.text-ok`, `.text-warn`, `.text-muted`: reemplazan `style="color:var(--...)"` repetidos y mantienen el token.
- `.is-ok`, `.is-danger`, `.is-risk`, `.is-active`: estados semánticos reutilizables (si no colisionan con clases existentes).
- `@keyframes tileIn`: entrada de tarjetas con desplazamiento y escala leve.
- `@keyframes menuIn`: apertura de `.ed-menu`.
- `@keyframes panelIn`: aparición de `.detected-card`/`.manual-day`, cambio de pestaña/panel en Agregar Ramo y preview.
- `@keyframes barGrow`: crecimiento de barras de progreso/asistencia con `transform: scaleX`.
- `@keyframes estimatePulse`: fade corto del total estimado cuando cambia el número (`opacity .55 → 1`, `translateY(2px) → 0`).
- Corrección: `.ed-menu-tile { background: var(--surface-raised); }` en lugar de `var(--card-2)`.
- Corrección de oscuro: en rellenos de acento nuevos (FAB, avatar, barras, pills activas) usar `var(--red-fill)` con `var(--on-accent)`; reservar `var(--red)` para texto e iconos pequeños. Si el `--red` oscuro se percibe salmón, ajustar el token a un rojo más saturado (por ejemplo `#ff2f45`) y recalcular `--red-soft`/`--red-border`; no tocar los componentes.
- Corrección táctil: `@media (pointer: coarse) { .ed-input, .ed-input-wrap, .ro-stat { min-height: 44px; } }` y revisar que `.ro-stat` no recorte el input.
- Actualizar `applyStagger()` para incluir `.home-hero`, `.home-summary-card`, `.home-tile`, `.ramo-tile`, `.import-panel`, `.account-hero`, `.account-action-tile`, `.att-summary`, `.att-card`, `.period-card`, `.import-card`, `.detected-card`, `.current-schedule`, `.tl1a`, `.tl1a-seg`, `.tl1a-gap`, `.manual-day`, `.acum-box`, `.ro-unit`, `.course-tools`; tope de índice 6–7.
- Añadir los nuevos selectores a los bloques `@media (prefers-reduced-motion: reduce)` para desactivar `tileIn`, `menuIn`, `panelIn`, `barGrow`, `estimatePulse` y las transiciones de escala.
- Regla de iconos: ningún SVG usa emoji ni relleno; `stroke="currentColor"`, `stroke-width` 1.8–2, `stroke-linecap="round"`, `stroke-linejoin="round"`. El tamaño se controla por CSS (`.icon-box svg`, `.btn-icon`).
