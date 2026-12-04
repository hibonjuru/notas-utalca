# Notas Utalca · GitHub Pages + Supabase

Esta carpeta es la versión para **GitHub Pages + Supabase**. Es una copia separada:
el proyecto original de Netlify (`..\Organizador`) **no fue modificado**.

## Qué incluye

- Login y registro con **RUT sin dígito verificador** + contraseña.
- Sesión persistente y cierre de sesión.
- Datos por usuario en Supabase (JSONB) con **RLS**.
- Caché local por usuario y guardado remoto con detección simple de conflictos.
- Sincronización automática: Realtime de Supabase si está habilitado y polling cada 4 segundos como respaldo.
- Respaldo manual: exportar/importar JSON.
- Modo **demo local** para probar la app sin crear un proyecto Supabase.
- Sin la vista de sincronización por QR/código; eso lo reemplaza la cuenta.
- Sin Service Worker: el modo de uso es online, con Supabase como fuente de verdad.

## Probar ahora mismo (modo demo)

No necesitas Supabase para ver la app funcionando:

```bash
cd C:\Users\SexPC\Documents\Utalca\OrganizadorGitHub
python -m http.server 8080
```

Abre `http://localhost:8080/`.

- Crea una cuenta con un RUT de 6 a 8 dígitos (sin DV) y una contraseña de 8+ caracteres.
- Las cuentas demo quedan en el `localStorage` de ese navegador.
- En modo demo puedes cargar los ramos de ejemplo desde **Mi Cuenta**.

Para cuentas reales, conecta Supabase desde el botón **Conectar con Supabase** en la pantalla de login.

## Configurar Supabase

1. Crea un proyecto en <https://supabase.com>.
2. En **Authentication → Providers → Email**:
   - Desactiva **Confirm email** (los emails internos son sintéticos).
   - Configura **Site URL** con tu URL de GitHub Pages, por ejemplo:
     `https://hibonjuru.github.io/notas-utalca/`
   - En **Redirect URLs** agrega `https://hibonjuru.github.io/notas-utalca/**` y `http://localhost:*`.
3. Abre **SQL Editor** y ejecuta completo `supabase/schema.sql`.
4. Copia el **Project URL** y la **anon public key** desde **Project Settings → API**.
5. Pégalos en la pantalla de login → **Conectar con Supabase**.
   También puedes dejarlos fijos en `cloud-config.js`:

```js
window.NOTAS_CLOUD_CONFIG = {
  url: 'https://TU-PROYECTO.supabase.co',
  anonKey: 'TU_ANON_PUBLIC_KEY',
  emailDomain: 'alumnos.utalca.cl'
};
```

La `anon key` es pública por diseño. **Nunca** pongas la `service_role` en el frontend.

### Cómo funciona el RUT

- Se normaliza a 6–8 dígitos, sin DV.
- Se mapea a un email interno determinista: `rut12345678@alumnos.utalca.cl`.
  Ese correo no se envía ni se muestra; Supabase solo lo usa como identificador de Auth.
  El dominio debe tener registros MX porque Supabase valida el correo al registrar.
- El RUT se guarda en `profiles` y se muestra enmascarado en **Mi Cuenta**.

### Limitaciones actuales

- **Vienes de Netlify:** `localStorage` no se comparte entre dominios distintos. Antes de dejar de usar Netlify, entra allá y usa **Respaldo de Datos → Exportar JSON**; luego importa ese archivo en GitHub Pages desde **Mi Cuenta → Importar respaldo JSON**.
  Si el botón viejo no descarga el archivo (usa `navigator.share` en iPhone), puedes usar **Copiar Código Sync** o el botón **Copiar** de la hoja de compartir, y luego en GitHub Pages usar **Mi Cuenta → Pegar respaldo desde portapapeles**.
  En PC también puedes abrir la consola del navegador en Netlify y ejecutar:
  `copy(localStorage.getItem('utalca_organizador_v4'))`
  y guardar el texto como un archivo `.json`.
- Sin DV no se puede validar el dígito verificador; solo el largo.
- No hay recuperación automática de contraseña porque no se pide email real.
  Si olvidas la contraseña, el administrador debe restablecerla desde Supabase.
