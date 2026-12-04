// ==UserScript==
// @name         Notas Utalca · Sincronizar Utalmático
// @namespace    https://hibonjuru.github.io/notas-utalca/
// @version      0.1.13
// @description  Extrae las notas de Utalmático y las copia para importarlas en Notas Utalca.
// @match        https://condor2.utalca.cl/pls/sgc/*
// @match        http://condor2.utalca.cl/pls/sgc/*
// @match        https://inet.utalca.cl/intranet/*
// @match        http://inet.utalca.cl/intranet/*
// @grant        GM.setClipboard
// @run-at       document-idle
// @updateURL    https://hibonjuru.github.io/notas-utalca/utalmatico-sync.meta.js
// @downloadURL  https://hibonjuru.github.io/notas-utalca/utalmatico-sync.user.js
// ==/UserScript==

(function () {
  'use strict';

  const SCRIPT_VERSION = '0.1.13';
  const APP_URL = 'https://hibonjuru.github.io/notas-utalca/';
  const BUTTON_ID = 'nu-sync-button';
  const PANEL_ID = 'nu-sync-panel';
  // Rutas conocidas del detalle de evaluaciones en Utalmático.
  const KNOWN_DETAIL_PATHS = [
    '/pls/sgc/matico3_log.parcial_detalle',
    '/pls/sgc/matico2_log.parcial_detalle'
  ];
  // Variantes de procedimiento probadas cuando la ruta base no funciona.
  const DETAIL_PROCEDURE_VARIANTS = ['detalle', 'detalle_parcial', 'parcial', 'notas', 'muestra'];

  function uid() {
    return 'u' + Math.random().toString(36).slice(2, 10);
  }

  function normalizeText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  // El diagnóstico se copia y se comparte; nunca debe arrastrar un token de
  // sesión que venga dentro de un href o de un texto de la tabla.
  function redactSensitive(value) {
    return String(value || '')
      .replace(
        /([?&](?:token|p_token|session|sesion|sid|jsessionid|mRutE|mRut|ip)=)[^&"'\s<>]+/gi,
        '$1[redactado]'
      )
      .replace(
        /\b(?:token|session|sesion|sid|jsessionid|mRutE|mRut|ip)\b\s*[:=]\s*[^&\s"']+/gi,
        (match) => match.replace(/[:=].*$/, '=[redactado]')
      );
  }

  // Algunas tablas de Oracle muestran el dato dentro de un <input> o <select>
  // y dejan la celda sin texto visible. Esto también cubre enlaces con title
  // e imágenes con alt.
  function cellControlText(cell) {
    const control =
      cell.querySelector(
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea'
      ) || cell.querySelector('input[type="hidden"]');
    if (!control) return '';
    if (control.tagName === 'SELECT') {
      const option = control.options && control.options[control.selectedIndex];
      return normalizeText(option ? option.text : control.value);
    }
    return normalizeText(control.value || '');
  }

  function cellText(cell) {
    if (!cell) return '';
    const text = normalizeText(cell.innerText || cell.textContent);
    if (text) return text;

    const control = cellControlText(cell);
    if (control) return control;

    const titled = cell.querySelector('[title]');
    if (titled) return normalizeText(titled.getAttribute('title'));

    const image = cell.querySelector('img[alt]');
    return normalizeText(image ? image.getAttribute('alt') : '');
  }

  // Extrae una URL de un onclick o de un href javascript:. No devuelve el
  // código suelto de una llamada tipo ver('3441C326'), porque eso no es una URL.
  function extractUrlFromText(value) {
    const text = String(value || '');
    const quoted = text.match(/['"]([^'"]*(?:\/|\?)[^'"]*)['"]/);
    if (quoted) return quoted[1];
    const bare = text.match(/(?:https?:\/\/|\/)[^\s'"<>;]+/i);
    return bare ? bare[0] : '';
  }

  function linkFromElement(element) {
    if (!element || typeof element.getAttribute !== 'function') return '';
    const attrs = ['href', 'data-href', 'data-url', 'data-link', 'formaction'];
    for (const name of attrs) {
      const raw = element.getAttribute(name);
      if (!raw) continue;
      if (/^javascript:/i.test(raw) || raw === '#' || raw.startsWith('#')) {
        const inside = extractUrlFromText(raw);
        if (inside) return inside;
        continue;
      }
      return raw;
    }
    const onclick = element.getAttribute('onclick');
    return onclick ? extractUrlFromText(onclick) : '';
  }

  // Utalmático usa href="javascript:llamar('mRutE=...&mCur=...')".
  // El argumento no es una URL, pero sí son los parámetros del detalle.
  function javascriptCallArgument(value) {
    const match = String(value || '').match(
      /^javascript:\s*[A-Za-z_$][\w$]*\s*\(\s*['"]([^'"]+)['"]\s*\)/i
    );
    return match ? match[1] : '';
  }

  function matchKey(value) {
    return normalizeText(value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function normalizeGrade(raw) {
    if (raw === null || raw === undefined) return null;
    const str = String(raw).trim().replace(',', '.');
    if (!str || !/^\d+(?:\.\d+)?$/.test(str)) return null;
    let num = parseFloat(str);
    if (Number.isNaN(num)) return null;
    if (num >= 10 && num <= 70 && !str.includes('.')) num = num / 10;
    else if (num >= 100 && num <= 700 && !str.includes('.')) num = num / 100;
    if (num < 1.0 || num > 7.0) return null;
    return Math.round(num * 100) / 100;
  }

  /* ------------------------------------------------------------------------
     Parser Utalca (misma lógica que usa la app para pegar/OCR)
     ------------------------------------------------------------------------ */
  const UtalcaParser = {
    parse(rawText) {
      const lines = String(rawText || '')
        .split(/\r?\n/)
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter((l) => l.length > 1);

      let courseName = '';
      const units = [];
      let currentUnit = null;
      const acumOpcional = { enabled: false, weight: 30, grade: null, date: '' };
      const attendance = { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null };
      let inAttendanceSection = false;

      const isColumnHeader = (line) => {
        const lower = line.toLowerCase();
        return (
          (lower.includes('tipo') && lower.includes('calidad')) ||
          (lower.includes('fecha') && lower.includes('porcentaje'))
        );
      };

      for (const rawLine of lines) {
        const line = rawLine.replace(/[|¦]/g, ' ').replace(/\s+/g, ' ').trim();
        const lower = line.toLowerCase();

        if (isColumnHeader(line)) continue;

        const isAttReqLine =
          lower.includes('requisito de aprobaci') ||
          lower.includes('1880') ||
          /\d{2}\s*%\s*m[ií]nimo/i.test(line) ||
          (/^\s*asistencia\b/i.test(line) && !/\b\d{1,3}\s*%/.test(line));

        if (isAttReqLine) {
          attendance.enabled = true;
          inAttendanceSection = true;
          const pctMatch = line.match(/(\d{2,3})\s*%/);
          if (pctMatch) {
            const p = parseInt(pctMatch[1], 10);
            if (p >= 50 && p <= 100) attendance.minPct = p;
          }
          continue;
        }

        if (/\b(?:no\s+)?exigible\b/i.test(line) && !lower.includes('requisito')) {
          inAttendanceSection = false;
          const isNotExigible = /\bno\s+exigible\b/i.test(line);
          const parts = line.split(/\b(?:no\s+)?exigible\b/i);
          const unitTitle = (parts[0] || '').trim() || `Unidad ${units.length + 1}`;
          const afterText = parts[1] || '';
          const weightMatch = afterText.match(/(\d{1,3}(?:[.,]\d+)?)/);
          const unitWeight = weightMatch ? parseFloat(weightMatch[1].replace(',', '.')) : 50;

          currentUnit = {
            id: uid(),
            name: unitTitle,
            weight: unitWeight,
            exigible: !isNotExigible,
            evals: []
          };
          units.push(currentUnit);
          continue;
        }

        if (/acum\.?\s*opcional|acumulativ[ao]/i.test(line)) {
          acumOpcional.enabled = true;
          const { dateStr, cleanTail } = this.stripAndExtractDate(line);
          if (dateStr) acumOpcional.date = dateStr;
          const nums = this.extractNumbersAfter(cleanTail);
          if (nums.weight !== null) acumOpcional.weight = nums.weight;
          if (nums.grade !== null) acumOpcional.grade = nums.grade;
          continue;
        }

        const hasObligatoria = /obligator[ií1l]a/i.test(line);
        const startsWithEval = /^evaluaci[oó\uFFFD]?n\s*\d/i.test(line);
        const { dateStr, beforeDate, cleanTail } = this.stripAndExtractDate(line);
        const hasExplicitPct = /\b\d{1,3}\s*%/.test(line);

        if (hasObligatoria || dateStr || startsWithEval || hasExplicitPct) {
          if (inAttendanceSection && lower.includes('asistencia')) continue;
          inAttendanceSection = false;

          let namePart = beforeDate || line;
          let numberSource = cleanTail;

          if (hasObligatoria) {
            const idx = line.search(/obligator[ií1l]a/i);
            namePart = line.slice(0, idx).trim();
            const afterOblig = line.slice(idx).replace(/^obligator[ií1l]a/i, '').trim();
            const stripped = this.stripAndExtractDate(afterOblig);
            numberSource = stripped.cleanTail;
          } else if (!dateStr) {
            const m = line.match(/^(.*?)\s+(\d{1,3}(?:[.,]\d+)?\s*%?.*)$/);
            if (m) {
              namePart = m[1].trim();
              numberSource = m[2].trim();
            }
          }

          const { weight, grade } = this.extractNumbersAfter(numberSource);
          if (weight === null || weight <= 0 || weight > 100) continue;

          let cleanName = namePart
            .replace(/^(evaluaci[oó\uFFFD]?n\s*\d+)\s+(.+)$/i, '$1 · $2')
            .trim();
          if (!cleanName) cleanName = `Evaluación ${(currentUnit?.evals?.length || 0) + 1}`;
          // En los ramos de tipo general la primera columna es el nombre del
          // tipo ("Prueba escrita"), sin el prefijo "Evaluación N". Se agrega
          // para que los nombres sean únicos y no se fusionen entre sí.
          else if (!/^evaluaci/i.test(cleanName)) {
            cleanName = `Evaluación ${(currentUnit?.evals?.length || 0) + 1} · ${cleanName}`;
          }

          if (!currentUnit) {
            currentUnit = {
              id: uid(),
              name: 'Evaluaciones del Ramo',
              weight: 100,
              exigible: true,
              evals: []
            };
            units.push(currentUnit);
          }

          currentUnit.evals.push({
            id: uid(),
            name: cleanName,
            date: dateStr,
            weight,
            grade
          });
          continue;
        }

        if (!courseName && units.length === 0 && line.length >= 4) {
          courseName = line;
        }
      }

      let validUnits = units.filter((u) => u.evals && u.evals.length > 0);
      if (validUnits.length === 0) {
        validUnits = [
          {
            id: uid(),
            name: 'Evaluaciones del Ramo',
            weight: 100,
            exigible: true,
            placeholder: true,
            evals: [{ id: uid(), name: 'Evaluación 1', date: '', weight: 100, grade: null }]
          }
        ];
      }

      return {
        id: uid(),
        name: courseName || 'Nuevo Ramo Importado',
        passMark: 3.95,
        units: validUnits,
        acumOpcional,
        attendance
      };
    },

    stripAndExtractDate(text) {
      const str = String(text || '');
      const stdMatch = str.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2}|1880)/);
      if (stdMatch) {
        const full = stdMatch[0];
        const idx = str.indexOf(full);
        return {
          dateStr: `${stdMatch[1].padStart(2, '0')}/${stdMatch[2].padStart(2, '0')}/${stdMatch[3]}`,
          beforeDate: str.slice(0, idx).trim(),
          cleanTail: str.slice(idx + full.length).trim()
        };
      }
      const ocrMatch = str.match(/\b(0[1-9]|[12]\d|3[01])[\/\-1Il\s]?(0[1-9]|1[0-2])[\/\-1Il\s]?(202\d|1880)\b/);
      if (ocrMatch) {
        const full = ocrMatch[0];
        const idx = str.indexOf(full);
        return {
          dateStr: `${ocrMatch[1]}/${ocrMatch[2]}/${ocrMatch[3]}`,
          beforeDate: str.slice(0, idx).trim(),
          cleanTail: str.slice(idx + full.length).trim()
        };
      }
      return { dateStr: '', beforeDate: str, cleanTail: str };
    },

    extractNumbersAfter(str) {
      const tokens = String(str || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      const rawNums = [];
      for (const tok of tokens) {
        const cleaned = tok.replace(/[^0-9.,]/g, '');
        if (!cleaned) continue;
        if (/^\d+[.,]\d{3}$/.test(cleaned)) continue;
        const val = parseFloat(cleaned.replace(',', '.'));
        if (!Number.isNaN(val)) rawNums.push({ val, raw: cleaned });
      }

      if (rawNums.length === 0) return { weight: null, grade: null };

      const weight = rawNums[0].val;
      let grade = null;
      for (let i = 1; i < rawNums.length; i++) {
        const g = normalizeGrade(rawNums[i].raw);
        if (g !== null) {
          grade = g;
          break;
        }
      }
      return { weight, grade };
    }
  };

  /* ------------------------------------------------------------------------
     Tablas de Utalmático
     ------------------------------------------------------------------------ */
  function headerInfo(table) {
    const rows = Array.from(table.rows || []);
    for (const row of rows) {
      const cells = Array.from(row.cells || []);
      const texts = cells.map((cell) => matchKey(cellText(cell)));
      const joined = texts.join(' ');
      if (
        (joined.includes('cod') && joined.includes('curso') && joined.includes('nota final')) ||
        (joined.includes('evaluaci') &&
          joined.includes('porcentaje') &&
          (joined.includes('area') ||
            joined.includes('calidad') ||
            joined.includes('fecha') ||
            joined.includes('nota'))) ||
        (joined.includes('tipo') &&
          joined.includes('calidad') &&
          joined.includes('porcentaje') &&
          (joined.includes('fecha') || joined.includes('nota')))
      ) {
        return { row, cells, texts };
      }
    }
    return null;
  }

  function columnIndex(texts, ...needles) {
    return texts.findIndex((text) => needles.every((needle) => text.includes(needle)));
  }

  function findCourseListTables(root) {
    return Array.from(root.querySelectorAll('table')).filter((table) => {
      const info = headerInfo(table);
      return (
        info &&
        columnIndex(info.texts, 'cod', 'curso') >= 0 &&
        columnIndex(info.texts, 'nota', 'final') >= 0
      );
    });
  }

  function findCourseListTable(root) {
    const tables = findCourseListTables(root);
    let best = null;
    let bestCount = -1;

    tables.forEach((table) => {
      let count = 0;
      try {
        count = parseCourseList(table).length;
      } catch (error) {
        count = 0;
      }
      if (count > bestCount) {
        best = table;
        bestCount = count;
      }
    });

    return best;
  }

  // Diagnóstico para cuando la tabla existe pero sus filas no se pueden leer.
  // No incluye la URL con token: solo el path.
  function describeTables(root) {
    const tables = Array.from(root.querySelectorAll('table'));
    return {
      scriptVersion: SCRIPT_VERSION,
      page: location.href.split('?')[0],
      totalTables: tables.length,
      tables: tables
        .map((table, index) => {
          const rows = Array.from(table.rows || []);
          const info = headerInfo(table);
          return {
            index,
            rows: rows.length,
            header: info ? info.cells.map((cell) => redactSensitive(cellText(cell))) : null,
            sample: rows.slice(0, 3).map((row) =>
              Array.from(row.cells || []).map((cell) =>
                redactSensitive(cellText(cell)).slice(0, 100)
              )
            ),
            html: rows[1] ? redactSensitive(String(rows[1].outerHTML || '')).slice(0, 600) : ''
          };
        })
        .filter((entry) => entry.rows > 1 || entry.header)
        .slice(0, 20)
    };
  }

  // Si la lista no trae enlaces utilizables, se prueban las rutas típicas de
  // detalle de Utalmático. La primera que devuelva una tabla de evaluaciones
  // se usa como plantilla para los demás ramos.
  function detailUrlCandidates(code) {
    const base = location.href.split('?')[0];
    const dir = base.slice(0, base.lastIndexOf('/') + 1);
    const encoded = encodeURIComponent(code);
    const urls = [
      dir + 'matico_detalle?cod=' + encoded,
      dir + 'matico_detalle?p_cod=' + encoded,
      dir + 'matico_detalle?codigo=' + encoded,
      dir + 'matico_detalle?p_codigo=' + encoded,
      dir + 'matico_entrada?cod=' + encoded
    ];
    return Array.from(new Set(urls));
  }

  // La página define llamar(...), que arma la URL del detalle. Intentamos leer
  // el prefijo de esa URL desde la función o desde el HTML, sin ejecutarla.
  function getLlamarEndpoint() {
    let source = '';
    try {
      if (typeof window.llamar === 'function') source = String(window.llamar);
    } catch (error) {
      source = '';
    }

    if (!source || source.length < 20) {
      source = Array.from(document.scripts || [])
        .map((script) => script.textContent || '')
        .join('\n');
    }

    const quoted = source.match(/["']([^"']+)["']/g) || [];
    for (const raw of quoted) {
      const value = raw.slice(1, -1);
      if (/matico2_log|\/pls\/sgc\/|\?/.test(value)) return value;
    }

    return '';
  }

  function joinEndpoint(endpoint, params) {
    if (!endpoint || !params) return '';
    const separator =
      endpoint.endsWith('?') || endpoint.endsWith('&')
        ? ''
        : endpoint.includes('?')
          ? '&'
          : '?';
    return endpoint + separator + params;
  }

  function detailUrlCandidatesForCourse(course) {
    const params = course.linkParams || '';
    const urls = [];

    if (params) {
      const endpoint = getLlamarEndpoint();
      if (endpoint) urls.push(joinEndpoint(endpoint, params));

      // Rutas conocidas de Utalmático. La primera es la que usa la lista de
      // parciales de Psicología; las demás son variantes por si cambia.
      KNOWN_DETAIL_PATHS.forEach((route) => urls.push(joinEndpoint(route, params)));

      const path = location.pathname;
      const slash = path.lastIndexOf('/');
      const dot = path.lastIndexOf('.');
      const base = dot > slash ? path.slice(0, dot) : path;
      DETAIL_PROCEDURE_VARIANTS.forEach((procedure) => {
        urls.push(joinEndpoint(base + '.' + procedure, params));
      });
      urls.push(joinEndpoint(path, params));
    }

    detailUrlCandidates(course.code).forEach((url) => urls.push(url));

    return Array.from(
      new Set(
        urls
          .map((url) => {
            try {
              return new URL(url, location.href).href;
            } catch (error) {
              return '';
            }
          })
          .filter(Boolean)
      )
    );
  }

  function detailLooksLikeCourse(doc, course) {
    const text = matchKey(doc.body ? doc.body.textContent : '');
    const code = matchKey(course.code);
    if (code && text.includes(code)) return true;

    const words = matchKey(course.name)
      .split(' ')
      .filter((word) => word.length > 3)
      .slice(0, 3);
    return words.length > 0 && words.every((word) => text.includes(word));
  }

  // Las páginas viejas de Oracle suelen venir en ISO-8859-1 sin charset en el
  // header. response.text() las interpreta como UTF-8 y convierte "ó" en "�".
  // Aquí detectamos el charset del header o del <meta> y decodificamos bien.
  async function readHtmlResponse(response) {
    let buffer;
    try {
      buffer = await response.arrayBuffer();
    } catch (error) {
      return response.text();
    }

    let charset = '';
    const contentType = response.headers.get('content-type') || '';
    const headerMatch = contentType.match(/charset\s*=\s*([^;]+)/i);
    if (headerMatch) charset = headerMatch[1].trim().replace(/["']/g, '');

    if (!charset) {
      const head = new TextDecoder('latin1').decode(buffer.slice(0, 4096));
      const metaMatch = head.match(/<meta[^>]+charset\s*=\s*["']?([^"'\s/>]+)/i);
      if (metaMatch) charset = metaMatch[1];
    }

    if (!charset) charset = 'utf-8';

    let text;
    try {
      text = new TextDecoder(charset).decode(buffer);
    } catch (error) {
      text = new TextDecoder('utf-8').decode(buffer);
    }

    // Si el header decía UTF-8 pero el contenido real es Latin-1, aparecen
    // caracteres de reemplazo. Reintentamos con windows-1252.
    if (text.includes('\uFFFD')) {
      const latin = new TextDecoder('windows-1252').decode(buffer);
      if (!latin.includes('\uFFFD')) return latin;
    }

    return text;
  }

  async function probeDetailUrl(course) {
    if (!course || !course.code) return null;

    const params = course.linkParams || '';
    let lastDoc = null;
    let lastUrl = '';

    for (const url of detailUrlCandidatesForCourse(course)) {
      try {
        const response = await fetch(url, { credentials: 'include', redirect: 'follow' });
        if (!response.ok) continue;
        const html = await readHtmlResponse(response);
        const doc = new DOMParser().parseFromString(html, 'text/html');
        if (!detailLooksLikeCourse(doc, course)) continue;
        lastDoc = doc;
        lastUrl = url;
        const detail = parseDetailDocument(doc, course);
        if (
          detail &&
          detail.units &&
          detail.units.some(
            (unit) => !unit.placeholder && unit.evals && unit.evals.length > 0
          )
        ) {
          const index = params ? url.indexOf(params) : -1;
          return {
            url,
            detail,
            endpoint: index >= 0 ? url.slice(0, index) : ''
          };
        }
      } catch (error) {
        // Se prueba el siguiente candidato.
      }
    }

    if (lastDoc) {
      return { url: lastUrl, detail: null, doc: lastDoc, endpoint: '' };
    }

    return null;
  }

  function describeCourseLinks(table, courses) {
    const rows = Array.from(table.rows || []);
    let llamarSource = '';
    try {
      if (typeof window.llamar === 'function') {
        llamarSource = redactSensitive(String(window.llamar)).slice(0, 1500);
      }
    } catch (error) {
      llamarSource = '';
    }

    return {
      scriptVersion: SCRIPT_VERSION,
      page: location.href.split('?')[0],
      detailEndpoint: redactSensitive(getLlamarEndpoint()),
      llamarSource,
      courses: courses.slice(0, 5).map((course) => {
        const row = rows.find((candidate) =>
          Array.from(candidate.cells || []).some((cell) => cellText(cell) === course.code)
        );

        if (!row) {
          return { code: course.code, name: course.name, row: null };
        }

        const form = row.closest('form');
        const fields = form
          ? Array.from(form.querySelectorAll('input, select, textarea'))
              .slice(0, 25)
              .map((field) => {
                const name = field.getAttribute('name') || '';
                const sensitive = /token|session|csrf|clave|password|pass/i.test(name);
                return {
                  name,
                  type: field.getAttribute('type') || field.tagName.toLowerCase(),
                  value: sensitive
                    ? '[redactado]'
                    : redactSensitive(field.value || '').slice(0, 80)
                };
              })
          : [];

        return {
          code: course.code,
          name: course.name,
          cells: Array.from(row.cells || []).map((cell) =>
            redactSensitive(cellText(cell)).slice(0, 120)
          ),
          controls: Array.from(
            row.querySelectorAll(
              'a, button, input, [onclick], [data-href], [data-url], [data-link], [formaction]'
            )
          )
            .slice(0, 12)
            .map((element) => ({
              tag: element.tagName,
              text: redactSensitive(
                element.value || element.textContent || element.getAttribute('value') || ''
              ).slice(0, 80),
              href: redactSensitive(element.getAttribute('href') || ''),
              onclick: redactSensitive(element.getAttribute('onclick') || '').slice(0, 300),
              data: redactSensitive(
                element.getAttribute('data-href') ||
                  element.getAttribute('data-url') ||
                  element.getAttribute('data-link') ||
                  ''
              ),
              formAction: redactSensitive(element.getAttribute('formaction') || '')
            })),
          form: form
            ? {
                action: redactSensitive(form.getAttribute('action') || ''),
                method: form.getAttribute('method') || 'get',
                fields
              }
            : null,
          html: redactSensitive(String(row.outerHTML || '')).slice(0, 1500)
        };
      })
    };
  }

  function findDetailTable(root) {
    const candidates = Array.from(root.querySelectorAll('table')).filter((table) => {
      const info = headerInfo(table);
      if (!info) return false;
      // Una tabla contenedora puede incluir el texto del detalle dentro de una
      // celda; su "encabezado" sería una sola celda gigante. El detalle real
      // tiene una fila con varias columnas cortas (Area, Evaluación, ...).
      if (info.cells.length < 3) return false;
      if (info.cells.some((cell) => cellText(cell).length > 40)) return false;

      const isArea =
        columnIndex(info.texts, 'evaluaci') >= 0 &&
        columnIndex(info.texts, 'porcentaje') >= 0;
      const isGeneral =
        columnIndex(info.texts, 'tipo') >= 0 &&
        columnIndex(info.texts, 'calidad') >= 0 &&
        columnIndex(info.texts, 'porcentaje') >= 0;
      return isArea || isGeneral;
    });

    // Ante varias tablas candidatas, elegir la que tiene más filas (los datos).
    candidates.sort(
      (a, b) => (b.rows ? b.rows.length : 0) - (a.rows ? a.rows.length : 0)
    );

    return candidates[0] || null;
  }

  // innerText no existe en documentos creados con DOMParser; reconstruimos
  // las filas con tabs/nuevas líneas para que el parser reciba columnas reales.
  function tableToText(table) {
    return Array.from(table.rows || [])
      .map((row) =>
        Array.from(row.cells || [])
          .map((cell) => cellText(cell))
          .join('\t')
      )
      .join('\n');
  }

  function parseCourseList(table) {
    const info = headerInfo(table);
    if (!info) return [];

    const texts = info.texts;
    const idx = {
      code: columnIndex(texts, 'cod', 'curso'),
      name: columnIndex(texts, 'nombre'),
      section: columnIndex(texts, 'seccion'),
      teacher: columnIndex(texts, 'profesor'),
      active: columnIndex(texts, 'activo'),
      duration: columnIndex(texts, 'duracion'),
      final: columnIndex(texts, 'nota', 'final')
    };

    const rows = Array.from(table.rows || []).slice(Array.from(table.rows || []).indexOf(info.row) + 1);
    const courses = [];

    rows.forEach((row) => {
      const cells = Array.from(row.cells || []);
      if (!cells.length) return;

      const readCell = (index) =>
        index >= 0 && cells[index] ? cellText(cells[index]) : '';

      const code = readCell(idx.code) || cellText(cells[0]);
      const name = readCell(idx.name) || cellText(cells[1]);
      if (!code || !name || /cod/i.test(code)) return;

      const linkCell = cells[idx.name >= 0 ? idx.name : 1] || row;
      const candidates = [
        linkCell,
        row,
        ...Array.from(
          row.querySelectorAll(
            'a, button, input[type="button"], [onclick], [data-href], [data-url], [data-link], [formaction]'
          )
        )
      ];
      let link = '';
      let linkParams = '';
      for (const candidate of candidates) {
        if (!linkParams && candidate.getAttribute) {
          const rawHref = candidate.getAttribute('href');
          if (rawHref && /^javascript:/i.test(rawHref)) {
            linkParams = javascriptCallArgument(rawHref);
          }
        }
        link = linkFromElement(candidate);
        if (link) break;
      }
      if (link) {
        try {
          link = new URL(link, location.href).href;
        } catch (error) {
          link = '';
        }
      }

      const finalText = readCell(idx.final);
      const finalValue = finalText ? Number(finalText.replace(',', '.')) : null;

      courses.push({
        code,
        name,
        section: readCell(idx.section),
        teacher: readCell(idx.teacher),
        active: readCell(idx.active),
        duration: readCell(idx.duration),
        finalGrade:
          Number.isFinite(finalValue) && finalValue > 0 ? finalValue : null,
        link,
        linkParams
      });
    });

    return courses;
  }

  function getPeriod() {
    const text = document.body?.innerText || '';
    const match = text.match(/(?:EVALUACIONES|EVALUACI[OÓ]N|PERIODO)[^\d]{0,40}(\d{1,2}\s*\/\s*20\d{2})/i);
    return match ? match[1].replace(/\s+/g, '') : '';
  }

  function findCourseName() {
    const candidates = [
      document.querySelector('.titulo, .titulo2, h1, h2, h3, caption'),
      document.querySelector('table caption')
    ];
    for (const element of candidates) {
      const text = normalizeText(element?.innerText || element?.textContent);
      if (text && text.length >= 4 && !/evaluaciones parciales/i.test(text)) return text;
    }
    return normalizeText(document.title);
  }

  function parseDetailDocument(root, meta) {
    const table = findDetailTable(root);
    if (!table) return null;

    const parsed = UtalcaParser.parse(tableToText(table));
    if (!parsed || !Array.isArray(parsed.units) || parsed.units.length === 0) return null;

    parsed.name = meta.name || parsed.name;
    parsed.code = meta.code || '';
    parsed.section = meta.section || '';
    parsed.teacher = meta.teacher || '';
    parsed.period = meta.period || getPeriod();
    parsed.officialFinalGrade =
      meta.finalGrade !== null && meta.finalGrade !== undefined ? meta.finalGrade : null;
    parsed.officialUpdatedAt = new Date().toISOString();
    return parsed;
  }

  function buildPayload(courses, period) {
    return {
      source: 'utalmatico',
      version: 1,
      period: period || '',
      generatedAt: new Date().toISOString(),
      courses
    };
  }

  /* ------------------------------------------------------------------------
     Interfaz
     ------------------------------------------------------------------------ */
  function toast(message) {
    const existing = document.getElementById('nu-sync-toast');
    if (existing) existing.remove();
    const element = document.createElement('div');
    element.id = 'nu-sync-toast';
    element.textContent = message;
    element.style.cssText =
      'position:fixed;left:50%;bottom:140px;transform:translateX(-50%);z-index:2147483647;' +
      'background:#18181b;color:#fff;padding:10px 14px;border-radius:8px;font:14px/1.4 ' +
      '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:90vw;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.25);';
    document.body.appendChild(element);
    setTimeout(() => element.remove(), 5000);
  }

  function copyText(text) {
    // En iPhone el panel vive dentro de un iframe de otro origen; la API del
    // navegador suele estar bloqueada ahí. GM.setClipboard usa el portapapeles
    // de la extensión y funciona sin ese problema.
    try {
      if (typeof GM !== 'undefined' && GM && typeof GM.setClipboard === 'function') {
        return Promise.resolve(GM.setClipboard(text)).then((ok) => {
          if (ok === false) throw new Error('No se pudo copiar');
        });
      }
    } catch (error) {
      // Si la extensión no expone la API, se intenta con el navegador.
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return Promise.reject(new Error('Sin portapapeles'));
  }

  function showPanel(title, message, payload) {
    const existing = document.getElementById(PANEL_ID);
    if (existing) existing.remove();

    const panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.style.cssText =
      'position:fixed;left:12px;right:12px;bottom:90px;z-index:2147483647;' +
      'max-height:70vh;overflow:auto;background:#fff;color:#18181b;border:1px solid #dce0e6;' +
      'border-radius:12px;padding:14px;box-shadow:0 12px 40px rgba(0,0,0,.3);' +
      'font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';

    const heading = document.createElement('div');
    heading.style.cssText = 'font-weight:700;font-size:15px;margin-bottom:6px;color:#be0f20;';
    heading.textContent = `${title} · v${SCRIPT_VERSION}`;
    panel.appendChild(heading);

    const text = document.createElement('div');
    text.style.cssText = 'white-space:pre-wrap;margin-bottom:10px;color:#52525b;font-size:13px;';
    text.textContent = message || '';
    panel.appendChild(text);

    let textarea = null;
    if (payload) {
      const json = JSON.stringify(payload, null, 2);
      textarea = document.createElement('textarea');
      textarea.value = json;
      textarea.readOnly = true;
      textarea.style.cssText =
        'width:100%;height:150px;box-sizing:border-box;border:1px solid #dce0e6;border-radius:8px;' +
        'padding:8px;font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;' +
        'background:#fafbfc;color:#18181b;resize:vertical;';
      panel.appendChild(textarea);
    }

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center;';

    if (textarea) {
      const copyButton = document.createElement('button');
      copyButton.type = 'button';
      copyButton.textContent = 'Copiar JSON';
      copyButton.style.cssText =
        'border:1px solid #be0f20;background:#be0f20;color:#fff;border-radius:7px;' +
        'padding:8px 12px;font:600 13px/1 inherit;cursor:pointer;';
      copyButton.addEventListener('click', async () => {
        try {
          await copyText(textarea.value);
          copyButton.textContent = 'Copiado';
          setTimeout(() => (copyButton.textContent = 'Copiar JSON'), 2000);
        } catch (error) {
          textarea.focus();
          textarea.select();
          const copied = document.execCommand && document.execCommand('copy');
          copyButton.textContent = copied ? 'Copiado' : 'Copia manual';
          setTimeout(() => (copyButton.textContent = 'Copiar JSON'), 2200);
        }
      });
      actions.appendChild(copyButton);

      const openLink = document.createElement('a');
      openLink.href = APP_URL;
      openLink.target = '_blank';
      openLink.rel = 'noopener';
      openLink.textContent = 'Abrir Notas Utalca';
      openLink.style.cssText =
        'border:1px solid #dce0e6;background:#fff;color:#18181b;border-radius:7px;' +
        'padding:8px 12px;font:600 13px/1 inherit;text-decoration:none;';
      actions.appendChild(openLink);
    }

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.textContent = 'Cerrar';
    closeButton.style.cssText =
      'border:0;background:transparent;color:#6b7280;padding:8px 6px;font:13px/1 inherit;cursor:pointer;';
    closeButton.addEventListener('click', () => panel.remove());
    actions.appendChild(closeButton);

    panel.appendChild(actions);
    document.body.appendChild(panel);
  }

  function addButton(label, onClick) {
    if (document.getElementById(BUTTON_ID)) return;
    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = label;
    button.style.cssText =
      'position:fixed;right:16px;bottom:80px;z-index:2147483646;border:0;border-radius:999px;' +
      'background:#be0f20;color:#fff;padding:12px 16px;font:600 14px/1 ' +
      '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
      'box-shadow:0 8px 24px rgba(190,15,32,.35);cursor:pointer;';
    button.addEventListener('click', onClick);
    document.body.appendChild(button);
  }

  async function syncAll(table) {
    const courses = parseCourseList(table);
    if (!courses.length) {
      showPanel(
        'No se encontraron ramos',
        'La tabla se detectó, pero no se pudieron leer sus filas. Copia este diagnóstico y mándamelo; no incluye tu token.',
        describeTables(document)
      );
      return;
    }

    const missingLinks = courses.filter((course) => !course.link && course.code);
    let detailEndpoint = '';
    let detailUrlTemplate = '';
    const probedDetails = new Map();

    if (missingLinks.length) {
      const probeCourse = missingLinks[0];
      showPanel(
        'Buscando enlaces…',
        'La lista no trae el enlace del detalle. Probando la ruta de Utalmático.',
        null
      );
      const probe = await probeDetailUrl(probeCourse);

      if (probe && probe.detail) {
        if (probe.endpoint) {
          detailEndpoint = probe.endpoint;
        } else {
          detailUrlTemplate = probe.url.replace(
            encodeURIComponent(probeCourse.code),
            '{code}'
          );
        }
        probedDetails.set(probeCourse.code, probe.detail);
      } else if (probe && probe.doc) {
        const diagnostic = describeTables(probe.doc);
        diagnostic.detailUrl = redactSensitive(probe.url);
        showPanel(
          'Detalle encontrado, pero sin tabla',
          'Abrí el detalle del ramo, pero no encontré la tabla con Área/Evaluación/Porcentaje. Copia este diagnóstico y mándamelo; no incluye tu token.',
          diagnostic
        );
        return;
      } else if (missingLinks.length === courses.length) {
        showPanel(
          'Ramos detectados, pero sin enlace',
          'La lista se leyó completa, pero no encontré cómo abrir el detalle. Copia este diagnóstico y mándamelo; no incluye tu token.',
          describeCourseLinks(table, courses)
        );
        return;
      }
    }

    showPanel('Sincronizando…', `0 de ${courses.length} ramos`, null);
    const result = [];
    const errors = [];
    const failures = [];

    for (let index = 0; index < courses.length; index++) {
      const item = courses[index];
      const title = `Leyendo ${index + 1} de ${courses.length}: ${item.name}`;
      showPanel('Sincronizando…', title, null);

      let link = item.link;
      if (!link && detailEndpoint && item.linkParams) {
        link = detailEndpoint + item.linkParams;
      } else if (!link && detailUrlTemplate && item.code) {
        link = detailUrlTemplate.replace('{code}', encodeURIComponent(item.code));
      }

      if (!link) {
        errors.push(`${item.name}: sin enlace al detalle`);
        failures.push({ code: item.code, name: item.name, url: '', error: 'sin enlace al detalle', tables: [] });
        continue;
      }

      if (probedDetails.has(item.code)) {
        result.push(probedDetails.get(item.code));
        await new Promise((resolve) => setTimeout(resolve, 120));
        continue;
      }

      let failure = null;
      try {
        const response = await fetch(link, {
          credentials: 'include',
          redirect: 'follow'
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const html = await readHtmlResponse(response);
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const detail = parseDetailDocument(doc, item);
        if (!detail) {
          failure = {
            code: item.code,
            name: item.name,
            url: redactSensitive(link),
            error: 'no se encontró la tabla de evaluaciones',
            bodyText: redactSensitive(
              (doc.body && (doc.body.innerText || doc.body.textContent) || '').slice(0, 1500)
            ),
            bodyHtml: redactSensitive(String((doc.body && doc.body.innerHTML) || '').slice(0, 2000)),
            tables: describeTables(doc).tables
          };
          throw new Error('no se encontró la tabla de evaluaciones');
        }
        result.push(detail);
      } catch (error) {
        failures.push(
          failure || {
            code: item.code,
            name: item.name,
            url: redactSensitive(link),
            error: String(error.message || error),
            tables: []
          }
        );
        errors.push(`${item.name}: ${error.message || error}`);
      }

      await new Promise((resolve) => setTimeout(resolve, 120));
    }

    if (!result.length) {
      showPanel(
        'No se pudo sincronizar',
        errors.length ? errors.join('\n') : 'No se pudo leer ningún ramo.',
        null
      );
      return;
    }

    const payload = buildPayload(result, getPeriod());
    if (failures.length) {
      payload.diagnostics = failures.slice(0, 3);
    }
    const message = [
      `${result.length} ramos listos.`,
      errors.length ? `Fallaron ${errors.length}: ${errors.join(' · ')}` : '',
      failures.length
        ? 'El JSON incluye un diagnóstico de los fallos; si quieres, pégamelo para ajustar el parser.'
        : '',
      'Copia el JSON y pégalo en Notas Utalca → Mi Cuenta → Pegar respaldo.'
    ]
      .filter(Boolean)
      .join('\n');

    showPanel('Listo para importar', message, payload);
  }

  function syncCurrent(table) {
    const meta = {
      name: findCourseName(),
      code: '',
      section: '',
      teacher: '',
      finalGrade: null,
      period: getPeriod()
    };
    const detail = parseDetailDocument(document, meta);
    if (!detail) {
      toast('No se encontró la tabla de evaluaciones en esta página.');
      return;
    }
    showPanel(
      'Ramo listo',
      'Copia el JSON y pégalo en Notas Utalca → Mi Cuenta → Pegar respaldo.',
      buildPayload([detail], meta.period)
    );
  }

  function init() {
    if (document.getElementById(BUTTON_ID)) return;

    const listTable = findCourseListTable(document);
    if (listTable) {
      addButton('Sincronizar con Notas Utalca', () => {
        if (listTable.isConnected) syncAll(listTable);
        else init();
      });
      return;
    }

    const detailTable = findDetailTable(document);
    if (detailTable) {
      addButton('Copiar este ramo', () => {
        if (detailTable.isConnected) syncCurrent(detailTable);
        else init();
      });
    }
  }

  // Entorno navegador: registrar API global e inicializar el botón.
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.NotasUtalcaSync = {
      parseCourseList,
      parseDetailDocument,
      buildPayload,
      findCourseListTable,
      UtalcaParser
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
    window.addEventListener('load', init);
  }

  // Entorno Node: exportar parsers y helpers puros para los tests.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      UtalcaParser,
      normalizeText,
      normalizeGrade,
      matchKey,
      parseCourseList,
      parseDetailDocument,
      buildPayload,
      findCourseListTable,
      findDetailTable,
      SCRIPT_VERSION
    };
  }
})();