- No hay eliminación de cuenta desde la UI; sí “borrar todos mis ramos”.
- No hay offline real para cuentas Supabase. La app necesita internet para
  iniciar sesión y sincronizar, pero una vez cargada sigue funcionando con la
  caché local. El lector de PDF (`vendor/pdf.min.js` + worker) y el script de
  OCR (`vendor/tesseract.min.js`) se sirven desde el propio sitio con fallback
  a CDN; el worker de OCR y los datos de idioma siguen bajando del CDN de
  Tesseract.
- El estado se guarda completo como JSONB. Si dos dispositivos editan exactamente al mismo tiempo
  puede aparecer un conflicto; se avisa y se puede recargar desde la nube. La app intenta aplicar
  automáticamente los cambios remotos cuando no hay ediciones locales pendientes.

### Sincronización automática

La app escucha cambios de `user_state` y además consulta la nube cada 4 segundos. También
sincroniza al volver a la app o al enfocar la ventana.

Para que la actualización sea instantánea, habilita Realtime para la tabla. El bloque 7 de
`supabase/schema.sql` ya lo hace; si ya ejecutaste el esquema antes, puedes correr solo:

```sql
alter publication supabase_realtime add table public.user_state;
```

Si no lo haces, igual funciona con polling cada 4 segundos.

## Publicar en GitHub Pages

El repositorio vive en <https://github.com/hibonjuru/notas-utalca> y publica
automáticamente con GitHub Pages en la rama `main`.

```bash
git init -b main
git add .
git commit -m "feat: GitHub Pages + Supabase auth"
git remote add origin https://github.com/hibonjuru/notas-utalca.git
git push -u origin main
```

En GitHub:

1. **Settings → Pages**.
2. **Source:** Deploy from a branch.
3. **Branch:** `main` / `(root)`.
4. Guardar y esperar el deploy.
5. Abrir `https://hibonjuru.github.io/notas-utalca/`.

El archivo `.nojekyll` evita que GitHub Pages procese el sitio con Jekyll.
Las rutas del proyecto son relativas, así que funcionan bajo el subpath del repo.

### Cache de GitHub Pages y checklist de release

GitHub Pages puede cachear assets por algunos minutos. Los scripts y estilos
llevan `?v=N`; cuando cambies `app.js` o `styles.css`, sube ese número en
`index.html` para forzar la recarga. Antes de publicar una versión:

1. Bump `APP_VERSION` en `app.js` y el `?v=` de `app.js`/`styles.css` en `index.html`.
2. Si cambió el userscript, bump `@version` **y** `SCRIPT_VERSION` en
   `utalmatico-sync.user.js`; luego corre `node tools/check-userscript.js --write`
   para regenerar `utalmatico-sync.meta.js`.
3. Corre los tests: `node test_app.js`, `node test_userscript.js`,
   `node tools/check-userscript.js`.
4. Commit, push y verifica el live unos 40 segundos después:
   el HTML debe referenciar los `?v=` nuevos y el `app.js` remoto debe contener
   los cambios.

## Tests

```bash
node test_app.js           # motor, parser, sub-notas y simulaciones
node test_userscript.js    # parser Utalca y helpers del userscript
node tools/check-userscript.js          # sincronía de versiones userscript/meta
node --check app.js && node --check auth_utils.js && node --check cloud.js
node --check auth.js && node --check theme.js && node --check utalmatico-sync.user.js
```

El workflow `.github/workflows/tests.yml` ejecuta todo esto en cada push/PR.

## Copia local de seguridad

Además de la copia por usuario, la app guarda en el navegador la última versión
que tenía ramos. Si borras todos tus ramos por error, en **Mi Cuenta** aparecerá
**Restaurar copia de N ramos**. Esa copia vive solo en ese navegador; para mover
datos entre dispositivos usa **Exportar respaldo JSON**.

La página `recuperar.html` permite revisar y descargar las copias locales de un
navegador sin iniciar sesión ni modificar nada.

## Sincronizar con Utalmático (iPhone)

El script `utalmatico-sync.user.js` extrae las notas desde la página de Utalmático
sin API ni credenciales: se ejecuta en Safari con tu sesión abierta.

### Instalación en iPhone

1. Instala **Userscripts** desde la App Store y ábrela una vez.
2. Actívala en **Ajustes → Safari → Extensiones → Userscripts**.
   En **Permisos**, elige **Todos los sitios web → Permitir** (o al menos
   permite `inet.utalca.cl` y `condor2.utalca.cl`).
3. En Safari abre:
   `https://hibonjuru.github.io/notas-utalca/utalmatico-sync.user.js`
4. Toca **aA → Userscripts**. Debe aparecer el aviso **Install / Instalar**;
   tócalo y confirma.
5. Vuelve a abrir Utalmático y comprueba en **aA → Userscripts** que el script
   aparece activo, idealmente con la etiqueta `sub` (se está ejecutando dentro
   del frame del portal).

En macOS también puedes usar **+ → New Remote** desde la app de Userscripts.

### Actualizar

El script trae `@updateURL`, así que cuando publiquemos una versión nueva:

1. Abre **aA → Userscripts**.
2. Toca el icono de **descarga / actualización** y luego **Check Updates**.
3. Si aparece una versión nueva, toca **Update** junto al script.

Si lo instalaste antes de la v0.1.13, instala una vez más la versión actual desde
la URL de arriba; de ahí en adelante las actualizaciones se hacen con
**Check Updates** y no hace falta reinstalar a mano.

### Uso

1. Abre Utalmático → **Notas Parciales** (la lista de ramos).
2. Toca **Sincronizar con Notas Utalca**.
3. Espera a que lea cada ramo y toca **Copiar JSON**.
4. Abre Notas Utalca → **Mi Cuenta** → **Pegar respaldo desde portapapeles**.
5. Confirma la **fusión**: conserva tus datos manuales y actualiza notas y
   porcentajes. La **nota final oficial** se muestra aparte, sin mezclarse con
   el cálculo de la app.

Si el portal no permite leer los detalles desde la lista, abre un ramo y usa
**Copiar este ramo**; repite por ramo.

El script no guarda RUT ni contraseña. Si Utalmático cambia su HTML, el parser
puede necesitar ajustes.

## Notas provisionales (simulación)

En la vista de lectura, las evaluaciones y sub-notas sin nota tienen un campo
para escribir una **nota provisional**:

- La nota provisional se marca en ámbar y nunca se guarda como nota real.
- Confírmala con **✓** para convertirla en nota oficial, o descártala con **✕**.
- Mientras haya provisionales, el KPI muestra **Nota real** y **Nota simulada**,
  y la unidad muestra el badge **Simulada**.
- Las provisionales se guardan y sincronizan con Supabase igual que el resto
  (decisión de producto: permiten continuar la simulación en otro dispositivo).
  Se limpian automáticamente al confirmarlas, descartarlas o escribir la nota real.

## Tema claro y oscuro

La app detecta el modo del dispositivo con `prefers-color-scheme` y además permite
elegir **Automático / Claro / Oscuro** en **Mi Cuenta**. La preferencia se guarda
solo en ese navegador.

- `theme.js` se carga antes del CSS para evitar el destello claro/oscuro.
- La preferencia no se sincroniza con Supabase.
- La tipografía no cambia entre temas.

## Seguridad

- RLS activo en `profiles` y `user_state`.
- Cada usuario solo puede leer/escribir su propia fila.
- No se guardan contraseñas en el frontend; Supabase las hashea.
- En modo demo, la contraseña se guarda como hash SHA-256 (o FNV si el navegador
  no tiene Web Crypto). Es solo para pruebas, no es seguridad real.
- El RUT es dato personal: no lo pongas en URLs, logs ni repositorios públicos.
- Prueba siempre con **dos cuentas** que A no pueda ver los datos de B.

## Archivos principales

```text
index.html                 pantalla de login + app
styles.css                 estilos de login, cuenta y app
app.js                     motor de cálculo + UI
theme.js                   detección y selector de tema
utalmatico-sync.user.js    usuarioscript para sincronizar notas desde Utalmático
utalmatico-sync.meta.js    metadatos de autoactualización (generado)
auth_utils.js              normalización de RUT y contraseña
cloud.js                   adaptador Supabase / demo
cloud-config.js            URL y anon key públicas
auth.js                    formulario de login/registro/configuración
supabase/schema.sql        tablas, RLS y trigger
vendor/                    pdf.js y Tesseract locales (fallback a CDN)
tools/check-userscript.js  valida/regenera la versión del userscript
test_app.js                tests del motor + RUT + simulaciones
test_userscript.js         tests del parser Utalca del userscript
.github/workflows/tests.yml CI
```
