/* ==========================================================================
   Notas Utalca · Estética Minimalista Intranet + Motor de % y Notas Exacto
   100% Local · Sin API Keys · Optimizado para iPhone (iOS PWA) y PC
   ========================================================================== */

const STORAGE_KEY = 'utalca_organizador_v4';
const APP_VERSION = '59';

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Normaliza una nota en escala chilena (1.0 a 7.0).
 * Soporta "6.5", "6,5", "65" (-> 6.5), "395" (-> 3.95).
 */
function normalizeGrade(raw) {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim().replace(',', '.');
  if (!str || !/^\d+(?:\.\d+)?$/.test(str)) return null;
  let num = parseFloat(str);
  if (Number.isNaN(num)) return null;
  if (num >= 10 && num <= 70 && !str.includes('.')) {
    num = num / 10;
  } else if (num >= 100 && num <= 700 && !str.includes('.')) {
    num = num / 100;
  }
  if (num < 1.0 || num > 7.0) return null;
  return Math.round(num * 100) / 100;
}

function normalizeOfficialGrade(raw) {
  const grade = normalizeGrade(raw);
  return grade !== null && grade > 0 ? grade : null;
}

function fmtGrade(num, decimals = 1) {
  if (num === null || num === undefined || Number.isNaN(num)) return '—';
  return Number(num).toFixed(decimals);
}

/**
 * Formatea puntos ponderados a 2 decimales SIN redondear 3.947 hacia arriba a "3.95"
 * (evita que un 3.947 se muestre como "3.95" estando reprobado).
 */
function fmtPoints(num) {
  if (num === null || num === undefined || Number.isNaN(num)) return '0.00';
  const truncated = Math.floor((Number(num) + 1e-9) * 100) / 100;
  return truncated.toFixed(2);
}

/**
 * Calcula métricas de una Unidad / Área individual (o bloque único de 100%).
 * Soporta automáticamente tanto evaluaciones que suman 100% dentro de la unidad
 * (ej. 40+30+20+10 = 100% dentro de una unidad de 50%) como evaluaciones cuyos %
 * fueron ingresados como % directo del ramo (ej. 20+15+10+5 = 50% dentro de una unidad de 50%).
 */
function computeUnitStats(unit, passMark = 3.95, isMultiUnit = false) {
  const evals = unit.evals || [];
  const parsedUW = parseFloat(unit.weight);
  const unitWeight = Math.max(0, Number.isNaN(parsedUW) ? 100 : parsedUW);

  let rawTotalWeight = 0;
  for (const ev of evals) {
    rawTotalWeight += Math.max(0, parseFloat(ev.weight) || 0);
  }

  // Detectar si el usuario ingresó los % de la unidad sumando el peso de la unidad (ej. suman 50% en una unidad de 50%)
  const isDirectGlobalPct =
    isMultiUnit &&
    evals.length >= 2 &&
    unitWeight > 0 &&
    unitWeight < 100 &&
    Math.abs(rawTotalWeight - unitWeight) < 0.5;

  const expectedUnitSum = isDirectGlobalPct ? unitWeight : 100;
  const scaleTo100 = expectedUnitSum > 0 ? 100 / expectedUnitSum : 1;

  let gradedWeight = 0;   // En escala 0..100 de la unidad
  let ungradedWeight = 0; // En escala 0..100 de la unidad para evals pendientes
  let points = 0;         // Puntos ganados dentro de la unidad (escala 0..7.0)
  const evalComputed = [];

  for (const ev of evals) {
    const rawW = Math.max(0, parseFloat(ev.weight) || 0);
    const unitSharePct = rawW * scaleTo100; // % que representa dentro de esta unidad (0..100)
    const courseSharePct = (unitWeight / 100) * unitSharePct; // % real que vale en el ramo completo

    const isSubdivided = Array.isArray(ev.subEvals) && ev.subEvals.length > 0;

    if (isSubdivided) {
      const subCount = ev.subEvals.length;
      const subUnitSharePct = subCount > 0 ? unitSharePct / subCount : 0;
      const subCourseSharePct = subCount > 0 ? courseSharePct / subCount : 0;

      let subGradedPoints = 0;
      let subGradedSum = 0;
      let subGradedCount = 0;
      const subComputed = [];

      for (const sub of ev.subEvals) {
        const sg = normalizeGrade(sub.grade);
        let subContribUnit = null;
        let subContribCourse = null;

        if (sg !== null) {
          gradedWeight += subUnitSharePct;
          subContribUnit = sg * (subUnitSharePct / 100);
          subContribCourse = sg * (subCourseSharePct / 100);
          points += subContribUnit;
          subGradedPoints += subContribUnit;
          subGradedSum += sg;
          subGradedCount++;
        } else {
          ungradedWeight += subUnitSharePct;
        }

        subComputed.push({
          id: sub.id,
          name: sub.name,
          grade: sg,
          unitSharePct: Math.round(subUnitSharePct * 100) / 100,
          courseSharePct: Math.round(subCourseSharePct * 100) / 100,
          contribUnitPts: subContribUnit !== null ? Math.round(subContribUnit * 10000) / 10000 : null,
          contribCoursePts: subContribCourse !== null ? Math.round(subContribCourse * 10000) / 10000 : null,
          neededUniform: null
        });
      }

      const subAvg = subGradedCount > 0 ? Math.round((subGradedSum / subGradedCount) * 100) / 100 : null;
      const allSubGraded = subGradedCount === subCount && subCount > 0;
      // La app oficial de la U usa la nota de la evaluación redondeada a 1
      // decimal (la que se muestra) para calcular el aporte ponderado. Si se
      // usa el promedio exacto de las sub-notas, el ramo puede quedar 0.02
      // abajo (ej. 3.95 vs 3.97).
      const roundedSubAvg =
        subAvg !== null ? Number(fmtGrade(subAvg, 1)) : null;
      const parentContribution =
        allSubGraded && roundedSubAvg !== null
          ? roundedSubAvg * (unitSharePct / 100)
          : subGradedPoints;
      if (allSubGraded && roundedSubAvg !== null) {
        points += parentContribution - subGradedPoints;
      }

      evalComputed.push({
        id: ev.id,
        rawWeight: rawW,
        unitSharePct: Math.round(unitSharePct * 100) / 100,
        courseSharePct: Math.round(courseSharePct * 100) / 100,
        grade: allSubGraded ? subAvg : null,
        contribUnitPts:
          subGradedCount > 0 ? Math.round(parentContribution * 10000) / 10000 : null,
        contribCoursePts: null,
        isSubdivided: true,
        subCount,
        subGradedCount,
        subAvg,
        subEvalsComputed: subComputed
      });
    } else {
      const g = normalizeGrade(ev.grade);
      let contribUnitPts = null;
      let contribCoursePts = null;

      if (g !== null) {
        gradedWeight += unitSharePct;
        contribUnitPts = g * (unitSharePct / 100);
        contribCoursePts = g * (courseSharePct / 100);
        points += contribUnitPts;
      } else {
        ungradedWeight += unitSharePct;
      }

      evalComputed.push({
        id: ev.id,
        rawWeight: rawW,
        unitSharePct: Math.round(unitSharePct * 100) / 100,
        courseSharePct: Math.round(courseSharePct * 100) / 100,
        grade: g,
        contribUnitPts: contribUnitPts !== null ? Math.round(contribUnitPts * 10000) / 10000 : null,
        contribCoursePts: contribCoursePts !== null ? Math.round(contribCoursePts * 10000) / 10000 : null,
        isSubdivided: false,
        subCount: 0,
        subGradedCount: 0,
        subAvg: null,
        subEvalsComputed: []
      });
    }
  }

  const totalNormalizedWeight = rawTotalWeight * scaleTo100;
  const isWeightValid = Math.abs(totalNormalizedWeight - 100) <= 0.5;
  const pendingWeight = isWeightValid
    ? Math.max(0, Math.round(ungradedWeight * 10000) / 10000)
    : (ungradedWeight > 0.001 ? Math.round(ungradedWeight * 10000) / 10000 : Math.max(0, 100 - gradedWeight));
  // Truncamos los puntos a 2 decimales reales (ej. 3.947 -> 3.94; 3.950 -> 3.95)
  const exactPoints = Math.round(points * 10000) / 10000;
  const truncatedPoints = Math.floor((exactPoints + 1e-9) * 100) / 100;
  const currentAvg = gradedWeight > 0 ? exactPoints / (gradedWeight / 100) : null;

  // Nota necesaria redondeada SIEMPRE hacia arriba a 1 decimal (escala chilena real 1.0 a 7.0: ej. 3.769 -> 3.8)
  let neededUniform = null;
  let neededExact2Dec = null;
  if (pendingWeight > 0.001) {
    const rawNeeded = (passMark - exactPoints) / (pendingWeight / 100);
    neededExact2Dec = Math.ceil((rawNeeded - 1e-9) * 100) / 100;
    neededUniform = Math.ceil((rawNeeded - 1e-9) * 10) / 10;
  }

  // Calcular para cada evaluación pendiente cuánto necesita
  evalComputed.forEach((ec) => {
    if (ec.isSubdivided) {
      let hasPendingSub = false;
      ec.subEvalsComputed.forEach((subEc) => {
        if (subEc.grade === null && subEc.unitSharePct > 0) {
          subEc.neededUniform = neededUniform;
          subEc.neededExact2Dec = neededExact2Dec;
          hasPendingSub = true;
        } else {
          subEc.neededUniform = null;
          subEc.neededExact2Dec = null;
        }
      });
      if (hasPendingSub) {
        ec.neededUniform = neededUniform;
        ec.neededExact2Dec = neededExact2Dec;
      } else {
        ec.neededUniform = null;
        ec.neededExact2Dec = null;
      }
    } else {
      if (ec.grade === null && ec.unitSharePct > 0) {
        ec.neededUniform = neededUniform;
        ec.neededExact2Dec = neededExact2Dec;
      } else {
        ec.neededUniform = null;
        ec.neededExact2Dec = null;
      }
    }
  });

  const isComplete = pendingWeight <= 0.001 && totalNormalizedWeight >= 99.5;
  const passedUnit = isComplete
    ? exactPoints + 1e-9 >= passMark
    : neededUniform !== null && neededUniform <= 1.0;
  const failedUnit = isComplete
    ? exactPoints + 1e-9 < passMark
    : neededUniform !== null && neededUniform > 7.0;

  return {
    rawTotalWeight: Math.round(rawTotalWeight * 100) / 100,
    expectedUnitSum,
    isDirectGlobalPct,
    isWeightValid,
    totalWeight: Math.round(totalNormalizedWeight * 100) / 100,
    gradedWeight: Math.round(gradedWeight * 100) / 100,
    pendingWeight: Math.round(pendingWeight * 100) / 100,
    points: truncatedPoints,
    rawPoints: exactPoints,
    currentAvg: currentAvg !== null ? Math.round(currentAvg * 100) / 100 : null,
    neededUniform,
    neededExact2Dec,
    evalComputed,
    isComplete,
    passedUnit,
    failedUnit
  };
}

/**
 * Calcula métricas globales de un Ramo (incluyendo unidades EXIGIBLES, Acum.Opcional 70/30 y Asistencia).
 */
function computeCourseStats(course) {
  const passMark = parseFloat(course.passMark) || 3.95;
  const units = course.units || [];
  const isMultiUnit = units.length > 1;
  const unitStats = units.map((u) => computeUnitStats(u, passMark, isMultiUnit));

  let totalUnitWeight = 0;
  let globalGradedWeight = 0;
  let globalPendingWeight = 0;
  let globalPoints = 0;

  units.forEach((u, idx) => {
    const uw = Math.max(0, parseFloat(u.weight) || 0);
    const st = unitStats[idx];
    totalUnitWeight += uw;
    globalGradedWeight += (uw / 100) * st.gradedWeight;
    globalPendingWeight += (uw / 100) * st.pendingWeight;
    globalPoints += (uw / 100) * st.rawPoints;
  });

  // Truncamos los puntos globales a 2 decimales sin redondear 3.947 a 3.95
  const exactGlobalPoints = Math.round(globalPoints * 10000) / 10000;
  const truncatedGlobalPoints = Math.floor((exactGlobalPoints + 1e-9) * 100) / 100;
  const currentAvg =
    globalGradedWeight > 0 ? exactGlobalPoints / (globalGradedWeight / 100) : null;

  // Nota necesaria en escala chilena real (1 decimal hacia arriba, ej. 3.769 -> 3.8) y exacta a 2 dec
  const rawGlobalNeeded =
    globalPendingWeight > 0.001
      ? Math.ceil(((passMark - exactGlobalPoints) / (globalPendingWeight / 100) - 1e-9) * 10) / 10
      : null;
  const rawGlobalNeededExact2Dec =
    globalPendingWeight > 0.001
      ? Math.ceil(((passMark - exactGlobalPoints) / (globalPendingWeight / 100) - 1e-9) * 100) / 100
      : null;

  let maxExigibleNeeded = rawGlobalNeeded;
  let maxExigibleNeededExact2Dec = rawGlobalNeededExact2Dec;
  let exigibleWarningUnit = null;
  let hasFailedExigibleUnit = false;

  units.forEach((u, idx) => {
    if (!u.exigible) return;
    const st = unitStats[idx];
    if (st.failedUnit) {
      hasFailedExigibleUnit = true;
      exigibleWarningUnit = u.name;
    }
    if (st.neededUniform !== null) {
      if (maxExigibleNeeded === null || st.neededUniform > maxExigibleNeeded) {
        maxExigibleNeeded = st.neededUniform;
        exigibleWarningUnit = isMultiUnit ? u.name : null;
      }
    }
    if (st.neededExact2Dec !== null) {
      if (maxExigibleNeededExact2Dec === null || st.neededExact2Dec > maxExigibleNeededExact2Dec) {
        maxExigibleNeededExact2Dec = st.neededExact2Dec;
      }
    }
  });

  const isComplete = globalPendingWeight <= 0.001 && totalUnitWeight >= 99.5;

  // Examen Acumulativo Opcional Global (70% presentación + 30% acumulativa)
  const acum = course.acumOpcional || { enabled: false, weight: 30, grade: null };
  const acumWeightFrac = Math.min(0.9, Math.max(0.05, (parseFloat(acum.weight) || 30) / 100));
  const presWeightFrac = 1 - acumWeightFrac;

  const presentationBase = isComplete ? truncatedGlobalPoints : currentAvg;
  let neededInAcum = null;
  let neededInAcumExact2Dec = null;
  if (presentationBase !== null) {
    const rawAcumNeed = (passMark - presentationBase * presWeightFrac) / acumWeightFrac;
    neededInAcum = Math.ceil((rawAcumNeed - 1e-9) * 10) / 10;
    neededInAcumExact2Dec = Math.ceil((rawAcumNeed - 1e-9) * 100) / 100;
  }

  const neededInAcumWithCurrentPointsOnly =
    Math.ceil(((passMark - exactGlobalPoints * presWeightFrac) / acumWeightFrac - 1e-9) * 10) / 10;

  const acumGrade = normalizeGrade(acum.grade);
  let finalWithAcum = null;
  if (acum.enabled && acumGrade !== null && presentationBase !== null) {
    finalWithAcum =
      Math.floor(((presentationBase * presWeightFrac + acumGrade * acumWeightFrac) + 1e-9) * 100) / 100;
  }

  const effectiveFinalGrade =
    finalWithAcum !== null ? finalWithAcum : isComplete ? truncatedGlobalPoints : currentAvg;

  const attendanceStats = computeAttendanceStats(
    course.attendance || { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
  );

  return {
    passMark,
    unitStats,
    totalUnitWeight: Math.round(totalUnitWeight * 100) / 100,
    globalGradedWeight: Math.round(globalGradedWeight * 100) / 100,
    globalPendingWeight: Math.round(globalPendingWeight * 100) / 100,
    globalPoints: truncatedGlobalPoints,
    rawGlobalPoints: exactGlobalPoints,
    currentAvg: currentAvg !== null ? Math.round(currentAvg * 100) / 100 : null,
    rawGlobalNeeded,
    rawGlobalNeededExact2Dec,
    effectiveNeeded: maxExigibleNeeded,
    effectiveNeededExact2Dec: maxExigibleNeededExact2Dec,
    exigibleWarningUnit,
    hasFailedExigibleUnit,
    isComplete,
    neededInAcum,
    neededInAcumExact2Dec,
    neededInAcumWithCurrentPointsOnly,
    finalWithAcum,
    acumEnabled: Boolean(acum.enabled),
    acumPending: Boolean(acum.enabled && acumGrade === null),
    effectiveFinalGrade:
      effectiveFinalGrade !== null ? Math.floor((effectiveFinalGrade + 1e-9) * 100) / 100 : null,
    attendanceStats
  };
}

/**
 * Calcula métricas de Asistencia (porcentaje actual, cuántas faltas quedan disponibles y cuántas clases seguidas asistir).
 */
function pad2(value) {
  return String(value).padStart(2, '0');
}

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function dmyToIso(value) {
  const match = String(value || '').trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (!match) return '';
  return `${match[3]}-${pad2(match[2])}-${pad2(match[1])}`;
}

/**
 * Registros fechados de asistencia. Cada uno cuenta como una sesión.
 * status: 'present' | 'absent'.
 */
function normalizeAttendanceRecords(att) {
  if (!att || !Array.isArray(att.records)) return [];
  return att.records.filter(
    (record) =>
      record &&
      typeof record === 'object' &&
      Boolean(record.date) &&
      (record.status === 'present' || record.status === 'absent')
  );
}

/**
 * Base histórica anterior a los registros fechados (por compatibilidad con
 * contadores importados de versiones previas o del OCR de asistencia).
 */
function attendanceBase(att, records = normalizeAttendanceRecords(att)) {
  if (att && att.recordBase && Number.isFinite(Number(att.recordBase.attended))) {
    const attended = Math.max(0, parseInt(att.recordBase.attended, 10) || 0);
    return {
      attended,
      held: Math.max(attended, parseInt(att.recordBase.held, 10) || 0)
    };
  }
  if (records.length === 0) {
    const attended = Math.max(0, parseInt(att?.attended, 10) || 0);
    return {
      attended,
      held: Math.max(attended, parseInt(att?.held, 10) || 0)
    };
  }
  return { attended: 0, held: 0 };
}

function syncAttendanceCounters(att) {
  if (!att) return;
  const records = normalizeAttendanceRecords(att);
  const base = attendanceBase(att, records);
  const present = records.filter((record) => record.status === 'present').length;
  att.attended = base.attended + present;
  att.held = Math.max(att.attended, base.held + records.length);
}

function addAttendanceRecord(att, status, date, recordId, time = '', end = '') {
  if (!att) return null;
  const current = normalizeAttendanceRecords(att);
  if (!att.recordBase) {
    att.recordBase = attendanceBase(att, current);
  }
  const record = {
    id: recordId || `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : todayIso(),
    status: status === 'absent' ? 'absent' : 'present',
    time: time ? String(time) : '',
    end: end ? String(end) : '',
    createdAt: new Date().toISOString()
  };
  att.records = [...current, record];
  syncAttendanceCounters(att);
  return record;
}

function removeAttendanceRecord(att, recordId) {
  if (!att || !Array.isArray(att.records)) return false;
  const filtered = att.records.filter((record) => record && record.id !== recordId);
  if (filtered.length === att.records.length) return false;
  att.records = filtered;
  syncAttendanceCounters(att);
  return true;
}

function latestScheduledClassDate(att, today = todayIso()) {
  const schedule = normalizeSchedule(att && att.schedule);
  const scheduledDows = new Set();
  SCHEDULE_DAYS.forEach((day) => {
    if ((schedule[day.key] || []).length > 0) scheduledDows.add(day.dow);
  });
  if (scheduledDows.size === 0) return null;
  const start = parseIsoDate(att && att.startDate);
  const todayDate = parseIsoDate(today);
  const end = parseIsoDate(att && att.endDate) || todayDate;
  if (!start || !todayDate || !end) return null;
  const startD = new Date(start.y, start.mo - 1, start.d);
  const endD = new Date(end.y, end.mo - 1, end.d);
  const todayD = new Date(todayDate.y, todayDate.mo - 1, todayDate.d);
  const limit = endD < todayD ? endD : todayD;
  if (limit < startD) return null;
  const cursor = new Date(limit);
  let guard = 0;
  while (cursor >= startD && guard < 800) {
    if (scheduledDows.has(cursor.getDay())) {
      return `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}-${pad2(cursor.getDate())}`;
    }
    cursor.setDate(cursor.getDate() - 1);
    guard += 1;
  }
  return null;
}

function isoFromDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Lista todas las sesiones programadas (fecha + bloque) desde el inicio del
 * período hasta hoy o hasta el fin del período, lo que ocurra primero.
 */
function listScheduledSessions(att, until = todayIso()) {
  const schedule = normalizeSchedule(att && att.schedule);
  const start = parseIsoDate(att && att.startDate);
  const end = parseIsoDate(att && att.endDate);
  const untilDate = parseIsoDate(until);
  if (!start || !end || !untilDate) return [];
  const startD = new Date(start.y, start.mo - 1, start.d);
  const endD = new Date(end.y, end.mo - 1, end.d);
  const untilD = new Date(untilDate.y, untilDate.mo - 1, untilDate.d);
  const limit = endD < untilD ? endD : untilD;
  if (limit < startD) return [];
  const rangesByDow = {};
  SCHEDULE_DAYS.forEach((day) => {
    const ranges = schedule[day.key] || [];
    if (ranges.length > 0) rangesByDow[day.dow] = ranges;
  });
  const sessions = [];
  const cursor = new Date(startD);
  let guard = 0;
  while (cursor <= limit && guard < 1200) {
    const ranges = rangesByDow[cursor.getDay()] || [];
    ranges.forEach((range) => {
      sessions.push({
        date: isoFromDate(cursor),
        start: minutesToTime(range.start),
        end: minutesToTime(range.end),
        dow: cursor.getDay()
      });
    });
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return sessions;
}

/**
 * Cruza las sesiones programadas con los registros. Si un registro no tiene
 * hora (versiones anteriores), se asigna en orden a los bloques de ese día.
 */
function attendanceSessionsWithRecords(att, until = todayIso()) {
  const sessions = listScheduledSessions(att, until);
  if (sessions.length === 0) return [];
  const records = normalizeAttendanceRecords(att);
  const byDate = new Map();
  records.forEach((record) => {
    if (!byDate.has(record.date)) byDate.set(record.date, []);
    byDate.get(record.date).push(record);
  });
  const used = new Set();
  sessions.forEach((session) => {
    const list = byDate.get(session.date) || [];
    let record = list.find(
      (candidate) => !used.has(candidate) && candidate.time && candidate.time === session.start
    );
    if (!record) record = list.find((candidate) => !used.has(candidate));
    if (record) {
      used.add(record);
      session.record = record;
    }
  });
  return sessions;
}

/**
 * Devuelve la primera sesión programada (desde el inicio) que no tiene
 * asistencia ni falta registrada. Null si está al día o no hay clases aún.
 */
function attendancePendingRecord(att, today = todayIso()) {
  if (!att || !att.enabled) return null;
  const sessions = attendanceSessionsWithRecords(att, today);
  const missing = sessions.find((session) => !session.record);
  if (!missing) return null;
  return {
    date: missing.date,
    start: missing.start,
    end: missing.end,
    reason: normalizeAttendanceRecords(att).length > 0 ? 'pending' : 'empty'
  };
}

function computeAttendanceStats(att) {
  const enabled = Boolean(att && att.enabled);
  const minPct = Math.min(100, Math.max(1, parseFloat(att?.minPct) || 80));
  const records = normalizeAttendanceRecords(att);
  const base = attendanceBase(att, records);
  const presentCount = records.filter((record) => record.status === 'present').length;
  const attended = base.attended + presentCount;
  const held = Math.max(attended, base.held + records.length);
  const totalEstimated =
    att?.totalEstimated && parseInt(att.totalEstimated, 10) > 0
      ? Math.max(held, parseInt(att.totalEstimated, 10))
      : null;

  // Horario semanal: estimación de clases a partir de fechas + bloques.
  const schedule = normalizeSchedule(att && att.schedule);
  const estimate = estimateScheduleTotals(att && att.startDate, att && att.endDate, schedule);
  const estTotal = estimate.total || 0;
  const blocksPerWeek = estimate.blocksPerWeek;
  const weeks = estimate.weeks;
  const weekMinutes = estimate.weekMinutes;

  const currentPct = held > 0 ? Math.round((attended / held) * 1000) / 10 : null;

  const canMissConsecutiveNow =
    held > 0 ? Math.max(0, Math.floor((attended * 100) / minPct - held + 1e-9)) : 0;

  let mustAttendNext = 0;
  if (held > 0 && currentPct < minPct) {
    if (minPct < 100) {
      mustAttendNext = Math.max(
        0,
        Math.ceil((minPct * held - attended * 100) / (100 - minPct) - 1e-9)
      );
    } else {
      mustAttendNext = null;
    }
  }

  // El total para el cálculo semestral usa el estimado del horario si no hay uno manual.
  const totalForAbsences = totalEstimated !== null ? totalEstimated : estTotal > 0 ? estTotal : null;
  let maxAbsencesSemester = null;
  const currentAbsences = held - attended;
  let remainingAbsencesSemester = null;
  if (totalForAbsences !== null) {
    maxAbsencesSemester = Math.floor((totalForAbsences * (100 - minPct)) / 100 + 1e-9);
    remainingAbsencesSemester = maxAbsencesSemester - currentAbsences;
  }

  return {
    enabled,
    minPct,
    attended,
    held,
    records,
    legacyHeld: base.held,
    totalEstimated: totalForAbsences,
    currentPct,
    currentAbsences,
    canMissConsecutiveNow,
    mustAttendNext,
    maxAbsencesSemester,
    remainingAbsencesSemester,
    estTotal,
    blocksPerWeek,
    weeks,
    weekMinutes,
    schedule,
    isAtRisk: held > 0 && currentPct < minPct
  };
}

/* ==========================================================================
   Horario semanal de clases (L M X J V) · fechas, bloques y estimación
   ========================================================================== */

const SCHEDULE_DAYS = [
  { key: 'lun', label: 'L', full: 'Lunes', dow: 1 },
  { key: 'mar', label: 'M', full: 'Martes', dow: 2 },
  { key: 'mie', label: 'X', full: 'Miércoles', dow: 3 },
  { key: 'jue', label: 'J', full: 'Jueves', dow: 4 },
  { key: 'vie', label: 'V', full: 'Viernes', dow: 5 }
];

function parseTimeToMinutes(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(24 * 60, Math.round(value)));
  }
  const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function minutesToTime(mins) {
  const total = Math.max(0, Math.min(24 * 60, Math.round(mins)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function normalizeRangeList(list) {
  return (Array.isArray(list) ? list : [])
    .map((raw) => {
      const item = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const startRaw = Array.isArray(raw) ? raw[0] : item.start;
      const endRaw = Array.isArray(raw) ? raw[1] : item.end;
      const start =
        typeof startRaw === 'number' ? startRaw : parseTimeToMinutes(startRaw);
      const end = typeof endRaw === 'number' ? endRaw : parseTimeToMinutes(endRaw);
      if (start === null || end === null || end <= start) return null;
      return { start, end };
    })
    .filter(Boolean)
    .sort((a, b) => a.start - b.start);
}

function normalizeSchedule(schedule) {
  const out = {};
  SCHEDULE_DAYS.forEach(({ key }) => {
    const ranges = normalizeRangeList(schedule && schedule[key]);
    if (ranges.length > 0) out[key] = ranges;
  });
  return out;
}

function parseIsoDate(value) {
  const m = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { y: parseInt(m[1], 10), mo: parseInt(m[2], 10), d: parseInt(m[3], 10) };
}

function estimateScheduleTotals(startDate, endDate, schedule) {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);
  const sched = normalizeSchedule(schedule);
  const result = { total: 0, blocksPerWeek: 0, weeks: 0, weekMinutes: 0, valid: false };

  if (start && end) {
    const startD = new Date(start.y, start.mo - 1, start.d);
    const endD = new Date(end.y, end.mo - 1, end.d);
    if (!Number.isNaN(startD.getTime()) && !Number.isNaN(endD.getTime()) && endD >= startD) {
      result.valid = true;
      result.weeks = Math.round(((endD - startD) / 86400000 + 1) / 7 * 10) / 10;
      const cursor = new Date(startD);
      let guard = 0;
      while (cursor <= endD && guard < 600) {
        const day = SCHEDULE_DAYS.find((x) => x.dow === cursor.getDay());
        if (day && sched[day.key]) result.total += sched[day.key].length;
        cursor.setDate(cursor.getDate() + 1);
        guard += 1;
      }
    }
  }

  Object.values(sched).forEach((ranges) => {
    result.blocksPerWeek += ranges.length;
    result.weekMinutes += ranges.reduce((acc, r) => acc + (r.end - r.start), 0);
  });

  return result;
}

/**
 * Une rangos consecutivos (hueco <= maxGap) para mostrarlos como una sola
 * franja con sus recreos. Devuelve { start, end, blocks, recreos:[{start,end}] }.
 */
function mergeRangesForDisplay(ranges, maxGap = 20) {
  const list = normalizeRangeList(ranges);
  if (list.length === 0) return null;
  const merged = [];
  let current = { start: list[0].start, end: list[0].end, blocks: 1, recreos: [] };
  for (let i = 1; i < list.length; i++) {
    const gap = list[i].start - current.end;
    if (gap >= 0 && gap <= maxGap) {
      current.recreos.push({ start: current.end, end: list[i].start });
      current.end = list[i].end;
      current.blocks += 1;
    } else {
      merged.push(current);
      current = { start: list[i].start, end: list[i].end, blocks: 1, recreos: [] };
    }
  }
  merged.push(current);
  return merged;
}

/* ==========================================================================
   Parser del PDF de HORARIO de Utalmático
   Formato: grilla semanal; filas = bloques "N  HH:MM - HH:MM"; columnas =
   LUNES..SÁBADO; cada celda: nombre del ramo, "TIPO | SEC | CODIGO" y
   "SALA | SEMESTRAL". Sábado y AYUDANTIA se ignoran.
   ========================================================================== */


function scheduleCellToEntry(text, dayKey) {
  // El PDF separa "802", "|" y "SEMESTRAL" en items distintos; unimos todo
  // y extraemos tipo/código/sala con regex no ancladas para tolerar cortes.
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;

  // Quita el rótulo "1 08:30 - 09:30" que comparte celda con el ramo.
  const body = raw
    .replace(/^(?:\d{1,2}\s+)?\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*/, '')
    .trim();
  if (!body) return null;

  const typeMatch = body.match(
    /(CATEDRA|LABORATORIO|PRACTICA|AYUDANTIA|TALLER|SEMINARIO)\s*\|\s*[A-Z0-9]*\s*\|\s*([A-Z0-9]+)/i
  );
  const roomMatch = body.match(/(?:^|\s)(\d{3,4})\s*(?:\|\s*){1,2}SEMESTRAL/i);
  if (!typeMatch) return null;

  const type = typeMatch[1].toUpperCase();
  const code = typeMatch[2];
  const room = roomMatch ? roomMatch[1] : '';
  if (type === 'AYUDANTIA') return null; // ayudantías no cuentan

  let name = body.replace(typeMatch[0], ' ');
  if (roomMatch) name = name.replace(roomMatch[0], ' ');
  name = name.replace(/\s+/g, ' ').trim();
  if (!name) return null;
  return { name, type, code, room, dayKey };
}

/**
 * Convierte el texto plano del PDF (o del OCR) en cursos con horario.
 * Best-effort: funciona con la extracción por líneas del PDF de Utalmático.
 */
/**
 * Fallback de texto plano (OCR de escaneos): no conserva coordenadas, así que
 * no puede mapear columnas de forma confiable. La UI muestra el texto crudo.
 * El parseo real usa parseSchedulePdfRows con coordenadas del PDF.
 */
function parseSchedulePdfText() {
  return [];
}

/**
 * Parser estructurado: recibe items del PDF con coordenadas {x, y, str}
 * agrupados por página. Es el camino principal para el PDF real.
 * rows: [{ y, items: [{x, str}] }] por página (una fila física por entrada).
 */
function parseSchedulePdfRows(rows) {
  const all = Array.isArray(rows) ? rows : [];
  if (all.length === 0) return [];

  // 1. Header con nombres de días → ancla X (centro de cada columna).
  //    Se buscan los nombres exactos en todo el documento (no se exige una
  //    fila "HORARIO LUNES" concreta), así funcionan también PDFs con otro
  //    orden de encabezados o con celdas partidas en varias filas.
  const dayNameToKey = {
    LUNES: 'lun', LUN: 'lun', MARTES: 'mar', MAR: 'mar', MIERCOLES: 'mie',
    MIE: 'mie', JUEVES: 'jue', JUE: 'jue', VIERNES: 'vie', VIE: 'vie',
    SABADO: 'sab', SAB: 'sab'
  };
  const dayToken = (value) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
  const dayHeaders = [];
  all.forEach((row) => {
    (row.items || []).forEach((item) => {
      const key = dayNameToKey[dayToken(item.str)];
      if (key && typeof item.x === 'number' && !dayHeaders.some((d) => d.key === key)) {
        dayHeaders.push({ x: item.x, key });
      }
    });
  });
  if (dayHeaders.length < 2) return [];

  // El texto de una celda empieza en el borde izquierdo, mientras el header
  // suele estar centrado. Asignamos cada item al día cuyo header esté más cerca.
  const dayOf = (x) => {
    let best = null;
    let bestDist = Infinity;
    dayHeaders.forEach((d) => {
      const dist = Math.abs(x - d.x);
      if (dist < bestDist) {
        bestDist = dist;
        best = d.key;
      }
    });
    return best;
  };

  // 2. Bandas: cada bloque de horario (fila con "# HH:MM - HH:MM" o
  //    "HH:MM - HH:MM") abre una banda; las líneas siguientes acumulan
  //    celdas por día hasta el siguiente bloque.
  const bands = [];
  all.forEach((row) => {
    const cells = new Map();
    (row.items || []).forEach((item) => {
      const str = String(item.str || '').trim();
      if (!str) return;
      const day = dayOf(item.x);
      if (!day) return;
      if (!cells.has(day)) cells.set(day, []);
      cells.get(day).push({ str, h: Number(item.h) || 0 });
    });

    let blockRange = null;
    cells.forEach((items) => {
      if (blockRange) return;
      const text = items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
      const m = text.match(
        /^(?:\d{1,2}\s+)?(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})(?:\s|$)/
      );
      if (m) blockRange = { start: m[1], end: m[2] };
    });

    if (blockRange) {
      bands.push({ blockRange, cells });
    } else if (bands.length > 0) {
      const band = bands[bands.length - 1];
      cells.forEach((items, day) => {
        if (!band.cells.has(day)) band.cells.set(day, []);
        band.cells.get(day).push(...items);
      });
    }
  });

  // 4. Por banda y columna de día: parsear celda y acumular por curso.
  //    La clave es el CÓDIGO de sección (único por ramo); el nombre puede
  //    venir recortado en bloques intermedios del PDF.
  const resultMap = new Map();
  bands.forEach((band) => {
    const isBlockMarker = (str) =>
      /^\d{1,2}$/.test(str) ||
      /^(?:\d{1,2}\s+)?\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}$/.test(str);
    const cellText = (dayKey) => {
      // La etiqueta del bloque ("1", "08:30 - 09:30") no es contenido del ramo
      // y además usa una fuente más grande: se excluye antes de comparar
      // tamaños para no descartar el nombre del curso por error.
      const items = (band.cells.get(dayKey) || []).filter(
        (item) => !isBlockMarker(item.str)
      );
      const maxH = items.reduce((max, item) => Math.max(max, item.h), 0);
      return items
        .filter((item) => {
          // El docente va en una fuente más pequeña que el nombre del ramo.
          // Solo se descarta cuando la diferencia es clara dentro de la misma
          // celda; tipo, sección y sala se conservan por sus "|" o dígitos.
          if (!maxH || !item.h || maxH - item.h < 0.6) return true;
          const text = item.str.trim();
          if (
            /^(CATEDRA|LABORATORIO|PRACTICA|AYUDANTIA|TALLER|SEMINARIO)$/i.test(text) ||
            /^[A-Z]$/.test(text) ||
            item.str.includes('|') ||
            /\d/.test(item.str) ||
            /SEMESTRAL/i.test(item.str)
          ) {
            return true;
          }
          return false;
        })
        .map((item) => item.str.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
    };
    SCHEDULE_DAYS.forEach(({ key: dayKey }) => {
      if (dayKey === 'sab' || !band.blockRange) return;
      const text = cellText(dayKey);
      if (!text) return;
      const entry = scheduleCellToEntry(text, dayKey);
      if (!entry) return;
      const key = entry.code;
      if (!resultMap.has(key)) {
        resultMap.set(key, { code: key, name: entry.name, room: entry.room || '', days: {} });
      }
      const course = resultMap.get(key);
      if (entry.room && !course.room) course.room = entry.room;
      // Si el nombre de esta celda es más completo, lo preferimos.
      if (entry.name.split(' ').length > course.name.split(' ').length) {
        course.name = entry.name;
      }
      if (!course.days[dayKey]) course.days[dayKey] = [];
      course.days[dayKey].push([band.blockRange.start, band.blockRange.end]);
    });
  });

  return Array.from(resultMap.values()).map((course) => ({
    key: normalizeMatchKey(course.name),
    code: course.code,
    name: course.name,
    room: course.room,
    days: course.days
  }));
}

/**
 * Nota actual visible: la ponderada acumulada, no el promedio de lo evaluado.
 * - Ramo completo: nota final (incluye acumulativa si corresponde).
 * - Ramo parcial: puntos ponderados sobre 7 según el % ya evaluado.
 * - Sin evaluaciones con nota: null (se muestra como "—").
 */
function displayCurrentGrade(stats) {
  if (!stats) return null;
  if (stats.isComplete && stats.effectiveFinalGrade !== null && stats.effectiveFinalGrade !== undefined) {
    return stats.effectiveFinalGrade;
  }
  return stats.globalGradedWeight > 0 ? stats.globalPoints : null;
}

/* ==========================================================================
   Parser Inteligente de Tablas Utalca (Copy-Paste + OCR de Pantallazos)
   Ignora fechas corruptas por OCR para no confundirlas jamás con %
   ========================================================================== */

const UtalcaParser = {
  parseCourseHeader(rawLine) {
    const parts = String(rawLine || '')
      .split('|')
      .map((part) => part.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (parts.length < 2) return null;
    const codeIndex = parts.findIndex((part) => /^c[oó]digo\s+curso\s*:/i.test(part));
    if (codeIndex < 1) return null;
    let code = '';
    let section = '';
    let teacher = '';
    parts.slice(codeIndex).forEach((part) => {
      if (/^c[oó]digo\s+curso\s*:/i.test(part)) {
        code = part.replace(/^c[oó]digo\s+curso\s*:/i, '').trim();
      } else if (/^secci[oó]n\s*:/i.test(part)) {
        section = part.replace(/^secci[oó]n\s*:/i, '').trim();
      } else if (!teacher) {
        teacher = part;
      }
    });
    return {
      name: parts.slice(0, codeIndex).join(' ').trim(),
      code,
      section,
      teacher
    };
  },

  historyMatchKey(value) {
    return String(value || '')
      .replace(/^\(talca\)\s*/i, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  },

  historySemesterFromCourse(course) {
    const dates = [];
    const pushDate = (value) => {
      const text = String(value || '').trim();
      if (!text) return;
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : dmyToIso(text);
      if (iso) dates.push(iso);
    };
    (course.units || []).forEach((unit) => {
      (unit.evals || []).forEach((ev) => {
        pushDate(ev.date);
        (ev.subEvals || []).forEach((sub) => pushDate(sub.date));
      });
    });
    if (course.acumOpcional) pushDate(course.acumOpcional.date);
    dates.sort();
    const latest = dates[dates.length - 1];
    if (!latest) return null;
    const year = parseInt(latest.slice(0, 4), 10);
    const month = parseInt(latest.slice(5, 7), 10);
    const sem = month >= 8 ? 2 : 1;
    return {
      name: `${year}/${sem}`,
      startDate: sem === 1 ? `${year}-03-01` : `${year}-08-01`,
      endDate: sem === 1 ? `${year}-07-31` : `${year}-12-31`
    };
  },

  courseFromSummary(record) {
    const hasGrade = record.grade !== null && record.grade !== undefined;
    return {
      id: uid(),
      name: record.name,
      code: record.code || '',
      section: record.section || '',
      teacher: '',
      period: record.period,
      credits: Number(record.credits) || 0,
      passMark: 3.95,
      units: [
        {
          id: uid(),
          name: 'Nota final',
          weight: 100,
          exigible: true,
          evals: [
            {
              id: uid(),
              name: 'Nota final del curso',
              date: '',
              weight: 100,
              grade: hasGrade ? record.grade : null
            }
          ]
        }
      ],
      acumOpcional: { enabled: false, weight: 30, grade: null, date: '' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null },
      officialFinalGrade: hasGrade ? record.grade : null,
      officialUpdatedAt: ''
    };
  },

  parseCourseSummary(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    const records = [];
    const seen = new Set();
    for (let i = 0; i < lines.length; i += 1) {
      const match = lines[i].match(/(\d{4})-([12])\s+(.+)$/);
      if (!match) continue;
      const period = `${match[1]}/${match[2]}`;
      const rest = match[3];
      let name = '';
      let code = '';
      if (rest.includes('\t')) {
        const parts = rest
          .split('\t')
          .map((part) => part.trim())
          .filter(Boolean);
        name = parts[0] || '';
        if (parts[1] && /^[A-Z0-9-]{4,}$/i.test(parts[1])) code = parts[1];
      }
      let section = '';
      let grade = null;
      let credits = 0;
      for (let j = i + 1; j < Math.min(i + 6, lines.length); j += 1) {
        const nextRaw = lines[j].trim();
        if (/(\d{4})-([12])\s+/.test(nextRaw)) break;
        if (!code && /^[A-Z0-9-]{4,}$/i.test(nextRaw)) {
          code = nextRaw;
          continue;
        }
        const meta = nextRaw
          .replace(/\t+/g, ' ')
          .replace(/\s+/g, ' ')
          .match(/^([A-Z])\s+(Semestral|Anual)\s+([\d.,]+|-)\s+(\d+)$/i);
        if (meta) {
          section = meta[1].toUpperCase();
          grade = meta[3] === '-' ? null : parseFloat(meta[3].replace(',', '.'));
          credits = parseInt(meta[4], 10) || 0;
          break;
        }
      }
      if (!name) {
        name = rest.replace(/\t+/g, ' ').trim();
      }
      if (code) {
        const codeIndex = name.indexOf(code);
        if (codeIndex > 0) name = name.slice(0, codeIndex).trim();
      }
      name = name.replace(/^["']+/, '').replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const key = `${period}|${code || name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      records.push({ period, name, code, section, grade, credits });
    }
    return records;
  },

  parseHistory(rawText) {
    const text = String(rawText || '');
    const summary = this.parseCourseSummary(text);
    const details = this.parseMany(text);
    const byCode = new Map();
    const byName = new Map();
    summary.forEach((record) => {
      if (record.code) {
        const key = record.code.toUpperCase();
        if (!byCode.has(key)) byCode.set(key, []);
        byCode.get(key).push(record);
      }
      const nameKey = this.historyMatchKey(record.name);
      if (!byName.has(nameKey)) byName.set(nameKey, []);
      byName.get(nameKey).push(record);
    });

    const groups = new Map();
    const used = new Set();
    const addCourse = (period, course) => {
      if (!period) return;
      if (!groups.has(period)) groups.set(period, []);
      groups.get(period).push(course);
    };

    details.forEach((course) => {
      const code = String(course.code || '').toUpperCase();
      const candidates =
        (code && byCode.get(code)) || byName.get(this.historyMatchKey(course.name)) || [];
      const inferred = this.historySemesterFromCourse(course);
      const record =
        candidates.find((item) => inferred && item.period === inferred.name) ||
        candidates[0] ||
        null;
      const period = record ? record.period : inferred ? inferred.name : '';
      if (!period) return;
      if (record) {
        used.add(record);
        course.code = course.code || record.code;
        course.section = course.section || record.section;
        if (record.credits) course.credits = record.credits;
        if (record.grade !== null && record.grade !== undefined) {
          course.officialFinalGrade = record.grade;
          course.officialUpdatedAt = '';
        }
      }
      course.period = period;
      addCourse(period, course);
    });

    summary.forEach((record) => {
      if (used.has(record)) return;
      addCourse(record.period, this.courseFromSummary(record));
    });

    return Array.from(groups.entries())
      .map(([name, courses]) => {
        const [yearText, semText] = name.split('/');
        const year = parseInt(yearText, 10);
        const sem = parseInt(semText, 10) || 1;
        return {
          name,
          startDate: sem === 1 ? `${year}-03-01` : `${year}-08-01`,
          endDate: sem === 1 ? `${year}-07-31` : `${year}-12-31`,
          courses
        };
      })
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
  },

  mallaKey(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  },

  parseCurriculum(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    const courses = [];
    let current = null;
    const warnings = [];

    for (const rawLine of lines) {
      const line = rawLine.replace(/\u00a0/g, ' ').trimEnd();
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^totales\b/i.test(trimmed)) {
        current = null;
        continue;
      }
      if (trimmed.startsWith('-')) {
        if (!current) continue;
        const text = trimmed
          .replace(/^[-–—]\s*/, '')
          .replace(/\(prerrequisito\)/i, '')
          .trim();
        if (!text) continue;
        const creditMatch =
          text.match(/por cantidad de cr[eé]ditos?\s+ects?\s*\((\d+)\)/i) ||
          text.match(/ects?\s*\((\d+)\)/i);
        if (creditMatch) {
          current.creditsRequired = parseInt(creditMatch[1], 10) || null;
        } else {
          current.prerequisites.push(text);
        }
        continue;
      }

      const parts = line
        .split('\t')
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length === 0) continue;

      const first = parts[0];
      const levelNumber = /^\d{1,3}$/.test(first) ? parseInt(first, 10) : null;
      if (
        levelNumber !== null &&
        levelNumber >= 1 &&
        levelNumber <= 99 &&
        parts.length >= 2
      ) {
        const name = parts[1].replace(/\s+/g, ' ').trim();
        current = {
          id: uid(),
          level: levelNumber,
          name,
          type: parts[2] || '',
          duration: '',
          hours: 0,
          credits: 0,
          prerequisites: [],
          creditsRequired: null,
          isSport: levelNumber === 98 || /deporte/i.test(name),
          isElective: /electivo/i.test(name) || parts[2] === 'EL'
        };
        if (parts.length >= 5) {
          current.duration = parts[3] || '';
          current.hours = parseFloat(String(parts[4]).replace(',', '.')) || 0;
          current.credits = parseFloat(String(parts[5]).replace(',', '.')) || 0;
        }
        if (!current.credits) {
          const last = parts[parts.length - 1];
          if (/^\d+(?:[.,]\d+)?$/.test(last)) {
            current.credits = parseFloat(last.replace(',', '.')) || 0;
          }
        }
        courses.push(current);
        continue;
      }

      if (current && /^(anual|semestral)/i.test(first)) {
        current.duration = first;
        current.hours = parseFloat(String(parts[1] || '').replace(',', '.')) || 0;
        current.credits = parseFloat(String(parts[2] || '').replace(',', '.')) || 0;
      }
    }

    const unique = [];
    const seen = new Set();
    courses.forEach((course) => {
      const key = `${course.level}|${this.mallaKey(course.name)}`;
      if (seen.has(key)) {
        warnings.push(`Ramo repetido ignorado: ${course.name}`);
        return;
      }
      seen.add(key);
      unique.push(course);
    });

    unique.forEach((course) => {
      if (!course.credits) warnings.push(`Sin créditos: ${course.name}`);
    });

    const levelsMap = new Map();
    unique.forEach((course) => {
      if (!levelsMap.has(course.level)) {
        levelsMap.set(course.level, { level: course.level, courses: [] });
      }
      levelsMap.get(course.level).courses.push(course);
    });
    const levels = Array.from(levelsMap.values()).sort((a, b) => a.level - b.level);
    const totalCredits = unique.reduce((sum, course) => sum + course.credits, 0);
    const names = new Set(unique.map((course) => this.mallaKey(course.name)));
    unique.forEach((course) => {
      course.prerequisites.forEach((prereq) => {
        const key = this.mallaKey(prereq);
        if (!names.has(key)) {
          warnings.push(`Prerrequisito no encontrado: ${prereq}`);
        }
      });
    });

    return {
      levels,
      courses: unique,
      totalCredits,
      courseCount: unique.length,
      warnings: Array.from(new Set(warnings)).slice(0, 12)
    };
  },

  parseMany(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    const blocks = [];
    let current = [];
    for (const line of lines) {
      if (this.parseCourseHeader(line)) {
        if (current.length > 0) blocks.push(current);
        current = [line];
      } else if (current.length > 0) {
        current.push(line);
      }
    }
    if (current.length > 0) blocks.push(current);
    if (blocks.length < 2) return [];
    return blocks
      .map((block) => this.parse(block.join('\n')))
      .filter((course) => course && course.name);
  },

  parse(rawText) {
    let rawLines = String(rawText || '').split(/\r?\n/);
    let headerMeta = null;
    const headerIndex = rawLines.findIndex((line) => this.parseCourseHeader(line));
    if (headerIndex >= 0) {
      headerMeta = this.parseCourseHeader(rawLines[headerIndex]);
      rawLines = rawLines.slice(headerIndex);
      rawLines[0] = headerMeta.name;
    }
    const lines = rawLines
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

      // 1. Detectar Asistencia institucional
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

      // 2. Detectar Unidad / Área con EXIGIBLE o NO EXIGIBLE (ej. "PSICOTERAPIA COGNITIVO CONDUCTUAL EXIGIBLE 50" o "Práctica NO EXIGIBLE 100")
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

      // 3. Detectar Acum.Opcional ("Acum.Opcional" / "Acumulativa")
      if (/acum\.?\s*opcional|acumulativ[ao]/i.test(line)) {
        acumOpcional.enabled = true;
        const { dateStr, cleanTail } = this.stripAndExtractDate(line);
        if (dateStr) acumOpcional.date = dateStr;
        const nums = this.extractNumbersAfter(cleanTail);
        if (nums.weight !== null) acumOpcional.weight = nums.weight;
        if (nums.grade !== null) acumOpcional.grade = nums.grade;
        continue;
      }

      // 4. Detectar fila de Evaluación (con "Obligatoria", o con fecha, o "Evaluación X", o texto + %)
      const hasObligatoria = /obligator[ií1l]a/i.test(line);
      const startsWithEval = /^evaluaci[oó]n\s*\d/i.test(line);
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
          // Línea simple como "Informe 25%" o "Evaluación 1 Prueba escrita 40"
          const m = line.match(/^(.*?)\s+(\d{1,3}(?:[.,]\d+)?\s*%?.*)$/);
          if (m) {
            namePart = m[1].trim();
            numberSource = m[2].trim();
          }
        }

        const { weight, grade } = this.extractNumbersAfter(numberSource);
        if (weight === null || weight <= 0 || weight > 100) continue;

        let cleanName = namePart
          .replace(/^(evaluaci[oó]n\s*\d+)\s+(.+)$/i, '$1 · $2')
          .trim();
        if (!cleanName) cleanName = `Evaluación ${(currentUnit?.evals?.length || 0) + 1}`;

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

      // 5. Título del ramo
      if (!courseName && units.length === 0 && line.length >= 4) {
        courseName = line;
      }
    }

    let validUnits = units.filter((u) => u.evals && u.evals.length > 0);
    if (validUnits.length === 0) {
      validUnits = [{
        id: uid(),
        name: 'Evaluaciones del Ramo',
        weight: 100,
        exigible: true,
        evals: [{ id: uid(), name: 'Evaluación 1', date: '', weight: 100, grade: null }]
      }];
    }

    return {
      id: uid(),
      name: courseName || (headerMeta && headerMeta.name) || 'Nuevo Ramo Importado',
      code: (headerMeta && headerMeta.code) || '',
      section: (headerMeta && headerMeta.section) || '',
      teacher: (headerMeta && headerMeta.teacher) || '',
      period: '',
      passMark: 3.95,
      units: validUnits,
      acumOpcional,
      attendance
    };
  },

  /**
   * Encuentra y remueve cualquier fecha (incluso si el OCR leyó "11/12/2026" como "1112/2026" o "11 12 2026")
   * para que los números de la fecha NUNCA se confundan con el porcentaje.
   */
  stripAndExtractDate(text) {
    const str = String(text || '');
    // Patrón 1: Fecha estándar DD/MM/YYYY o DD-MM-YYYY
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

    // Patrón 2: Fecha con slash omitido por OCR (ej. "1112/2026", "02/102026", "11122026", "11 12 2026")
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

  /**
   * Extrae { weight, grade } después de haber limpiado la fecha.
   * Ignora la última columna de ponderación de Utalca (ej. "0.650" con 3 decimales o < 1.0).
   */
  extractNumbersAfter(str) {
    const tokens = String(str || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const rawNums = [];
    for (const tok of tokens) {
      const cleaned = tok.replace(/[^0-9.,]/g, '');
      if (!cleaned) continue;
      if (/^\d+[.,]\d{3}$/.test(cleaned)) continue; // Ignora 0.650
      const val = parseFloat(cleaned.replace(',', '.'));
      if (!Number.isNaN(val)) {
        rawNums.push({ val, raw: cleaned });
      }
    }

    if (rawNums.length === 0) return { weight: null, grade: null };

    const weight = rawNums[0].val;
    let grade = null;
    for (let i = 1; i < rawNums.length; i++) {
      const candidate = rawNums[i];
      const g = normalizeGrade(candidate.raw);
      if (g !== null) {
        grade = g;
        break;
      }
    }

    return { weight, grade };
  }
};

/* ==========================================================================
   Datos Iniciales Precargados (Los 2 ramos reales de las capturas del usuario)
   ========================================================================== */

function getDefaultCourses() {
  return [
    {
      id: 'ramo-investigacion',
      name: 'MODULO I DE INTEGRACION DE COMPETENCIAS PSICOLOGICAS: INVESTIGACION',
      passMark: 3.95,
      units: [
        {
          id: 'u-inv-1',
          name: 'Evaluaciones del Ramo',
          weight: 100,
          exigible: true,
          evals: [
            { id: 'ev-1', name: 'Informe de investigación', date: '11/12/2026', weight: 25, grade: null },
            { id: 'ev-2', name: 'Laboratorio 1', date: '02/10/2026', weight: 10, grade: 6.5 },
            { id: 'ev-3', name: 'Laboratorio 2', date: '23/10/2026', weight: 30, grade: null },
            { id: 'ev-4', name: 'Presentación oral', date: '04/12/2026', weight: 35, grade: null }
          ]
        }
      ],
      acumOpcional: { enabled: false, weight: 30, grade: null, date: '' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    },
    {
      id: 'ramo-psicoterapia-1',
      name: 'FUNDAMENTOS DE PSICOTERAPIA I',
      passMark: 3.95,
      units: [
        {
          id: 'u-psico-cc',
          name: 'PSICOTERAPIA COGNITIVO CONDUCTUAL',
          weight: 50,
          exigible: true,
          evals: [
            { id: 'ev-cc-1', name: 'Evaluación 1 · Prueba escrita', date: '10/12/2026', weight: 40, grade: null },
            { id: 'ev-cc-2', name: 'Evaluación 2 · Informe de caso', date: '03/12/2026', weight: 30, grade: null },
            { id: 'ev-cc-3', name: 'Evaluación 3 · Role playing', date: '04/12/2026', weight: 20, grade: null },
            { id: 'ev-cc-4', name: 'Evaluación 4 · Simulación práctica', date: '26/11/2026', weight: 10, grade: null }
          ]
        },
        {
          id: 'u-psico-pa',
          name: 'PSICOTERAPIA PSICOANALÍTICA',
          weight: 50,
          exigible: true,
          evals: [
            { id: 'ev-pa-1', name: 'Evaluación 1 · Prueba escrita', date: '29/10/2026', weight: 40, grade: null },
            { id: 'ev-pa-2', name: 'Evaluación 2 · Informe de caso', date: '30/10/2026', weight: 30, grade: null },
            { id: 'ev-pa-3', name: 'Evaluación 3 · Role playing', date: '30/10/2026', weight: 20, grade: null },
            { id: 'ev-pa-4', name: 'Evaluación 4 · Simulación práctica', date: '15/10/2026', weight: 10, grade: null }
          ]
        }
      ],
      acumOpcional: { enabled: true, weight: 30, grade: null, date: '15/12/2026' },
      attendance: { enabled: true, minPct: 80, attended: 8, held: 9, totalEstimated: 30 }
    },
    {
      id: 'ramo-intervencion-grupal',
      name: 'TECNICAS DE INTERVENCION GRUPAL',
      passMark: 3.95,
      units: [
        {
          id: 'u-tig-1',
          name: 'Evaluaciones del Ramo',
          weight: 100,
          exigible: true,
          evals: [
            { id: 'ev-tig-1', name: 'Prueba escrita 1', date: '21/09/2026', weight: 30, grade: 4.3 },
            { id: 'ev-tig-2', name: 'Prueba escrita 2', date: '16/11/2026', weight: 30, grade: null },
            { id: 'ev-tig-3', name: 'Informe de proyecto 1', date: '07/09/2026', weight: 5, grade: 4.8 },
            { id: 'ev-tig-4', name: 'Informe de proyecto 2', date: '08/10/2026', weight: 10, grade: 6.0 },
            { id: 'ev-tig-5', name: 'Informe de campo o terreno', date: '28/11/2026', weight: 20, grade: null },
            { id: 'ev-tig-6', name: 'Cuaderno de notas, de campo, bitácora', date: '03/12/2026', weight: 5, grade: null }
          ]
        }
      ],
      acumOpcional: { enabled: true, weight: 30, grade: null, date: '15/12/2026' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    },
    {
      id: 'ramo-cosmovisiones',
      name: '(TALCA) COSMOVISIONES INDIGENAS DESDE EL ANTROPOCENO',
      passMark: 3.95,
      units: [
        {
          id: 'u-cos-1',
          name: 'Unidad 1',
          weight: 30,
          exigible: true,
          evals: [
            { id: 'ev-cos-1', name: 'Evaluación 1 · Control, Quiz', date: '03/09/2026', weight: 100, grade: 6.1 }
          ]
        },
        {
          id: 'u-cos-2',
          name: 'Unidad 2',
          weight: 30,
          exigible: true,
          evals: [
            { id: 'ev-cos-2', name: 'Evaluación 1 · Demostración práctica in situ o por video', date: '29/10/2026', weight: 100, grade: null }
          ]
        },
        {
          id: 'u-cos-3',
          name: 'Unidad 3',
          weight: 40,
          exigible: true,
          evals: [
            { id: 'ev-cos-3', name: 'Evaluación 1 · Ensayos', date: '26/11/2026', weight: 100, grade: null }
          ]
        }
      ],
      acumOpcional: { enabled: false, weight: 30, grade: null, date: '' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    },
    {
      id: 'ramo-acondicionamiento',
      name: '(TALCA) ACONDICIONAMIENTO FISICO',
      passMark: 3.95,
      units: [
        {
          id: 'u-aco-1',
          name: 'Práctica',
          weight: 100,
          exigible: false,
          evals: [
            { id: 'ev-aco-1', name: 'Evaluación 1 · Demostración práctica Nº1', date: '30/09/2026', weight: 25, grade: 5.0 },
            { id: 'ev-aco-2', name: 'Evaluación 2 · Demostración práctica Nº2', date: '27/10/2026', weight: 25, grade: null },
            { id: 'ev-aco-3', name: 'Evaluación 3 · Demostración práctica Nº3', date: '18/11/2026', weight: 30, grade: null },
            { id: 'ev-aco-4', name: 'Evaluación 4 · Demostración práctica Nº4', date: '02/12/2026', weight: 20, grade: null }
          ]
        }
      ],
      acumOpcional: { enabled: false, weight: 30, grade: null, date: '' },
      attendance: { enabled: true, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    },
    {
      id: 'ramo-psicopatologia',
      name: 'PSICOPATOLOGIA DE ADULTOS',
      passMark: 3.95,
      units: [
        {
          id: 'u-psi-1',
          name: 'Evaluaciones del Ramo',
          weight: 100,
          exigible: true,
          evals: [
            { id: 'ev-psi-1', name: 'Prueba escrita 1', date: '29/09/2026', weight: 25, grade: 4.3 },
            { id: 'ev-psi-2', name: 'Prueba escrita 2', date: '03/11/2026', weight: 25, grade: null },
            { id: 'ev-psi-3', name: 'Prueba escrita 3', date: '01/12/2026', weight: 20, grade: null },
            { id: 'ev-psi-4', name: 'Informe de caso', date: '01/12/2026', weight: 20, grade: null },
            { id: 'ev-psi-5', name: 'Control', date: '02/12/2026', weight: 10, grade: 6.3 }
          ]
        }
      ],
      acumOpcional: { enabled: true, weight: 30, grade: null, date: '12/12/2026' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    },
    {
      id: 'ramo-educacional',
      name: 'PSICOLOGIA EDUCACIONAL I',
      passMark: 3.95,
      units: [
        {
          id: 'u-edu-1',
          name: 'Evaluaciones del Ramo',
          weight: 100,
          exigible: true,
          evals: [
            { id: 'ev-edu-1', name: 'Prueba escrita 1', date: '22/09/2026', weight: 30, grade: 5.4 },
            { id: 'ev-edu-2', name: 'Prueba escrita 2', date: '27/10/2026', weight: 30, grade: null },
            { id: 'ev-edu-3', name: 'Informe de taller', date: '17/11/2026', weight: 20, grade: null },
            { id: 'ev-edu-4', name: 'Informe de caso', date: '24/11/2026', weight: 20, grade: null }
          ]
        }
      ],
      acumOpcional: { enabled: true, weight: 30, grade: null, date: '15/12/2026' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    },
    {
      id: 'ramo-trabajo',
      name: 'PSICOLOGIA DEL TRABAJO Y LAS ORGANIZACIONES II',
      passMark: 3.95,
      units: [
        {
          id: 'u-pto-1',
          name: 'Evaluaciones del Ramo',
          weight: 100,
          exigible: true,
          evals: [
            { id: 'ev-pto-1', name: 'Prueba escrita 1', date: '15/10/2026', weight: 30, grade: 3.5 },
            { id: 'ev-pto-2', name: 'Prueba escrita 2', date: '26/11/2026', weight: 30, grade: null },
            { id: 'ev-pto-3', name: 'Informe de proyecto 1', date: '10/09/2026', weight: 10, grade: 6.1 },
            { id: 'ev-pto-4', name: 'Ayudantía', date: '22/11/2026', weight: 10, grade: null },
            { id: 'ev-pto-5', name: 'Exposición Oral', date: '02/12/2026', weight: 5, grade: null },
            { id: 'ev-pto-6', name: 'Informe de proyecto 2', date: '03/12/2026', weight: 15, grade: null }
          ]
        }
      ],
      acumOpcional: { enabled: true, weight: 30, grade: null, date: '17/12/2026' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    },
    {
      id: 'ramo-comunitaria',
      name: 'PSICOLOGIA COMUNITARIA',
      passMark: 3.95,
      units: [
        {
          id: 'u-com-1',
          name: 'Evaluaciones del Ramo',
          weight: 100,
          exigible: true,
          evals: [
            { id: 'ev-com-1', name: 'Prueba escrita', date: '25/11/2026', weight: 20, grade: null },
            { id: 'ev-com-2', name: 'Tareas de resolución de problemas', date: '11/11/2026', weight: 30, grade: null },
            {
              id: 'ev-com-3',
              name: 'Control, Quiz',
              date: '28/10/2026',
              weight: 50,
              grade: null,
              subEvals: [
                { id: 'sub-com-1', name: 'Control 1', grade: null },
                { id: 'sub-com-2', name: 'Control 2', grade: null },
                { id: 'sub-com-3', name: 'Control 3', grade: null },
                { id: 'sub-com-4', name: 'Control 4', grade: null }
              ]
            }
          ]
        }
      ],
      acumOpcional: { enabled: true, weight: 30, grade: null, date: '16/12/2026' },
      attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
    }
  ];
}

function findBestMatchingCourse(queryText, courses) {
  if (!queryText || !Array.isArray(courses) || courses.length === 0) return null;
  const lowerText = String(queryText).toLowerCase();
  let bestCourse = null;
  let bestScore = 0;
  for (const course of courses) {
    const tokens = String(course.name || '')
      .toLowerCase()
      .replace(/[():]/g, ' ')
      .split(/\s+/)
      .filter(
        (t) =>
          t.length > 3 &&
          !['talca', 'para', 'como', 'desde', 'modulo', 'integracion', 'competencias'].includes(t)
      );
    const score = tokens.filter((tok) => lowerText.includes(tok)).length;
    if (score > bestScore) {
      bestScore = score;
      bestCourse = course;
    }
  }
  return bestScore > 0 ? bestCourse : null;
}

function extractAttendanceData(text, targetCourseId = null, courseList = null) {
  const currentCourses = courseList || (typeof state !== 'undefined' ? state.courses : []);
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const found = [];

  // --- CHECK 1: Formato Oficial Constancia Asistencia APPTUI UTALCA ---
  let utalcaCode = '';
  let utalcaTitle = '';
  let presCount = 0;
  let ausCount = 0;
  let justCount = 0;
  const classDates = [];

  const codeMatch = text.match(/\b([A-Z0-9]{4,10})\s*-\s*([^\n\r]+)/i);
  if (codeMatch) {
    utalcaCode = codeMatch[1].trim();
    utalcaTitle = codeMatch[2].trim();
  }

  for (const line of lines) {
    const rowMatches = [...line.matchAll(/(\d{2}[\/\-]\d{2}[\/\-]\d{4})(?:(?!\d{2}[\/\-]\d{2}[\/\-]\d{4})[^\n\r])*?\b(Presente(?:\s+con\s+atraso)?|Ausente|Justificada|Atraso)\b/gi)];
    for (const m of rowMatches) {
      const dt = m[1];
      const rawStatus = m[2];
      const st = rawStatus.toLowerCase();
      if (st.includes('presente') || st.includes('justificada') || st.includes('atraso')) {
        presCount++;
      } else if (st.includes('ausente')) {
        ausCount++;
      }
      classDates.push({ date: dt, status: rawStatus });
    }
  }

  if (classDates.length === 0) {
    const globalMatches = [...text.matchAll(/(\d{2}[\/\-]\d{2}[\/\-]\d{4})(?:(?!\d{2}[\/\-]\d{2}[\/\-]\d{4})[\s\S])*?\b(Presente(?:\s+con\s+atraso)?|Ausente|Justificada|Atraso)\b/gi)];
    for (const m of globalMatches) {
      const dt = m[1];
      const rawStatus = m[2];
      const st = rawStatus.toLowerCase();
      if (st.includes('presente') || st.includes('justificada') || st.includes('atraso')) {
        presCount++;
      } else if (st.includes('ausente')) {
        ausCount++;
      }
      classDates.push({ date: dt, status: rawStatus });
    }
  }

  if (presCount + ausCount + justCount > 0) {
    const held = presCount + ausCount + justCount;
    const attended = presCount + justCount;
    const pct = Math.round((attended / held) * 1000) / 10;

    let matchedCourse = null;
    if (targetCourseId) {
      matchedCourse = currentCourses.find((c) => c.id === targetCourseId);
    }
    if (!matchedCourse) {
      matchedCourse = findBestMatchingCourse(text, currentCourses);
    }
    if (!matchedCourse && utalcaTitle) {
      matchedCourse = findBestMatchingCourse(utalcaTitle, currentCourses);
    }
    if (!matchedCourse && currentCourses.length > 0) {
      matchedCourse = currentCourses[0];
    }

    if (matchedCourse) {
      const currentMinPct = (matchedCourse.attendance && matchedCourse.attendance.minPct) ? matchedCourse.attendance.minPct : 80;
      found.push({
        course: matchedCourse,
        courseCode: utalcaCode,
        courseTitle: utalcaTitle || matchedCourse.name,
        attended,
        held,
        pct,
        minPct: currentMinPct,
        classDates,
        isUtalcaConstancia: true
      });
      return found;
    }
  }

  // --- CHECK 2: Formatos de tabla general de asistencia ---
  function parseBlock(blockText) {
    let attended = null;
    let held = null;
    let pct = null;
    let minPct = null;

    const presMatches = blockText.match(/\bpresente[s]?\b/gi);
    const ausMatches = blockText.match(/\bausente[s]?\b/gi);
    if (presMatches || ausMatches) {
      const pCount = presMatches ? presMatches.length : 0;
      const aCount = ausMatches ? ausMatches.length : 0;
      if (pCount + aCount > 0) {
        attended = pCount;
        held = pCount + aCount;
      }
    }

    const mAtt = blockText.match(/(?:clases?\s*)?(?:asistidas?|asistencia)\s*[:=]?\s*(\d{1,3})/i);
    const mHeld = blockText.match(/(?:clases?\s*)?(?:realizadas?|dictadas?|impartidas?|totales?)\s*[:=]?\s*(\d{1,3})/i);
    if (mAtt && mHeld) {
      attended = parseInt(mAtt[1], 10);
      held = parseInt(mHeld[1], 10);
    }

    if (attended === null || held === null) {
      const slashMatches = [...blockText.matchAll(/(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})/gi)];
      for (const sm of slashMatches) {
        const a = parseInt(sm[1], 10);
        const b = parseInt(sm[2], 10);
        if (b >= 1 && b <= 70 && a <= b) {
          attended = a;
          held = b;
          break;
        }
      }
    }

    const pctMatch = blockText.match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);
    if (pctMatch) {
      pct = parseFloat(pctMatch[1].replace(',', '.'));
    }

    const minMatch = blockText.match(/(?:m[ií]n(?:imo)?|exigible)\s*[:=]?\s*(\d{2})\s*%/i);
    if (minMatch) {
      minPct = parseInt(minMatch[1], 10);
    }

    if ((attended === null || held === null) && pct !== null) {
      if (pct >= 0 && pct <= 100) {
        attended = Math.round(pct);
        held = 100;
      }
    }

    if (attended !== null && held !== null) {
      const calcPct = held > 0 ? Math.round((attended / held) * 1000) / 10 : 0;
      return {
        attended,
        held,
        pct: pct !== null ? pct : calcPct,
        minPct: minPct || 80
      };
    }
    return null;
  }

  if (targetCourseId) {
    const course = currentCourses.find((c) => c.id === targetCourseId);
    if (course) {
      const data = parseBlock(text);
      if (data) {
        found.push({ course, ...data });
        return found;
      }
    }
  }

  currentCourses.forEach((course) => {
    const rawTokens = course.name
      .toLowerCase()
      .replace(/[():]/g, ' ')
      .split(/\s+/)
      .filter(
        (t) =>
          t.length > 3 &&
          !['talca', 'para', 'como', 'desde', 'modulo', 'integracion', 'competencias'].includes(t)
      );

    for (let i = 0; i < lines.length; i++) {
      const lineLower = lines[i].toLowerCase();
      const matchScore = rawTokens.filter((tok) => lineLower.includes(tok)).length;
      if (matchScore >= 1) {
        const windowText = lines
          .slice(Math.max(0, i - 1), Math.min(lines.length, i + 4))
          .join(' ');
        const data = parseBlock(windowText);
        if (data && !found.some((f) => f.course.id === course.id)) {
          found.push({ course, ...data });
          break;
        }
      }
    }
  });

  if (found.length === 0) {
    const generic = parseBlock(text);
    if (generic) {
      const target = currentCourses.find((c) => c.attendance?.enabled) || currentCourses[0];
      if (target) {
        found.push({ course: target, isGeneric: true, ...generic });
      }
    }
  }

  return found;
}

/* ==========================================================================
   Controlador de Interfaz (Navegación Minimalista Estilo Intranet Utalca)
   ========================================================================== */

// Puente para exponer helpers del controlador a los tests en Node.
let appTestExports = null;

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  let state = {
    courses: [],
    semester: null,
    semesterArchives: [],
    semesterSplitVersion: 0,
    curriculum: null
  };
  let currentUser = null;
  let stateVersion = 0;
  let remoteSaveTimer = null;
  let remoteSavePromise = null;
  let remoteDirty = false;
  let remotePollTimer = null;
  let remotePollInFlight = false;
  let remoteUnsubscribe = null;
  let remoteLoadFailed = false;
  let bannerTimer = null;
  let currentSection = 'home';
  let lastRenderedViewKey = '';
  let viewAnimationTimer = null;
  let selectedCourseId = null;
  let pendingImportCourse = null;
  let pendingImportCourses = [];
  let isDeleteModePromedios = false;
  let isDeleteModeAsistencias = false;
  let courseEditMode = false;
  let historyInitialized = false;
  let historyIndex = 0;
  let suppressViewAnimation = false;
  let manualScheduleOpen = false;
  let pendingScheduleImport = null;
  let importTab = 'captura';
  let semesterFormMode = null;
  let semesterFormDraft = null;
  let semesterMoveMode = false;
  let semesterImportTargetId = null;
  let semesterImportCourses = [];
  let semesterImportText = '';
  let semesterBatchMode = false;
  let semesterBatchGroups = [];
  let semesterBatchText = '';
  let expedienteTab = 'semestres';
  let mallaImportOpen = false;
  let plannerOpen = false;
  let mallaDraftName = '';
  let mallaDraftUniversity = '';
  let mallaDraftBase = 0;
  let mallaDraftText = '';
  const attendanceConfigOpen = {};
  const attendanceHistoryOpen = {};
  const openSubnotes = new Set();

  let subdivideTarget = {
    courseId: null,
    unitId: null,
    evalId: null,
    count: 4,
    baseName: 'Control'
  };
  let modalCloseTimer = null;

  function openSubdivideModal(courseId, unitId, evalId) {
    const course = state.courses.find((c) => c.id === courseId);
    const unit = course?.units.find((u) => u.id === unitId);
    const ev = unit?.evals.find((e) => e.id === evalId);
    if (!course || !unit || !ev) return;

    const currentCount = ev.subEvals?.length || 4;
    let baseName = ev.name.replace(/,.*$/, '').trim();
    if (baseName.includes('·')) baseName = baseName.split('·')[0].trim();
    if (baseName.length > 20) baseName = 'Control';
    if (!baseName) baseName = 'Control';

    subdivideTarget = {
      courseId,
      unitId,
      evalId,
      count: currentCount,
      baseName
    };

    const modalEl = document.getElementById('subdivide-modal');
    const courseNameEl = document.getElementById('subdivide-modal-course-name');
    const evalInfoEl = document.getElementById('subdivide-modal-eval-info');
    const countInput = document.getElementById('subdivide-custom-count');
    const nameInput = document.getElementById('subdivide-base-name');

    if (courseNameEl) courseNameEl.textContent = formatDisplayCourseName(course.name);
    if (evalInfoEl) {
      evalInfoEl.innerHTML = `<span><strong>${escapeHtml(ev.name)}</strong></span> <span>Ponderación: <strong>${ev.weight}%</strong></span>`;
    }
    if (countInput) countInput.value = currentCount;
    if (nameInput) nameInput.value = baseName;

    document.querySelectorAll('.quick-num-btn').forEach((btn) => {
      btn.classList.toggle('active', parseInt(btn.dataset.count, 10) === currentCount);
    });

    updateSubdividePreview(ev.weight, currentCount, baseName);

    if (modalEl) {
      if (modalCloseTimer) {
        clearTimeout(modalCloseTimer);
        modalCloseTimer = null;
      }
      modalEl.classList.remove('modal-closing');
      modalEl.hidden = false;
    }
  }

  function closeSubdivideModal() {
    const modalEl = document.getElementById('subdivide-modal');
    subdivideTarget = { courseId: null, unitId: null, evalId: null, count: 4, baseName: 'Control' };

    if (!modalEl) return;
    if (modalEl.hidden || modalEl.classList.contains('modal-closing')) return;

    if (prefersReducedMotion()) {
      modalEl.hidden = true;
      return;
    }

    modalEl.classList.add('modal-closing');
    if (modalCloseTimer) clearTimeout(modalCloseTimer);
    modalCloseTimer = setTimeout(() => {
      modalCloseTimer = null;
      modalEl.classList.remove('modal-closing');
      modalEl.hidden = true;
    }, 160);
  }

  function updateSubdividePreview(weight, count, baseName) {
    const previewEl = document.getElementById('subdivide-preview-calc');
    if (!previewEl) return;
    const n = Math.max(2, Math.min(20, parseInt(count, 10) || 4));
    const eachPct = Math.round((weight / n) * 100) / 100;
    previewEl.innerHTML = `
      Se crearán <strong>${n} sub-notas</strong> (${escapeHtml(baseName)} 1 a ${escapeHtml(baseName)} ${n}).<br/>
      Cada una valdrá <strong>${eachPct}%</strong> (sumando el ${weight}% asignado).
    `;
  }

  function confirmSubdivideModal() {
    const { courseId, unitId, evalId } = subdivideTarget;
    const course = state.courses.find((c) => c.id === courseId);
    const unit = course?.units.find((u) => u.id === unitId);
    const ev = unit?.evals.find((e) => e.id === evalId);
    if (!ev) return;

    const countInput = document.getElementById('subdivide-custom-count');
    const nameInput = document.getElementById('subdivide-base-name');

    const count = Math.max(2, Math.min(20, parseInt(countInput?.value, 10) || 4));
    const baseName = nameInput?.value.trim() || 'Control';

    const existingSubs = ev.subEvals || [];
    const newSubs = [];

    for (let i = 1; i <= count; i++) {
      if (existingSubs[i - 1]) {
        newSubs.push({
          ...existingSubs[i - 1],
          name: `${baseName} ${i}`
        });
      } else {
        newSubs.push({
          id: uid(),
          name: `${baseName} ${i}`,
          grade: i === 1 && ev.grade !== null ? ev.grade : null
        });
      }
    }

    ev.subEvals = newSubs;
    ev.grade = null;
    saveState();
    closeSubdivideModal();
    renderAll();
  }

  function getUserCacheKey() {
    return currentUser ? `${STORAGE_KEY}:${currentUser.id}` : STORAGE_KEY;
  }

  function readLocalJSON(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function writeLocalCache() {
    if (!currentUser) return;
    try {
      localStorage.setItem(
        getUserCacheKey(),
        JSON.stringify({
          courses: state.courses,
          semester: state.semester,
          semesterArchives: state.semesterArchives,
          semesterSplitVersion: state.semesterSplitVersion,
          curriculum: state.curriculum,
          __version: stateVersion,
          dirty: Boolean(remoteDirty),
          savedAt: new Date().toISOString()
        })
      );
    } catch (error) {
      console.warn('No se pudo guardar la copia local:', error);
    }
    writeBackupSnapshot();
  }

  const BACKUP_SUFFIX = ':backup-v1';

  function getBackupKey() {
    return currentUser ? `${getUserCacheKey()}${BACKUP_SUFFIX}` : '';
  }

  function readBackup() {
    if (!currentUser) return null;
    const backup = readLocalJSON(getBackupKey());
    if (!backup || !semesterHasContent(backup)) return null;
    return backup;
  }

  function listBackupSemesters(backup) {
    if (!backup) return [];
    const list = [];
    const activeCourses = Array.isArray(backup.courses) ? backup.courses : [];
    if (backup.semester && activeCourses.length > 0) {
      list.push({ ...backup.semester, courses: activeCourses });
    }
    (Array.isArray(backup.semesterArchives) ? backup.semesterArchives : []).forEach(
      (semester) => {
        if (Array.isArray(semester.courses) && semester.courses.length > 0) {
          list.push({ ...semester, courses: semester.courses });
        }
      }
    );
    return list;
  }

  function getRecoverableBackupSemesters() {
    const backup = readBackup();
    if (!backup) return [];
    const currentByName = new Map(
      allSemesters().map((semester) => [semester.name, semester])
    );
    return listBackupSemesters(backup)
      .map((source) => {
        const current = currentByName.get(source.name);
        const currentCount =
          current && Array.isArray(current.courses) ? current.courses.length : 0;
        if (!current) {
          return { ...source, recoveryAction: 'new', currentCount: 0 };
        }
        if (currentCount < source.courses.length) {
          return {
            ...source,
            recoveryAction: 'merge',
            currentCount,
            currentId: current.id
          };
        }
        return null;
      })
      .filter(Boolean)
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
  }

  function countCoursesInState(payload) {
    if (!payload) return 0;
    const active = Array.isArray(payload.courses) ? payload.courses.length : 0;
    const archived = (Array.isArray(payload.semesterArchives) ? payload.semesterArchives : []).reduce(
      (total, semester) => total + (Array.isArray(semester.courses) ? semester.courses.length : 0),
      0
    );
    return active + archived;
  }

  // Guarda la última versión con ramos. Nunca se sobrescribe con una copia
  // que tenga menos ramos, para que borrar por error no destruya el respaldo.
  function writeBackupSnapshot() {
    if (!currentUser) return;
    if (!semesterHasContent(state)) return;

    const existing = readBackup();
    if (existing && countCoursesInState(existing) > countCoursesInState(state)) return;

    try {
      localStorage.setItem(
        getBackupKey(),
        JSON.stringify({
          courses: state.courses,
          semester: state.semester,
          semesterArchives: state.semesterArchives,
          semesterSplitVersion: state.semesterSplitVersion,
          curriculum: state.curriculum,
          savedAt: new Date().toISOString()
        })
      );
    } catch (error) {
      console.warn('No se pudo guardar la copia de seguridad local:', error);
    }
  }

  function normalizeSubEvals(list) {
    return (Array.isArray(list) ? list : []).map((sub) => {
      const item = sub && typeof sub === 'object' ? sub : {};
      const realGrade = normalizeGrade(item.grade);
      return {
        id: item.id ? String(item.id) : uid(),
        name: item.name ? String(item.name) : 'Sub-nota',
        grade: realGrade,
        simulatedGrade:
          realGrade === null ? normalizeGrade(item.simulatedGrade) : null
      };
    });
  }

  function normalizeCourseShape(raw) {
    const course = raw && typeof raw === 'object' ? raw : {};

    const units = (Array.isArray(course.units) ? course.units : []).map((rawUnit) => {
      const unit = rawUnit && typeof rawUnit === 'object' ? rawUnit : {};
      const evals = (Array.isArray(unit.evals) ? unit.evals : []).map((rawEval) => {
        const evaluation = rawEval && typeof rawEval === 'object' ? rawEval : {};
        const realGrade = normalizeGrade(evaluation.grade);
        const normalized = {
          id: evaluation.id ? String(evaluation.id) : uid(),
          name: evaluation.name ? String(evaluation.name) : 'Evaluación',
          date: evaluation.date ? String(evaluation.date) : '',
          weight: Number(evaluation.weight) || 0,
          grade: realGrade,
          simulatedGrade:
            realGrade === null ? normalizeGrade(evaluation.simulatedGrade) : null
        };
        if (Array.isArray(evaluation.subEvals) && evaluation.subEvals.length > 0) {
          normalized.subEvals = normalizeSubEvals(evaluation.subEvals);
        }
        return normalized;
      });

      return {
        id: unit.id ? String(unit.id) : uid(),
        name: unit.name ? String(unit.name) : 'Unidad',
        weight: Number(unit.weight) || 0,
        exigible: Boolean(unit.exigible),
        evals:
          evals.length > 0
            ? evals
            : [{ id: uid(), name: 'Evaluación 1', date: '', weight: 100, grade: null }]
      };
    });

    if (units.length === 0) {
      units.push({
        id: uid(),
        name: 'Evaluaciones del Ramo',
        weight: 100,
        exigible: true,
        evals: [{ id: uid(), name: 'Evaluación 1', date: '', weight: 100, grade: null }]
      });
    }

    const acum = course.acumOpcional && typeof course.acumOpcional === 'object' ? course.acumOpcional : {};
    const attendance = course.attendance && typeof course.attendance === 'object' ? course.attendance : {};

    return {
      id: course.id ? String(course.id) : uid(),
      name: course.name ? String(course.name) : 'Ramo importado',
      code: course.code ? String(course.code).trim() : '',
      section: course.section ? String(course.section).trim() : '',
      teacher: course.teacher ? String(course.teacher).trim() : '',
      period: course.period ? String(course.period).trim() : '',
      room: course.room ? String(course.room).trim() : '',
      credits: Math.max(0, Number(course.credits) || 0),
      level:
        Number.isFinite(Number(course.level)) && Number(course.level) > 0
          ? Number(course.level)
          : null,
      type: course.type ? String(course.type).trim() : '',
      mallaId: course.mallaId ? String(course.mallaId) : '',
      isRetake: Boolean(course.isRetake),
      officialFinalGrade: normalizeOfficialGrade(course.officialFinalGrade),
      officialUpdatedAt: course.officialUpdatedAt ? String(course.officialUpdatedAt) : '',
      passMark: Number(course.passMark) || 3.95,
      units,
      acumOpcional: {
        enabled: Boolean(acum.enabled),
        weight: Number(acum.weight) || 30,
        grade: normalizeGrade(acum.grade),
        date: acum.date ? String(acum.date) : ''
      },
      attendance: {
        enabled: Boolean(attendance.enabled),
        minPct: Number(attendance.minPct) || 80,
        attended: Math.max(0, parseInt(attendance.attended, 10) || 0),
        held: Math.max(0, parseInt(attendance.held, 10) || 0),
        totalEstimated:
          attendance.totalEstimated && parseInt(attendance.totalEstimated, 10) > 0
            ? parseInt(attendance.totalEstimated, 10)
            : null,
        startDate: attendance.startDate ? String(attendance.startDate) : '',
        endDate: attendance.endDate ? String(attendance.endDate) : '',
        schedule: normalizeSchedule(attendance.schedule),
        records: normalizeAttendanceRecords(attendance),
        recordBase:
          attendance.recordBase &&
          Number.isFinite(Number(attendance.recordBase.attended))
            ? {
                attended: Math.max(0, parseInt(attendance.recordBase.attended, 10) || 0),
                held: Math.max(0, parseInt(attendance.recordBase.held, 10) || 0)
              }
            : undefined
      }
    };
  }

  function normalizeCourses(list) {
    return (Array.isArray(list) ? list : []).map(normalizeCourseShape);
  }

  function suggestSemesterForDate(dateIso = todayIso()) {
    const parsed = parseIsoDate(dateIso) || parseIsoDate(todayIso());
    const year = parsed ? parsed.y : new Date().getFullYear();
    const sem = parsed && parsed.mo >= 8 ? 2 : 1;
    return {
      id: `sem_${year}_${sem}`,
      name: `${year}/${sem}`,
      startDate: sem === 1 ? `${year}-03-01` : `${year}-08-01`,
      endDate: sem === 1 ? `${year}-07-31` : `${year}-12-31`
    };
  }

  function nextSemesterMeta(current) {
    const [yearText, semText] = String(current.name || '').split('/');
    const year = parseInt(yearText, 10) || new Date().getFullYear();
    const sem = parseInt(semText, 10) || 1;
    return suggestSemesterForDate(
      sem === 1 ? `${year}-08-01` : `${year + 1}-03-01`
    );
  }

  function previousSemesterMeta(current) {
    const [yearText, semText] = String(current.name || '').split('/');
    const year = parseInt(yearText, 10) || new Date().getFullYear();
    const sem = parseInt(semText, 10) || 2;
    return suggestSemesterForDate(
      sem === 2 ? `${year}-03-01` : `${year - 1}-08-01`
    );
  }

  function suggestNewSemester() {
    const current = suggestSemesterForDate(todayIso());
    if (state.semester && semesterContainsDate(state.semester, todayIso())) {
      return nextSemesterMeta(current);
    }
    return current;
  }

  function isoFromAnyDate(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (parseIsoDate(text)) return text;
    return dmyToIso(text);
  }

  function collectCourseDates(courses) {
    const dates = [];
    const pushDate = (value) => {
      const iso = isoFromAnyDate(value);
      if (iso) dates.push(iso);
    };
    (courses || []).forEach((course) => {
      const att = course.attendance || {};
      pushDate(att.startDate);
      pushDate(att.endDate);
      (att.records || []).forEach((record) => pushDate(record.date));
      (course.units || []).forEach((unit) => {
        (unit.evals || []).forEach((ev) => {
          pushDate(ev.date);
          (ev.subEvals || []).forEach((sub) => pushDate(sub.date));
        });
      });
      if (course.acumOpcional) pushDate(course.acumOpcional.date);
    });
    dates.sort();
    return dates;
  }

  function semesterMetaFromIso(latestIso) {
    const parsed = parseIsoDate(latestIso);
    if (!parsed) return null;
    const sem = parsed.mo >= 8 ? 2 : 1;
    return {
      id: `sem_${parsed.y}_${sem}`,
      name: `${parsed.y}/${sem}`,
      startDate: sem === 1 ? `${parsed.y}-03-01` : `${parsed.y}-08-01`,
      endDate: sem === 1 ? `${parsed.y}-07-31` : `${parsed.y}-12-31`
    };
  }

  function inferSemesterFromCourses(courses) {
    const dates = collectCourseDates(courses);
    const latest = dates.length > 0 ? dates[dates.length - 1] : '';
    return semesterMetaFromIso(latest) || suggestSemesterForDate(todayIso());
  }

  function inferSemesterForCourse(course) {
    const dates = collectCourseDates([course]);
    const latest = dates.length > 0 ? dates[dates.length - 1] : '';
    return semesterMetaFromIso(latest);
  }

  function groupCoursesBySemester(courses, activeMeta) {
    const activeId = activeMeta ? activeMeta.id : '';
    const activeName = activeMeta ? activeMeta.name : '';
    const remaining = [];
    const groups = new Map();
    (courses || []).forEach((course) => {
      const meta = inferSemesterForCourse(course);
      if (!meta || meta.id === activeId || meta.name === activeName) {
        remaining.push(course);
        return;
      }
      if (!groups.has(meta.id)) {
        groups.set(meta.id, { meta, courses: [] });
      }
      groups.get(meta.id).courses.push(course);
    });
    return { remaining, groups: Array.from(groups.values()) };
  }

  function normalizeSemesterMeta(raw, fallback) {
    const base = raw && typeof raw === 'object' ? raw : {};
    const fb = fallback || suggestSemesterForDate(todayIso());
    const startDate = parseIsoDate(base.startDate) ? String(base.startDate) : fb.startDate;
    let endDate = parseIsoDate(base.endDate) ? String(base.endDate) : fb.endDate;
    if (!parseIsoDate(startDate) || !parseIsoDate(endDate) || endDate < startDate) {
      endDate = fb.endDate && fb.endDate >= startDate ? fb.endDate : startDate;
    }
    return {
      id: String(base.id || fb.id || uid()),
      name: String(base.name || fb.name || 'Semestre').trim() || 'Semestre',
      startDate,
      endDate
    };
  }

  function normalizeCurriculum(raw) {
    const source = raw && typeof raw === 'object' ? raw : null;
    if (!source) return null;
    const levels = (Array.isArray(source.levels) ? source.levels : [])
      .map((rawLevel, index) => {
        const level = Number(rawLevel && rawLevel.level) || index + 1;
        const courses = (Array.isArray(rawLevel && rawLevel.courses) ? rawLevel.courses : [])
          .map((rawCourse) => {
            const name = String((rawCourse && rawCourse.name) || '').trim();
            if (!name) return null;
            const type = String((rawCourse && rawCourse.type) || '').trim();
            return {
              id: rawCourse.id
                ? String(rawCourse.id)
                : `malla_${level}_${normalizeMatchKey(name)}`,
              level,
              name,
              type,
              duration: String((rawCourse && rawCourse.duration) || '').trim(),
              hours: Math.max(0, Number(rawCourse && rawCourse.hours) || 0),
              credits: Math.max(0, Number(rawCourse && rawCourse.credits) || 0),
              prerequisites: (Array.isArray(rawCourse && rawCourse.prerequisites)
                ? rawCourse.prerequisites
                : []
              )
                .map((item) => String(item || '').trim())
                .filter(Boolean),
              creditsRequired:
                rawCourse && rawCourse.creditsRequired
                  ? Math.max(0, parseInt(rawCourse.creditsRequired, 10) || 0)
                  : null,
              isSport:
                Boolean(rawCourse && rawCourse.isSport) ||
                level === 98 ||
                /deporte/i.test(name),
              isElective:
                Boolean(rawCourse && rawCourse.isElective) ||
                /electivo/i.test(name) ||
                type.toUpperCase() === 'EL',
              completed: Boolean(rawCourse && rawCourse.completed)
            };
          })
          .filter(Boolean);
        return { level, courses };
      })
      .filter((level) => level.courses.length > 0);
    const totalCredits = levels.reduce(
      (total, level) =>
        total + level.courses.reduce((sum, course) => sum + course.credits, 0),
      0
    );
    return {
      name: String(source.name || 'Mi carrera').trim() || 'Mi carrera',
      university: String(source.university || '').trim(),
      creditsBase: Math.max(0, Number(source.creditsBase) || 0),
      totalCredits,
      courseCount: levels.reduce((total, level) => total + level.courses.length, 0),
      levels,
      sourceText: String(source.sourceText || ''),
      importedAt: source.importedAt ? String(source.importedAt) : ''
    };
  }

  function normalizeStatePayload(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const courses = normalizeCourses(source.courses);
    const inferred = inferSemesterFromCourses(courses);
    const active = source.semester
      ? normalizeSemesterMeta(source.semester, inferred)
      : inferred;
    const seen = new Set([active.id]);
    const archives = [];
    (Array.isArray(source.semesterArchives) ? source.semesterArchives : []).forEach(
      (rawSemester, index) => {
        const semesterCourses = normalizeCourses(rawSemester && rawSemester.courses);
        const archiveInferred = inferSemesterFromCourses(semesterCourses);
        const meta = normalizeSemesterMeta(rawSemester, archiveInferred);
        if (meta.id === active.id) return;
        let id = meta.id;
        if (seen.has(id)) id = `${id}_${index + 1}`;
        seen.add(id);
        archives.push({ ...meta, id, courses: semesterCourses });
      }
    );
    return {
      courses,
      semester: {
        id: active.id,
        name: active.name,
        startDate: active.startDate,
        endDate: active.endDate
      },
      semesterArchives: archives,
      semesterSplitVersion: Math.max(0, parseInt(source.semesterSplitVersion, 10) || 0),
      curriculum: normalizeCurriculum(source.curriculum)
    };
  }

  function semesterHasContent(payload) {
    if (!payload) return false;
    if (Array.isArray(payload.courses) && payload.courses.length > 0) return true;
    if (
      payload.curriculum &&
      Array.isArray(payload.curriculum.levels) &&
      payload.curriculum.levels.length > 0
    ) {
      return true;
    }
    return (Array.isArray(payload.semesterArchives) ? payload.semesterArchives : []).some(
      (semester) => Array.isArray(semester.courses) && semester.courses.length > 0
    );
  }

  function semesterContainsDate(semester, dateIso = todayIso()) {
    if (!semester || !parseIsoDate(dateIso)) return false;
    const start = parseIsoDate(semester.startDate);
    const end = parseIsoDate(semester.endDate);
    if (!start || !end) return false;
    return dateIso >= semester.startDate && dateIso <= semester.endDate;
  }

  function allSemesters() {
    return [
      { ...state.semester, courses: state.courses, active: true },
      ...state.semesterArchives.map((semester) => ({ ...semester, active: false }))
    ];
  }

  function cleanCourseNameForMatch(value) {
    return normalizeMatchKey(
      String(value || '')
        .replace(/^\((?:lircay|talca)\)\s*/i, '')
        .replace(/\s*\([^)]*\)\s*$/g, '')
        .trim()
    );
  }

  function romanToNumber(value) {
    const text = String(value || '').toUpperCase();
    const match = text.match(
      /\b(XX|XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/
    );
    if (!match) return 0;
    const map = {
      I: 1,
      II: 2,
      III: 3,
      IV: 4,
      V: 5,
      VI: 6,
      VII: 7,
      VIII: 8,
      IX: 9,
      X: 10,
      XI: 11,
      XII: 12,
      XIII: 13,
      XIV: 14,
      XV: 15,
      XVI: 16,
      XVII: 17,
      XVIII: 18,
      XIX: 19,
      XX: 20
    };
    return map[match[1]] || 0;
  }

  function allCurriculumCourses() {
    if (!state.curriculum) return [];
    return state.curriculum.levels.flatMap((level) =>
      level.courses.map((course) => ({ ...course, level: level.level }))
    );
  }

  function findCurriculumCourse(course) {
    if (!course || !state.curriculum) return null;
    const list = allCurriculumCourses();
    const key = normalizeMatchKey(course.name);
    const clean = cleanCourseNameForMatch(course.name);
    const exact =
      list.find((item) => normalizeMatchKey(item.name) === key) ||
      list.find((item) => cleanCourseNameForMatch(item.name) === clean);
    if (exact) return exact;
    if (/ingl[eé]s/i.test(course.name)) {
      const codeMatch = String(course.code || '').match(/C1T(\d)ING/i);
      const wanted = codeMatch
        ? parseInt(codeMatch[1], 10)
        : romanToNumber(course.name);
      if (wanted) {
        const english = list.find(
          (item) =>
            /idioma extranjero/i.test(item.name) &&
            romanToNumber(item.name) === wanted
        );
        if (english) return english;
      }
    }
    return null;
  }

  function courseCredits(course) {
    const own = Math.max(0, Number(course && course.credits) || 0);
    if (own > 0) return own;
    const mallaCourse = findCurriculumCourse(course);
    return mallaCourse ? mallaCourse.credits : 0;
  }

  function courseFinalGrade(course) {
    if (!course) return null;
    const official = normalizeOfficialGrade(course.officialFinalGrade);
    if (official !== null) return official;
    const stats = computeCourseStats(course);
    if (stats.isComplete && stats.effectiveFinalGrade !== null) {
      return stats.effectiveFinalGrade;
    }
    return null;
  }

  function allCourseEntries() {
    const entries = [];
    if (state.semester) {
      state.courses.forEach((course) =>
        entries.push({ course, semester: state.semester, active: true })
      );
    }
    state.semesterArchives.forEach((semester) => {
      (semester.courses || []).forEach((course) =>
        entries.push({ course, semester, active: false })
      );
    });
    return entries;
  }

  function computeSemesterSummary(semester) {
    const courses = Array.isArray(semester.courses) ? semester.courses : [];
    let credits = 0;
    let gradedCredits = 0;
    let weighted = 0;
    let simple = 0;
    let graded = 0;
    let approved = 0;
    let failed = 0;
    let inProgress = 0;
    courses.forEach((course) => {
      const creditValue = courseCredits(course);
      credits += creditValue;
      const final = courseFinalGrade(course);
      if (final === null) {
        inProgress += 1;
        return;
      }
      graded += 1;
      simple += final;
      if (creditValue > 0) {
        gradedCredits += creditValue;
        weighted += final * creditValue;
      }
      if (final >= (Number(course.passMark) || 3.95)) {
        approved += 1;
      } else {
        failed += 1;
      }
    });
    const average =
      graded === 0
        ? null
        : gradedCredits > 0
          ? weighted / gradedCredits
          : simple / graded;
    const status =
      semester.startDate > todayIso()
        ? 'Planificado'
        : semesterContainsDate(semester, todayIso())
          ? 'En curso'
          : courses.length === 0
            ? 'Vacío'
            : inProgress > 0
              ? 'Parcial'
              : 'Cerrado';
    return { credits, graded, approved, failed, inProgress, average, status };
  }

  function computeCareerStats() {
    const entries = allCourseEntries();
    let loadedCredits = 0;
    let loadedApprovedCredits = 0;
    let gradedCredits = 0;
    let weighted = 0;
    let simple = 0;
    let graded = 0;
    let approved = 0;
    let failed = 0;
    let inProgress = 0;
    entries.forEach((entry) => {
      const creditValue = courseCredits(entry.course);
      loadedCredits += creditValue;
      const final = courseFinalGrade(entry.course);
      if (final === null) {
        inProgress += 1;
        return;
      }
      graded += 1;
      simple += final;
      if (creditValue > 0) {
        gradedCredits += creditValue;
        weighted += final * creditValue;
      }
      if (final >= (Number(entry.course.passMark) || 3.95)) {
        approved += 1;
        loadedApprovedCredits += creditValue;
      } else {
        failed += 1;
      }
    });
    const average =
      graded === 0
        ? null
        : gradedCredits > 0
          ? weighted / gradedCredits
          : simple / graded;
    const curriculum = state.curriculum;
    const base = curriculum ? curriculum.creditsBase : 0;
    const totalCredits = curriculum ? curriculum.totalCredits : 0;
    const earnedCredits = base + loadedApprovedCredits;
    const pendingCredits = totalCredits > 0 ? Math.max(0, totalCredits - earnedCredits) : null;
    const progress =
      totalCredits > 0 ? Math.min(100, (earnedCredits / totalCredits) * 100) : null;
    const courseCount = curriculum ? curriculum.courseCount : entries.length;
    return {
      entries,
      average,
      gradedCredits,
      graded,
      approved,
      failed,
      inProgress,
      loadedCredits,
      loadedApprovedCredits,
      base,
      totalCredits,
      earnedCredits,
      pendingCredits,
      progress,
      courseCount
    };
  }

  function cumulativeCurriculumCredits(levelNumber) {
    if (!state.curriculum) return 0;
    return state.curriculum.levels
      .filter((level) => level.level !== 98 && level.level <= levelNumber)
      .reduce(
        (total, level) =>
          total + level.courses.reduce((sum, course) => sum + course.credits, 0),
        0
      );
  }

  function isLevelCompletedByCredits(levelNumber) {
    if (!state.curriculum || levelNumber === 98) return false;
    const cumulative = cumulativeCurriculumCredits(levelNumber);
    return cumulative > 0 && computeCareerStats().earnedCredits >= cumulative;
  }

  function getMallaCourseState(mallaCourse) {
    const graded = allCourseEntries()
      .map((entry) => {
        const match = findCurriculumCourse(entry.course);
        if (!match || match.id !== mallaCourse.id) return null;
        return {
          ...entry,
          final: courseFinalGrade(entry.course),
          credits: courseCredits(entry.course)
        };
      })
      .filter(Boolean);
    const approved = graded.find(
      (item) =>
        item.final !== null && item.final >= (Number(item.course.passMark) || 3.95)
    );
    if (approved) {
      return { status: 'approved', entry: approved, final: approved.final };
    }
    const failed = graded
      .filter(
        (item) =>
          item.final !== null && item.final < (Number(item.course.passMark) || 3.95)
      )
      .sort((a, b) =>
        String(b.semester ? b.semester.startDate : '').localeCompare(
          String(a.semester ? a.semester.startDate : '')
        )
      )[0];
    if (failed) {
      return { status: 'failed', entry: failed, final: failed.final };
    }
    const open = graded.filter((item) => item.final === null);
    const currentOpen = open.find(
      (item) =>
        !item.semester ||
        !item.semester.startDate ||
        item.semester.startDate <= todayIso()
    );
    if (currentOpen) {
      return { status: 'inprogress', entry: currentOpen };
    }
    if (open.length > 0) {
      return { status: 'planned', entry: open[0] };
    }
    if (mallaCourse.completed || isLevelCompletedByCredits(mallaCourse.level)) {
      return { status: 'completed' };
    }
    return { status: 'pending' };
  }

  function getMallaLevelStats(level) {
    const states = level.courses.map((course) => ({
      course,
      ...getMallaCourseState(course)
    }));
    const approved = states.filter(
      (item) => item.status === 'approved' || item.status === 'completed'
    ).length;
    const failed = states.filter((item) => item.status === 'failed').length;
    const inProgress = states.filter((item) => item.status === 'inprogress').length;
    const planned = states.filter((item) => item.status === 'planned').length;
    const pending = states.filter((item) => item.status === 'pending').length;
    const credits = level.courses.reduce((sum, course) => sum + course.credits, 0);
    return {
      states,
      approved,
      failed,
      inProgress,
      planned,
      pending,
      credits,
      completed: states.length > 0 && approved === states.length
    };
  }

  function getNextMallaLevel() {
    if (!state.curriculum) return null;
    const levels = state.curriculum.levels.filter(
      (level) => level.level !== 98 && level.courses.length > 0
    );
    if (levels.length === 0) return null;
    const maxLevel = (() => {
      const levelsWithCourses = allCourseEntries()
        .filter(
          (entry) =>
            !entry.semester ||
            !entry.semester.startDate ||
            entry.semester.startDate <= todayIso()
        )
        .map((entry) => {
          const match = findCurriculumCourse(entry.course);
          return match ? match.level : null;
        })
        .filter(Boolean);
      return levelsWithCourses.length > 0 ? Math.max(...levelsWithCourses) : 0;
    })();
    const afterCurrent = levels.find(
      (level) =>
        level.level > maxLevel &&
        level.courses.some((course) => {
          const status = getMallaCourseState(course).status;
          return status !== 'approved' && status !== 'completed';
        })
    );
    if (afterCurrent) return afterCurrent;
    return (
      levels.find((level) =>
        level.courses.some((course) => {
          const status = getMallaCourseState(course).status;
          return status !== 'approved' && status !== 'completed';
        })
      ) || null
    );
  }

  function findMallaCourseByName(name) {
    if (!state.curriculum) return null;
    const key = normalizeMatchKey(name);
    const clean = cleanCourseNameForMatch(name);
    return (
      allCurriculumCourses().find((course) => normalizeMatchKey(course.name) === key) ||
      allCurriculumCourses().find(
        (course) => cleanCourseNameForMatch(course.name) === clean
      ) ||
      null
    );
  }

  function getMallaCourseDisplay(mallaCourse, nextLevel, careerStats) {
    const base = getMallaCourseState(mallaCourse);
    if (base.status !== 'pending') return base;
    const stats = careerStats || computeCareerStats();
    const prerequisites = (mallaCourse.prerequisites || []).map((name) => {
      const malla = findMallaCourseByName(name);
      return {
        name,
        malla,
        status: malla ? getMallaCourseState(malla).status : 'unknown'
      };
    });
    const failed = prerequisites.find((item) => item.status === 'failed');
    if (failed) {
      return { status: 'blocked', reason: `Requiere aprobar ${failed.name}` };
    }
    if (
      mallaCourse.creditsRequired &&
      stats.earnedCredits < mallaCourse.creditsRequired
    ) {
      const missing = Math.max(0, mallaCourse.creditsRequired - stats.earnedCredits);
      return {
        status: 'blocked',
        reason: `Faltan ${missing} crédito${missing === 1 ? '' : 's'} (requiere ${mallaCourse.creditsRequired})`
      };
    }
    const pending = prerequisites.find(
      (item) =>
        item.status === 'pending' ||
        item.status === 'planned' ||
        item.status === 'unknown'
    );
    if (pending) {
      if (nextLevel && mallaCourse.level === nextLevel.level) {
        return { status: 'blocked', reason: `Requiere ${pending.name}` };
      }
      return { status: 'pending' };
    }
    const inProgress = prerequisites.find((item) => item.status === 'inprogress');
    if (inProgress) {
      if (nextLevel && mallaCourse.level === nextLevel.level) {
        return {
          status: 'available',
          reason: `Sujeto a aprobar ${inProgress.name}`
        };
      }
      return { status: 'pending' };
    }
    return {
      status:
        nextLevel && mallaCourse.level === nextLevel.level ? 'available' : 'pending'
    };
  }

  function getMallaLevelDisplay(level, nextLevel) {
    const stats = getMallaLevelStats(level);
    const isNext = Boolean(nextLevel && nextLevel.level === level.level);
    let status = 'pending';
    if (stats.completed) status = 'completed';
    else if (stats.inProgress > 0) status = 'current';
    else if (stats.failed > 0) status = 'failed';
    else if (stats.planned > 0) status = 'planned';
    else if (isNext) status = 'next';
    else if (stats.approved > 0) status = 'partial';
    return { ...stats, isNext, status };
  }

  function semesterLevelLabel(semester) {
    const levels = (semester.courses || [])
      .map((course) => {
        const match = findCurriculumCourse(course);
        return match && match.level !== 98 ? match.level : null;
      })
      .filter(Boolean);
    if (levels.length === 0) return '';
    const counts = new Map();
    levels.forEach((level) => counts.set(level, (counts.get(level) || 0) + 1));
    const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    return top ? `N${top[0]}` : '';
  }

  function latestPastSemester() {
    const today = todayIso();
    return (
      allSemesters()
        .filter((semester) => semester.startDate && semester.startDate <= today)
        .sort((a, b) =>
          String(b.startDate).localeCompare(String(a.startDate))
        )[0] ||
      state.semester ||
      suggestSemesterForDate(today)
    );
  }

  function createCourseFromMalla(mallaCourse, periodName, isRetake = false) {    return normalizeCourseShape({
      id: uid(),
      name: mallaCourse.name,
      period: periodName,
      credits: mallaCourse.credits,
      level: mallaCourse.level,
      type: mallaCourse.type,
      mallaId: mallaCourse.id,
      isRetake,
      passMark: 3.95,
      units: [
        {
          id: uid(),
          name: 'Evaluaciones del Ramo',
          weight: 100,
          exigible: true,
          evals: [
            {
              id: uid(),
              name: 'Evaluación 1',
              date: '',
              weight: 100,
              grade: null
            }
          ]
        }
      ],
      acumOpcional: { enabled: false, weight: 30, grade: null, date: '' },
      attendance: {
        enabled: false,
        minPct: 80,
        attended: 0,
        held: 0,
        totalEstimated: null
      }
    });
  }

  function archiveActiveSemester() {
    if (!state.semester) return false;
    const id = state.semester.id;
    state.semesterArchives = state.semesterArchives.filter((semester) => semester.id !== id);
    state.semesterArchives.unshift({ ...state.semester, courses: state.courses });
    return true;
  }

  function activateSemesterById(id) {
    if (!state.semester || state.semester.id === id) return false;
    const target = state.semesterArchives.find((semester) => semester.id === id);
    if (!target) return false;
    archiveActiveSemester();
    state.semester = {
      id: target.id,
      name: target.name,
      startDate: target.startDate,
      endDate: target.endDate
    };
    state.courses = normalizeCourses(target.courses);
    state.semesterArchives = state.semesterArchives.filter((semester) => semester.id !== id);
    return true;
  }

  function autoActivateSemesterForToday() {
    if (!state.semester) return false;
    const today = todayIso();
    if (semesterContainsDate(state.semester, today)) return false;
    const candidates = state.semesterArchives
      .filter((semester) => semesterContainsDate(semester, today))
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
    if (candidates.length === 0) return false;
    return activateSemesterById(candidates[0].id);
  }

  function splitCoursesIntoInferredSemesters() {
    if (!state.semester) return false;
    const grouped = groupCoursesBySemester(state.courses, state.semester);
    if (grouped.groups.length === 0) return false;
    state.courses = grouped.remaining;
    grouped.groups.forEach((group) => {
      const existing = state.semesterArchives.find(
        (semester) => semester.id === group.meta.id || semester.name === group.meta.name
      );
      if (existing) {
        const ids = new Set((existing.courses || []).map((course) => course.id));
        group.courses.forEach((course) => {
          if (!ids.has(course.id)) existing.courses.push(course);
        });
        if (!existing.startDate) Object.assign(existing, group.meta);
      } else {
        state.semesterArchives.unshift({ ...group.meta, courses: group.courses });
      }
    });
    return true;
  }

  const SEMESTER_SPLIT_VERSION = 2;

  function runSemesterMigration() {
    const current = Math.max(0, parseInt(state.semesterSplitVersion, 10) || 0);
    if (current >= SEMESTER_SPLIT_VERSION) return false;
    splitCoursesIntoInferredSemesters();
    state.semesterSplitVersion = SEMESTER_SPLIT_VERSION;
    return true;
  }

  function finalizeLoadedSemesters() {
    const migrated = runSemesterMigration();
    const activated = autoActivateSemesterForToday();
    return migrated || activated;
  }

  function createSemester(name, startDate, endDate) {
    archiveActiveSemester();
    state.semester = {
      id: uid(),
      name: String(name || '').trim() || suggestSemesterForDate(todayIso()).name,
      startDate,
      endDate
    };
    state.courses = [];
  }

  function createSemesterArchive(name, startDate, endDate) {
    const archive = {
      id: uid(),
      name: String(name || '').trim(),
      startDate,
      endDate,
      courses: []
    };
    state.semesterArchives.unshift(archive);
    return archive;
  }

  function moveCoursesToSemester(courseIds, targetId) {
    const target = state.semesterArchives.find((semester) => semester.id === targetId);
    if (!target) return 0;
    const ids = new Set(Array.isArray(courseIds) ? courseIds : []);
    const moving = state.courses.filter((course) => ids.has(course.id));
    if (moving.length === 0) return 0;
    state.courses = state.courses.filter((course) => !ids.has(course.id));
    target.courses = Array.isArray(target.courses) ? target.courses : [];
    const existing = new Set(target.courses.map((course) => course.id));
    moving.forEach((course) => {
      if (!existing.has(course.id)) target.courses.push(course);
    });
    return moving.length;
  }

  function addCoursesToCourseList(targetCourses, courses) {
    const target = Array.isArray(targetCourses) ? targetCourses : [];
    let added = 0;
    let skipped = 0;
    (Array.isArray(courses) ? courses : []).forEach((course) => {
      if (findCourseForSync(target, course)) {
        skipped += 1;
        return;
      }
      target.push(normalizeCourseShape(course));
      added += 1;
    });
    return { added, skipped };
  }

  function addCoursesToSemesterArchive(semesterId, courses) {
    const target = state.semesterArchives.find((semester) => semester.id === semesterId);
    if (!target) return { added: 0, skipped: 0 };
    target.courses = Array.isArray(target.courses) ? target.courses : [];
    return addCoursesToCourseList(target.courses, courses);
  }

  function updateSemesterMeta(id, meta) {
    if (state.semester && state.semester.id === id) {
      state.semester = { ...state.semester, ...meta };
      return true;
    }
    const archived = state.semesterArchives.find((semester) => semester.id === id);
    if (!archived) return false;
    Object.assign(archived, meta);
    return true;
  }

  function deleteSemesterArchive(id) {
    const before = state.semesterArchives.length;
    state.semesterArchives = state.semesterArchives.filter((semester) => semester.id !== id);
    return state.semesterArchives.length !== before;
  }

  function showCloudBanner(message, type = 'ok', ms = 3000) {
    const element = document.getElementById('cloud-banner');
    if (!element) return;
    element.textContent = message;
    element.className = `cloud-banner ${type}`;
    element.hidden = false;
    if (bannerTimer) clearTimeout(bannerTimer);
    if (ms > 0) {
      bannerTimer = setTimeout(() => {
        element.hidden = true;
      }, ms);
    }
  }

  function setSyncStatus(status) {
    const labels = {
      syncing: 'Sincronizando…',
      synced: 'Sincronizado',
      error: 'No se pudo sincronizar',
      local: 'Solo en este navegador'
    };
    document.querySelectorAll('[data-sync-indicator]').forEach((element) => {
      element.classList.remove('syncing', 'synced', 'error', 'local');
      element.classList.add(status);
      element.setAttribute('aria-label', labels[status] || labels.synced);
      element.setAttribute('title', labels[status] || labels.synced);
    });
  }

  async function loadState() {
    const defaults = getDefaultCourses();
    const cacheKey = getUserCacheKey();
    const cached = readLocalJSON(cacheKey);

    let remote = null;
    try {
      remote = await window.NotasCloud.loadState(currentUser.id);
    } catch (error) {
      console.warn('No se pudo cargar el estado remoto:', error);
      remoteLoadFailed = true;
      setSyncStatus('error');
      showCloudBanner('Sin conexión con la nube. Usando la copia local.', 'warn', 0);
    }

    const remoteState =
      remote && remote.state ? normalizeStatePayload(remote.state) : null;
    const cachedState = cached ? normalizeStatePayload(cached) : null;
    const remoteHasContent = Boolean(remoteState && semesterHasContent(remoteState));
    const cachedHasContent = Boolean(cachedState && semesterHasContent(cachedState));
    const cachedDirty = Boolean(cached && cached.dirty === true && cachedHasContent);

    if (
      remoteState &&
      !cachedDirty &&
      (remoteHasContent || !cachedHasContent)
    ) {
      state = remoteState;
      stateVersion = Number(remote.version) || 0;
      if (finalizeLoadedSemesters()) remoteDirty = true;
      writeLocalCache();
      if (remoteDirty) scheduleRemoteSave(true);
      return;
    }

    if (cachedState && (cachedHasContent || cachedState.semester)) {
      state = cachedState;
      stateVersion = cachedDirty
        ? Number(cached.__version) || Number(remote?.version) || 0
        : Number(remote?.version) || Number(cached.__version) || 0;
      remoteDirty = cachedDirty;
      if (finalizeLoadedSemesters()) remoteDirty = true;
      if (!remoteHasContent && cachedHasContent) remoteDirty = true;
      writeLocalCache();
      if (remoteDirty) scheduleRemoteSave(true);
      return;
    }

    const legacy = readLocalJSON(STORAGE_KEY);
    const legacyState = legacy ? normalizeStatePayload(legacy) : null;
    if (legacyState && semesterHasContent(legacyState)) {
      const shouldImport = window.confirm(
        'Encontramos ramos guardados en este navegador. ¿Quieres importarlos a tu cuenta?'
      );
      if (shouldImport) {
        state = legacyState;
        stateVersion = Number(remote?.version) || 0;
        finalizeLoadedSemesters();
        saveState();
        showCloudBanner('Datos locales importados a tu cuenta.', 'ok', 4000);
        return;
      }
    }

    if (remoteState) {
      state = remoteState;
      stateVersion = Number(remote.version) || 0;
      if (finalizeLoadedSemesters()) remoteDirty = true;
      writeLocalCache();
      if (remoteDirty) scheduleRemoteSave(true);
      return;
    }

    // Una cuenta nueva no hereda los ramos personales de la versión anterior.
    state = normalizeStatePayload({
      courses: window.NotasCloud.getMode() === 'demo' ? defaults : []
    });
    finalizeLoadedSemesters();
    stateVersion = 0;
    saveState();
  }

  function scheduleRemoteSave(immediate = false) {
    if (!currentUser || !window.NotasCloud) return;
    remoteDirty = true;
    if (remoteSaveTimer) clearTimeout(remoteSaveTimer);

    const run = () => {
      remoteSaveTimer = null;
      if (remoteSavePromise) return;
      remoteDirty = false;
      setSyncStatus('syncing');

      remoteSavePromise = window.NotasCloud.saveState(currentUser.id, state, stateVersion)
        .then((result) => {
          if (result && result.conflict) {
            setSyncStatus('error');
            return;
          }
          if (result && typeof result.version === 'number') {
            stateVersion = result.version;
            writeLocalCache();
          }
          setSyncStatus(window.NotasCloud.getMode() === 'demo' ? 'local' : 'synced');
        })
        .catch((error) => {
          console.warn('No se pudo guardar en la nube:', error);
          setSyncStatus('error');
          showCloudBanner(
            'No se pudo guardar en la nube. Tus cambios quedaron en este dispositivo.',
            'warn',
            0
          );
        })
        .finally(() => {
          remoteSavePromise = null;
          if (remoteDirty) scheduleRemoteSave();
        });
    };

    if (immediate) run();
    else remoteSaveTimer = setTimeout(run, 900);
  }

  function saveState(immediate = false) {
    if (currentUser) {
      remoteDirty = true;
      writeLocalCache();
    }
    scheduleRemoteSave(immediate);
  }

  // Guardado diferido para ediciones rápidas (notas provisionales):
  // evita escribir caché + sync remoto en cada tecla.
  let simSaveTimer = null;
  function scheduleSimulatedSave() {
    if (simSaveTimer) clearTimeout(simSaveTimer);
    simSaveTimer = setTimeout(() => {
      simSaveTimer = null;
      saveState();
    }, 500);
  }

  function parseBackupText(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) throw new Error('El respaldo está vacío.');

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (jsonError) {
      // Compatibilidad con el "Código Sync" antiguo de Netlify (base64).
      let json;
      try {
        const binary = atob(trimmed);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        json = new TextDecoder().decode(bytes);
      } catch (base64Error) {
        json = decodeURIComponent(escape(atob(trimmed)));
      }
      parsed = JSON.parse(json);
    }

    const backupSource = Array.isArray(parsed) ? { courses: parsed } : parsed;
    const normalized = normalizeStatePayload(backupSource);
    if (!semesterHasContent(normalized)) {
      throw new Error('El respaldo no contiene ramos válidos.');
    }

    const source =
      parsed && !Array.isArray(parsed) && parsed.source ? String(parsed.source) : '';
    const period =
      parsed && !Array.isArray(parsed) && parsed.period ? String(parsed.period) : '';

    return {
      courses: normalized.courses,
      semester: normalized.semester,
      semesterArchives: normalized.semesterArchives,
      curriculum: normalized.curriculum,
      source,
      period
    };
  }

  function normalizeMatchKey(value) {
    return String(value || '')
      .replace(/^\(talca\)\s*/i, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function findCourseForSync(courses, syncCourse) {
    const code = String(syncCourse.code || '').trim().toUpperCase();
    if (code) {
      const byCode = courses.find(
        (course) => String(course.code || '').trim().toUpperCase() === code
      );
      if (byCode) return byCode;
    }
    const key = normalizeMatchKey(syncCourse.name);
    return courses.find((course) => normalizeMatchKey(course.name) === key) || null;
  }

  function mergeSyncEvals(unit, syncUnit) {
    let added = 0;
    let updated = 0;

    (syncUnit.evals || []).forEach((syncEval) => {
      const key = normalizeMatchKey(syncEval.name);
      const existing = (unit.evals || []).find((item) => normalizeMatchKey(item.name) === key);

      if (!existing) {
        unit.evals.push({
          id: uid(),
          name: syncEval.name,
          date: syncEval.date || '',
          weight: Number(syncEval.weight) || 0,
          grade: syncEval.grade
        });
        added++;
        return;
      }

      if (syncEval.date) existing.date = syncEval.date;
      if (Number(syncEval.weight) > 0) existing.weight = Number(syncEval.weight);
      if (syncEval.grade !== null && syncEval.grade !== undefined) existing.grade = syncEval.grade;
      updated++;
    });

    return { added, updated };
  }

  function mergeSyncUnits(course, syncCourse) {
    const result = { addedUnits: 0, updatedUnits: 0, addedEvals: 0, updatedEvals: 0 };

    (syncCourse.units || []).forEach((syncUnit) => {
      const key = normalizeMatchKey(syncUnit.name);
      const existing = course.units.find((unit) => normalizeMatchKey(unit.name) === key);

      if (!existing) {
        course.units.push({
          id: uid(),
          name: syncUnit.name,
          weight: Number(syncUnit.weight) || 0,
          exigible: Boolean(syncUnit.exigible),
          evals: (syncUnit.evals || []).map((item) => ({
            id: uid(),
            name: item.name,
            date: item.date || '',
            weight: Number(item.weight) || 0,
            grade: item.grade
          }))
        });
        result.addedUnits++;
        return;
      }

      existing.weight = Number(syncUnit.weight) || existing.weight;
      existing.exigible = Boolean(syncUnit.exigible);

      const evalResult = mergeSyncEvals(existing, syncUnit);
      result.addedEvals += evalResult.added;
      result.updatedEvals += evalResult.updated;
      result.updatedUnits++;
    });

    return result;
  }

  // Unidad "fantasma" que el parser de Utalmático crea cuando no hay
  // evaluaciones legibles. No debe convivir con datos reales.
  function isPlaceholderUnit(unit) {
    if (!unit || normalizeMatchKey(unit.name) !== 'evaluaciones del ramo') return false;
    const evals = unit.evals || [];
    if (evals.length !== 1) return false;
    const only = evals[0];
    return (
      normalizeMatchKey(only.name) === 'evaluacion 1' &&
      Number(only.weight) === 100 &&
      (only.grade === null || only.grade === undefined || only.grade === '') &&
      !only.date
    );
  }

  function importUtalmaticoSync(courses, period) {
    if (!Array.isArray(courses) || courses.length === 0) return false;

    const nextCourses = state.courses.map((course) => ({
      ...course,
      units: course.units.map((unit) => ({
        ...unit,
        evals: unit.evals.map((item) => ({ ...item }))
      })),
      acumOpcional: { ...course.acumOpcional },
      attendance: { ...course.attendance }
    }));

    let newCourses = 0;
    let updatedCourses = 0;
    let addedUnits = 0;
    let updatedUnits = 0;
    let addedEvals = 0;
    let updatedEvals = 0;

    courses.forEach((syncCourse) => {
      const existing = findCourseForSync(nextCourses, syncCourse);

      if (!existing) {
        const created = normalizeCourseShape(syncCourse);
        nextCourses.push(created);
        newCourses++;
        addedUnits += created.units.length;
        addedEvals += created.units.reduce((total, unit) => total + unit.evals.length, 0);
        return;
      }

      existing.code = syncCourse.code || existing.code;
      existing.section = syncCourse.section || existing.section;
      existing.teacher = syncCourse.teacher || existing.teacher;
      existing.period = syncCourse.period || existing.period;

      if (syncCourse.officialFinalGrade !== null && syncCourse.officialFinalGrade !== undefined) {
        existing.officialFinalGrade = syncCourse.officialFinalGrade;
        existing.officialUpdatedAt = syncCourse.officialUpdatedAt || new Date().toISOString();
      }

      // Evita que queden unidades "Evaluaciones del Ramo" de sincronizaciones
      // anteriores (parciales o fallidas) junto a los datos reales.
      const syncUnits = syncCourse.units || [];
      const syncRealUnits = syncUnits.filter((unit) => !isPlaceholderUnit(unit));
      const existingRealUnits = (existing.units || []).filter(
        (unit) => !isPlaceholderUnit(unit)
      );

      let unitsToMerge;
      if (syncRealUnits.length > 0) {
        existing.units = existingRealUnits;
        unitsToMerge = syncRealUnits;
      } else if (existingRealUnits.length === 0) {
        unitsToMerge = syncUnits;
      } else {
        unitsToMerge = [];
      }

      const unitResult = mergeSyncUnits(existing, { ...syncCourse, units: unitsToMerge });
      addedUnits += unitResult.addedUnits;
      updatedUnits += unitResult.updatedUnits;
      addedEvals += unitResult.addedEvals;
      updatedEvals += unitResult.updatedEvals;

      if (syncCourse.acumOpcional && syncCourse.acumOpcional.enabled) {
        existing.acumOpcional.enabled = true;
        existing.acumOpcional.weight =
          Number(syncCourse.acumOpcional.weight) || existing.acumOpcional.weight;
        if (
          syncCourse.acumOpcional.grade !== null &&
          syncCourse.acumOpcional.grade !== undefined
        ) {
          existing.acumOpcional.grade = syncCourse.acumOpcional.grade;
        }
        existing.acumOpcional.date =
          syncCourse.acumOpcional.date || existing.acumOpcional.date;
      }

      if (syncCourse.attendance && syncCourse.attendance.enabled) {
        existing.attendance.enabled = true;
        existing.attendance.minPct =
          Number(syncCourse.attendance.minPct) || existing.attendance.minPct;
      }

      updatedCourses++;
    });

    const summary = [
      `${newCourses} nuevos`,
      `${updatedCourses} actualizados`,
      `${addedUnits + updatedUnits} unidades`,
      `${addedEvals + updatedEvals} evaluaciones`
    ].join(' · ');

    if (
      !window.confirm(
        `Sincronización Utalmático${period ? ` (${period})` : ''}: ${summary}. ` +
          `Se agregarán a ${state.semester ? state.semester.name : 'el semestre abierto'} y se conservarán tus datos manuales. ¿Aplicar?`
      )
    ) {
      return false;
    }

    writeBackupSnapshot();
    state.courses = nextCourses;
    saveState(true);
    renderAll();
    showCloudBanner(`Utalmático sincronizado: ${summary}.`, 'ok', 4000);
    return true;
  }

  async function importBackupText(text) {
    const payload = parseBackupText(text);
    if (payload.source === 'utalmatico') {
      return importUtalmaticoSync(payload.courses, payload.period);
    }

    const totalCourses = countCoursesInState(payload);
    const totalSemesters = 1 + (payload.semesterArchives || []).length;
    if (
      !window.confirm(
        `Se reemplazarán tus ${state.courses.length} ramos actuales por ${totalCourses} ramos del respaldo (${totalSemesters} semestre${totalSemesters === 1 ? '' : 's'}). ¿Continuar?`
      )
    ) {
      return false;
    }

    state = normalizeStatePayload(payload);
    finalizeLoadedSemesters();
    saveState();
    renderAll();
    showCloudBanner('Respaldo importado.', 'ok', 2500);
    return true;
  }

  async function handleImportJson(file) {
    if (!file) return;
    try {
      await importBackupText(await file.text());
    } catch (error) {
      console.warn('Error importando respaldo:', error);
      window.alert('No se pudo leer el respaldo. Debe ser un JSON o un código sync válido.');
    }
  }

  function applyRemoteState(remote) {
    if (!remote || !remote.state || !Array.isArray(remote.state.courses)) return false;

    const version = Number(remote.version) || 0;
    if (version <= stateVersion) return false;
    if (remoteDirty || remoteSavePromise) return false;

    const modal = document.getElementById('subdivide-modal');
    if (modal && !modal.hidden) return false;

    state = normalizeStatePayload(remote.state);
    stateVersion = version;
    remoteDirty = finalizeLoadedSemesters();
    writeLocalCache();
    renderAll();
    if (remoteDirty) scheduleRemoteSave(true);
    setSyncStatus('synced');
    return true;
  }

  async function checkRemoteUpdates() {
    if (!currentUser || !window.NotasCloud) return;
    if (window.NotasCloud.getMode() !== 'supabase') return;
    if (document.visibilityState === 'hidden') return;
    if (remotePollInFlight || remoteDirty || remoteSavePromise) return;

    remotePollInFlight = true;
    try {
      const remote = await window.NotasCloud.loadState(currentUser.id);
      applyRemoteState(remote);
    } catch (error) {
      /* Sin conexión: el siguiente ciclo reintenta. */
    } finally {
      remotePollInFlight = false;
    }
  }

  function handleRemoteVisibility() {
    if (document.visibilityState === 'visible') checkRemoteUpdates();
  }

  function stopRemoteSync() {
    if (remotePollTimer) {
      clearInterval(remotePollTimer);
      remotePollTimer = null;
    }
    if (remoteUnsubscribe) {
      remoteUnsubscribe();
      remoteUnsubscribe = null;
    }
    window.removeEventListener('focus', checkRemoteUpdates);
    document.removeEventListener('visibilitychange', handleRemoteVisibility);
  }

  function startRemoteSync() {
    stopRemoteSync();
    if (!currentUser || !window.NotasCloud) return;
    if (window.NotasCloud.getMode() !== 'supabase') return;

    if (typeof window.NotasCloud.subscribeState === 'function') {
      remoteUnsubscribe = window.NotasCloud.subscribeState(currentUser.id, (remote) => {
        applyRemoteState(remote);
      });
    }

    remotePollTimer = setInterval(checkRemoteUpdates, 4000);
    window.addEventListener('focus', checkRemoteUpdates);
    document.addEventListener('visibilitychange', handleRemoteVisibility);
    setTimeout(checkRemoteUpdates, 1200);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function neededBadgeClass(needed, passMark = 3.95) {
    if (needed === null || needed === undefined) return 'badge-neutral';
    if (needed <= passMark) return 'badge-ok';
    if (needed <= 5.4) return 'badge-warn';
    return 'badge-danger';
  }

  function neededText(needed) {
    if (needed === null || needed === undefined) return 'Completado';
    if (needed <= 1.0) return 'Aprobado (≤ 1.0)';
    if (needed > 7.0) return `Necesitas ${fmtGrade(needed, 1)} (Acum.)`;
    return `Necesitas ${fmtGrade(needed, 1)}`;
  }

  function neededBadgeHtml(needed, passMark, small = false) {
    if (needed === null || needed === undefined) return '';
    const sizeStyle = small
      ? 'style="font-size:0.68rem;padding:0.1rem 0.35rem;"'
      : '';
    if (needed > 7.0) {
      return `<span class="badge badge-neutral" ${sizeStyle}>Pendiente</span>`;
    }
    const cls = neededBadgeClass(needed, passMark);
    return `<span class="badge ${cls}" ${sizeStyle}>Necesitas: ${fmtGrade(Math.max(1.0, needed), 1)}</span>`;
  }

  function historyStateFor(section, courseId, index, from = null) {
    return {
      notasUtalca: true,
      section,
      courseId: courseId || null,
      index,
      from
    };
  }

  function applyHistoryState(state) {
    const newCourseId = state.courseId || null;
    if (newCourseId !== selectedCourseId) openSubnotes.clear();
    currentSection = state.section || 'home';
    selectedCourseId = newCourseId;
    isDeleteModePromedios = false;
    isDeleteModeAsistencias = false;
    courseEditMode = false;
    historyIndex = Number(state.index) || 0;
    suppressViewAnimation = true;
    renderAll();
    suppressViewAnimation = false;
  }

  function initHistory() {
    if (historyInitialized) return;
    historyInitialized = true;
    historyIndex = 0;
    history.replaceState(
      historyStateFor(currentSection, selectedCourseId, 0),
      '',
      location.href
    );
    window.addEventListener('popstate', (event) => {
      const state = event.state;
      if (!state || !state.notasUtalca) return;
      applyHistoryState(state);
    });
  }

  function navigateTo(section, courseId = null) {
    const normalizedCourseId = courseId || null;
    const changed = currentSection !== section || selectedCourseId !== normalizedCourseId;
    const previous = { section: currentSection, courseId: selectedCourseId };
    if (normalizedCourseId !== selectedCourseId) openSubnotes.clear();
    currentSection = section;
    selectedCourseId = normalizedCourseId;
    if (section !== 'semestres') {
      semesterFormMode = null;
      semesterFormDraft = null;
      semesterMoveMode = false;
      semesterImportTargetId = null;
      semesterImportCourses = [];
      semesterImportText = '';
      semesterBatchMode = false;
      semesterBatchGroups = [];
      semesterBatchText = '';
    }
    if (section !== 'expediente') {
      expedienteTab = 'semestres';
      mallaImportOpen = false;
      plannerOpen = false;
    }
    isDeleteModePromedios = false;
    isDeleteModeAsistencias = false;
    courseEditMode = false;
    renderAll();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });

    if (historyInitialized && changed) {
      const parentIndex = Number(history.state && history.state.index);
      historyIndex = (Number.isFinite(parentIndex) ? parentIndex : 0) + 1;
      const entry = historyStateFor(section, normalizedCourseId, historyIndex, previous);
      if (normalizedCourseId) {
        // Detalle de ramo: apilable para que el gesto nativo vuelva a la lista.
        history.pushState(entry, '', location.href);
      } else {
        // Vista raíz (pestañas): no acumula historial de retroceso.
        history.replaceState(entry, '', location.href);
      }
    }
  }

  function goBackToList(section) {
    const state = history.state;
    const from = state && state.from;
    if (
      historyInitialized &&
      state &&
      Number(state.index) > 0 &&
      from &&
      from.section === section &&
      !from.courseId
    ) {
      history.back();
      return;
    }
    navigateTo(section, null);
  }

  function renderSidebarAndNav() {
    const allStats = state.courses.map((c) => computeCourseStats(c));
    const gradedCourses = allStats.filter(
      (s) => s.isComplete && s.effectiveFinalGrade !== null
    );
    const semAvg =
      gradedCourses.length > 0
        ? gradedCourses.reduce((acc, s) => acc + s.effectiveFinalGrade, 0) / gradedCourses.length
        : null;

    let riskCount = 0;
    allStats.forEach((s) => {
      const needRisk = s.effectiveNeeded !== null && s.effectiveNeeded > 5.5;
      const attRisk = s.attendanceStats.enabled && s.attendanceStats.isAtRisk;
      const failedCourse =
        s.isComplete &&
        s.effectiveFinalGrade !== null &&
        s.effectiveFinalGrade < s.passMark &&
        !s.acumPending;
      if (needRisk || attRisk || s.hasFailedExigibleUnit || failedCourse) riskCount += 1;
    });

    const elAvg = document.getElementById('summary-avg');
    const elCount = document.getElementById('summary-count');
    const elRisk = document.getElementById('summary-risk');

    if (elAvg) {
      elAvg.textContent = semAvg !== null ? fmtGrade(semAvg) : '—';
      elAvg.style.color =
        semAvg === null ? 'var(--text-soft)' : semAvg >= 3.95 ? 'var(--ok)' : 'var(--danger)';
    }
    if (elCount) elCount.textContent = String(state.courses.length);
    if (elRisk) {
      elRisk.textContent = riskCount === 0 ? 'Al día' : `${riskCount} en alerta`;
      elRisk.style.color = riskCount === 0 ? 'var(--ok)' : 'var(--danger)';
    }

    const elMobileSub = document.getElementById('mobile-header-sub');
    if (elMobileSub) {
      const riskTxt = riskCount === 0 ? 'Todo al día' : `${riskCount} en alerta`;
      elMobileSub.textContent = `${state.courses.length} ramos · ${riskTxt}`;
    }

    const sideLinks = document.getElementById('sidebar-courses-links');
    if (sideLinks) {
      sideLinks.innerHTML = state.courses
        .map(
          (c) => `
          <button
            type="button"
            class="sidebar-link-btn ${selectedCourseId === c.id ? 'active' : ''}"
            data-action="open-course-grades"
            data-course-id="${c.id}"
            title="${escapeHtml(c.name)}"
          >
            ${escapeHtml(c.name)}
          </button>
        `
        )
        .join('');
    }

    ['home', 'promedios', 'asistencias', 'agregar', 'cuenta'].forEach((sec) => {
      document.getElementById(`tab-${sec}`)?.classList.toggle('active', currentSection === sec);
      document.getElementById(`redlink-${sec}`)?.classList.toggle('active', currentSection === sec);
      document.getElementById(`topcard-${sec}`)?.classList.toggle('active-card', currentSection === sec);
      document.getElementById(`bnav-${sec}`)?.classList.toggle('active', currentSection === sec);
    });
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function applyStagger(container) {
    const items = container.querySelectorAll(
      '.circle-item, .account-card, .account-section, .account-actions, .upload-tile, .home-summary-card, .ramo-tile, .import-tile, .att-card, .period-card, .upload-tile--primary'
    );
    items.forEach((item, index) => {
      item.style.setProperty('--i', String(Math.min(index, 5)));
    });
  }

  function renderAll() {
    renderSidebarAndNav();
    const container = document.getElementById('main-view-container');
    if (!container) return;

    if (currentSection === 'home') {
      container.innerHTML = renderHomeView();
    } else if (currentSection === 'promedios') {
      container.innerHTML = !selectedCourseId
        ? renderPromediosCourseList()
        : renderCourseGradesDetail(selectedCourseId);
    } else if (currentSection === 'asistencias') {
      container.innerHTML = !selectedCourseId
        ? renderAsistenciasCourseList()
        : renderCourseAttendanceDetail(selectedCourseId);
    } else if (currentSection === 'agregar') {
      container.innerHTML = renderAgregarRamoView();
    } else if (currentSection === 'semestres') {
      container.innerHTML = renderSemestersView();
    } else if (currentSection === 'expediente') {
      container.innerHTML = renderExpedienteView();
    } else if (currentSection === 'cuenta') {
      container.innerHTML = renderAccountView();
    }

    const viewKey = `${currentSection}:${selectedCourseId || ''}`;
    if (viewKey !== lastRenderedViewKey) {
      lastRenderedViewKey = viewKey;
      if (viewAnimationTimer) {
        clearTimeout(viewAnimationTimer);
        viewAnimationTimer = null;
      }
      container.classList.remove('view-enter');
      applyStagger(container);
      if (!prefersReducedMotion() && !suppressViewAnimation) {
        void container.offsetWidth;
        container.classList.add('view-enter');
        viewAnimationTimer = setTimeout(() => {
          viewAnimationTimer = null;
          container.classList.remove('view-enter');
        }, 450);
      }
    }
  }

  function formatDisplayCourseName(rawName) {
    return String(rawName || '').replace(/^\(TALCA\)\s*/i, '').trim();
  }

  function formatOfficialDate(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-CL');
  }

  function renderOfficialGradeBadge(course) {
    if (!course || course.officialFinalGrade === null || course.officialFinalGrade === undefined) {
      return '';
    }
    const date = formatOfficialDate(course.officialUpdatedAt);
    return `<div class="official-grade-badge">Nota final oficial: <strong>${fmtGrade(
      course.officialFinalGrade
    )}</strong>${date ? ` · ${escapeHtml(date)}` : ''}</div>`;
  }

  /* ==========================================================================
     VISTA 1: INICIO (Grilla Circular Minimalista estilo Intranet Utalca)
     ========================================================================== */
  function renderHomeView() {
    const activeSemesterName = state.semester ? state.semester.name : 'Semestre';
    const attCount = state.courses.filter((c) => c.attendance && c.attendance.enabled).length;
    const allStats = state.courses.map((c) => computeCourseStats(c));
    const gradedCourses = allStats.filter(
      (s) => s.isComplete && s.effectiveFinalGrade !== null
    );
    const semAvg =
      gradedCourses.length > 0
        ? gradedCourses.reduce((acc, s) => acc + s.effectiveFinalGrade, 0) /
          gradedCourses.length
        : null;

    let riskCount = 0;
    let pendingAttCount = 0;
    state.courses.forEach((course, index) => {
      const s = allStats[index];
      if (attendancePendingRecord(course.attendance)) pendingAttCount += 1;
      const needRisk = s.effectiveNeeded !== null && s.effectiveNeeded > 5.5;
      const attRisk = s.attendanceStats.enabled && s.attendanceStats.isAtRisk;
      const failedCourse =
        s.isComplete &&
        s.effectiveFinalGrade !== null &&
        s.effectiveFinalGrade < s.passMark &&
        !s.acumPending;
      if (needRisk || attRisk || s.hasFailedExigibleUnit || failedCourse) riskCount += 1;
    });

    const archivedWithCourses = state.semesterArchives
      .filter((semester) => Array.isArray(semester.courses) && semester.courses.length > 0)
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
    const archivedHint =
      state.courses.length === 0 && archivedWithCourses.length > 0
        ? archivedWithCourses[0]
        : null;
    const archivedHintCount = archivedHint ? archivedHint.courses.length : 0;

    return `
      <div class="section-nav-header">
        <div>
          <h2 class="section-nav-title">Inicio</h2>
          <div class="section-nav-sub">${escapeHtml(activeSemesterName)} · resumen rápido</div>
        </div>
        <div class="section-nav-actions">
          <button type="button" class="btn btn-sm semester-nav-btn" data-nav="semestres" title="Ver semestres anteriores" aria-label="Ver semestres anteriores">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            ${escapeHtml(activeSemesterName)}
          </button>
          <button type="button" class="btn btn-sm" data-nav="cuenta">Mi Cuenta</button>
        </div>
      </div>

      <div class="home-hero">
        <div class="home-hero-copy">
          <span class="home-eyebrow">${escapeHtml(activeSemesterName)}</span>
          <h2 class="home-hero-title">Tu semestre, en orden</h2>
          <p class="home-hero-sub">Notas, asistencia y alertas en una sola vista.</p>
        </div>
        <div class="home-hero-stat">
          <span class="home-hero-value">${semAvg !== null ? fmtGrade(semAvg) : '—'}</span>
          <span class="home-hero-label">promedio</span>
        </div>
      </div>

      <div class="home-summary-grid">
        <div class="home-summary-card">
          <span class="kpi-label">Ramos</span>
          <span class="kpi-val">${state.courses.length}</span>
          <span class="kpi-note">activos</span>
        </div>
        <div class="home-summary-card">
          <span class="kpi-label">Asistencias</span>
          <span class="kpi-val">${attCount}</span>
          <span class="kpi-note">con control</span>
        </div>
        <div class="home-summary-card ${riskCount > 0 ? 'is-danger' : ''}">
          <span class="kpi-label">Alertas</span>
          <span class="kpi-val">${riskCount}</span>
          <span class="kpi-note">${riskCount === 0 ? 'al día' : 'requiere atención'}</span>
        </div>
      </div>

      ${
        pendingAttCount > 0
          ? `<button type="button" class="home-alert-strip" data-nav="asistencias">
              <span class="home-alert-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="12" y1="8" x2="12" y2="13"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
              </span>
              <span class="home-alert-copy">
                <span class="home-alert-title">Ponte al día · ${pendingAttCount} ramo${pendingAttCount === 1 ? '' : 's'}</span>
                <span class="home-alert-sub">Tienes clases sin registrar. Revisa desde la primera.</span>
              </span>
              <span class="home-alert-arrow" aria-hidden="true">›</span>
            </button>`
          : ''
      }

      ${
        archivedHint
          ? `<button type="button" class="home-alert-strip" data-nav="semestres">
              <span class="home-alert-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8"></path><rect x="2" y="3" width="20" height="5" rx="1"></rect><line x1="10" y1="12" x2="14" y2="12"></line></svg>
              </span>
              <span class="home-alert-copy">
                <span class="home-alert-title">Semestre anterior guardado · ${escapeHtml(archivedHint.name)}</span>
                <span class="home-alert-sub">${archivedHintCount} ramo${archivedHintCount === 1 ? '' : 's'} en el historial. Toca para abrirlo.</span>
              </span>
              <span class="home-alert-arrow" aria-hidden="true">›</span>
            </button>`
          : ''
      }

      <div class="home-section-head">
        <h3 class="home-section-title">Accesos rápidos</h3>
        <span class="home-section-hint">5 opciones</span>
      </div>

      <div class="circle-grid home-grid">
        <div class="circle-tile-container home-tile">
          <button type="button" class="circle-item" data-nav="promedios">
            <div class="circle-icon-wrap">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 3v18h18"></path>
                <path d="M18 9l-5 5-4-4-3 3"></path>
              </svg>
            </div>
            <span class="circle-label">Promedios y Notas</span>
            <span class="circle-sub-meta">${state.courses.length} ramo${state.courses.length === 1 ? '' : 's'} inscrito${state.courses.length === 1 ? '' : 's'}</span>
          </button>
        </div>

        <div class="circle-tile-container home-tile">
          <button type="button" class="circle-item" data-nav="asistencias">
            <div class="circle-icon-wrap">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
                <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"></path>
              </svg>
            </div>
            <span class="circle-label">Control de Asistencias</span>
            <span class="circle-sub-meta">${attCount} ramo${attCount === 1 ? '' : 's'} con asistencia</span>
          </button>
        </div>

        <div class="circle-tile-container home-tile">
          <button type="button" class="circle-item" data-nav="agregar">
            <div class="circle-icon-wrap">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                <line x1="12" y1="8" x2="12" y2="16"></line>
                <line x1="8" y1="12" x2="16" y2="12"></line>
              </svg>
            </div>
            <span class="circle-label">Importar Ramo</span>
            <span class="circle-sub-meta">Captura o PDF</span>
          </button>
        </div>

        <div class="circle-tile-container home-tile">
          <button type="button" class="circle-item" data-nav="cuenta">
            <div class="circle-icon-wrap">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
            </div>
            <span class="circle-label">Mi Cuenta</span>
            <span class="circle-sub-meta">Sesión y respaldo</span>
          </button>
        </div>

        <div class="circle-tile-container home-tile">
          <button type="button" class="circle-item" data-action="export-data">
            <div class="circle-icon-wrap">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
            </div>
            <span class="circle-label">Respaldo de Datos</span>
            <span class="circle-sub-meta">Exportar JSON</span>
          </button>
        </div>
      </div>
    `;
  }

  /* ==========================================================================
     VISTA: SEMESTRES (historial y semestre actual)
     ========================================================================== */
  function renderSemestersView() {
    const today = todayIso();
    const semesters = allSemesters();
    const activeMeta = state.semester || suggestSemesterForDate(today);
    const currentMeta = suggestSemesterForDate(today);
    let suggestedMissing = null;
    if (!semesters.some((semester) => semester.name === currentMeta.name)) {
      suggestedMissing = currentMeta;
    } else if (state.semesterArchives.length === 0) {
      const previous = previousSemesterMeta(activeMeta);
      if (!semesters.some((semester) => semester.name === previous.name)) {
        suggestedMissing = previous;
      }
    }
    const formDraft =
      semesterFormDraft || suggestNewSemester();
    const editing = semesterFormMode && semesterFormMode !== 'new';
    const formOpen = Boolean(semesterFormMode);
    const importTarget = semesterImportTargetId
      ? state.semesterArchives.find((semester) => semester.id === semesterImportTargetId)
      : null;
    const recoverableBackup = getRecoverableBackupSemesters();
    const backupSavedAt = readBackup()?.savedAt || '';
    const backupSavedLabel =
      backupSavedAt && !Number.isNaN(new Date(backupSavedAt).getTime())
        ? new Date(backupSavedAt).toLocaleString('es-CL')
        : '';
    const todaySemester = semesters.find((semester) => semester.name === currentMeta.name);
    const viewingOtherSemester = Boolean(
      todaySemester && state.semester && state.semester.name !== todaySemester.name
    );

    const renderCard = (semester) => {
        const inRange = semesterContainsDate(semester, today);
        const courseCount = semester.courses.length;
        const badges = [
          semester.active ? '<span class="badge badge-red">Abierto</span>' : '',
          inRange ? '<span class="badge badge-ok">En curso</span>' : '',
          !semester.active && !inRange ? '<span class="badge badge-neutral">Archivado</span>' : ''
        ].join('');
        const dates =
          semester.startDate && semester.endDate
            ? `${fmtShortDate(semester.startDate)} – ${fmtShortDate(semester.endDate)}`
            : 'Sin fechas';
        return `
          <div class="semester-card ${semester.active ? 'is-active' : ''}">
            <div class="semester-card-head">
              <div class="semester-card-title">
                <strong>${escapeHtml(semester.name)}</strong>
                <span class="semester-badges">${badges}</span>
              </div>
              <span class="semester-count">${courseCount} ramo${courseCount === 1 ? '' : 's'}</span>
            </div>
            <div class="semester-dates">${escapeHtml(dates)}</div>
            <div class="semester-actions">
              ${
                semester.active
                  ? '<span class="semester-current-label">Semestre abierto</span>'
                  : `<button type="button" class="btn btn-sm btn-red" data-action="activate-semester" data-semester-id="${semester.id}">Ver</button>
                     <button type="button" class="btn btn-sm" data-action="open-semester-import" data-semester-id="${semester.id}">Cargar ramos</button>`
              }
              <button type="button" class="btn btn-sm" data-action="edit-semester" data-semester-id="${semester.id}">Editar</button>
              ${
                semester.active && state.semesterArchives.length > 0 && courseCount > 0
                  ? '<button type="button" class="btn btn-sm" data-action="open-move-semester">Mover ramos</button>'
                  : ''
              }
              ${
                semester.active
                  ? ''
                  : `<button type="button" class="btn btn-sm btn-ghost semester-delete" data-action="delete-semester" data-semester-id="${semester.id}" aria-label="Eliminar semestre">Eliminar</button>`
              }
            </div>
          </div>`;
      };
    const activeSemester = semesters.find((semester) => semester.active);
    const archivedSemesters = semesters
      .filter((semester) => !semester.active)
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
    const activeCard = activeSemester ? renderCard(activeSemester) : '';
    const archivedCards = archivedSemesters.map(renderCard).join('');

    return `
      <div class="section-nav-header">
        <button type="button" class="btn btn-sm" data-nav="home">← Volver a Inicio</button>
        <div class="section-nav-actions">
          <button type="button" class="btn btn-sm btn-red" data-nav="expediente">Ver expediente</button>
        </div>
      </div>

      <h2 class="section-nav-title">Semestres anteriores</h2>
      <p class="section-nav-sub">El semestre de hoy se abre solo. Si abres uno anterior queda como semestre abierto hasta que recargues; los demás quedan guardados aquí.</p>

      ${
        viewingOtherSemester
          ? `<div class="semester-today-note">
              <span>Estás viendo <strong>${escapeHtml(state.semester.name)}</strong>. El semestre de hoy es <strong>${escapeHtml(currentMeta.name)}</strong>.</span>
              <button type="button" class="btn btn-sm" data-action="activate-semester" data-semester-id="${todaySemester.id}">Abrir ${escapeHtml(currentMeta.name)}</button>
            </div>`
          : ''
      }

      ${
        formOpen
          ? `<div class="semester-form">
              <div class="semester-form-head">
                <h3>${editing ? 'Editar semestre' : 'Nuevo semestre'}</h3>
                <button type="button" class="semester-form-close" data-action="cancel-semester-form" aria-label="Cerrar">×</button>
              </div>
              <div class="semester-form-field">
                <span>Nombre</span>
                <input id="semester-form-name" type="text" value="${escapeHtml(formDraft.name || '')}" placeholder="Ej: 2026/2" />
              </div>
              <div class="semester-form-dates">
                <label class="semester-form-field"><span>Inicio</span><input id="semester-form-start" type="date" value="${escapeHtml(formDraft.startDate || '')}" /></label>
                <label class="semester-form-field"><span>Fin</span><input id="semester-form-end" type="date" value="${escapeHtml(formDraft.endDate || '')}" /></label>
              </div>
              <p class="semester-form-hint">${
                editing
                  ? 'Los ramos y notas de este semestre se mantienen.'
                  : 'El semestre actual quedará guardado en el historial. Después podrás importar tus ramos.'
              }</p>
              <div class="semester-form-actions">
                <button type="button" class="btn btn-sm btn-red" data-action="save-semester">Guardar</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-semester-form">Cancelar</button>
              </div>
            </div>`
          : ''
      }

      ${
        semesterMoveMode
          ? `<div class="semester-form">
              <div class="semester-form-head">
                <h3>Mover ramos del semestre actual</h3>
                <button type="button" class="semester-form-close" data-action="cancel-move-semester" aria-label="Cerrar">×</button>
              </div>
              <label class="semester-form-field">
                <span>Semestre destino</span>
                <select id="semester-move-target">
                  ${state.semesterArchives
                    .map(
                      (semester) =>
                        `<option value="${semester.id}">${escapeHtml(semester.name)} · ${semester.courses.length} ramos</option>`
                    )
                    .join('')}
                </select>
              </label>
              <div class="semester-move-list">
                ${state.courses
                  .map(
                    (course) => `<label class="semester-move-item">
                      <input type="checkbox" class="semester-move-course" value="${course.id}" />
                      <span>${escapeHtml(formatDisplayCourseName(course.name))}</span>
                    </label>`
                  )
                  .join('')}
              </div>
              <div class="semester-form-actions">
                <button type="button" class="btn btn-sm" data-action="select-all-move-courses">Seleccionar todos</button>
                <button type="button" class="btn btn-sm btn-red" data-action="move-semester-courses">Mover</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-move-semester">Cancelar</button>
              </div>
            </div>`
          : ''
      }

      ${
        importTarget
          ? `<div class="semester-form">
              <div class="semester-form-head">
                <h3>Cargar ramos en ${escapeHtml(importTarget.name)}</h3>
                <button type="button" class="semester-form-close" data-action="cancel-semester-import" aria-label="Cerrar">×</button>
              </div>
              <p class="semester-form-hint">Pega el texto completo del semestre. Puedes incluir varios ramos a la vez; se guardarán aquí sin cambiar el semestre actual.</p>
              <textarea id="semester-import-textarea" class="paste-textarea" placeholder="Pega los ramos de ${escapeHtml(importTarget.name)} con sus fechas, notas y porcentajes...">${escapeHtml(semesterImportText)}</textarea>
              <div id="semester-import-preview" class="semester-import-preview"></div>
              <div class="semester-form-actions">
                <button type="button" class="btn btn-sm btn-red" data-action="save-semester-import" ${semesterImportCourses.length === 0 ? 'disabled' : ''}>${
                  semesterImportCourses.length > 0
                    ? `Guardar ${semesterImportCourses.length} ramo${semesterImportCourses.length === 1 ? '' : 's'}`
                    : 'Guardar ramos'
                }</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-semester-import">Cancelar</button>
              </div>
            </div>`
          : ''
      }

      ${
        semesterBatchMode
          ? `<div class="semester-form">
              <div class="semester-form-head">
                <h3>Agregar semestres desde el historial</h3>
                <button type="button" class="semester-form-close" data-action="cancel-semester-batch" aria-label="Cerrar">×</button>
              </div>
              <p class="semester-form-hint">Pega el resumen y el detalle de evaluaciones. La app detecta el período de cada ramo, por ejemplo 2025-1 y 2024-2, y crea los semestres 2025/1 y 2024/2.</p>
              <textarea id="semester-batch-textarea" class="paste-textarea" placeholder="Pega aquí el historial completo con los períodos y las evaluaciones...">${escapeHtml(semesterBatchText)}</textarea>
              <div id="semester-batch-preview" class="semester-import-preview"></div>
              <div class="semester-form-actions">
                <button type="button" class="btn btn-sm btn-red" data-action="save-semester-batch" ${semesterBatchGroups.length === 0 ? 'disabled' : ''}>${
                  semesterBatchGroups.length > 0
                    ? `Agregar ${semesterBatchGroups.length} semestre${semesterBatchGroups.length === 1 ? '' : 's'}`
                    : 'Agregar semestres'
                }</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-semester-batch">Cancelar</button>
              </div>
            </div>`
          : ''
      }

      ${
        recoverableBackup.length > 0
          ? `<div class="semester-recover">
              <div class="semester-recover-copy">
                <strong>Datos recuperables de la copia local</strong>
                <span>La copia guardada antes de eliminar todavía tiene estos ramos${backupSavedLabel ? ` (copia del ${escapeHtml(backupSavedLabel)})` : ''}:</span>
                <ul>
                  ${recoverableBackup
                    .map(
                      (semester) =>
                        `<li>${escapeHtml(semester.name)} · ${semester.courses.length} ramo${semester.courses.length === 1 ? '' : 's'}${semester.recoveryAction === 'merge' ? ` (ahora tiene ${semester.currentCount})` : ''}</li>`
                    )
                    .join('')}
                </ul>
              </div>
              <div class="semester-recover-actions">
                ${recoverableBackup
                  .map(
                    (semester) =>
                      `<button type="button" class="btn btn-sm btn-red" data-action="recover-backup-semester" data-semester-name="${escapeHtml(semester.name)}">Recuperar ${escapeHtml(semester.name)}</button>`
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      <h3 class="semester-group-title">Semestre abierto</h3>
      <div class="semester-list">${activeCard}</div>

      <h3 class="semester-group-title">Semestres anteriores</h3>
      ${
        archivedCards
          ? `<div class="semester-list">${archivedCards}</div>`
          : '<p class="semester-empty">Aún no hay semestres anteriores guardados.</p>'
      }

      <div class="semester-tools">
        <button type="button" class="btn btn-sm btn-red" data-action="open-semester-batch">Agregar semestres</button>
        <button type="button" class="btn btn-sm" data-action="open-semester-form">Nuevo semestre</button>
        ${suggestedMissing ? `<button type="button" class="btn btn-sm" data-action="create-missing-semester" data-name="${escapeHtml(suggestedMissing.name)}" data-start="${suggestedMissing.startDate}" data-end="${suggestedMissing.endDate}">Crear ${escapeHtml(suggestedMissing.name)}</button>` : ''}
        <button type="button" class="btn btn-sm" data-action="split-semester-courses">Separar ramos por fecha</button>
      </div>

      <p class="semester-footnote">Cada semestre conserva sus ramos, notas y asistencia. Cargar ramos en un semestre anterior no cambia el semestre actual.</p>
    `;
  }

  /* ==========================================================================
     VISTA: EXPEDIENTE ACADÉMICO (tabla, malla y planificador)
     ========================================================================== */
  function renderMallaLevelCard(level, nextLevel, stats) {
    const info = getMallaLevelDisplay(level, nextLevel);
    const levelStatus =
      {
        completed: ['Completado', 'badge-ok'],
        current: ['En curso', 'badge-ok'],
        failed: ['Con reprobado', 'badge-red'],
        planned: ['Planificado', 'badge-warn'],
        next: ['Próximo', 'badge-warn'],
        partial: ['Parcial', 'badge-neutral'],
        pending: ['Pendiente', 'badge-neutral']
      }[info.status] || ['Pendiente', 'badge-neutral'];

    const rows = info.states
      .map((stateItem) => {
        const course = stateItem.course;
        const display = getMallaCourseDisplay(course, nextLevel, stats);
        const statusMap = {
          approved: ['Aprobado', 'badge-ok'],
          completed: ['Convalidado', 'badge-neutral'],
          failed: ['Reprobado', 'badge-red'],
          inprogress: ['En curso', 'badge-ok'],
          planned: ['Planificado', 'badge-warn'],
          available: ['Disponible', 'badge-ok'],
          blocked: ['Bloqueado', 'badge-neutral'],
          pending: ['Pendiente', 'badge-neutral']
        };
        const [label, badgeClass] = statusMap[display.status] || statusMap.pending;
        const reason = display.reason
          ? `<span class="exp-course-reason">${escapeHtml(display.reason)}</span>`
          : course.isElective
            ? '<span class="exp-course-reason">Electivo por definir.</span>'
            : '';
        const type = course.type ? `${escapeHtml(course.type)} · ` : '';
        return `<div class="exp-course ${display.status === 'failed' ? 'is-failed' : ''} ${display.status === 'blocked' ? 'is-blocked' : ''}">
          <div class="exp-course-main">
            <strong>${escapeHtml(course.name)}</strong>
            <span>${type}${course.credits} crédito${course.credits === 1 ? '' : 's'}${course.isElective ? ' · electivo' : ''}</span>
            ${reason}
          </div>
          <span class="badge ${badgeClass}">${label}</span>
        </div>`;
      })
      .join('');

    return `<section class="exp-level ${info.isNext ? 'is-next' : ''}">
      <div class="exp-level-head">
        <div class="exp-level-title">
          <strong>Nivel ${level.level}${level.level === 98 ? ' · Deportivo' : ''}</strong>
          <span>${info.credits} créditos · ${level.courses.length} ramo${level.courses.length === 1 ? '' : 's'}</span>
        </div>
        <span class="badge ${levelStatus[1]}">${levelStatus[0]}</span>
      </div>
      ${rows}
    </section>`;
  }

  function renderPlannerPanel() {
    if (!state.curriculum) return '';
    const nextLevel = getNextMallaLevel();
    if (!nextLevel) {
      return `<div class="semester-form">
        <div class="semester-form-head">
          <h3>Planificar próximo semestre</h3>
          <button type="button" class="semester-form-close" data-action="close-planner" aria-label="Cerrar">×</button>
        </div>
        <p class="semester-form-hint">No hay un siguiente nivel pendiente en la malla.</p>
        <div class="semester-form-actions">
          <button type="button" class="btn btn-sm btn-ghost" data-action="close-planner">Cerrar</button>
        </div>
      </div>`;
    }

    const stats = computeCareerStats();
    const baseSemester = latestPastSemester();
    const meta = nextSemesterMeta(baseSemester);
    const items = [];
    const retakeMap = new Map();

    nextLevel.courses.forEach((course) => {
      const display = getMallaCourseDisplay(course, nextLevel, stats);
      if (
        display.status === 'approved' ||
        display.status === 'completed' ||
        display.status === 'inprogress'
      ) {
        return;
      }
      (course.prerequisites || []).forEach((name) => {
        const malla = findMallaCourseByName(name);
        if (!malla) return;
        const mallaState = getMallaCourseState(malla);
        if (mallaState.status === 'failed' && !retakeMap.has(malla.id)) {
          retakeMap.set(malla.id, {
            malla,
            reason: `Requerido para ${course.name}`
          });
        }
      });
      const isElective = course.isElective;
      const blocked = display.status === 'blocked';
      const defaultChecked =
        !blocked &&
        (display.status === 'available' || display.status === 'failed') &&
        (!isElective || display.status === 'failed');
      items.push({ course, display, isElective, blocked, defaultChecked });
    });

    const retakes = Array.from(retakeMap.values());
    const sports = allCurriculumCourses()
      .filter((course) => course.isSport || course.level === 98)
      .filter((course) => {
        const status = getMallaCourseState(course).status;
        return status === 'pending' || status === 'failed';
      });

    const selectedDefault =
      items.filter((item) => item.defaultChecked).length + retakes.length;
    const creditsDefault =
      items
        .filter((item) => item.defaultChecked)
        .reduce((sum, item) => sum + item.course.credits, 0) +
      retakes.reduce((sum, item) => sum + item.malla.credits, 0);

    const statusMap = {
      approved: ['Aprobado', 'badge-ok'],
      completed: ['Convalidado', 'badge-neutral'],
      failed: ['Reprobado', 'badge-red'],
      inprogress: ['En curso', 'badge-ok'],
      planned: ['Planificado', 'badge-warn'],
      available: ['Disponible', 'badge-ok'],
      blocked: ['Bloqueado', 'badge-neutral'],
      pending: ['Pendiente', 'badge-neutral']
    };

    const itemRows = items
      .map((item) => {
        const [label, badgeClass] =
          statusMap[item.display.status] || statusMap.pending;
        const note = item.display.reason
          ? `<span class="exp-planner-note">${escapeHtml(item.display.reason)}</span>`
          : item.isElective
            ? '<span class="exp-planner-note">Puedes dejarlo por definir y elegir después.</span>'
            : '';
        return `<label class="exp-planner-row ${item.blocked ? 'is-blocked' : ''} ${item.display.status === 'failed' ? 'is-failed' : ''}">
          <input type="checkbox" class="planner-check" data-planner-kind="${item.isElective ? 'elective' : 'course'}" data-malla-id="${item.course.id}" data-credits="${item.course.credits}" data-retake="${item.display.status === 'failed' ? '1' : '0'}" ${item.defaultChecked ? 'checked' : ''} ${item.blocked ? 'disabled' : ''} />
          <span class="exp-planner-main">
            <strong>${escapeHtml(item.course.name)}</strong>
            <span>${item.course.type ? `${escapeHtml(item.course.type)} · ` : ''}${item.course.credits} crédito${item.course.credits === 1 ? '' : 's'}${item.isElective ? ' · electivo' : ''}</span>
            ${note}
          </span>
          <span class="badge ${badgeClass}">${label}</span>
        </label>`;
      })
      .join('');

    const retakeRows = retakes
      .map(
        (item) => `<label class="exp-planner-row is-failed">
          <input type="checkbox" class="planner-check" data-planner-kind="retake" data-malla-id="${item.malla.id}" data-credits="${item.malla.credits}" data-retake="1" checked />
          <span class="exp-planner-main">
            <strong>${escapeHtml(item.malla.name)} · retomar</strong>
            <span>${item.malla.type ? `${escapeHtml(item.malla.type)} · ` : ''}${item.malla.credits} crédito${item.malla.credits === 1 ? '' : 's'} · ${escapeHtml(item.reason)}</span>
          </span>
          <span class="badge badge-red">Reprobado</span>
        </label>`
      )
      .join('');

    const sportRows =
      sports.length > 0
        ? `<div class="exp-planner-sports">
            <div class="exp-planner-sports-head">
              <strong>Deportivo · opcional</strong>
              <span>¿Incluir alguno este semestre?</span>
            </div>
            ${sports
              .map((sport) => {
                const status = getMallaCourseState(sport).status;
                return `<label class="exp-planner-sport">
                  <input type="checkbox" class="planner-check" data-planner-kind="sport" data-malla-id="${sport.id}" data-credits="${sport.credits}" />
                  <span>${escapeHtml(sport.name)} · ${sport.credits} crédito${sport.credits === 1 ? '' : 's'}</span>
                  <span class="badge ${status === 'failed' ? 'badge-red' : 'badge-neutral'}">${status === 'failed' ? 'Reprobado' : 'Pendiente'}</span>
                </label>`;
              })
              .join('')}
          </div>`
        : '';

    return `<div class="semester-form exp-planner">
      <div class="semester-form-head">
        <h3>Planificar próximo semestre</h3>
        <button type="button" class="semester-form-close" data-action="close-planner" aria-label="Cerrar">×</button>
      </div>
      <p class="semester-form-hint">Nivel ${nextLevel.level} · ${escapeHtml(meta.name)} · ${fmtShortDate(meta.startDate)} – ${fmtShortDate(meta.endDate)}. La malla arma la propuesta; puedes desmarcar los ramos disponibles.</p>
      <div class="exp-planner-list">
        ${itemRows}
        ${retakeRows ? `<div class="exp-planner-section">Para retomar</div>${retakeRows}` : ''}
        ${sportRows}
      </div>
      <div class="exp-planner-foot">
        <span id="planner-summary">${selectedDefault} ramo${selectedDefault === 1 ? '' : 's'} · ${creditsDefault} crédito${creditsDefault === 1 ? '' : 's'}</span>
        <div class="exp-planner-actions">
          <button type="button" class="btn btn-sm btn-red" data-action="create-planned-semester">Crear semestre</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="close-planner">Cancelar</button>
        </div>
      </div>
    </div>`;
  }

  function renderExpedienteView() {
    const stats = computeCareerStats();
    const curriculum = state.curriculum;
    const nextLevel = getNextMallaLevel();
    const semesters = allSemesters()
      .map((semester) => ({
        ...semester,
        summary: computeSemesterSummary(semester),
        levelLabel: semesterLevelLabel(semester)
      }))
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));

    const semesterRows = semesters
      .map((semester) => {
        const summary = semester.summary;
        const statusClass =
          summary.status === 'En curso' || summary.status === 'Planificado'
            ? 'badge-ok'
            : summary.status === 'Parcial'
              ? 'badge-warn'
              : 'badge-neutral';
        const statusLabel =
          summary.status === 'En curso'
            ? 'En curso'
            : summary.status === 'Planificado'
              ? 'Planificado'
              : summary.status;
        return `<div class="exp-tr ${semester.active ? 'is-open' : ''}">
          <span class="exp-name">${escapeHtml(semester.name)} ${semester.levelLabel ? `<span class="exp-level-tag">${semester.levelLabel}</span>` : ''}${semester.active ? '<span class="exp-open-tag">Abierto</span>' : ''}</span>
          <span class="exp-avg-val">${summary.average !== null ? fmtGrade(summary.average, 1) : '—'}</span>
          <span class="exp-num">${summary.credits || '—'}</span>
          <span><span class="badge ${statusClass}">${statusLabel}</span></span>
        </div>`;
      })
      .join('');

    const baseRow =
      stats.base > 0
        ? `<div class="exp-tr">
            <span class="exp-name">Anteriores / convalidados</span>
            <span class="exp-avg-val">—</span>
            <span class="exp-num">${stats.base}</span>
            <span><span class="badge badge-neutral">Cargado</span></span>
          </div>`
        : '';

    const levelDots = curriculum
      ? curriculum.levels
          .map((level) => {
            const info = getMallaLevelDisplay(level, nextLevel);
            const cls =
              info.status === 'completed'
                ? 'is-done'
                : info.status === 'current'
                  ? 'is-current'
                  : info.isNext
                    ? 'is-next'
                    : info.status === 'pending'
                      ? 'is-blocked'
                      : '';
            return `<span class="exp-level-dot ${cls}">${level.level === 98 ? '98' : level.level}</span>`;
          })
          .join('')
      : '';

    const mallaSummary = curriculum
      ? `<div class="exp-card exp-malla-card">
          <div class="exp-card-head"><h3>Malla curricular</h3><span>${curriculum.levels.length} niveles</span></div>
          <div class="exp-progress"><span style="width:${stats.progress !== null ? stats.progress : 0}%"></span></div>
          <div class="exp-malla-meta"><span>${stats.earnedCredits} / ${stats.totalCredits} créditos</span><span>${stats.progress !== null ? Math.round(stats.progress) + '%' : '—'}</span></div>
          <div class="exp-level-dots">${levelDots}</div>
          <button type="button" class="btn btn-sm" data-action="expediente-tab" data-tab="malla">Ver malla <span aria-hidden="true">›</span></button>
        </div>`
      : `<div class="exp-card exp-malla-card">
          <div class="exp-card-head"><h3>Malla curricular</h3><span>Sin malla</span></div>
          <p class="exp-muted">Importa tu malla para calcular créditos, prerrequisitos y armar el próximo semestre.</p>
          <button type="button" class="btn btn-sm btn-red" data-action="open-malla-import">Importar malla</button>
        </div>`;

    const calendarRows = `${semesterRows}${baseRow}`;

    const careerCard = curriculum
      ? `<div class="exp-card exp-career">
          <div class="exp-card-head"><h3>${escapeHtml(curriculum.name)}</h3><span>${curriculum.courseCount} ramos</span></div>
          <p class="exp-career-sub">${escapeHtml(curriculum.university || 'Universidad')} · ${curriculum.totalCredits} créditos${stats.base > 0 ? ` · ${stats.base} anteriores` : ''}</p>
          <div class="exp-career-actions">
            <button type="button" class="btn btn-sm" data-action="open-malla-import">Editar malla</button>
            ${nextLevel ? `<button type="button" class="btn btn-sm btn-red" data-action="open-planner">Planificar próximo semestre</button>` : ''}
          </div>
        </div>`
      : '';

    const mallaForm = mallaImportOpen
      ? `<div class="semester-form exp-malla-form">
          <div class="semester-form-head">
            <h3>Importar / editar malla</h3>
            <button type="button" class="semester-form-close" data-action="close-malla-import" aria-label="Cerrar">×</button>
          </div>
          <p class="semester-form-hint">Pega la malla con Nivel, Asignatura, Tipo, Prerrequisito, Duración, Horas y Créditos. La app detecta niveles y prerrequisitos.</p>
          <div class="semester-form-dates">
            <label class="semester-form-field"><span>Carrera</span><input id="malla-form-name" type="text" value="${escapeHtml(mallaDraftName)}" /></label>
            <label class="semester-form-field"><span>Universidad</span><input id="malla-form-university" type="text" value="${escapeHtml(mallaDraftUniversity)}" /></label>
          </div>
          <label class="semester-form-field"><span>Créditos anteriores / convalidados</span><input id="malla-form-base" type="number" min="0" step="1" value="${mallaDraftBase}" /></label>
          <p class="semester-form-hint">Semestres cargados: ${stats.loadedApprovedCredits} créditos aprobados. Si tu total real es mayor, escribe la diferencia aquí.</p>
          <textarea id="malla-form-text" class="paste-textarea" spellcheck="false" placeholder="Pega aquí la malla curricular...">${escapeHtml(mallaDraftText)}</textarea>
          <div id="malla-import-preview" class="exp-import-preview"></div>
          <div class="semester-form-actions">
            <button type="button" class="btn btn-sm btn-red" data-action="save-malla">Guardar malla</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="close-malla-import">Cancelar</button>
          </div>
        </div>`
      : '';

    const plannerPanel = plannerOpen ? renderPlannerPanel() : '';

    const levelCards = curriculum
      ? curriculum.levels
          .map((level) => renderMallaLevelCard(level, nextLevel, stats))
          .join('')
      : '';

    return `
      <div class="section-nav-header">
        <button type="button" class="btn btn-sm" data-nav="home">← Volver a Inicio</button>
        <div class="section-nav-actions">
          <button type="button" class="btn btn-sm" data-nav="cuenta">Mi Cuenta</button>
        </div>
      </div>

      <h2 class="section-nav-title">Expediente</h2>
      <p class="section-nav-sub">Promedio general ponderado por créditos, todos los semestres y la malla de la carrera. El semestre en curso queda aparte del promedio.</p>

      <div class="exp-hero">
        <div class="exp-hero-copy">
          <span class="exp-eyebrow">Promedio general de la carrera</span>
          <div class="exp-avg">${stats.average !== null ? fmtGrade(stats.average, 1) : '—'} <small>/ 7.0</small></div>
          <span class="exp-hero-sub">${stats.gradedCredits > 0 ? `Ponderado por créditos · ${stats.gradedCredits} créditos con nota` : 'Aún no hay notas finales'}</span>
        </div>
        <div class="exp-ring" style="background: conic-gradient(var(--red) 0 ${stats.progress !== null ? stats.progress : 0}%, var(--surface-muted) ${stats.progress !== null ? stats.progress : 0}% 100%);">
          <div class="exp-ring-copy"><strong>${stats.progress !== null ? Math.round(stats.progress) + '%' : '—'}</strong><span>avance</span></div>
        </div>
      </div>

      <div class="exp-kpis">
        <div><span>Créditos</span><strong>${stats.earnedCredits}</strong><small>${stats.totalCredits > 0 ? `de ${stats.totalCredits}` : 'sin malla'}</small></div>
        <div><span>Con nota</span><strong>${stats.approved}</strong><small>${stats.courseCount > 0 ? `de ${stats.courseCount}` : 'ramos'}</small></div>
        <div><span>Semestres</span><strong>${semesters.length}</strong><small>${semesters.filter((semester) => semester.summary.status === 'En curso').length} en curso</small></div>
      </div>

      <div class="segmented segmented-2 exp-tabs" role="tablist" aria-label="Vista del expediente">
        <button type="button" class="segmented-btn ${expedienteTab === 'semestres' ? 'active' : ''}" role="tab" aria-selected="${expedienteTab === 'semestres' ? 'true' : 'false'}" data-action="expediente-tab" data-tab="semestres">Semestres</button>
        <button type="button" class="segmented-btn ${expedienteTab === 'malla' ? 'active' : ''}" role="tab" aria-selected="${expedienteTab === 'malla' ? 'true' : 'false'}" data-action="expediente-tab" data-tab="malla">Malla</button>
      </div>

      ${
        expedienteTab === 'semestres'
          ? `<div class="exp-card">
              <div class="exp-card-head"><h3>Semestres</h3><span>${semesters.length}</span></div>
              <div class="exp-table">
                <div class="exp-tr exp-th"><span>Semestre</span><span>Prom.</span><span>Créd.</span><span>Estado</span></div>
                ${calendarRows || '<p class="exp-muted">Aún no hay semestres.</p>'}
              </div>
              <div class="exp-table-foot"><span>${stats.earnedCredits} créditos acumulados</span><span>${stats.pendingCredits !== null ? `${stats.pendingCredits} pendientes` : 'Sin malla'}</span></div>
              <details class="exp-help">
                <summary>Cómo se calcula el promedio</summary>
                <p>Cada nota final pesa según los créditos del ramo. Por ejemplo, 5.0 en un ramo de 5 créditos y 6.0 en uno de 3: (5.0×5 + 6.0×3) / 8 = 5.4.</p>
                <p>Los ramos en curso no entran al promedio. Los créditos anteriores se suman al avance, pero no al promedio si no tienen nota cargada.</p>
              </details>
            </div>
            ${mallaSummary}`
          : `<div class="exp-malla-view">
              ${careerCard}
              ${mallaForm}
              ${plannerPanel}
              ${
                curriculum
                  ? `<div class="exp-legend"><span><i class="ok"></i>Aprobado</span><span><i class="current"></i>En curso</span><span><i class="avail"></i>Disponible</span><span><i class="fail"></i>Reprobado</span><span><i class="blocked"></i>Bloqueado</span></div>
                     <div class="exp-levels">${levelCards}</div>
                     ${stats.base === 0 ? `<p class="exp-note">Si tienes créditos de semestres anteriores, agrégalos en <b>Editar malla</b> para que el avance y los prerrequisitos calcen.</p>` : ''}`
                  : `<div class="exp-card exp-empty-malla">
                      <h3>Importa tu malla curricular</h3>
                      <p class="exp-muted">Con la malla la app calcula créditos, prerrequisitos, electivos y el próximo semestre. Sirve para cualquier carrera.</p>
                      <button type="button" class="btn btn-red" data-action="open-malla-import">Importar malla</button>
                    </div>`
              }
            </div>`
      }
    `;
  }

  /* ==========================================================================
     VISTA 2A: PROMEDIOS -> Selección de Ramo
     ========================================================================== */
  function renderPromediosCourseList() {
    const itemsHtml = state.courses
      .map((course) => {
        const st = computeCourseStats(course);
        const completedFailed =
          st.isComplete &&
          st.effectiveFinalGrade !== null &&
          st.effectiveFinalGrade < st.passMark &&
          !st.acumPending;
        const currentGrade = displayCurrentGrade(st);
        const mainDisplay = currentGrade !== null ? fmtPoints(currentGrade) : '—';
        const gradeCls =
          currentGrade === null
            ? ''
            : st.hasFailedExigibleUnit || completedFailed || currentGrade < st.passMark
              ? 'grade-fail'
              : 'grade-pass';
        const statusTxt = st.hasFailedExigibleUnit
          ? 'Reprobado (Unidad Exigible)'
          : completedFailed
            ? 'Reprobado'
            : neededText(st.effectiveNeeded);
        const subTxt = `${st.globalGradedWeight}% evaluado · ${statusTxt}`;
        const progressPct = Math.max(0, Math.min(100, st.globalGradedWeight));
        const progressCls =
          st.hasFailedExigibleUnit || completedFailed ? 'is-fail' : 'is-ok';
        const officialBadge =
          course.officialFinalGrade !== null && course.officialFinalGrade !== undefined
            ? `<span class="badge badge-neutral">Oficial: ${fmtGrade(course.officialFinalGrade)}</span>`
            : '';
        const roomHint = course.room
          ? `<span class="badge badge-neutral">Sala ${escapeHtml(course.room)}</span>`
          : '';

        return `
          <div class="ramo-tile ${st.hasFailedExigibleUnit || completedFailed ? 'is-danger' : ''}">
            <button
              type="button"
              class="ramo-tile-main"
              data-action="open-course-grades"
              data-course-id="${course.id}"
            >
              <span class="ramo-grade ${gradeCls}">${mainDisplay}</span>
              <span class="ramo-tile-body">
                <span class="ramo-tile-name">${escapeHtml(formatDisplayCourseName(course.name))}</span>
                <span class="ramo-tile-meta">${escapeHtml(subTxt)}</span>
                <span class="ramo-progress ${progressCls}" style="--pct:${progressPct}%"><span></span></span>
                <span class="ramo-tile-badges">
                  ${officialBadge}
                  ${roomHint}
                </span>
              </span>
              <span class="ramo-chevron" aria-hidden="true">›</span>
            </button>
            ${
              isDeleteModePromedios
                ? `<button
                    type="button"
                    class="ramo-delete-btn"
                    data-action="delete-course"
                    data-course-id="${course.id}"
                    title="Eliminar ramo"
                    aria-label="Eliminar ramo"
                  ><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    return `
      <div class="section-nav-header">
        <div>
          <h2 class="section-nav-title">Promedios y Notas</h2>
          <div class="section-nav-sub">
            ${isDeleteModePromedios ? '<span style="color:var(--text-soft);">Toca la ✕ de un ramo para eliminarlo</span>' : 'Selecciona un ramo para revisar o editar sus porcentajes y notas'}
          </div>
        </div>
        <div class="section-nav-actions">
          ${
            state.courses.length > 0
              ? `<button
                  type="button"
                  class="btn btn-sm ${isDeleteModePromedios ? 'btn-red' : ''}"
                  data-action="toggle-delete-promedios"
                  style="font-size:0.75rem; padding:0.28rem 0.65rem;"
                >
                  ${isDeleteModePromedios ? 'Listo' : 'Editar lista'}
                </button>`
              : ''
          }
          <button type="button" class="btn btn-red btn-sm" data-nav="agregar">+ Agregar Ramo</button>
        </div>
      </div>

      ${
        state.courses.length > 0
          ? `<div class="ramo-list ${isDeleteModePromedios ? 'is-editing' : ''}">${itemsHtml}</div>`
          : `<div class="empty-state">
              <div class="empty-state-icon">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"></path><path d="M18 9l-5 5-4-4-3 3"></path></svg>
              </div>
              <h3 class="empty-state-title">Aún no tienes ramos</h3>
              <p class="empty-state-text">Importa una captura o PDF de la intranet para crear tu primer ramo.</p>
              <button type="button" class="btn btn-red btn-sm" data-nav="agregar">+ Agregar Ramo</button>
            </div>`
      }
    `;
  }

  /* ==========================================================================
     VISTA 3A: DETALLE DE NOTAS Y PORCENTAJES DE UN RAMO
     ========================================================================== */
  function simulatedGradeCount(course) {
    let total = 0;
    course.units.forEach((unit) => {
      (unit.evals || []).forEach((ev) => {
        const isSubdivided = Array.isArray(ev.subEvals) && ev.subEvals.length > 0;
        if (
          !isSubdivided &&
          ev.grade === null &&
          ev.simulatedGrade !== null &&
          ev.simulatedGrade !== undefined
        ) {
          total += 1;
        }
        (ev.subEvals || []).forEach((sub) => {
          if (
            sub.grade === null &&
            sub.simulatedGrade !== null &&
            sub.simulatedGrade !== undefined
          ) {
            total += 1;
          }
        });
      });
    });
    return total;
  }

  function courseWithSimulatedGrades(course) {
    return {
      ...course,
      units: course.units.map((unit) => ({
        ...unit,
        evals: unit.evals.map((ev) => {
          const isSubdivided = Array.isArray(ev.subEvals) && ev.subEvals.length > 0;
          let next = ev;
          if (
            !isSubdivided &&
            ev.grade === null &&
            ev.simulatedGrade !== null &&
            ev.simulatedGrade !== undefined
          ) {
            next = { ...ev, grade: ev.simulatedGrade };
          }
          if (isSubdivided) {
            next = {
              ...next,
              subEvals: ev.subEvals.map((sub) =>
                sub.grade === null &&
                sub.simulatedGrade !== null &&
                sub.simulatedGrade !== undefined
                  ? { ...sub, grade: sub.simulatedGrade }
                  : sub
              )
            };
          }
          return next;
        })
      }))
    };
  }

  function unitHasSimulatedGrades(unit) {
    return (unit.evals || []).some((ev) => {
      const isSubdivided = Array.isArray(ev.subEvals) && ev.subEvals.length > 0;
      if (
        !isSubdivided &&
        ev.grade === null &&
        ev.simulatedGrade !== null &&
        ev.simulatedGrade !== undefined
      ) {
        return true;
      }
      return (ev.subEvals || []).some(
        (sub) =>
          sub.grade === null &&
          sub.simulatedGrade !== null &&
          sub.simulatedGrade !== undefined
      );
    });
  }

  function renderReadOnlyUnitBadges(unit, uSt, passMark) {
    const simBadge = unitHasSimulatedGrades(unit)
      ? `<span class="badge badge-warn">Simulada</span>`
      : '';
    return `${unitWeightBadgesHtml(unit, uSt, passMark, simBadge)} ${renderUnitSummaryPills(uSt, passMark)}`;
  }

  function refreshReadOnlyUnitBadges(course, unitId) {
    const index = course.units.findIndex((unit) => unit.id === unitId);
    if (index < 0) return;
    const unit = course.units[index];
    const st =
      simulatedGradeCount(course) > 0
        ? computeCourseStats(courseWithSimulatedGrades(course))
        : computeCourseStats(course);
    const uSt = st.unitStats[index];
    if (!uSt) return;
    const element = document.querySelector(
      `[data-ro-unit-badges="${course.id}-${unit.id}"]`
    );
    if (!element) return;
    element.innerHTML = renderReadOnlyUnitBadges(unit, uSt, st.passMark);
  }

  function renderSimulationKpis(stReal, stSim, count) {
    const real = displayCurrentGrade(stReal);
    const sim = displayCurrentGrade(stSim);
    const plural = count === 1 ? 'provisional' : 'provisionales';
    const realColor =
      real === null ? 'var(--text-muted)' : real >= stReal.passMark ? 'var(--ok)' : 'var(--danger)';

    let note;
    if (sim === null) {
      note = `${count} ${plural}`;
    } else if (sim >= stSim.passMark) {
      note = `Aprobado · ${count} ${plural}`;
    } else if (stSim.effectiveNeeded !== null && stSim.effectiveNeeded > 7.0) {
      note = `Requiere acumulativa · ${count} ${plural}`;
    } else if (stSim.effectiveNeeded !== null) {
      note = `Necesitas ${fmtGrade(stSim.effectiveNeeded, 1)} · ${count} ${plural}`;
    } else {
      note = `${count} ${plural}`;
    }

    return `
      <div class="kpi-item">
        <span class="kpi-label">Nota real</span>
        <span class="kpi-val" style="color:${realColor}">${real !== null ? fmtPoints(real) : '—'}</span>
        <span class="kpi-note">${stReal.globalGradedWeight}% evaluado</span>
      </div>
      <div class="kpi-item">
        <span class="kpi-label">Nota simulada</span>
        <span class="kpi-val" style="color:var(--warn)">${sim !== null ? fmtPoints(sim) : '—'}</span>
        <span class="kpi-note">${escapeHtml(note)}</span>
      </div>
    `;
  }

  function renderKpisForRead(course, stReal) {
    const count = simulatedGradeCount(course);
    if (count === 0) return renderCourseKpisInner(stReal);
    const stSim = computeCourseStats(courseWithSimulatedGrades(course));
    return renderSimulationKpis(stReal, stSim, count);
  }

  function refreshSimulationKpis(course) {
    const kpiEl = document.querySelector(`[data-course-kpis="${course.id}"]`);
    if (!kpiEl) return;
    const stReal = computeCourseStats(course);
    kpiEl.innerHTML = renderKpisForRead(course, stReal);
  }

  function renderCourseGradesReadOnly(course, st) {
    const passMark = st.passMark;
    const isMultiUnit = course.units.length > 1;
    const stView =
      simulatedGradeCount(course) > 0
        ? computeCourseStats(courseWithSimulatedGrades(course))
        : st;

    const unitsHtml = course.units
      .map((unit, uIdx) => {
        const uSt = stView.unitStats[uIdx];
        const cardsHtml = (unit.evals || [])
          .map((ev, eIdx) => {
            const ec = uSt.evalComputed[eIdx];
            const canSimulate = !ec.isSubdivided && ev.grade === null;
            const simulated =
              canSimulate &&
              ev.simulatedGrade !== null &&
              ev.simulatedGrade !== undefined;
            const displayGrade = simulated
              ? ev.simulatedGrade
              : ec.isSubdivided
                ? ec.subAvg
                : ec.grade;
            const gradeCls =
              displayGrade === null ? '' : displayGrade >= passMark ? 'grade-pass' : 'grade-fail';
            const subId = `ro-subnotes-${course.id}-${unit.id}-${ev.id}`;
            const subnotesOpen = openSubnotes.has(subId);

            const plusHtml = ec.isSubdivided
              ? `<button
                   type="button"
                   class="ro-plus"
                   data-action="toggle-subnotes"
                   data-target="${subId}"
                   aria-expanded="${subnotesOpen ? 'true' : 'false'}"
                   aria-label="Ver sub-notas"
                 >${subnotesOpen ? '−' : '+'}</button>`
              : '';

            const simActionsHtml = canSimulate
              ? `<div class="ro-prov-actions" ${simulated ? '' : 'hidden'}>
                   <button
                     type="button"
                     class="ro-tick"
                     data-action="confirm-simulated-grade"
                     data-course-id="${course.id}"
                     data-unit-id="${unit.id}"
                     data-eval-id="${ev.id}"
                     aria-label="Confirmar nota provisional"
                   >✓</button>
                   <button
                     type="button"
                     class="ro-x"
                     data-action="discard-simulated-grade"
                     data-course-id="${course.id}"
                     data-unit-id="${unit.id}"
                     data-eval-id="${ev.id}"
                     aria-label="Descartar nota provisional"
                   >✕</button>
                 </div>`
              : plusHtml;

            const gradeBoxHtml = canSimulate
              ? `<div class="ro-stat ${simulated ? 'sim' : ''}">
                   <small data-sim-label>${simulated ? 'Nota provisional' : 'Nota'}</small>
                   <input
                     type="text"
                     inputmode="decimal"
                     class="ro-sim-input ${simulated ? 'has-value' : ''}"
                     value="${simulated ? escapeHtml(String(ev.simulatedGrade)) : ''}"
                     placeholder="—"
                     aria-label="Nota provisional"
                     data-action="edit-simulated-grade"
                     data-course-id="${course.id}"
                     data-unit-id="${unit.id}"
                     data-eval-id="${ev.id}"
                   />
                 </div>`
              : `<div class="ro-stat ${gradeCls ? (displayGrade >= passMark ? 'pass' : 'fail') : ''}" ${
                  ec.isSubdivided
                    ? `data-parent-stat="${course.id}-${unit.id}-${ev.id}"`
                    : ''
                }>
                   <small>Nota</small>
                   <b ${
                     ec.isSubdivided
                       ? `data-parent-grade="${course.id}-${unit.id}-${ev.id}"`
                       : ''
                   }>${displayGrade !== null ? fmtGrade(displayGrade) : '—'}</b>
                 </div>`;

            const subListHtml = ec.isSubdivided
              ? `<div class="ro-subnotes" id="${subId}" ${subnotesOpen ? '' : 'hidden'}>
                   ${(ev.subEvals || [])
                     .map((sub, sIdx) => {
                       const subEc = ec.subEvalsComputed?.[sIdx] || {};
                       const canSubSimulate = sub.grade === null;
                       const subSimulated =
                         canSubSimulate &&
                         sub.simulatedGrade !== null &&
                         sub.simulatedGrade !== undefined;
                       const subGrade = subSimulated ? sub.simulatedGrade : subEc.grade;
                       const subCls =
                         subGrade === null ? '' : subGrade >= passMark ? 'grade-pass' : 'grade-fail';
                       const share =
                         subEc.unitSharePct != null
                           ? subEc.unitSharePct
                           : ev.weight / Math.max(1, ec.subCount || 1);

                       const subGradeHtml = canSubSimulate
                         ? `<input
                              type="text"
                              inputmode="decimal"
                              class="ro-subsim-input ${subSimulated ? 'has-value' : ''}"
                              value="${subSimulated ? escapeHtml(String(sub.simulatedGrade)) : ''}"
                              placeholder="—"
                              data-action="edit-sub-simulated-grade"
                              data-course-id="${course.id}"
                              data-unit-id="${unit.id}"
                              data-eval-id="${ev.id}"
                              data-sub-id="${sub.id}"
                              aria-label="Nota provisional de ${escapeHtml(sub.name)}"
                            />`
                         : `<span class="ro-subgrade ${subCls}">${
                             subGrade !== null ? fmtGrade(subGrade) : '—'
                           }</span>`;

                       const subActionsHtml = canSubSimulate
                         ? `<div class="ro-prov-actions ro-prov-actions-sm" ${
                             subSimulated ? '' : 'hidden'
                           }>
                              <button
                                type="button"
                                class="ro-tick ro-tick-sm"
                                data-action="confirm-sub-simulated-grade"
                                data-course-id="${course.id}"
                                data-unit-id="${unit.id}"
                                data-eval-id="${ev.id}"
                                data-sub-id="${sub.id}"
                                aria-label="Confirmar sub-nota provisional"
                              >✓</button>
                              <button
                                type="button"
                                class="ro-x ro-x-sm"
                                data-action="discard-sub-simulated-grade"
                                data-course-id="${course.id}"
                                data-unit-id="${unit.id}"
                                data-eval-id="${ev.id}"
                                data-sub-id="${sub.id}"
                                aria-label="Descartar sub-nota provisional"
                              >✕</button>
                            </div>`
                         : '<span></span>';

                       return `
                         <div class="ro-subrow">
                           <span class="ro-subname">${escapeHtml(sub.name)}</span>
                           <span class="ro-subpct">${fmtGrade(share, 1)}%</span>
                           ${subGradeHtml}
                           ${subActionsHtml}
                         </div>
                       `;
                     })
                     .join('')}
                 </div>`
              : '';

            return `
              <div class="ro-eval-card">
                <div class="ro-eval-top">
                  <div class="ro-eval-title">
                    <div class="ro-eval-name">${escapeHtml(ev.name)}</div>
                    <div class="ro-eval-date">${ev.date ? escapeHtml(ev.date) : ''}</div>
                  </div>
                  ${simActionsHtml}
                </div>
                <div class="ro-stats">
                  <div class="ro-stat">
                    <small>Peso</small>
                    <b>${ev.weight}%</b>
                  </div>
                  ${gradeBoxHtml}
                </div>
                ${subListHtml}
              </div>
            `;
          })
          .join('');

        return `
          <div class="ro-unit">
            <div class="ro-unit-head">
              <div class="ro-unit-title-row">
                <span>${escapeHtml(unit.name)}</span>
                ${
                  isMultiUnit
                    ? `<span class="ro-unit-weight">Peso: ${unit.weight}%</span>`
                    : ''
                }
              </div>
              <div class="ro-unit-badges" data-ro-unit-badges="${course.id}-${unit.id}">
                ${renderReadOnlyUnitBadges(unit, uSt, passMark)}
              </div>
            </div>
            <div class="ro-cards">${cardsHtml}</div>
            <div class="ro-unit-footer is-read">
              <div class="ro-unit-actions">
                <button type="button" class="ro-unit-action ro-unit-action--accent" data-action="add-eval" data-course-id="${course.id}" data-unit-id="${unit.id}">+ Evaluación</button>
                <button type="button" class="ro-unit-action" data-action="toggle-course-edit" data-course-id="${course.id}">⋯ Editar</button>
              </div>
              <span class="ro-unit-foot-meta">${isMultiUnit ? `Peso: ${unit.weight}%` : ''}</span>
            </div>
          </div>
        `;
      })
      .join('');

    const acumHtml = course.acumOpcional?.enabled
      ? `<div class="acum-box" data-acum-box="${course.id}">${renderAcumBoxInner(course, st, true)}</div>`
      : '';

    return `
      <div class="section-nav-header">
        <button type="button" class="btn btn-sm" data-action="back-to-promedios">← Volver a Ramos</button>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          ${
            course.attendance?.enabled
              ? `<button type="button" class="btn btn-sm" data-action="open-course-attendance" data-course-id="${course.id}">Asistencia</button>`
              : ''
          }
          <button type="button" class="btn btn-sm btn-red" data-action="toggle-course-edit" data-course-id="${course.id}">Editar</button>
        </div>
      </div>

      <h2 class="course-detail-title">${escapeHtml(formatDisplayCourseName(course.name))}</h2>
      ${
        course.room
          ? `<span class="room-hint"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"></path><path d="M3 3v5h6V3"></path><path d="M3 3l5 5"></path></svg>Sala ${escapeHtml(course.room)}</span>`
          : ''
      }
      ${renderOfficialGradeBadge(course)}

      <div class="course-kpi-row" data-course-kpis="${course.id}">
        ${renderKpisForRead(course, st)}
      </div>

      ${unitsHtml}
      ${acumHtml}
    `;
  }

  function renderCourseGradesDetail(courseId) {
    const course = state.courses.find((c) => c.id === courseId);
    if (!course) {
      selectedCourseId = null;
      return renderPromediosCourseList();
    }

    const st = computeCourseStats(course);
    const isMultiUnit = course.units.length > 1;
    const passMark = st.passMark;

    if (!courseEditMode) {
      return renderCourseGradesReadOnly(course, st);
    }

    const unitsHtml = course.units
      .map((unit, uIdx) => {
        const uSt = st.unitStats[uIdx];
        const evalCardsHtml = unit.evals
          .map((ev, eIdx) => {
            const ec = uSt.evalComputed[eIdx];
            const g = ec.grade;
            const gradeClass = g === null ? '' : g >= passMark ? 'grade-pass' : 'grade-fail';
            const isSub = Boolean(ec.isSubdivided);
            const menuId = `ed-menu-${course.id}-${unit.id}-${ev.id}`;

            const gradeStatHtml = isSub
              ? `<div class="ro-stat ${
                  ec.subAvg === null ? '' : ec.subAvg >= passMark ? 'pass' : 'fail'
                }">
                   <small>Nota</small>
                   <b data-eval-subavg="${course.id}-${unit.id}-${ev.id}">${
                     ec.subAvg !== null ? fmtGrade(ec.subAvg, 1) : '—'
                   }</b>
                 </div>`
              : `<div class="ro-stat ${
                  gradeClass ? (g >= passMark ? 'pass' : 'fail') : ''
                }">
                   <small>Nota</small>
                   <input
                     type="text"
                     inputmode="decimal"
                     placeholder=""
                     class="ed-input ed-grade-input ${gradeClass}"
                     value="${g !== null ? g : ''}"
                     aria-label="Nota (1.0 a 7.0)"
                     data-action="edit-eval-grade"
                     data-course-id="${course.id}"
                     data-unit-id="${unit.id}"
                     data-eval-id="${ev.id}"
                   />
                 </div>`;

            const menuButtons = isSub
              ? `
                <button
                  type="button"
                  class="ed-menu-tile"
                  data-action="add-subeval"
                  data-course-id="${course.id}"
                  data-unit-id="${unit.id}"
                  data-eval-id="${ev.id}"
                ><span class="ico">+</span><span>Sub-nota</span></button>
                <button
                  type="button"
                  class="ed-menu-tile danger"
                  data-action="delete-eval"
                  data-course-id="${course.id}"
                  data-unit-id="${unit.id}"
                  data-eval-id="${ev.id}"
                ><span class="ico">×</span><span>Borrar</span></button>
              `
              : `
                <button
                  type="button"
                  class="ed-menu-tile"
                  data-action="open-subdivide-modal"
                  data-course-id="${course.id}"
                  data-unit-id="${unit.id}"
                  data-eval-id="${ev.id}"
                ><span class="ico">÷</span><span>Subdividir %</span></button>
                <button
                  type="button"
                  class="ed-menu-tile danger"
                  data-action="delete-eval"
                  data-course-id="${course.id}"
                  data-unit-id="${unit.id}"
                  data-eval-id="${ev.id}"
                ><span class="ico">×</span><span>Borrar</span></button>
              `;

            const subContainerHtml = isSub
              ? `<div class="sub-evals-container" data-sub-container="${course.id}-${unit.id}-${ev.id}">
                   ${renderSubEvalsListHtml(ev, ec, passMark, course.id, unit.id)}
                 </div>`
              : '';

            return `
              <div class="ro-eval-card ed-eval-card">
                <div class="ro-eval-top">
                  <div class="ro-eval-title">
                    <div class="ed-name-row">
                      <div
                        class="ro-eval-name ed-eval-name"
                        contenteditable="true"
                        spellcheck="false"
                        role="textbox"
                        aria-label="Nombre de evaluación"
                        data-action="edit-eval-name"
                        data-course-id="${course.id}"
                        data-unit-id="${unit.id}"
                        data-eval-id="${ev.id}"
                      >${escapeHtml(ev.name)}</div>
                      <span class="ed-pencil" aria-hidden="true">✎</span>
                    </div>
                    <div class="ro-eval-date">${ev.date ? escapeHtml(ev.date) : ''}</div>
                    <div class="eval-meta" data-eval-meta="${course.id}-${unit.id}-${ev.id}">
                      ${renderEvalRowMetaInner(ev, ec, isMultiUnit, passMark)}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="ro-plus ed-menu-btn"
                    data-action="toggle-eval-menu"
                    data-target="${menuId}"
                    aria-expanded="false"
                    aria-label="Acciones de la evaluación"
                  >⋯</button>
                </div>
                <div class="ro-stats">
                  <div class="ro-stat">
                    <small>Peso</small>
                    <span class="ed-input-wrap">
                      <input
                        type="text"
                        inputmode="decimal"
                        class="ed-input ed-weight-input"
                        value="${ev.weight}"
                        aria-label="Porcentaje"
                        data-action="edit-eval-weight"
                        data-course-id="${course.id}"
                        data-unit-id="${unit.id}"
                        data-eval-id="${ev.id}"
                      />
                      <span>%</span>
                    </span>
                  </div>
                  ${gradeStatHtml}
                </div>
                <div class="ed-menu" id="${menuId}" hidden>
                  <div class="ed-menu-label">Acciones de la evaluación</div>
                  <div class="ed-menu-grid">${menuButtons}</div>
                </div>
                ${subContainerHtml}
              </div>
            `;
          })
          .join('');

        return `
          <div class="ro-unit">
            <div class="ro-unit-head">
              <div class="ro-unit-title-row">
                <div
                  class="unit-title-edit ed-unit-title"
                  contenteditable="true"
                  spellcheck="false"
                  role="textbox"
                  data-action="edit-unit-name"
                  data-course-id="${course.id}"
                  data-unit-id="${unit.id}"
                  title="Toca para editar el nombre de la unidad"
                >${escapeHtml(unit.name)}</div>
                ${
                  isMultiUnit
                    ? `<span class="unit-weight-box" title="Peso de esta unidad en el ramo">
                        Peso:
                        <input
                          type="text"
                          inputmode="decimal"
                          class="unit-weight-input"
                          value="${unit.weight}"
                          data-action="edit-unit-weight"
                          data-course-id="${course.id}"
                          data-unit-id="${unit.id}"
                        />%
                      </span>`
                    : ''
                }
              </div>
              <div class="ro-unit-badges">
                <span data-unit-badges="${course.id}-${unit.id}">
                  ${renderUnitBadgesInner(unit, uSt, passMark, course.id)}
                </span>
                <span data-unit-summary="${course.id}-${unit.id}">
                  ${renderUnitSummaryPills(uSt, passMark)}
                </span>
              </div>
            </div>
            <div class="ro-cards ed-cards">${evalCardsHtml}</div>
            <div class="ed-unit-footer">
              <button
                type="button"
                class="btn btn-sm"
                data-action="add-eval"
                data-course-id="${course.id}"
                data-unit-id="${unit.id}"
              >+ Evaluación</button>
              ${
                isMultiUnit
                  ? `<button type="button" class="btn btn-sm btn-ghost" style="color:var(--danger);" data-action="delete-unit" data-course-id="${course.id}" data-unit-id="${unit.id}">Eliminar Unidad</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    const acumHtml = course.acumOpcional?.enabled
      ? `
        <div class="acum-box" data-acum-box="${course.id}">
          ${renderAcumBoxInner(course, st)}
        </div>
      `
      : '';

    return `
      <div class="section-nav-header">
        <button type="button" class="btn btn-sm" data-action="back-to-promedios">
          ← Volver a Ramos
        </button>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          ${
            course.attendance?.enabled
              ? `<button
                  type="button"
                  class="btn btn-sm"
                  data-action="open-course-attendance"
                  data-course-id="${course.id}"
                >Asistencia</button>`
              : ''
          }
          <button
            type="button"
            class="btn btn-sm btn-red"
            data-action="toggle-course-edit"
            data-course-id="${course.id}"
          >Listo</button>
          <button
            type="button"
            class="btn btn-sm btn-ghost"
            style="color:var(--danger);"
            data-action="delete-course"
            data-course-id="${course.id}"
          >Eliminar Ramo</button>
        </div>
      </div>

      <h2 class="course-detail-title">
        ${escapeHtml(formatDisplayCourseName(course.name))}
      </h2>
      <span class="room-hint">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"></path><path d="M3 3v5h6V3"></path><path d="M3 3l5 5"></path></svg>
        Sala <input
          class="room-input"
          type="text"
          value="${escapeHtml(course.room || '')}"
          placeholder="Ej: 802"
          data-action="edit-course-room"
          data-course-id="${course.id}"
          aria-label="Sala del ramo"
        />
      </span>
      ${renderOfficialGradeBadge(course)}

      <div class="course-kpi-row" data-course-kpis="${course.id}">
        ${renderKpisForRead(course, st)}
      </div>

      ${unitsHtml}
      ${acumHtml}

      <div class="course-tools">
        <button type="button" class="course-tool" data-action="add-unit" data-course-id="${course.id}">
          ${course.units.length >= 2 ? '+ Unidad' : '+ Dividir en 2 Unidades'}
        </button>
        <button type="button" class="course-tool ${course.acumOpcional?.enabled ? 'is-active' : ''}" data-action="toggle-acum" data-course-id="${course.id}">
          Acumulativa
        </button>
        <button type="button" class="course-tool ${course.attendance?.enabled ? 'is-active' : ''}" data-action="toggle-attendance" data-course-id="${course.id}">
          Asistencia
        </button>
        <button type="button" class="course-tool" data-action="toggle-passmark" data-course-id="${course.id}">
          Mínimo ${course.passMark}
        </button>
      </div>

      <button
        type="button"
        class="ed-done-fab"
        data-action="toggle-course-edit"
        data-course-id="${course.id}"
        aria-label="Listo"
      >✓ Listo</button>
    `;
  }

  function renderEvalRowMetaInner(ev, ec, isMultiUnit, passMark) {
    const parts = [];
    if (isMultiUnit) {
      parts.push(`<span>(${ec.courseSharePct}% del ramo)</span>`);
    }

    if (ec.isSubdivided) {
      parts.push(
        `<span class="badge badge-neutral" style="font-size:0.68rem;padding:0.1rem 0.35rem;">${ec.subCount} sub-notas (${ec.subEvalsComputed?.[0]?.unitSharePct || 0}% c/u)</span>`
      );
      if (ec.contribUnitPts !== null && ec.contribUnitPts > 0) {
        parts.push(
          `<span style="color:var(--text-soft);font-weight:600;">+${fmtPoints(
            ec.contribUnitPts
          )}</span>`
        );
      }
      if (ec.subGradedCount < ec.subCount && ec.neededUniform !== null) {
        const cls = neededBadgeClass(ec.neededUniform, passMark);
        parts.push(
          `<span class="badge ${cls}" style="font-size:0.68rem;padding:0.1rem 0.35rem;">Pendiente</span>`
        );
      }
    } else {
      if (ec.grade !== null) {
        parts.push(
          `<span style="color:var(--text-soft);font-weight:600;">+${fmtPoints(
            ec.contribUnitPts
          )}</span>`
        );
      } else {
        parts.push(neededBadgeHtml(ec.neededUniform, passMark));
      }
    }

    return parts.join(' ');
  }

  function nextSubEvalName(ev) {
    const subs = Array.isArray(ev.subEvals) ? ev.subEvals : [];

    if (subs.length > 0) {
      const firstName = String(subs[0].name || '').trim();
      const baseMatch = firstName.match(/^(.*?)(?:\s+|-)?\d+\s*$/);
      let base = baseMatch ? baseMatch[1].trim() : firstName;
      if (!base) base = 'Sub-nota';

      let maxNumber = 0;
      subs.forEach((sub) => {
        const match = String(sub.name || '').match(/(\d+)\s*$/);
        if (match) maxNumber = Math.max(maxNumber, parseInt(match[1], 10));
      });

      return `${base} ${maxNumber > 0 ? maxNumber + 1 : subs.length + 1}`;
    }

    let baseName = String(ev.name || '').replace(/,.*$/, '').trim();
    if (baseName.includes('·')) baseName = baseName.split('·')[0].trim();
    if (baseName.length > 20 || !baseName) baseName = 'Control';
    return `${baseName} 1`;
  }

  function renderSubEvalsListHtml(ev, ec, passMark, courseId, unitId) {
    const subRows = (ev.subEvals || [])
      .map((sub, sIdx) => {
        const subEc = ec.subEvalsComputed?.[sIdx] || {};
        const sg = subEc.grade;
        const subGradeCls = sg === null ? '' : sg >= passMark ? 'grade-pass' : 'grade-fail';
        return `
          <div class="sub-eval-row" data-sub-row="${sub.id}">
            <div class="sub-eval-left">
              <span class="sub-eval-branch">↳</span>
              <div
                class="sub-eval-name-input"
                contenteditable="true"
                spellcheck="false"
                role="textbox"
                aria-label="Nombre de sub-nota"
                data-action="edit-subeval-name"
                data-course-id="${courseId}"
                data-unit-id="${unitId}"
                data-eval-id="${ev.id}"
                data-sub-id="${sub.id}"
              >${escapeHtml(sub.name)}</div>
              <span class="sub-eval-meta" data-sub-meta="${courseId}-${unitId}-${ev.id}-${sub.id}">
                ${renderSubEvalMetaInner(sub, subEc, passMark, courseId, unitId, ev.id)}
              </span>
            </div>
            <div class="sub-eval-right">
              <input
                type="text"
                inputmode="decimal"
                placeholder=""
                class="grade-input sub-grade-input ${subGradeCls}"
                value="${sg !== null ? sg : ''}"
                aria-label="Nota de ${escapeHtml(sub.name)}"
                data-action="edit-subeval-grade"
                data-course-id="${courseId}"
                data-unit-id="${unitId}"
                data-eval-id="${ev.id}"
                data-sub-id="${sub.id}"
              />
              <button
                type="button"
                class="sub-eval-del-btn"
                title="Eliminar esta sub-nota"
                data-action="delete-subeval"
                data-course-id="${courseId}"
                data-unit-id="${unitId}"
                data-eval-id="${ev.id}"
                data-sub-id="${sub.id}"
              ><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
            </div>
          </div>
        `;
      })
      .join('');

    return `${subRows}`;
  }

  function renderSubEvalMetaInner(sub, subEc, passMark, courseId, unitId, evalId) {
    const parts = [];
    parts.push(`<span>(${subEc.unitSharePct || 0}%)</span>`);
    if (subEc.grade !== null) {
      parts.push(
        `<span style="color:var(--text-soft);font-weight:600;">+${fmtPoints(subEc.contribUnitPts)}</span>`
      );
    } else {
      parts.push(neededBadgeHtml(subEc.neededUniform, passMark, true));
    }
    return parts.join(' ');
  }

  function unitWeightBadgesHtml(unit, uSt, passMark, extra = '') {
    const parts = [];
    if (unit.exigible) {
      parts.push(`<span class="badge badge-neutral">Exigible ≥ ${passMark}</span>`);
    }
    if (!uSt.isWeightValid) {
      parts.push(
        `<span class="badge badge-warn">Suma ${uSt.rawTotalWeight}% (debe sumar ${uSt.expectedUnitSum}%)</span>`
      );
    } else {
      parts.push(`<span class="badge badge-ok">100%</span>`);
    }
    if (extra) parts.push(extra);
    return parts.join(' ');
  }

  function renderUnitBadgesInner(unit, uSt, passMark, courseId) {
    const simBadge = unitHasSimulatedGrades(unit)
      ? `<span class="badge badge-warn">Simulada</span>`
      : '';
    const fixBtn = !uSt.isWeightValid
      ? ` <button type="button" class="btn btn-sm" style="min-height:22px;padding:0.1rem 0.45rem;font-size:0.68rem;" data-action="normalize-unit-weights" data-course-id="${courseId}" data-unit-id="${unit.id}">Ajustar a 100%</button>`
      : '';
    return `${unitWeightBadgesHtml(unit, uSt, passMark, simBadge)}${fixBtn}`;
  }

  /* ==========================================================================
     VISTA 2B: ASISTENCIAS -> Solo Ramos con Asistencia Exigible
     ========================================================================== */
  function renderAsistenciasCourseList() {
    const attendanceCourses = state.courses.filter((course) => course.attendance && course.attendance.enabled);
    attendanceCourses.sort((a, b) => {
      const pendingA = Boolean(attendancePendingRecord(a.attendance));
      const pendingB = Boolean(attendancePendingRecord(b.attendance));
      if (pendingA !== pendingB) return pendingA ? -1 : 1;
      const riskA = computeAttendanceStats(a.attendance).isAtRisk;
      const riskB = computeAttendanceStats(b.attendance).isAtRisk;
      if (riskA !== riskB) return riskA ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const pendingCount = attendanceCourses.filter((course) =>
      Boolean(attendancePendingRecord(course.attendance))
    ).length;
    const riskCount = attendanceCourses.filter(
      (course) => computeAttendanceStats(course.attendance).isAtRisk
    ).length;
    const withData = attendanceCourses
      .map((course) => computeAttendanceStats(course.attendance))
      .filter((attSt) => attSt.held > 0);
    const avgPct =
      withData.length > 0
        ? Math.round(
            (withData.reduce((total, attSt) => total + attSt.currentPct, 0) / withData.length) * 10
          ) / 10
        : null;

    const itemsHtml = attendanceCourses
      .map((course) => {
        const attSt = computeAttendanceStats(course.attendance);
        const pendingRecord = attendancePendingRecord(course.attendance);
        const hasData = attSt.held > 0;
        const pctDisplay = hasData ? `${attSt.currentPct}%` : '—';
        const gradeClass = !hasData
          ? 'grade-neutral'
          : attSt.isAtRisk
            ? 'grade-fail'
            : 'grade-pass';
        const statusBadge = !hasData
          ? '<span class="badge badge-neutral">Sin registros</span>'
          : attSt.isAtRisk
            ? '<span class="badge badge-danger">En riesgo</span>'
            : '<span class="badge badge-ok">Al día</span>';
        const barPct = hasData ? Math.min(100, attSt.currentPct) : 0;
        const subTxt = attSt.isAtRisk
          ? attSt.mustAttendNext === null
            ? 'No recuperable al 100%'
            : `Debes asistir ${attSt.mustAttendNext} seguidas`
          : attSt.held > 0
            ? `${attSt.attended}/${attSt.held} sesiones`
            : attSt.estTotal > 0
              ? `≈ ${attSt.estTotal} sesiones estimadas`
              : attSt.blocksPerWeek > 0
                ? `${attSt.blocksPerWeek} bloque${attSt.blocksPerWeek === 1 ? '' : 's'}/semana · Configura el período`
                : 'Sin sesiones registradas';
        const roomBadge = course.room
          ? `<span class="badge badge-neutral">Sala ${escapeHtml(course.room)}</span>`
          : '';

        return `
          <div class="ramo-tile ramo-tile--att ${attSt.isAtRisk ? 'is-danger' : ''}">
            <button
              type="button"
              class="ramo-tile-main"
              data-action="open-course-attendance"
              data-course-id="${course.id}"
            >
              <span class="ramo-grade ${gradeClass}">${pctDisplay}</span>
              <span class="ramo-tile-body">
                <span class="ramo-tile-name">${escapeHtml(formatDisplayCourseName(course.name))}</span>
                <span class="ramo-tile-meta">${escapeHtml(subTxt)} · Mínimo ${attSt.minPct}%</span>
                <span class="ramo-progress is-att ${attSt.isAtRisk ? 'is-fail' : ''}" style="--pct:${barPct}%"><span></span></span>
                <span class="ramo-tile-badges">
                  ${statusBadge}
                  ${pendingRecord && hasData ? '<span class="badge badge-warn">Falta registrar</span>' : ''}
                  ${roomBadge}
                </span>
              </span>
              <span class="ramo-chevron" aria-hidden="true">›</span>
            </button>
            ${
              isDeleteModeAsistencias
                ? `<button
                    type="button"
                    class="ramo-delete-btn"
                    data-action="remove-attendance-from-list"
                    data-course-id="${course.id}"
                    title="Quitar de Asistencias"
                    aria-label="Quitar de Asistencias"
                  ><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    return `
      <div class="section-nav-header">
        <div>
          <h2 class="section-nav-title">Control de Asistencias</h2>
          <div class="section-nav-sub">
            ${isDeleteModeAsistencias ? '<span style="color:var(--text-soft);">Toca la ✕ para quitar un ramo de asistencias</span>' : `Ramos con requisito de asistencia exigible (${attendanceCourses.length})`}
          </div>
        </div>
        <div class="section-nav-actions">
          ${
            attendanceCourses.length > 0
              ? `<button
                  type="button"
                  class="btn btn-sm ${isDeleteModeAsistencias ? 'btn-red' : ''}"
                  data-action="toggle-delete-asistencias"
                  style="font-size:0.75rem; padding:0.28rem 0.65rem;"
                >
                  ${isDeleteModeAsistencias ? 'Listo' : 'Editar lista'}
                </button>`
              : ''
          }
        </div>
      </div>

      ${
        attendanceCourses.length > 0
          ? `<div class="att-list-summary">
              <div><span>Promedio</span><strong>${avgPct !== null ? `${avgPct}%` : '—'}</strong></div>
              <div><span>Pendientes</span><strong>${pendingCount}</strong></div>
              <div><span>En riesgo</span><strong>${riskCount}</strong></div>
            </div>`
          : ''
      }

      <div class="list-tools">
        <label class="tool-pill tool-pill--primary" for="att-schedule-pdf-input">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
          <span>Importar horario</span>
          <input type="file" id="att-schedule-pdf-input" accept="application/pdf" hidden />
        </label>
        <details class="list-tools-more">
          <summary class="tool-pill">Más opciones</summary>
          <div class="list-tools-menu">
            <label class="tool-pill" for="att-screenshot-input">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              <span>Importar asistencias</span>
              <input type="file" id="att-screenshot-input" accept="image/*,application/pdf" hidden />
            </label>
            <button type="button" class="tool-pill" data-action="paste-attendance-text">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1"></rect></svg>
              <span>Pegar asistencias</span>
            </button>
          </div>
        </details>
      </div>
      <p class="list-tools-hint">«Importar horario» lee el PDF de Utalmático. Las capturas o el texto sirven para registrar asistidas y faltas.</p>

      <div id="schedule-import-status" class="ocr-status-box" hidden></div>
      <div id="schedule-import-preview" class="ocr-preview-box" hidden></div>

      <div id="att-ocr-status" class="ocr-status-box" hidden></div>
      <div id="att-ocr-preview" class="ocr-preview-box" hidden></div>

      ${
        attendanceCourses.length > 0
          ? `<div class="ramo-list ${isDeleteModeAsistencias ? 'is-editing' : ''}">${itemsHtml}</div>`
          : `<div class="empty-state">
              <div class="empty-state-icon">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
              </div>
              <h3 class="empty-state-title">No hay ramos con asistencia</h3>
              <p class="empty-state-text">Activa la asistencia desde un ramo para controlarla aquí.</p>
              <button type="button" class="btn btn-red btn-sm" data-nav="promedios">Ver mis ramos</button>
            </div>`
      }
    `;
  }

  /* ==========================================================================
     VISTA 3B: DETALLE DE ASISTENCIA DE UN RAMO (con horario semanal)
     ========================================================================== */
  function fmtShortDate(iso) {
    const d = parseIsoDate(iso);
    if (!d) return '';
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${d.d} ${months[d.mo - 1]} ${d.y}`;
  }

  function fmtSessionDate(iso) {
    const d = parseIsoDate(iso);
    if (!d) return iso;
    const weekdays = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    return `${weekdays[new Date(d.y, d.mo - 1, d.d).getDay()]} ${fmtShortDate(iso)}`;
  }

  function fmtCalendarDate(iso) {
    const d = parseIsoDate(iso);
    if (!d) return { day: '', month: '', weekday: '', label: iso };
    const monthsShort = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    const monthsLong = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const weekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const date = new Date(d.y, d.mo - 1, d.d);
    const year = d.y !== new Date().getFullYear() ? ` de ${d.y}` : '';
    return {
      day: String(d.d),
      month: monthsShort[d.mo - 1],
      weekday: weekdays[date.getDay()],
      label: `${d.d} de ${monthsLong[d.mo - 1]}${year}`
    };
  }

  function rangeToDisplay(raw) {
    const item = raw && typeof raw === 'object' ? raw : {};
    const start = typeof item.start === 'number' ? item.start : parseTimeToMinutes(item.start);
    const end = typeof item.end === 'number' ? item.end : parseTimeToMinutes(item.end);
    return {
      start: start !== null ? minutesToTime(start) : '',
      end: end !== null ? minutesToTime(end) : ''
    };
  }

  function isValidScheduleInput(raw) {
    if (!raw || typeof raw !== 'object') return false;
    const start = typeof raw.start === 'number' ? raw.start : parseTimeToMinutes(raw.start);
    const end = typeof raw.end === 'number' ? raw.end : parseTimeToMinutes(raw.end);
    return start !== null && end !== null && end > start;
  }

  // Timeline B1b: segmentos finos en una línea, pausa de dos barras y "10 min".
  function renderDayTimelineB1b(dayKey, ranges) {
    const groups = mergeRangesForDisplay(ranges, 20);
    if (!groups || groups.length === 0) return '';
    const dayInfo = SCHEDULE_DAYS.find((d) => d.key === dayKey);
    const groupsHtml = groups
      .map((group) => {
        let cursor = group.start;
        const track = [];
        const times = [];
        const addSegment = (startMin, endMin) => {
          const label = `Clase de ${minutesToTime(startMin)} a ${minutesToTime(endMin)}`;
          track.push(
            `<span class="tl1b-seg" style="flex-grow:${Math.max(1, endMin - startMin)}" title="${label}" aria-label="${label}"></span>`
          );
          times.push(
            `<span class="tl1b-time">${minutesToTime(startMin)}–${minutesToTime(endMin)}</span>`
          );
        };
        group.recreos.forEach((rec) => {
          addSegment(cursor, rec.start);
          const mins = rec.end - rec.start;
          const label = `Recreo de ${mins} minutos`;
          track.push(
            `<span class="tl1b-pause" title="${label}" aria-label="${label}"><i></i><i></i></span>`
          );
          times.push(`<span class="tl1b-break">${mins} min</span>`);
          cursor = rec.end;
        });
        addSegment(cursor, group.end);
        return `<div class="tl1b"><div class="tl1b-track">${track.join('')}</div><div class="tl1b-times">${times.join('')}</div></div>`;
      })
      .join('');
    return `<div class="day-timeline-row"><span class="tl-day-label">${dayInfo ? dayInfo.label : ''}</span><div class="tl-day-groups">${groupsHtml}</div></div>`;
  }

  function renderScheduleBlockInner(course, attSt) {
    const schedule = attSt.schedule || {};
    const activeDays = SCHEDULE_DAYS.filter((d) => (schedule[d.key] || []).length > 0);
    const timeline =
      activeDays.length > 0
        ? `<div class="day-timeline">${activeDays
            .map((d) => renderDayTimelineB1b(d.key, schedule[d.key]))
            .join('')}</div>`
        : '<div class="schedule-block-empty">Sin horario configurado. Importa el PDF de Utalmático o configúralo manualmente.</div>';

    return `
      <div class="schedule-block" data-schedule-block="${course.id}">
        <div class="schedule-block-head">
          <span class="schedule-block-title">Horario actual</span>
          <span class="schedule-block-meta">${attSt.blocksPerWeek > 0 ? `${attSt.blocksPerWeek} bloques/semana` : ''}</span>
        </div>
        ${timeline}
      </div>
    `;
  }

  function renderManualScheduleBody(course, attSt) {
    // Se lee el horario tal como está guardado (aunque un bloque esté a medio
    // editar) para no borrar días por un valor transitorio inválido.
    const schedule = (course.attendance && course.attendance.schedule) || {};
    const activeDays = SCHEDULE_DAYS.filter(
      (d) => Array.isArray(schedule[d.key]) && schedule[d.key].length > 0
    );
    const chips = SCHEDULE_DAYS.map(
      (d) =>
        `<button type="button" class="day-chip ${(schedule[d.key] || []).length > 0 ? 'active' : ''}" data-action="toggle-day-chip" data-course-id="${course.id}" data-day="${d.key}" title="${d.full}">${d.label}</button>`
    ).join('');

    const editors = activeDays
      .map((d) => {
        const ranges = schedule[d.key] || [];
        const hasInvalid = ranges.some((r) => !isValidScheduleInput(r));
        const rows = ranges
          .map((r, idx) => {
            const disp = rangeToDisplay(r);
            const invalid = !isValidScheduleInput(r);
            return `
              <div class="range-row ${invalid ? 'is-invalid' : ''}" data-day="${d.key}">
                <input type="time" value="${disp.start}" data-action="att-edit-range-start" data-course-id="${course.id}" data-day="${d.key}" data-idx="${idx}" aria-label="${d.full} inicio" />
                <span class="range-dash">–</span>
                <input type="time" value="${disp.end}" data-action="att-edit-range-end" data-course-id="${course.id}" data-day="${d.key}" data-idx="${idx}" aria-label="${d.full} fin" />
                <button type="button" class="range-remove" data-action="att-remove-range" data-course-id="${course.id}" data-day="${d.key}" data-idx="${idx}" title="Quitar bloque" aria-label="Quitar bloque">×</button>
              </div>`;
          })
          .join('');
        return `
          <div class="day-editor">
            <div class="day-editor-head">
              <span class="day-editor-name">${d.full}</span>
            </div>
            ${rows}
            <p class="range-warning" ${hasInvalid ? '' : 'hidden'}>Revisa las horas: el fin debe ser después del inicio.</p>
            <button type="button" class="add-range-btn" data-action="att-add-range" data-course-id="${course.id}" data-day="${d.key}">+ Otra hora</button>
          </div>`;
      })
      .join('');

    return `
      <div class="manual-schedule-body">
        <div class="day-chips">${chips}</div>
        ${activeDays.length > 0 ? editors : '<p class="recreo-note" style="margin-top:0;">Toca un día para agregar su horario.</p>'}
        <p class="recreo-note">Los recreos se calculan solos con los huecos de 10 min. No hay que agregarlos a mano.</p>
        <div class="manual-schedule-footer">
          <button type="button" class="btn btn-sm btn-red" data-action="toggle-manual-schedule" data-course-id="${course.id}">Listo</button>
        </div>
      </div>`;
  }

  function periodSummaryText(course) {
    return course.attendance.startDate && course.attendance.endDate
      ? `${fmtShortDate(course.attendance.startDate)} – ${fmtShortDate(course.attendance.endDate)}`
      : 'Sin fechas';
  }

  function periodResultHtml(attSt) {
    return attSt.estTotal > 0
      ? `<strong>≈ ${attSt.estTotal} clases</strong><span>· ${attSt.blocksPerWeek} bloques/semana</span><span>· ≈ ${attSt.estTotal} h</span>`
      : '<span>Configura fechas y horario para estimar las clases del semestre. Los feriados y cancelaciones se corrigen en «Realizadas».</span>';
  }

  function renderPeriodCardInner(course, attSt) {
    return `
      <div class="period-card" data-period-card="${course.id}">
        <div class="period-head">
          <span class="period-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
          </span>
          <span class="period-title">Período del ramo</span>
          <span class="period-summary" data-period-summary="${course.id}">${escapeHtml(periodSummaryText(course))}</span>
        </div>
        <div class="period-dates">
          <label class="period-field">
            <span>Inicio</span>
            <input type="date" value="${course.attendance.startDate || ''}" data-action="att-edit-start" data-course-id="${course.id}" />
          </label>
          <label class="period-field">
            <span>Fin</span>
            <input type="date" value="${course.attendance.endDate || ''}" data-action="att-edit-end" data-course-id="${course.id}" />
          </label>
        </div>
        <div class="period-result" data-period-result="${course.id}">
          ${periodResultHtml(attSt)}
        </div>
      </div>
    `;
  }

  function renderCourseAttendanceDetail(courseId) {
    const course = state.courses.find((c) => c.id === courseId);
    if (!course) {
      selectedCourseId = null;
      return renderAsistenciasCourseList();
    }
    course.attendance = course.attendance || {
      enabled: true,
      minPct: 80,
      attended: 0,
      held: 0,
      totalEstimated: null
    };
    course.attendance.enabled = true;
    const attSt = computeAttendanceStats(course.attendance);
    const roomHint = course.room
      ? `<span class="room-hint"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"></path><path d="M3 3v5h6V3"></path><path d="M3 3l5 5"></path></svg>Sala ${escapeHtml(course.room)}</span>`
      : '';

    return `
      <div class="section-nav-header">
        <button type="button" class="btn btn-sm" data-action="back-to-asistencias">
          ← Volver a Asistencias
        </button>
        <div class="section-nav-actions">
          <button
            type="button"
            class="btn btn-sm"
            data-action="open-course-grades"
            data-course-id="${course.id}"
          >Ver Notas del Ramo</button>
        </div>
      </div>

      <div id="single-att-ocr-status" class="ocr-status-box" hidden></div>
      <div id="single-att-ocr-preview" class="ocr-preview-box" hidden></div>

      <h2 class="course-detail-title">
        ${escapeHtml(formatDisplayCourseName(course.name))}
      </h2>
      ${roomHint}

      <div class="course-kpi-row att-summary" data-att-kpis="${course.id}">
        ${renderAttKpisInner(attSt)}
      </div>

      <div class="attendance-box att-card ${attSt.isAtRisk ? 'is-risk' : 'is-ok'}" data-att-stats="${course.id}">
        ${renderAttStatsInner(course, attSt)}
      </div>

      <div data-att-box="${course.id}">
        ${renderAttBoxSections(course, attSt)}
      </div>

      <div class="att-actions">
        <button type="button" class="btn btn-sm btn-ghost" style="color:var(--text-muted); font-size:0.75rem;" data-action="remove-attendance-only" data-course-id="${course.id}">
          Desactivar asistencia en este ramo
        </button>
        <button type="button" class="btn btn-sm btn-danger-outline" data-action="delete-course" data-course-id="${course.id}">
          Eliminar ramo
        </button>
      </div>
    `;
  }

  function attendanceConfigSummary(course, attSt) {
    const start = course.attendance.startDate;
    const end = course.attendance.endDate;
    const dates = start && end ? `${fmtShortDate(start)} – ${fmtShortDate(end)}` : 'Configura el período';
    const blocks =
      attSt.blocksPerWeek > 0
        ? `${attSt.blocksPerWeek} bloque${attSt.blocksPerWeek === 1 ? '' : 's'}/semana`
        : 'Sin horario';
    return `${dates} · ${blocks}`;
  }

  function renderAttBoxSections(course, attSt) {
    const open = Boolean(attendanceConfigOpen[course.id]);
    return `
      <details class="att-config" data-att-config data-course-id="${course.id}" ${open ? 'open' : ''}>
        <summary class="att-config-summary">
          <span class="att-config-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
          </span>
          <span class="att-config-copy">
            <strong>Período y horario</strong>
            <small data-att-config-summary="${course.id}">${escapeHtml(attendanceConfigSummary(course, attSt))}</small>
          </span>
          <span class="att-config-chevron" aria-hidden="true">›</span>
        </summary>
        <div class="att-config-body">
          ${renderPeriodCardInner(course, attSt)}

          <label class="import-tile" for="course-schedule-pdf-input">
            <span class="import-tile-icon">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="16" y2="17"></line></svg>
            </span>
            <span class="import-tile-copy">
              <span class="import-tile-title">Importar horario (PDF)</span>
              <span class="import-tile-sub">Sube el PDF de Utalmático y detectamos el horario de este ramo.</span>
            </span>
            <input type="file" id="course-schedule-pdf-input" data-course-id="${course.id}" accept="application/pdf" hidden />
          </label>
          <p class="import-tile-hint">El PDF se procesa en tu dispositivo. Revisa la detección antes de aplicar.</p>

          <div id="schedule-import-status" class="ocr-status-box" hidden></div>
          <div id="schedule-import-preview" class="ocr-preview-box" hidden></div>

          ${renderScheduleBlockInner(course, attSt)}

          <div class="manual-schedule">
            <button type="button" class="manual-schedule-toggle" data-action="toggle-manual-schedule" data-course-id="${course.id}" aria-expanded="${manualScheduleOpen ? 'true' : 'false'}">
              <span>Configurar manualmente</span>
              <span>${manualScheduleOpen ? '▴' : '▾'}</span>
            </button>
            ${manualScheduleOpen ? renderManualScheduleBody(course, attSt) : ''}
          </div>
        </div>
      </details>
    `;
  }

  function refreshAttendanceUi(courseId) {
    const course = state.courses.find((c) => c.id === courseId);
    if (!course) return;
    const attSt = computeAttendanceStats(course.attendance);

    const kpisEl = document.querySelector(`[data-att-kpis="${courseId}"]`);
    if (kpisEl) kpisEl.innerHTML = renderAttKpisInner(attSt);

    const statsEl = document.querySelector(`[data-att-stats="${courseId}"]`);
    if (statsEl) {
      statsEl.classList.toggle('is-risk', attSt.isAtRisk);
      statsEl.classList.toggle('is-ok', !attSt.isAtRisk);
      statsEl.innerHTML = renderAttStatsInner(course, attSt);
    }

    const boxEl = document.querySelector(`[data-att-box="${courseId}"]`);
    if (boxEl) boxEl.innerHTML = renderAttBoxSections(course, attSt);

    renderSidebarAndNav();
  }

  // Actualiza solo lo calculado (KPIs, resumen, timeline) sin reconstruir los
  // inputs del editor manual: así el selector nativo de hora/fecha no se cierra
  // ni se pierde lo que la persona está escribiendo.
  function refreshAttendanceComputedUi(courseId) {
    const course = state.courses.find((c) => c.id === courseId);
    if (!course) return;
    const attSt = computeAttendanceStats(course.attendance);

    const kpisEl = document.querySelector(`[data-att-kpis="${courseId}"]`);
    if (kpisEl) kpisEl.innerHTML = renderAttKpisInner(attSt);

    const statsEl = document.querySelector(`[data-att-stats="${courseId}"]`);
    if (statsEl) {
      statsEl.classList.toggle('is-risk', attSt.isAtRisk);
      statsEl.classList.toggle('is-ok', !attSt.isAtRisk);
      statsEl.innerHTML = renderAttStatsInner(course, attSt);
    }

    const summaryEl = document.querySelector(`[data-period-summary="${courseId}"]`);
    if (summaryEl) summaryEl.textContent = periodSummaryText(course);

    const resultEl = document.querySelector(`[data-period-result="${courseId}"]`);
    if (resultEl) resultEl.innerHTML = periodResultHtml(attSt);

    const configSummaryEl = document.querySelector(`[data-att-config-summary="${courseId}"]`);
    if (configSummaryEl) {
      configSummaryEl.textContent = attendanceConfigSummary(course, attSt);
    }

    const blockEl = document.querySelector(`[data-schedule-block="${courseId}"]`);
    if (blockEl) blockEl.outerHTML = renderScheduleBlockInner(course, attSt);

    renderSidebarAndNav();
  }

  function scheduleDaysSummary(days) {
    return SCHEDULE_DAYS.filter((d) => (days[d.key] || []).length > 0)
      .map((d) => {
        const ranges = normalizeRangeList(days[d.key]);
        return `${d.full}: ${ranges.map((r) => `${minutesToTime(r.start)}–${minutesToTime(r.end)}`).join(' · ')}`;
      })
      .join(' · ');
  }

  function schedulePeriodInfo(parsed, focusCourse) {
    const focusDates =
      focusCourse &&
      focusCourse.attendance &&
      focusCourse.attendance.startDate &&
      focusCourse.attendance.endDate
        ? { start: focusCourse.attendance.startDate, end: focusCourse.attendance.endDate }
        : null;
    const keys = new Set(parsed.map((pc) => pc.key));
    const tally = new Map();
    state.courses.forEach((course) => {
      if (!keys.has(normalizeMatchKey(course.name))) return;
      const att = course.attendance;
      if (!att || !att.startDate || !att.endDate) return;
      const key = `${att.startDate}|${att.endDate}`;
      tally.set(key, (tally.get(key) || 0) + 1);
    });
    if (focusDates) return { ...focusDates, variants: tally.size || 1 };
    if (tally.size === 0) return { start: '', end: '', variants: 0 };
    const sorted = Array.from(tally.entries()).sort((a, b) => b[1] - a[1]);
    const [start, end] = sorted[0][0].split('|');
    return { start, end, variants: tally.size };
  }

  function renderScheduleImportPreview() {
    const previewEl = document.getElementById('schedule-import-preview');
    if (!previewEl || !pendingScheduleImport) return;
    const { parsed, fileName, courseId } = pendingScheduleImport;
    const focusCourse = courseId
      ? state.courses.find((course) => course.id === courseId)
      : null;
    const focusKey = focusCourse ? normalizeMatchKey(focusCourse.name) : '';
    const focusIdx = focusKey ? parsed.findIndex((pc) => pc.key === focusKey) : -1;
    const showAll = !focusCourse || focusIdx === -1 || Boolean(pendingScheduleImport.showAll);
    const periodInfo = schedulePeriodInfo(parsed, focusCourse);
    if (!Object.prototype.hasOwnProperty.call(pendingScheduleImport, 'globalStart')) {
      pendingScheduleImport.globalStart = periodInfo.start;
    }
    if (!Object.prototype.hasOwnProperty.call(pendingScheduleImport, 'globalEnd')) {
      pendingScheduleImport.globalEnd = periodInfo.end;
    }
    if (pendingScheduleImport.customDates === undefined) {
      pendingScheduleImport.customDates = periodInfo.variants > 1;
    }
    const globalStart = pendingScheduleImport.globalStart || '';
    const globalEnd = pendingScheduleImport.globalEnd || '';
    const customDates = Boolean(pendingScheduleImport.customDates);
    const rowDates = pendingScheduleImport.rowDates || {};
    const courseOptions = state.courses
      .map((course) => `<option value="${course.id}">${escapeHtml(course.name)}</option>`)
      .join('');

    const renderRow = (pc, i, options) => {
      const matchedCourse = state.courses.find(
        (c) => normalizeMatchKey(c.name) === pc.key
      );
      const detail = scheduleDaysSummary(pc.days);
      const stored = rowDates[i] || {};
      const currentStart =
        matchedCourse && matchedCourse.attendance
          ? matchedCourse.attendance.startDate || ''
          : '';
      const currentEnd =
        matchedCourse && matchedCourse.attendance
          ? matchedCourse.attendance.endDate || ''
          : '';
      const ownStart = Object.prototype.hasOwnProperty.call(stored, 'start')
        ? stored.start
        : customDates
          ? currentStart
          : '';
      const ownEnd = Object.prototype.hasOwnProperty.call(stored, 'end')
        ? stored.end
        : customDates
          ? currentEnd
          : '';
      const existing =
        currentStart && currentEnd
          ? `${fmtShortDate(currentStart)} – ${fmtShortDate(currentEnd)}`
          : '';
      return `
        <div class="schedule-preview-row ${options.current ? 'is-current' : ''}">
          <label class="schedule-preview-main">
            <input type="checkbox" id="sched-import-${i}" data-code="${escapeHtml(pc.code || '')}" ${options.checked ? 'checked' : ''} ${matchedCourse ? '' : 'disabled'} />
            <span style="flex:1;min-width:0;">
              <span class="schedule-preview-name">${escapeHtml(pc.name)}${pc.room ? ` · Sala ${escapeHtml(pc.room)}` : ''}${options.current ? ' <span class="badge badge-red">Este ramo</span>' : ''}</span>
              <span class="schedule-preview-detail">${escapeHtml(detail) || 'Sin bloques detectados'}</span>
            </span>
          </label>
          ${
            matchedCourse
              ? ''
              : `<select class="schedule-map-select" data-action="map-schedule-import" data-idx="${i}" aria-label="Asignar ${escapeHtml(pc.name)} a un ramo">
                  <option value="">Asignar a un ramo…</option>
                  ${courseOptions}
                </select>`
          }
          ${
            customDates && showAll
              ? `<details class="schedule-row-dates">
                  <summary>Fechas propias${existing ? ` · actual: ${existing}` : ''}</summary>
                  <div class="schedule-row-dates-fields">
                    <label><span>Inicio</span><input type="date" value="${escapeHtml(ownStart || '')}" data-action="sched-row-start" data-idx="${i}" /></label>
                    <label><span>Fin</span><input type="date" value="${escapeHtml(ownEnd || '')}" data-action="sched-row-end" data-idx="${i}" /></label>
                  </div>
                  <span class="schedule-row-dates-hint">Vacío = usa el período general.</span>
                </details>`
              : ''
          }
        </div>`;
    };

    let rows = '';
    let hint = 'Se activará el control de asistencia en los ramos marcados.';
    let hintClass = '';

    if (!showAll) {
      rows = renderRow(parsed[focusIdx], focusIdx, { checked: true, current: true });
      hint = `Se aplicará solo el horario de ${escapeHtml(focusCourse.name)}.`;
    } else {
      rows = parsed
        .map((pc, i) =>
          renderRow(pc, i, {
            checked: focusCourse ? i === focusIdx : Boolean(pc.key && state.courses.some((c) => normalizeMatchKey(c.name) === pc.key)),
            current: i === focusIdx
          })
        )
        .join('');
      if (focusCourse && focusIdx === -1) {
        hint = `No encontramos «${escapeHtml(focusCourse.name)}» en este PDF. Asigna abajo a qué ramo corresponde el horario.`;
        hintClass = 'is-warning';
      } else if (focusCourse) {
        hint = `Marcamos el horario de ${escapeHtml(focusCourse.name)}. Puedes marcar otros ramos si quieres.`;
      }
    }

    const toggleLabel = showAll ? 'Ver solo este ramo' : `Ver los otros ${parsed.length - 1} ramos`;
    const toggleButton =
      focusCourse && focusIdx >= 0 && parsed.length > 1
        ? `<button type="button" class="btn btn-sm btn-ghost" data-action="toggle-schedule-import-all">${toggleLabel}</button>`
        : '';

    previewEl.innerHTML = `
      <div class="schedule-preview">
        <div class="schedule-preview-head">
          <span>Detectado en ${escapeHtml(fileName || 'el PDF')}</span>
          <span style="color:var(--text-muted);font-weight:500;">${
            showAll
              ? `${parsed.length} ramo${parsed.length === 1 ? '' : 's'} en el PDF`
              : `1 de ${parsed.length} ramo${parsed.length === 1 ? '' : 's'}`
          }</span>
        </div>
        <p class="schedule-preview-hint ${hintClass}">${hint}</p>
        <div class="schedule-period">
          <div class="schedule-period-title">${showAll ? '¿Todos los ramos usan el mismo período?' : 'Período del ramo'}</div>
          <p class="schedule-period-hint">
            ${
              showAll
                ? customDates
                  ? 'El rango general completa los ramos sin fechas propias. Revisa cada ramo abajo.'
                  : 'Se aplicará a todos los ramos marcados. Si alguno cambia, actívalo abajo.'
                : 'Se aplicará al ramo marcado.'
            }
            ${showAll && periodInfo.variants > 1 ? ' Detectamos fechas distintas.' : ''}
            Si borras ambas fechas, se conservan las actuales.
          </p>
          <div class="schedule-period-fields">
            <label class="schedule-period-field">
              <span>Inicio</span>
              <input type="date" value="${escapeHtml(globalStart)}" data-action="sched-period-start" />
            </label>
            <label class="schedule-period-field">
              <span>Fin</span>
              <input type="date" value="${escapeHtml(globalEnd)}" data-action="sched-period-end" />
            </label>
          </div>
          ${
            showAll && parsed.length > 1
              ? `<label class="schedule-period-toggle">
                  <input type="checkbox" data-action="toggle-schedule-custom-dates" ${customDates ? 'checked' : ''} />
                  <span>Algún ramo tiene un rango distinto</span>
                </label>`
              : ''
          }
        </div>
        ${rows}
        <div class="schedule-preview-actions">
          <button type="button" class="btn btn-sm btn-red" data-action="apply-schedule-import">Aplicar</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="discard-schedule-import">Cancelar</button>
          ${toggleButton}
        </div>
      </div>
    `;
    previewEl.hidden = false;
    previewEl.style.display = 'block';
  }

  async function extractPdfRows(file) {
    await ensurePdfJs();
    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    const rows = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const rowMap = new Map();
      for (const item of content.items) {
        if (!item.str || !item.transform) continue;
        const x = item.transform[4];
        const y = item.transform[5];
        const key = Math.round(y / 6);
        if (!rowMap.has(key)) rowMap.set(key, { y, items: [] });
        rowMap.get(key).items.push({ x, str: item.str, h: item.height });
      }
      Array.from(rowMap.values())
        .sort((a, b) => b.y - a.y)
        .forEach((row) => rows.push(row));
    }
    return rows;
  }

  async function handleSchedulePdfImport(courseId, file) {
    // Al cambiar de flujo, oculta mensajes/vistas previas del importador de
    // asistencias para no dejar cajas rojas vacías o avisos viejos.
    ['att-ocr-status', 'att-ocr-preview', 'single-att-ocr-status', 'single-att-ocr-preview'].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (el) {
          el.hidden = true;
          el.style.display = 'none';
          el.textContent = '';
        }
      }
    );
    const statusEl = document.getElementById('schedule-import-status');
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.style.display = 'block';
      statusEl.textContent = 'Leyendo PDF de horario…';
    }
    try {
      const rows = await extractPdfRows(file);
      const parsed = parseSchedulePdfRows(rows);
      if (parsed.length === 0) {
        const charCount = rows.reduce(
          (total, row) =>
            total +
            (row.items || []).reduce(
              (sum, item) => sum + String(item.str || '').length,
              0
            ),
          0
        );
        if (statusEl) {
          statusEl.textContent =
            charCount === 0
              ? 'Este PDF no tiene texto seleccionable (parece un escaneo). Usa «Configurar manualmente» para ingresar el horario.'
              : 'Leímos el PDF, pero no reconocimos la grilla de horario. Revisa que sea el PDF de horario de Utalmático o usa «Configurar manualmente».';
        }
        pendingScheduleImport = null;
        return;
      }
      pendingScheduleImport = { courseId, parsed, fileName: file.name };
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.hidden = true;
        statusEl.style.display = 'none';
      }
      renderScheduleImportPreview();
    } catch {
      if (statusEl) {
        statusEl.textContent = 'No se pudo leer el PDF. Intenta de nuevo con el PDF original de Utalmático.';
      }
    }
  }

  function renderAttKpisInner(attSt) {
    const hasData = attSt.held > 0;
    const pctColor = !hasData ? 'var(--text-muted)' : attSt.isAtRisk ? 'var(--danger)' : 'var(--ok)';
    const stateVal = !hasData ? 'Sin registros' : attSt.isAtRisk ? 'En riesgo' : 'Al día';
    const stateColor = !hasData ? 'var(--text-muted)' : pctColor;
    const stateNote = !hasData
      ? 'Registra tus primeras sesiones'
      : attSt.isAtRisk
        ? attSt.mustAttendNext === null
          ? 'No recuperable al 100%'
          : `Debes asistir ${attSt.mustAttendNext} seguidas`
        : `Mínimo ${attSt.minPct}%`;
    return `
      <div class="kpi-item">
        <span class="kpi-label">Asistencia actual</span>
        <span class="kpi-val" style="color:${pctColor}">${hasData ? `${attSt.currentPct}%` : '—'}</span>
        <span class="kpi-note">${hasData ? `${attSt.attended} de ${attSt.held} sesiones registradas` : 'Sin sesiones registradas'}</span>
      </div>
      <div class="kpi-item">
        <span class="kpi-label">Estado</span>
        <span class="kpi-val" style="color:${stateColor}">${stateVal}</span>
        <span class="kpi-note">${escapeHtml(stateNote)}</span>
      </div>
      <div class="att-progress att-progress--hero ${attSt.isAtRisk ? 'is-risk' : ''}" style="--pct:${hasData ? Math.min(100, attSt.currentPct) : 0}%"><span></span></div>
    `;
  }

  function renderAttStatsInner(course, attSt) {
    let adviceHtml = '';
    if (attSt.held === 0) {
      adviceHtml = attSt.estTotal > 0
        ? `Tu semestre tiene <strong>≈ ${attSt.estTotal} sesiones</strong> estimadas. Usa los botones para registrar cada sesión realizada y calcular tu margen sobre el ${attSt.minPct}%.`
        : `Usa los botones para registrar cada sesión realizada y calcular tu margen sobre el ${attSt.minPct}%.`;
    } else if (attSt.isAtRisk) {
      if (attSt.mustAttendNext === null) {
        adviceHtml = `Estás bajo el 100% de asistencia requerida. No es posible recuperar el 100% debido a inasistencias previas.`;
      } else {
        adviceHtml = `Estás bajo el ${attSt.minPct}%. Debes asistir a las próximas <strong>${attSt.mustAttendNext} sesiones seguidas</strong> para alcanzar el ${attSt.minPct}%.`;
      }
    } else {
      adviceHtml = `Cumples el requisito. Actualmente puedes faltar a <strong>${attSt.canMissConsecutiveNow} sesión(es) seguida(s)</strong> sin bajar del ${attSt.minPct}%.`;
    }
    if (attSt.maxAbsencesSemester !== null && attSt.totalEstimated !== null) {
      const rem = attSt.remainingAbsencesSemester;
      adviceHtml += `<br/><span style="color:var(--text-muted);">De ${
        attSt.estTotal > 0 ? '≈ ' : ''
      }${attSt.totalEstimated} sesiones del semestre, el máximo de inasistencias es ${
        attSt.maxAbsencesSemester
      } (<strong>${
        rem >= 0 ? `te quedan ${rem} disponibles` : `excedido por ${Math.abs(rem)}`
      }</strong>).</span>`;
    }

    const maxClasses = attSt.totalEstimated || 0;
    const scheduledSessions = attendanceSessionsWithRecords(course.attendance);
    const recordedSessions = scheduledSessions.filter((session) => session.record).length;
    const nextSession = scheduledSessions.find((session) => !session.record) || null;
    const nextDate = nextSession ? fmtCalendarDate(nextSession.date) : null;
    const sortedRecords = [...(attSt.records || [])].sort(
      (a, b) =>
        String(b.date || '').localeCompare(String(a.date || '')) ||
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    const recordRows = sortedRecords
      .map((record) => {
        const dateLabel = fmtShortDate(record.date) || record.date;
        const timeLabel = record.time
          ? ` · ${record.time}${record.end ? `–${record.end}` : ''}`
          : '';
        return `
          <div class="att-log-row">
            <span class="att-log-date">${record.date === todayIso() ? 'Hoy · ' : ''}${escapeHtml(dateLabel)}${escapeHtml(timeLabel)}</span>
            <span class="badge ${record.status === 'present' ? 'badge-ok' : 'badge-danger'}">${record.status === 'present' ? 'Asistió' : 'Faltó'}</span>
            <button
              type="button"
              class="att-log-delete"
              data-action="delete-att-record"
              data-course-id="${course.id}"
              data-record-id="${escapeHtml(record.id)}"
              aria-label="Eliminar registro del ${escapeHtml(dateLabel)}"
            >×</button>
          </div>`;
      })
      .join('');
    const legacyHeld = attSt.legacyHeld || 0;

    return `
      <div class="att-section-title">Registrar sesión</div>

      <label class="att-date-row">
        <span class="att-date-label">Fecha de la sesión</span>
        <input
          type="date"
          value="${todayIso()}"
          max="${todayIso()}"
          data-action="att-session-date"
          data-course-id="${course.id}"
        />
      </label>

      <div class="attendance-controls" aria-label="Registrar asistencia">
        <button type="button" class="att-btn att-btn-present" data-action="att-present" data-course-id="${course.id}">
          <span class="att-btn-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
          </span>
          <span class="att-btn-copy">
            <span class="att-btn-title">Asistí</span>
            <span class="att-btn-meta">+1 sesión</span>
          </span>
        </button>
        <button type="button" class="att-btn att-btn-absent" data-action="att-absent" data-course-id="${course.id}">
          <span class="att-btn-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </span>
          <span class="att-btn-copy">
            <span class="att-btn-title">Falté</span>
            <span class="att-btn-meta">+1 sesión</span>
          </span>
        </button>
      </div>

      <div class="attendance-inputs-row">
        <label class="att-mini-field">
          <span class="att-mini-copy">
            <span>Asistidas</span>
          </span>
          <input
            type="number"
            inputmode="numeric"
            min="0"
            value="${attSt.attended}"
            data-action="att-edit-attended"
            data-course-id="${course.id}"
          />
        </label>
        <div class="att-mini-field att-mini-field--readonly">
          <span class="att-mini-copy">
            <span>Faltadas</span>
          </span>
          <strong class="att-mini-number">${Math.max(0, attSt.held - attSt.attended)}</strong>
        </div>
        <label class="att-mini-field">
          <span class="att-mini-copy">
            <span>Realizadas</span>
            ${maxClasses > 0 ? `<small>de ${maxClasses}</small>` : ''}
          </span>
          <input
            type="number"
            inputmode="numeric"
            min="0"
            value="${attSt.held}"
            data-action="att-edit-held"
            data-course-id="${course.id}"
          />
        </label>
      </div>
      <p class="att-controls-hint">Elige la fecha y toca una tarjeta para sumar la sesión. Puedes corregir o borrar registros abajo.</p>

      ${
        scheduledSessions.length > 0
          ? `<div class="att-catchup ${nextSession ? '' : 'is-done'}">
              <div class="att-catchup-head">
                <span>Ponte al día</span>
                <span>${recordedSessions} de ${scheduledSessions.length} clases</span>
              </div>
              ${
                nextSession
                  ? `<p class="att-catchup-sub">Primera clase sin registro:</p>
                    <div class="att-catchup-class">
                      <span class="att-catchup-datebox" aria-hidden="true"><strong>${escapeHtml(nextDate.day)}</strong><small>${escapeHtml(nextDate.month)}</small></span>
                      <span class="att-catchup-datecopy">
                        <strong>${escapeHtml(nextDate.weekday)}</strong>
                        <span>${escapeHtml(nextDate.label)} · ${escapeHtml(nextSession.start)}–${escapeHtml(nextSession.end)}</span>
                      </span>
                    </div>
                    <div class="att-catchup-actions">
                      <button type="button" class="btn btn-sm att-catchup-present" data-action="att-catchup-mark" data-status="present" data-course-id="${course.id}" data-date="${escapeHtml(nextSession.date)}" data-start="${escapeHtml(nextSession.start)}" data-end="${escapeHtml(nextSession.end)}">Asistí</button>
                      <button type="button" class="btn btn-sm att-catchup-absent" data-action="att-catchup-mark" data-status="absent" data-course-id="${course.id}" data-date="${escapeHtml(nextSession.date)}" data-start="${escapeHtml(nextSession.start)}" data-end="${escapeHtml(nextSession.end)}">Falté</button>
                    </div>`
                  : '<p class="att-catchup-done">Estás al día con las clases hasta hoy.</p>'
              }
            </div>`
          : ''
      }

      <div class="att-advice ${attSt.isAtRisk ? 'is-risk' : ''}">
        ${adviceHtml}
      </div>

      <details class="att-history" data-att-history data-course-id="${course.id}" ${attendanceHistoryOpen[course.id] === false ? '' : 'open'}>
        <summary class="att-history-summary">
          <span class="att-history-title">Historial de fechas</span>
          <span class="att-history-count">${sortedRecords.length} registro${sortedRecords.length === 1 ? '' : 's'}</span>
          <span class="att-history-chevron" aria-hidden="true">›</span>
        </summary>
        <div class="att-history-body">
          ${
            legacyHeld > 0
              ? `<p class="att-log-legacy">Incluye ${legacyHeld} sesión${legacyHeld === 1 ? '' : 'es'} anteriores sin fecha.</p>`
              : ''
          }
          ${
            sortedRecords.length > 0
              ? `<div class="att-log-list">${recordRows}</div>`
              : '<p class="att-log-empty">Aún no hay fechas registradas.</p>'
          }
        </div>
      </details>
    `;
  }

  /* ==========================================================================
     VISTA 4: AGREGAR / IMPORTAR RAMO
     ========================================================================== */
  function renderAgregarRamoView() {
    return `
      <div class="section-nav-header">
        <div>
          <h2 class="section-nav-title">Agregar o Importar Ramo</h2>
          <div class="section-nav-sub">Elige cómo quieres cargar tus datos</div>
        </div>
        <div class="section-nav-actions">
          <button type="button" class="btn btn-sm semester-nav-btn" data-nav="semestres">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            ${escapeHtml(state.semester ? state.semester.name : 'Semestre')}
          </button>
        </div>
      </div>
      <p class="semester-context-note">Los ramos que agregues quedarán en este semestre.</p>

      <div class="segmented segmented-2 import-segmented" role="tablist" aria-label="Método de importación">
        <button type="button" class="segmented-btn ${importTab === 'captura' ? 'active' : ''}" role="tab" aria-selected="${importTab === 'captura' ? 'true' : 'false'}" data-action="set-import-tab" data-tab="captura">Captura / PDF</button>
        <button type="button" class="segmented-btn ${importTab === 'texto' ? 'active' : ''}" role="tab" aria-selected="${importTab === 'texto' ? 'true' : 'false'}" data-action="set-import-tab" data-tab="texto">Pegar texto</button>
      </div>

      <section class="import-panel" data-import-panel="captura" ${importTab !== 'captura' ? 'hidden' : ''}>
        <div class="import-actions-grid">
          <label class="upload-tile upload-tile--primary" for="screenshot-file-input">
            <span class="upload-icon">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            </span>
            <span class="upload-title">Subir captura o PDF</span>
            <span class="upload-sub">Fotos, archivos o PDF de la intranet</span>
            <input type="file" id="screenshot-file-input" accept="image/*,application/pdf" hidden />
          </label>

          <button type="button" class="upload-tile" data-action="set-import-tab" data-tab="texto">
            <span class="upload-icon">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1"></rect></svg>
            </span>
            <span class="upload-title">Pegar texto copiado</span>
            <span class="upload-sub">Desde el portapapeles</span>
          </button>
        </div>
        <p class="import-hint">La imagen o PDF se procesa en tu dispositivo. Revisa la vista previa antes de guardar.</p>
      </section>

      <section class="import-panel" data-import-panel="texto" ${importTab !== 'texto' ? 'hidden' : ''}>
        <textarea
          id="import-textarea"
          class="paste-textarea"
          placeholder="Pega las filas de la intranet:&#10;Informe 25%&#10;Laboratorio 10% 6.5&#10;Presentación 35%&#10;&#10;También puedes pegar varios ramos completos con su título, código, fechas y notas."></textarea>

        <p class="import-hint">Si pegas varios ramos, se detectan y agregan todos juntos al semestre abierto.</p>

        <div class="sample-actions">
          <button type="button" class="btn btn-sm" data-action="load-sample-1"
            title="Cargar Ejemplo 1 (Módulo I: Investigación)"
            aria-label="Cargar Ejemplo 1: Módulo I, Investigación">
            <span class="sample-label-long">Cargar Ejemplo 1 (Módulo I: Investigación)</span>
            <span class="sample-label-short">Ejemplo 1</span>
          </button>
          <button type="button" class="btn btn-sm" data-action="load-sample-2"
            title="Cargar Ejemplo 2 (Fundamentos de Psicoterapia I)"
            aria-label="Cargar Ejemplo 2: Fundamentos de Psicoterapia I">
            <span class="sample-label-long">Cargar Ejemplo 2 (Fundamentos de Psicoterapia I)</span>
            <span class="sample-label-short">Ejemplo 2</span>
          </button>
        </div>
      </section>

      <div id="ocr-status" class="ocr-status-box" hidden></div>
      <div id="import-preview-area" class="ocr-preview-box" hidden></div>
    `;
  }

  /* ==========================================================================
     VISTA 5: MI CUENTA (sesión, modo y respaldo)
     ========================================================================== */
  function renderAccountView() {
    const mode = window.NotasCloud ? window.NotasCloud.getMode() : 'demo';
    const modeLabel = window.NotasCloud ? window.NotasCloud.getModeLabel() : 'Sesión local';
    const rut = currentUser?.rut || '';
    const maskedRut = window.AuthUtils ? window.AuthUtils.maskRut(rut) : '—';
    const themePreference = window.NotasTheme ? window.NotasTheme.getPreference() : 'system';
    const career = computeCareerStats();
    const backup = readBackup();
    const canRestoreBackup = Boolean(
      backup && countCoursesInState(backup) > countCoursesInState(state)
    );
    const backupDate =
      backup && backup.savedAt && !Number.isNaN(new Date(backup.savedAt).getTime())
        ? new Date(backup.savedAt).toLocaleString('es-CL')
        : 'fecha desconocida';

    return `
      <div class="section-nav-header">
        <div>
          <h2 class="section-nav-title">Mi Cuenta</h2>
          <div class="section-nav-sub">Sesión, respaldo y datos personales</div>
        </div>
        <button type="button" class="btn btn-sm" data-action="logout">Cerrar sesión</button>
      </div>

      <div class="account-hero">
        <div class="account-avatar">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
        </div>
        <div class="account-hero-copy">
          <span class="account-eyebrow">Sesión activa</span>
          <h2 class="account-hero-name">Cuenta Utalca</h2>
          <span class="account-hero-sub">${escapeHtml(maskedRut)}</span>
        </div>
        <span class="badge ${mode === 'demo' ? 'badge-warn' : 'badge-ok'}">${escapeHtml(modeLabel)}</span>
      </div>

      ${
        mode === 'demo'
          ? `<div class="account-warning">
              <strong>Modo demo local.</strong> Las cuentas y los ramos se guardan solo en este navegador.
              Para cuentas reales, pide al administrador que configure Supabase.
            </div>`
          : `<div class="account-ok">Conectado a Supabase. Tus datos se guardan en la nube y se sincronizan entre dispositivos.</div>`
      }

      <section class="account-section is-card">
        <h3 class="account-section-title">Datos de la cuenta</h3>
        <div class="account-card account-list">
          <div class="account-row">
            <span>RUT</span>
            <strong>${escapeHtml(maskedRut)}</strong>
          </div>
          <div class="account-row">
            <span>Modo</span>
            <strong>${escapeHtml(modeLabel)}</strong>
          </div>
          <div class="account-row">
            <span>Semestre</span>
            <strong>${escapeHtml(state.semester ? state.semester.name : '—')}</strong>
          </div>
          <div class="account-row">
            <span>Ramos</span>
            <strong>${state.courses.length}</strong>
          </div>
          <div class="account-row">
            <span>Versión</span>
            <strong>${APP_VERSION}</strong>
          </div>
        </div>
      </section>

      <section class="account-section is-card">
        <h3 class="account-section-title">Apariencia</h3>
        <div class="segmented theme-options" role="group" aria-label="Tema de la aplicación">
          <button type="button" class="segmented-btn ${themePreference === 'system' ? 'active' : ''}" data-action="set-theme" data-theme-pref="system">Automático</button>
          <button type="button" class="segmented-btn ${themePreference === 'light' ? 'active' : ''}" data-action="set-theme" data-theme-pref="light">Claro</button>
          <button type="button" class="segmented-btn ${themePreference === 'dark' ? 'active' : ''}" data-action="set-theme" data-theme-pref="dark">Oscuro</button>
        </div>
        <p class="account-help">Automático sigue el modo claro u oscuro configurado en el dispositivo.</p>
      </section>

      <section class="account-section is-card">
        <h3 class="account-section-title">Respaldo</h3>

        ${
          canRestoreBackup
            ? `<div class="account-restore-card">
                <div>
                  <strong>Hay una copia local de ${countCoursesInState(backup)} ramos</strong>
                  <span>Guardada el ${escapeHtml(backupDate)}</span>
                </div>
                <button type="button" class="btn btn-sm" data-action="restore-backup">Restaurar</button>
              </div>`
            : ''
        }

        <div class="account-actions">
          <button type="button" class="account-action-tile" data-nav="expediente">
            <span class="account-action-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
            </span>
            <span><b>Expediente académico</b><small>Promedio ${career.average !== null ? fmtGrade(career.average, 1) : '—'} · ${career.totalCredits > 0 ? `${career.earnedCredits}/${career.totalCredits} créditos` : 'Importa tu malla'}</small></span>
          </button>
          <button type="button" class="account-action-tile" data-nav="semestres">
            <span class="account-action-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            </span>
            <span><b>Ver semestres anteriores</b><small>${state.semesterArchives.length} guardado${state.semesterArchives.length === 1 ? '' : 's'} · actual ${escapeHtml(state.semester ? state.semester.name : '—')}</small></span>
          </button>
          <button type="button" class="account-action-tile" data-action="export-data">
            <span class="account-action-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            </span>
            <span><b>Exportar respaldo</b><small>Archivo JSON</small></span>
          </button>
          <label class="account-action-tile" for="import-json-input">
            <span class="account-action-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
            </span>
            <span><b>Importar respaldo</b><small>Desde un archivo JSON</small></span>
          </label>
          <input type="file" id="import-json-input" accept="application/json,.json" hidden />
          <button type="button" class="account-action-tile" data-action="import-clipboard">
            <span class="account-action-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1"></rect></svg>
            </span>
            <span><b>Pegar respaldo</b><small>Desde el portapapeles</small></span>
          </button>
          ${
            mode === 'demo'
              ? `<button type="button" class="account-action-tile" data-action="reset-demo">
                  <span class="account-action-icon">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3"></path><path d="M12 8v4"></path><circle cx="12" cy="15" r="2"></circle></svg>
                  </span>
                  <span><b>Cargar ramos de ejemplo</b><small>Para probar la app</small></span>
                </button>`
              : `<button type="button" class="account-action-tile" data-action="reload-cloud">
                  <span class="account-action-icon">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                  </span>
                  <span><b>Recargar desde la nube</b><small>Sincronizar cambios</small></span>
                </button>`
          }
        </div>

        <p class="account-help">El respaldo JSON incluye todos tus ramos y notas. Guárdalo antes de cambiar de dispositivo.</p>
      </section>

      <div class="account-danger-zone">
        <button type="button" class="btn btn-danger-outline btn-block" data-action="delete-all-courses">Borrar ramos del semestre actual</button>
      </div>
    `;
  }

  function renderUnitSummaryPills(uSt, passMark) {
    const ptsTxt =
      uSt.gradedWeight > 0
        ? `Ponderado: <strong>${fmtPoints(uSt.points)}</strong>`
        : `Ponderado: <strong>—</strong>`;
    let needBadge = '';
    if (uSt.neededUniform !== null) {
      const cls = neededBadgeClass(uSt.neededUniform, passMark);
      const label =
        uSt.neededUniform <= 1.0
          ? 'Aprobada'
          : uSt.neededUniform > 7.0
          ? `Falta ${fmtGrade(uSt.neededUniform, 1)} (>7.0)`
          : `Necesitas ${fmtGrade(uSt.neededUniform, 1)}`;
      needBadge = `<span class="badge ${cls}">${label}</span>`;
    } else {
      const cls = uSt.points >= passMark ? 'badge-ok' : 'badge-danger';
      needBadge = `<span class="badge ${cls}">Nota Unidad: ${fmtPoints(uSt.points)}</span>`;
    }
    return `<span>${ptsTxt}</span> ${needBadge}`;
  }

  function renderCourseKpisInner(st) {
    let neededVal = '—';
    let neededSub = '100% evaluado';
    let neededColor = 'var(--text)';

    const completedFailed =
      st.isComplete &&
      st.effectiveFinalGrade !== null &&
      st.effectiveFinalGrade < st.passMark &&
      !st.acumPending;

    if (st.hasFailedExigibleUnit) {
      neededVal = 'Reprobado';
      neededSub = st.exigibleWarningUnit
        ? `Unidad ${st.exigibleWarningUnit.slice(0, 22)} < ${st.passMark}`
        : `Unidad exigible < ${st.passMark}`;
      neededColor = 'var(--danger)';
    } else if (completedFailed) {
      neededVal = 'Reprobado';
      neededSub = `Ramo terminado bajo ${st.passMark}`;
      neededColor = 'var(--danger)';
    } else if (st.isComplete && st.acumPending) {
      neededVal =
        st.neededInAcum !== null ? fmtGrade(Math.max(1, st.neededInAcum), 1) : '—';
      neededSub = 'Nota necesaria en la Acumulativa';
      neededColor =
        st.neededInAcum === null
          ? 'var(--text-muted)'
          : st.neededInAcum <= st.passMark
          ? 'var(--ok)'
          : st.neededInAcum <= 6.0
          ? 'var(--warn)'
          : 'var(--danger)';
    } else if (st.effectiveNeeded !== null) {
      if (st.effectiveNeeded <= 1.0) {
        neededVal = '≤ 1.0';
        neededSub = 'Ramo ya aprobado';
        neededColor = 'var(--ok)';
      } else if (st.effectiveNeeded > 7.0) {
        neededVal = fmtGrade(st.effectiveNeeded, 1);
        neededSub = 'Requiere Acumulativa';
        neededColor = 'var(--danger)';
      } else {
        neededVal = fmtGrade(st.effectiveNeeded, 1);
        neededSub = st.exigibleWarningUnit
          ? `Exigido en ${st.exigibleWarningUnit.slice(0, 22)}`
          : `En el ${st.globalPendingWeight}% pendiente`;
        neededColor =
          st.effectiveNeeded <= st.passMark
            ? 'var(--ok)'
            : st.effectiveNeeded <= 5.4
            ? 'var(--warn)'
            : 'var(--danger)';
      }
    }

    const displayGrade = displayCurrentGrade(st);
    const ptsColor =
      st.hasFailedExigibleUnit || completedFailed
        ? 'var(--danger)'
        : displayGrade === null
        ? 'var(--text-muted)'
        : displayGrade >= st.passMark
        ? 'var(--ok)'
        : 'var(--text)';

    return `
      <div class="kpi-item">
        <span class="kpi-label">Nota Actual</span>
        <span class="kpi-val" style="color:${ptsColor}">${
          displayGrade !== null ? fmtPoints(displayGrade) : '—'
        }</span>
        <span class="kpi-note">Meta: ${st.passMark} · ${st.globalGradedWeight}% evaluado · ponderada</span>
      </div>
      <div class="kpi-item">
        <span class="kpi-label">Nota Necesaria</span>
        <span class="kpi-val" style="color:${neededColor}">${neededVal}</span>
        <span class="kpi-note">${escapeHtml(neededSub)}</span>
      </div>
    `;
  }

  function renderAcumBoxInner(course, st, readOnly = false) {
    const acum = course.acumOpcional;
    const g = normalizeGrade(acum.grade);
    const needNow = st.neededInAcum;

    let msg = '';
    let msgClass = '';
    if (g !== null && st.finalWithAcum !== null) {
      const ok = st.finalWithAcum >= st.passMark;
      msgClass = ok ? 'acum-msg-ok' : 'acum-msg-fail';
      msg = `Nota Final (70% Presentación + 30% Acumulativa): <strong>${fmtGrade(st.finalWithAcum)}</strong>`;
    } else if (!st.isComplete) {
      msg = 'La nota de la Acumulativa se calculará cuando termines las evaluaciones de presentación.';
    } else if (needNow !== null) {
      msg = `Con la presentación terminada en <strong>${fmtPoints(
        st.globalPoints
      )}</strong>, necesitas un <strong>${fmtGrade(
        Math.max(1.0, needNow)
      )}</strong> en la Acumulativa (${acum.weight}%) para aprobar con ${st.passMark}.`;
    } else {
      msg = `El 100% del ramo pondera <strong>70%</strong> y este Examen Acumulativo vale <strong>${acum.weight}%</strong>.`;
    }

    return `
      <div class="acum-box-v2 ${msgClass}">
        <div class="acum-head">
          <span class="acum-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
          </span>
          <div class="acum-head-copy">
            <span class="acum-title">Acumulativa opcional</span>
            <span class="acum-sub">70% presentación + ${acum.weight}% examen${acum.date ? ` · ${escapeHtml(acum.date)}` : ''}</span>
          </div>
          <span class="badge badge-neutral">${acum.weight}%</span>
        </div>
        <div class="acum-body">
          <div class="acum-grade-row">
            <span class="acum-grade-label">Nota examen</span>
            ${
              readOnly
                ? `<span class="grade-ro ${
                    g === null ? '' : g >= st.passMark ? 'grade-pass' : 'grade-fail'
                  }" style="min-width:3rem;">${g !== null ? fmtGrade(g) : '—'}</span>`
                : `<span class="ed-input-wrap">
                    <input
                      type="text"
                      inputmode="decimal"
                      placeholder="—"
                      class="ed-input"
                      style="text-align:right;"
                      value="${g !== null ? g : ''}"
                      data-action="edit-acum-grade"
                      data-course-id="${course.id}"
                    />
                  </span>`
            }
          </div>
          <p class="acum-msg">${msg}</p>
        </div>
      </div>
    `;
  }

  /**
   * Actualiza absolutamente todos los cálculos en pantalla en tiempo real
   * (incluyendo los puntos/+meta de cada fila y los % de cada unidad) sin perder el foco del teclado.
   */
  function refreshCourseComputedUI(courseId) {
    renderSidebarAndNav();
    const course = state.courses.find((c) => c.id === courseId);
    if (!course) return;
    const st = computeCourseStats(course);
    const isMultiUnit = course.units.length > 1;

    const kpiEl = document.querySelector(`[data-course-kpis="${courseId}"]`);
    if (kpiEl) kpiEl.innerHTML = renderKpisForRead(course, st);

    course.units.forEach((u, idx) => {
      const uSt = st.unitStats[idx];
      const sumEl = document.querySelector(`[data-unit-summary="${courseId}-${u.id}"]`);
      if (sumEl) sumEl.innerHTML = renderUnitSummaryPills(uSt, st.passMark);

      const badgesEl = document.querySelector(`[data-unit-badges="${courseId}-${u.id}"]`);
      if (badgesEl) badgesEl.innerHTML = renderUnitBadgesInner(u, uSt, st.passMark, courseId);

      u.evals.forEach((ev, eIdx) => {
        const ec = uSt.evalComputed[eIdx];
        const metaEl = document.querySelector(`[data-eval-meta="${courseId}-${u.id}-${ev.id}"]`);
        if (metaEl && ec) {
          metaEl.innerHTML = renderEvalRowMetaInner(
            ev,
            ec,
            isMultiUnit,
            st.passMark
          );
        }

        if (ec && ec.isSubdivided) {
          const subAvgEl = document.querySelector(`[data-eval-subavg="${courseId}-${u.id}-${ev.id}"]`);
          if (subAvgEl) {
            subAvgEl.textContent = ec.subAvg !== null ? fmtGrade(ec.subAvg, 1) : '—';
            subAvgEl.classList.remove('grade-pass', 'grade-fail');
            if (ec.subAvg !== null) {
              subAvgEl.classList.add(ec.subAvg >= st.passMark ? 'grade-pass' : 'grade-fail');
            }
            const subStatEl = subAvgEl.closest('.ro-stat');
            if (subStatEl) {
              subStatEl.classList.remove('pass', 'fail');
              if (ec.subAvg !== null) {
                subStatEl.classList.add(ec.subAvg >= st.passMark ? 'pass' : 'fail');
              }
            }
          }

          ev.subEvals?.forEach((sub, sIdx) => {
            const subEc = ec.subEvalsComputed?.[sIdx];
            const subMetaEl = document.querySelector(
              `[data-sub-meta="${courseId}-${u.id}-${ev.id}-${sub.id}"]`
            );
            if (subMetaEl && subEc) {
              subMetaEl.innerHTML = renderSubEvalMetaInner(
                sub,
                subEc,
                st.passMark,
                courseId,
                u.id,
                ev.id
              );
            }
          });
        }
      });
    });

    const acumEl = document.querySelector(`[data-acum-box="${courseId}"]`);
    if (acumEl && course.acumOpcional?.enabled) {
      acumEl.innerHTML = renderAcumBoxInner(course, st);
    }

    const attEl = document.querySelector(`[data-att-stats="${courseId}"]`);
    if (attEl) {
      const attSt = st.attendanceStats;
      attEl.classList.toggle('is-risk', attSt.isAtRisk);
      attEl.classList.toggle('is-ok', !attSt.isAtRisk);
      attEl.innerHTML = renderAttStatsInner(course, attSt);
    }
  }

  /* ==========================================================================
     Importación con Pre-procesamiento de Imagen (Upscale 2.5x + Contraste) para OCR
     ========================================================================== */
  function updateImportPreview(rawText) {
    const previewEl = document.getElementById('import-preview-area');
    if (!previewEl) return;

    const parsedMany = UtalcaParser.parseMany(rawText);
    if (parsedMany.length > 1) {
      pendingImportCourse = null;
      pendingImportCourses = parsedMany;
      const activeName = state.semester ? state.semester.name : 'el semestre abierto';
      const rows = parsedMany
        .map((course) => {
          const evalCount = course.units.reduce((acc, unit) => acc + unit.evals.length, 0);
          const gradeCount = course.units.reduce(
            (acc, unit) => acc + unit.evals.filter((ev) => ev.grade !== null).length,
            0
          );
          return `<li style="margin-bottom:0.35rem;">
            <strong>${escapeHtml(course.name)}</strong>
            <br />
            <span style="font-size:0.72rem; color:var(--text-muted);">
              ${course.units.length} unidad${course.units.length === 1 ? '' : 'es'} ·
              ${evalCount} ${evalCount === 1 ? 'evaluación' : 'evaluaciones'} ·
              ${gradeCount} nota${gradeCount === 1 ? '' : 's'}
              ${course.attendance.enabled ? ` · asistencia ${course.attendance.minPct}% mín` : ''}
            </span>
          </li>`;
        })
        .join('');

      previewEl.hidden = false;
      previewEl.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:0.55rem;">
          <label style="font-size:0.74rem; color:var(--red); font-weight:600;">
            ${parsedMany.length} RAMOS DETECTADOS
          </label>
          <ul style="margin:0.1rem 0; padding-left:1.2rem; font-size:0.79rem; color:var(--text-soft); max-height:16rem; overflow-y:auto;">
            ${rows}
          </ul>
          <p class="import-hint" style="margin:0;">
            Se agregarán a <strong>${escapeHtml(activeName)}</strong>. Si tus ramos son de otro semestre, ciérralo y abre el correcto antes de guardar.
          </p>
          <button type="button" class="btn btn-red" id="confirm-import-btn" style="width:100%;">
            Guardar ${parsedMany.length} ramos
          </button>
        </div>
      `;

      const confirmManyBtn = document.getElementById('confirm-import-btn');
      if (confirmManyBtn) {
        confirmManyBtn.onclick = () => {
          state.courses = [...pendingImportCourses, ...state.courses];
          pendingImportCourses = [];
          saveState();
          navigateTo('promedios');
        };
      }
      return;
    }

    pendingImportCourses = [];
    const parsed = UtalcaParser.parse(rawText);
    pendingImportCourse = parsed;
    const totalEvals = parsed.units.reduce((acc, u) => acc + u.evals.length, 0);
    const unitsDesc = parsed.units
      .map(
        (u) =>
          `<li><strong>${escapeHtml(u.name)} (${u.weight}%)</strong>: ${u.evals
            .map((e) => `${escapeHtml(e.name)} (${e.weight}%${e.grade ? ` · Nota ${e.grade}` : ''})`)
            .join(', ')}</li>`
      )
      .join('');

    previewEl.hidden = false;
    previewEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:0.55rem;">
        <label style="font-size:0.74rem; color:var(--red); font-weight:600;">RAMO DETECTADO (PUEDES EDITAR EL NOMBRE):</label>
        <input type="text" id="preview-course-name" class="text-input" value="${escapeHtml(parsed.name)}" />
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap; margin-top:0.15rem;">
          <span class="badge badge-red">${parsed.units.length} Unidad(es)</span>
          <span class="badge badge-ok">${totalEvals} Evaluaciones</span>
          ${
            parsed.acumOpcional.enabled
              ? `<span class="badge badge-neutral">Acum. Opcional (${parsed.acumOpcional.weight}%)</span>`
              : ''
          }
          ${
            parsed.attendance.enabled
              ? `<span class="badge badge-warn">Asistencia (${parsed.attendance.minPct}% mín)</span>`
              : ''
          }
        </div>
        <ul style="margin:0.25rem 0; padding-left:1.2rem; font-size:0.79rem; color:var(--text-soft);">
          ${unitsDesc}
        </ul>
        <button type="button" class="btn btn-red" id="confirm-import-btn" style="width:100%;">
          Guardar y Abrir Ramo
        </button>
      </div>
    `;

    const confirmBtn = document.getElementById('confirm-import-btn');
    if (confirmBtn) {
      confirmBtn.onclick = () => {
        const nameInput = document.getElementById('preview-course-name');
        if (nameInput && nameInput.value.trim()) {
          pendingImportCourse.name = nameInput.value.trim();
        }
        state.courses.unshift(pendingImportCourse);
        saveState();
        navigateTo('promedios', pendingImportCourse.id);
      };
    }
  }

  function parseCoursesFromPastedText(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return [];
    const many = UtalcaParser.parseMany(text);
    if (many.length > 1) return many;
    const single = UtalcaParser.parse(text);
    return single && single.name ? [single] : [];
  }

  function updateSemesterImportPreview(rawText) {
    semesterImportText = rawText;
    const previewEl = document.getElementById('semester-import-preview');
    const saveBtn = document.querySelector('[data-action="save-semester-import"]');
    const courses = parseCoursesFromPastedText(rawText);
    semesterImportCourses = courses;

    if (saveBtn) {
      saveBtn.disabled = courses.length === 0;
      saveBtn.textContent =
        courses.length > 0
          ? `Guardar ${courses.length} ramo${courses.length === 1 ? '' : 's'}`
          : 'Guardar ramos';
    }

    if (!previewEl) return;
    if (courses.length === 0) {
      previewEl.innerHTML = '';
      return;
    }

    const totalEvals = courses.reduce(
      (acc, course) => acc + course.units.reduce((n, unit) => n + unit.evals.length, 0),
      0
    );
    const totalGrades = courses.reduce(
      (acc, course) =>
        acc +
        course.units.reduce(
          (n, unit) => n + unit.evals.filter((ev) => ev.grade !== null).length,
          0
        ),
      0
    );
    const rows = courses
      .map((course) => {
        const evalCount = course.units.reduce((acc, unit) => acc + unit.evals.length, 0);
        const gradeCount = course.units.reduce(
          (acc, unit) => acc + unit.evals.filter((ev) => ev.grade !== null).length,
          0
        );
        return `<li>
          <strong>${escapeHtml(course.name)}</strong>
          <span>${course.units.length} unidad${course.units.length === 1 ? '' : 'es'} · ${evalCount} ${evalCount === 1 ? 'evaluación' : 'evaluaciones'} · ${gradeCount} nota${gradeCount === 1 ? '' : 's'}</span>
        </li>`;
      })
      .join('');

    previewEl.innerHTML = `
      <div class="semester-import-summary">
        <strong>${courses.length} ramo${courses.length === 1 ? '' : 's'} detectado${courses.length === 1 ? '' : 's'}</strong>
        <span>${totalEvals} ${totalEvals === 1 ? 'evaluación' : 'evaluaciones'} · ${totalGrades} nota${totalGrades === 1 ? '' : 's'}</span>
      </div>
      <ul class="semester-import-list">${rows}</ul>
    `;
  }

  function updateSemesterBatchPreview(rawText) {
    semesterBatchText = rawText;
    const previewEl = document.getElementById('semester-batch-preview');
    const saveBtn = document.querySelector('[data-action="save-semester-batch"]');
    const groups = UtalcaParser.parseHistory(rawText);
    semesterBatchGroups = groups;

    if (saveBtn) {
      saveBtn.disabled = groups.length === 0;
      saveBtn.textContent =
        groups.length > 0
          ? `Agregar ${groups.length} semestre${groups.length === 1 ? '' : 's'}`
          : 'Agregar semestres';
    }

    if (!previewEl) return;
    if (groups.length === 0) {
      previewEl.innerHTML = String(rawText || '').trim()
        ? '<p class="semester-batch-empty">No se detectaron períodos. Revisa que el texto incluya filas como 2025-1 y el detalle de evaluaciones.</p>'
        : '';
      return;
    }

    const existingNames = new Set(allSemesters().map((semester) => semester.name));
    const totalCourses = groups.reduce((n, group) => n + group.courses.length, 0);
    const rows = groups
      .map((group) => {
        const detailCount = group.courses.filter((course) =>
          course.units.some((unit) => unit.evals.some((ev) => ev.date))
        ).length;
        const officialCount = group.courses.filter(
          (course) =>
            course.officialFinalGrade !== null && course.officialFinalGrade !== undefined
        ).length;
        const exists = existingNames.has(group.name);
        return `<li>
          <strong>${escapeHtml(group.name)}</strong>
          <span>${group.courses.length} ramo${group.courses.length === 1 ? '' : 's'} · ${detailCount} con detalle · ${officialCount} nota${officialCount === 1 ? '' : 's'} oficial${officialCount === 1 ? '' : 'es'}${exists ? ' · ya existe, se completará' : ''}</span>
        </li>`;
      })
      .join('');

    previewEl.innerHTML = `
      <div class="semester-import-summary">
        <strong>${groups.length} semestre${groups.length === 1 ? '' : 's'} detectado${groups.length === 1 ? '' : 's'}</strong>
        <span>${totalCourses} ramo${totalCourses === 1 ? '' : 's'} en total</span>
      </div>
      <ul class="semester-import-list">${rows}</ul>
    `;
  }

  function updateMallaImportPreview(rawText) {
    const previewEl = document.getElementById('malla-import-preview');
    if (!previewEl) return;
    const text = String(rawText || '').trim();
    if (!text) {
      previewEl.innerHTML = '';
      return;
    }
    const parsed = UtalcaParser.parseCurriculum(text);
    if (!parsed.courseCount) {
      previewEl.innerHTML =
        '<strong>No se detectaron ramos.</strong> Revisa que el texto tenga el nivel, la asignatura y los créditos.';
      return;
    }
    const levelsText = parsed.levels
      .map((level) => `Nivel ${level.level}: ${level.courses.length}`)
      .join(' · ');
    const warnings =
      parsed.warnings.length > 0
        ? `<ul>${parsed.warnings
            .map((warning) => `<li>${escapeHtml(warning)}</li>`)
            .join('')}</ul>`
        : '';
    previewEl.innerHTML = `<strong>${parsed.levels.length} niveles · ${parsed.courseCount} ramos · ${parsed.totalCredits} créditos</strong><span style="display:block;margin-top:2px;">${levelsText}</span>${warnings}`;
  }

  function updatePlannerSummary() {
    const summaryEl = document.getElementById('planner-summary');
    if (!summaryEl) return;
    const checked = Array.from(
      document.querySelectorAll('.planner-check:checked')
    );
    const credits = checked.reduce(
      (sum, input) => sum + (Number(input.dataset.credits) || 0),
      0
    );
    summaryEl.textContent = `${checked.length} ramo${checked.length === 1 ? '' : 's'} · ${credits} crédito${credits === 1 ? '' : 's'}`;
  }

  /**
   * Mejora la nitidez y resolución de pantallazos pequeños antes de pasarlos a Tesseract OCR
   */
  function preprocessImageForOcr(file) {
    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = img.width < 1400 ? 2.5 : 1.5;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.filter = 'grayscale(100%) contrast(145%)';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => resolve(blob || file), 'image/png');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  // -------------------------------------------------------------------------
  // Carga de librerías pesadas (pdf.js y Tesseract) con un único punto de
  // entrada, caché de promesa y fallback: primero el vendor local del repo
  // (funciona offline con la PWA) y si falla, el CDN.
  // -------------------------------------------------------------------------
  const scriptLoadPromises = new Map();
  let pdfJsReady = null;
  let tesseractReady = null;

  function loadScript(src) {
    if (scriptLoadPromises.has(src)) return scriptLoadPromises.get(src);
    const promise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-lib="${src}"]`);
      if (existing) {
        resolve();
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.dataset.lib = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
      document.head.appendChild(s);
    }).catch((error) => {
      scriptLoadPromises.delete(src);
      throw error;
    });
    scriptLoadPromises.set(src, promise);
    return promise;
  }

  async function loadWithFallback(localSrc, cdnSrc) {
    try {
      await loadScript(localSrc);
    } catch {
      await loadScript(cdnSrc);
    }
  }

  function ensurePdfJs() {
    if (window.pdfjsLib) return Promise.resolve();
    if (pdfJsReady) return pdfJsReady;
    pdfJsReady = (async () => {
      let usedLocal = true;
      try {
        await loadScript('vendor/pdf.min.js');
      } catch {
        usedLocal = false;
        await loadScript(
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'
        );
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = usedLocal
        ? 'vendor/pdf.worker.min.js'
        : 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    })();
    return pdfJsReady;
  }

  function ensureTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (tesseractReady) return tesseractReady;
    tesseractReady = (async () => {
      await loadWithFallback(
        'vendor/tesseract.min.js',
        'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'
      );
    })();
    return tesseractReady;
  }

  async function runPdfImportOnNotes(file) {
    const statusEl = document.getElementById('ocr-status');
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = 'Leyendo PDF de la intranet…';
    }
    try {
      const rows = await extractPdfRows(file);
      const text = rows
        .map((row) =>
          [...row.items]
            .sort((a, b) => a.x - b.x)
            .map((item) => item.str)
            .join(' ')
        )
        .join('\n');
      if (!text.trim()) {
        if (statusEl) {
          statusEl.textContent =
            'El PDF no tiene texto legible (probablemente es un escaneo). Sube una captura o pega el texto de la intranet.';
        }
        return;
      }
      if (
        /HORARIO/i.test(text) &&
        /(LUNES|MARTES|MI[ÉE]RCOLES|JUEVES|VIERNES)/i.test(text) &&
        /(CATEDRA|LABORATORIO|PRACTICA|AYUDANTIA)/i.test(text)
      ) {
        if (statusEl) {
          statusEl.textContent =
            'Este PDF parece ser el horario de Utalmático, no las notas. Cárgalo en Asistencias → abre el ramo → «Importar horario (PDF)».';
        }
        return;
      }
      updateImportPreview(text);
      const textarea = document.getElementById('import-textarea');
      if (textarea) textarea.value = text;
      if (statusEl) statusEl.textContent = 'PDF leído. Revisa la vista previa abajo:';
    } catch {
      if (statusEl) {
        statusEl.textContent = 'No se pudo leer el PDF. Sube una captura o pega el texto de la intranet.';
      }
    }
  }

  async function runOcrOnImageFile(file) {
    if (!file) return;
    const statusEl = document.getElementById('ocr-status');
    const textarea = document.getElementById('import-textarea');
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = 'Procesando imagen para lectura de porcentajes...';
    }

    try {
      await ensureTesseract();
      const enhancedBlob = await preprocessImageForOcr(file);
      const result = await window.Tesseract.recognize(enhancedBlob, 'spa+eng', {
        logger: (m) => {
          if (statusEl && m.status === 'recognizing text') {
            statusEl.textContent = `Leyendo porcentajes del pantallazo (${Math.round(
              (m.progress || 0) * 100
            )}%)...`;
          }
        }
      });
      const text = result?.data?.text || '';
      if (textarea) textarea.value = text;
      if (statusEl) statusEl.textContent = 'Pantallazo leído. Verifica la vista previa abajo:';
      updateImportPreview(text);
    } catch {
      if (statusEl) {
        statusEl.textContent = 'No se pudo cargar el lector OCR. Pega el texto copiado de la tabla.';
      }
    }
  }

  async function runAttendanceOcrOnImageFile(file, targetCourseId = null) {
    if (!file) return;
    ['schedule-import-status', 'schedule-import-preview'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.hidden = true;
        el.style.display = 'none';
        el.textContent = '';
      }
    });
    const statusEl = document.getElementById(targetCourseId ? 'single-att-ocr-status' : 'att-ocr-status');
    const previewEl = document.getElementById(targetCourseId ? 'single-att-ocr-preview' : 'att-ocr-preview');
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.style.display = 'block';
      statusEl.textContent = 'Procesando archivo para lectura de asistencia...';
    }
    if (previewEl) {
      previewEl.hidden = true;
      previewEl.style.display = 'none';
      previewEl.innerHTML = '';
    }

    try {
      let text = '';
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

      let pdf = null;
      if (isPdf) {
        if (!window.pdfjsLib) {
          if (statusEl) statusEl.textContent = 'Cargando lector de PDF...';
          await ensurePdfJs();
        }
        if (statusEl) statusEl.textContent = 'Leyendo documento PDF de la Utalca...';
        const buffer = await file.arrayBuffer();
        pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
        let pdfText = '';
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          const rows = [];
          for (const item of content.items) {
            if (!item.str || !item.transform) continue;
            const x = item.transform[4];
            const y = item.transform[5];
            let row = rows.find((candidate) => Math.abs(candidate.y - y) <= 4);
            if (!row) {
              row = { y, items: [] };
              rows.push(row);
            }
            row.items.push({ x, str: item.str });
          }
          rows.sort((a, b) => b.y - a.y);
          const pageText = rows
            .map((row) => {
              row.items.sort((a, b) => a.x - b.x);
              return row.items.map((item) => item.str).join(' ');
            })
            .join('\n');
          pdfText += pageText + '\n';
        }
        text = pdfText;
      } else {
        await ensureTesseract();
        const enhancedBlob = await preprocessImageForOcr(file);
        const result = await window.Tesseract.recognize(enhancedBlob, 'spa+eng', {
          logger: (m) => {
            if (statusEl && m.status === 'recognizing text') {
              statusEl.textContent = `Leyendo asistencias (${Math.round((m.progress || 0) * 100)}%)...`;
            }
          }
        });
        text = result?.data?.text || '';
      }

      // El PDF de horario también se sube a veces desde esta pantalla. No es
      // un registro de asistencia: se avisa y se evita intentar OCR inútil.
      if (
        /HORARIO/i.test(text) &&
        /(LUNES|MARTES|MI[ÉE]RCOLES|JUEVES|VIERNES)/i.test(text) &&
        /(CATEDRA|LABORATORIO|PRACTICA|AYUDANTIA)/i.test(text)
      ) {
        if (statusEl) {
          statusEl.textContent =
            'Este archivo es un horario, no un registro de asistencia. Para cargarlo, entra al ramo y usa «Importar horario (PDF)».';
        }
        return;
      }

      let detected = extractAttendanceData(text, targetCourseId, state.courses);

      // Si el PDF no trae texto legible (por ejemplo, escaneado) o no se
      // detectó nada, se renderizan las páginas y se intenta OCR.
      if (isPdf && detected.length === 0 && pdf) {
        if (statusEl) statusEl.textContent = 'El PDF no tiene texto legible; leyendo con OCR...';
        await ensureTesseract();

        let ocrText = '';
        const maxPages = Math.min(pdf.numPages, 3);
        for (let i = 1; i <= maxPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport }).promise;
          if (statusEl) statusEl.textContent = `OCR página ${i} de ${maxPages}...`;
          const result = await window.Tesseract.recognize(canvas, 'spa+eng', {
            logger: (m) => {
              if (statusEl && m.status === 'recognizing text') {
                statusEl.textContent = `OCR página ${i} (${Math.round((m.progress || 0) * 100)}%)...`;
              }
            }
          });
          ocrText += (result?.data?.text || '') + '\n';
        }

        if (ocrText.trim()) {
          text = ocrText;
          detected = extractAttendanceData(text, targetCourseId, state.courses);
        }
      }

      if (detected.length === 0) {
        if (statusEl) {
          statusEl.textContent =
            'No se detectaron datos claros de asistencia. Si el PDF es una foto o escaneo, se intentó OCR; también puedes pegar el texto de la tabla.';
        }
        if (previewEl && text.trim()) {
          previewEl.hidden = false;
          previewEl.style.display = 'block';
          previewEl.innerHTML = `
            <details class="ocr-debug">
              <summary>Ver texto detectado</summary>
              <pre>${escapeHtml(text.slice(0, 4000))}</pre>
            </details>
          `;
        }
        return;
      }

      if (statusEl) {
        statusEl.textContent = `¡Listo! Se detectaron datos de asistencia (${detected.length} ramo${detected.length > 1 ? 's' : ''}):`;
      }

      if (previewEl) {
        previewEl.hidden = false;
        previewEl.style.display = 'block';
        previewEl.innerHTML = `
          <div style="font-weight:700; color:var(--red); font-size:0.9rem; margin-bottom:0.5rem;">
            Asistencia detectada de la Utalca:
          </div>
          <div style="display:flex; flex-direction:column; gap:0.65rem; width:100%; max-width:100%;">
            ${detected
              .map(
                (d, idx) => `
                <div class="att-result-card">
                  <div class="att-result-header">
                    <div style="margin-bottom:0.25rem;">
                      ${d.courseCode ? `<strong style="color:var(--red);">${escapeHtml(d.courseCode)}</strong> · ` : ''}
                      <strong>${d.attended}</strong> clases asistidas de <strong>${d.held}</strong> realizadas · <strong>${d.pct}%</strong>
                      <span style="color:var(--text-muted); font-size:0.72rem;">(Mín ${d.minPct}%)</span>
                    </div>
                    ${
                      d.classDates && d.classDates.length > 0
                        ? `<div style="font-size:0.71rem; color:var(--text-muted); line-height:1.35; word-break:break-word;">
                            ${d.classDates.length} clases detectadas: ${d.classDates.slice(0, 4).map((cd) => `${cd.date} (${cd.status})`).join(', ')}${d.classDates.length > 4 ? '...' : ''}
                          </div>`
                        : ''
                    }
                  </div>
                  <div class="att-result-assign-box">
                    <label class="att-result-label">Asignar al ramo:</label>
                    <div class="att-result-actions">
                      <select id="att-select-course-${idx}" class="att-result-select">
                        ${state.courses
                          .map(
                            (c) => `
                          <option value="${c.id}" ${c.id === d.course.id ? 'selected' : ''}>
                            ${escapeHtml(formatDisplayCourseName(c.name))}
                          </option>
                        `
                          )
                          .join('')}
                      </select>
                      <button
                        type="button"
                        class="btn btn-sm btn-red att-result-btn"
                        data-action="apply-selected-attendance"
                        data-select-id="att-select-course-${idx}"
                        data-att="${d.attended}"
                        data-held="${d.held}"
                        data-min="${d.minPct}"
                        data-dates="${escapeHtml(JSON.stringify(d.classDates || []))}"
                      >
                        Aplicar Asistencia
                      </button>
                    </div>
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        `;
      }
    } catch (error) {
      console.error('Error al procesar asistencia:', error);
      if (statusEl) {
        statusEl.textContent =
          'Error al procesar el archivo. Verifica que el PDF no esté protegido y que sea la constancia de asistencia de la Utalca.';
      }
    }
  }

  /* ==========================================================================
     Eventos Globales
     ========================================================================== */
  function setupEvents() {
    const mainContainer = document.getElementById('main-view-container');

    document.body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'subdivide-custom-count' || t.id === 'subdivide-base-name') {
        const course = state.courses.find((c) => c.id === subdivideTarget.courseId);
        const unit = course?.units.find((u) => u.id === subdivideTarget.unitId);
        const ev = unit?.evals.find((item) => item.id === subdivideTarget.evalId);
        if (ev) {
          const countInput = document.getElementById('subdivide-custom-count');
          const nameInput = document.getElementById('subdivide-base-name');
          const count = parseInt(countInput?.value, 10) || 4;
          const baseName = nameInput?.value.trim() || 'Control';
          document.querySelectorAll('.quick-num-btn').forEach((btn) => {
            btn.classList.toggle('active', parseInt(btn.dataset.count, 10) === count);
          });
          updateSubdividePreview(ev.weight, count, baseName);
        }
      }
    });

    mainContainer.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'import-textarea') {
        if (t.value.trim()) updateImportPreview(t.value);
        return;
      }

      if (t.id === 'semester-import-textarea') {
        updateSemesterImportPreview(t.value);
        return;
      }

      if (t.id === 'semester-batch-textarea') {
        updateSemesterBatchPreview(t.value);
        return;
      }

      if (t.id === 'malla-form-text') {
        updateMallaImportPreview(t.value);
        return;
      }

      const action = t.dataset.action;
      if (!action) return;
      const course = state.courses.find((c) => c.id === t.dataset.courseId);
      if (!course) return;

      if (action === 'edit-course-room') {
        course.room = t.value.trim();
        saveState();
        return;
      }

      if (action === 'edit-simulated-grade') {
        const unit = course.units.find((u) => u.id === t.dataset.unitId);
        const ev = unit?.evals.find((item) => item.id === t.dataset.evalId);
        if (!ev) return;
        const g = normalizeGrade(t.value);
        ev.simulatedGrade = g;
        t.classList.toggle('has-value', g !== null);
        const card = t.closest('.ro-eval-card');
        const stat = t.closest('.ro-stat');
        if (stat) stat.classList.toggle('sim', g !== null);
        const actions = card?.querySelector('.ro-prov-actions');
        if (actions) actions.hidden = g === null;
        const label = card?.querySelector('[data-sim-label]');
        if (label) label.textContent = g !== null ? 'Nota provisional' : 'Nota';
        scheduleSimulatedSave();
        refreshSimulationKpis(course);
        refreshReadOnlyUnitBadges(course, t.dataset.unitId);
        return;
      }

      if (action === 'edit-sub-simulated-grade') {
        const unit = course.units.find((u) => u.id === t.dataset.unitId);
        const ev = unit?.evals.find((item) => item.id === t.dataset.evalId);
        const sub = ev?.subEvals?.find((item) => item.id === t.dataset.subId);
        if (!sub) return;
        const g = normalizeGrade(t.value);
        sub.simulatedGrade = g;
        t.classList.toggle('has-value', g !== null);
        const row = t.closest('.ro-subrow');
        const actions = row?.querySelector('.ro-prov-actions');
        if (actions) actions.hidden = g === null;

        const card = t.closest('.ro-eval-card');
        const parentStat = card?.querySelector('[data-parent-stat]');
        const parentGrade = card?.querySelector('[data-parent-grade]');
        if (parentStat && parentGrade) {
          const grades = (ev.subEvals || [])
            .map((item) =>
              item.id === sub.id
                ? g
                : item.grade !== null && item.grade !== undefined
                  ? item.grade
                  : item.simulatedGrade
            )
            .filter((value) => value !== null && value !== undefined);
          const avg = grades.length
            ? grades.reduce((total, value) => total + value, 0) / grades.length
            : null;
          parentGrade.textContent = avg !== null ? fmtGrade(avg) : '—';
          parentStat.classList.remove('pass', 'fail');
          if (avg !== null) {
            parentStat.classList.add(avg >= (course.passMark || 3.95) ? 'pass' : 'fail');
          }
        }

        scheduleSimulatedSave();
        refreshSimulationKpis(course);
        refreshReadOnlyUnitBadges(course, t.dataset.unitId);
        return;
      }

      if (
        action === 'edit-eval-grade' ||
        action === 'edit-eval-weight' ||
        action === 'edit-eval-name' ||
        action === 'edit-subeval-name' ||
        action === 'edit-subeval-grade'
      ) {
        const unit = course.units.find((u) => u.id === t.dataset.unitId);
        const ev = unit?.evals.find((item) => item.id === t.dataset.evalId);
        if (!ev) return;

        if (action === 'edit-eval-grade') {
          const g = normalizeGrade(t.value);
          ev.grade = g;
          ev.simulatedGrade = null;
          t.classList.remove('grade-pass', 'grade-fail');
          if (g !== null) {
            t.classList.add(g >= (course.passMark || 3.95) ? 'grade-pass' : 'grade-fail');
          }
          const stat = t.closest('.ro-stat');
          if (stat) {
            stat.classList.remove('pass', 'fail');
            if (g !== null) {
              stat.classList.add(g >= (course.passMark || 3.95) ? 'pass' : 'fail');
            }
          }
        } else if (action === 'edit-eval-weight') {
          const parsedW = parseFloat(t.value.replace(',', '.'));
          ev.weight = Number.isNaN(parsedW) ? 0 : Math.max(0, parsedW);
        } else if (action === 'edit-eval-name') {
          ev.name = (t.textContent ?? t.value ?? '').trim();
        } else if (action === 'edit-subeval-name') {
          const sub = ev.subEvals?.find((s) => s.id === t.dataset.subId);
          if (sub) sub.name = (t.textContent ?? t.value ?? '').trim();
        } else if (action === 'edit-subeval-grade') {
          const sub = ev.subEvals?.find((s) => s.id === t.dataset.subId);
          if (sub) {
            const sg = normalizeGrade(t.value);
            sub.grade = sg;
            t.classList.remove('grade-pass', 'grade-fail');
            if (sg !== null) {
              t.classList.add(sg >= (course.passMark || 3.95) ? 'grade-pass' : 'grade-fail');
            }
          }
        }
        saveState();
        refreshCourseComputedUI(course.id);
      } else if (action === 'edit-unit-name' || action === 'edit-unit-weight') {
        const unit = course.units.find((u) => u.id === t.dataset.unitId);
        if (!unit) return;
        if (action === 'edit-unit-name') {
          unit.name = (t.textContent ?? t.value ?? '').trim();
        } else {
          const parsedUW = parseFloat(t.value.replace(',', '.'));
          unit.weight = Number.isNaN(parsedUW) ? 0 : Math.max(0, parsedUW);
        }
        saveState();
        refreshCourseComputedUI(course.id);
      } else if (action === 'edit-acum-grade') {
        course.acumOpcional.grade = normalizeGrade(t.value);
        saveState();
        refreshCourseComputedUI(course.id);
      } else if (
        action === 'att-edit-attended' ||
        action === 'att-edit-held' ||
        action === 'att-edit-total'
      ) {
        course.attendance = course.attendance || {
          enabled: true,
          minPct: 80,
          attended: 0,
          held: 0,
          totalEstimated: null
        };
        const records = normalizeAttendanceRecords(course.attendance);
        if (!course.attendance.recordBase) {
          course.attendance.recordBase = attendanceBase(course.attendance, records);
        }
        const base = course.attendance.recordBase;
        const present = records.filter((record) => record.status === 'present').length;
        const absent = records.length - present;
        if (action === 'att-edit-attended') {
          const target = Math.max(0, parseInt(t.value, 10) || 0);
          base.attended = Math.max(0, target - present);
          base.held = Math.max(base.held, base.attended - absent, 0);
        } else if (action === 'att-edit-held') {
          const target = Math.max(0, parseInt(t.value, 10) || 0);
          base.held = Math.max(0, target - records.length, base.attended - absent);
        } else {
          const val = parseInt(t.value, 10);
          course.attendance.totalEstimated = val > 0 ? val : null;
        }
        syncAttendanceCounters(course.attendance);
        saveState();
        renderSidebarAndNav();
        refreshAttendanceUi(course.id);
      }
    });

    mainContainer.addEventListener(
      'blur',
      (e) => {
        const t = e.target;
        if (
          t.dataset.action === 'edit-eval-grade' ||
          t.dataset.action === 'edit-acum-grade' ||
          t.dataset.action === 'edit-subeval-grade'
        ) {
          const rawVal = t.value.trim();
          if (rawVal !== '') {
            const g = normalizeGrade(rawVal);
            if (g !== null) {
              t.value = String(g);
              t.classList.remove('grade-invalid');
            } else {
              t.value = '';
              t.classList.remove('grade-pass', 'grade-fail');
              t.classList.add('grade-invalid');
              setTimeout(() => t.classList.remove('grade-invalid'), 1200);
            }
          }
          saveState(true);
        } else if (
          t.dataset.action === 'att-edit-attended' ||
          t.dataset.action === 'att-edit-held' ||
          t.dataset.action === 'att-edit-total'
        ) {
          saveState(true);
          refreshCourseComputedUI(t.dataset.courseId);
        } else if (
          t.dataset.action === 'edit-simulated-grade' ||
          t.dataset.action === 'edit-sub-simulated-grade'
        ) {
          if (simSaveTimer) {
            clearTimeout(simSaveTimer);
            simSaveTimer = null;
          }
          saveState(true);
        }
      },
      true
    );

    mainContainer.addEventListener(
      'toggle',
      (e) => {
        const el = e.target;
        if (!el || !el.dataset) return;
        if (el.matches('details[data-att-config]')) {
          attendanceConfigOpen[el.dataset.courseId] = el.open;
        } else if (el.matches('details[data-att-history]')) {
          attendanceHistoryOpen[el.dataset.courseId] = el.open;
        }
      },
      true
    );

    mainContainer.addEventListener('change', async (e) => {
      const target = e.target;

      if (target.classList.contains('planner-check')) {
        updatePlannerSummary();
        return;
      }

      if (target.id === 'screenshot-file-input') {
        const file = target.files?.[0];
        target.value = '';
        if (!file) return;
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (isPdf) runPdfImportOnNotes(file);
        else runOcrOnImageFile(file);
      } else if (target.id === 'att-schedule-pdf-input') {
        const file = target.files?.[0];
        target.value = '';
        if (file) handleSchedulePdfImport(null, file);
      } else if (target.id === 'att-screenshot-input') {
        const file = target.files?.[0];
        target.value = '';
        if (file) runAttendanceOcrOnImageFile(file, null);
      } else if (target.id === 'course-att-screenshot-input') {
        const file = target.files?.[0];
        const cId = target.dataset.courseId;
        target.value = '';
        if (file) runAttendanceOcrOnImageFile(file, cId);
      } else if (target.id === 'course-schedule-pdf-input') {
        const file = target.files?.[0];
        const cId = target.dataset.courseId;
        target.value = '';
        if (file) handleSchedulePdfImport(cId, file);
      } else if (target.id === 'import-json-input') {
        const file = target.files?.[0];
        target.value = '';
        await handleImportJson(file);
      } else if (target.dataset.action === 'map-schedule-import') {
        const row = target.closest('.schedule-preview-row');
        const checkbox = row && row.querySelector('input[type="checkbox"]');
        if (checkbox) {
          checkbox.disabled = !target.value;
          checkbox.checked = Boolean(target.value);
        }
      } else if (
        target.dataset.action === 'sched-period-start' ||
        target.dataset.action === 'sched-period-end' ||
        target.dataset.action === 'sched-row-start' ||
        target.dataset.action === 'sched-row-end'
      ) {
        if (!pendingScheduleImport) return;
        if (target.dataset.action === 'sched-period-start') {
          pendingScheduleImport.globalStart = target.value;
        } else if (target.dataset.action === 'sched-period-end') {
          pendingScheduleImport.globalEnd = target.value;
        } else {
          const idx = parseInt(target.dataset.idx, 10);
          pendingScheduleImport.rowDates = pendingScheduleImport.rowDates || {};
          const row = pendingScheduleImport.rowDates[idx] || {};
          if (target.dataset.action === 'sched-row-start') row.start = target.value;
          else row.end = target.value;
          pendingScheduleImport.rowDates[idx] = row;
        }
      } else if (target.dataset.action === 'toggle-schedule-custom-dates') {
        if (!pendingScheduleImport) return;
        pendingScheduleImport.customDates = target.checked;
        renderScheduleImportPreview();
      } else if (
        target.dataset.action === 'att-edit-start' ||
        target.dataset.action === 'att-edit-end' ||
        target.dataset.action === 'att-edit-range-start' ||
        target.dataset.action === 'att-edit-range-end'
      ) {
        const course = state.courses.find((c) => c.id === target.dataset.courseId);
        if (!course) return;
        course.attendance = course.attendance || {
          enabled: true,
          minPct: 80,
          attended: 0,
          held: 0,
          totalEstimated: null
        };
        const action = target.dataset.action;
        if (action === 'att-edit-start') {
          course.attendance.startDate = target.value || '';
        } else if (action === 'att-edit-end') {
          course.attendance.endDate = target.value || '';
        } else {
          const day = target.dataset.day;
          const idx = parseInt(target.dataset.idx, 10);
          const schedule = course.attendance.schedule || (course.attendance.schedule = {});
          if (schedule[day] && schedule[day][idx]) {
            if (action === 'att-edit-range-start') {
              schedule[day][idx].start = target.value;
            } else {
              schedule[day][idx].end = target.value;
            }
            const row = target.closest('.range-row');
            if (row) row.classList.toggle('is-invalid', !isValidScheduleInput(schedule[day][idx]));
            const editor = target.closest('.day-editor');
            const warning = editor && editor.querySelector('.range-warning');
            if (warning) {
              warning.hidden = !(schedule[day] || []).some((r) => !isValidScheduleInput(r));
            }
          }
        }
        saveState();
        refreshAttendanceComputedUi(target.dataset.courseId);
      } else if (
        target.dataset.action === 'edit-simulated-grade' ||
        target.dataset.action === 'edit-sub-simulated-grade'
      ) {
        const g = normalizeGrade(target.value);
        target.value = g !== null ? fmtGrade(g) : '';
      }
    });

    document.body.addEventListener('click', async (e) => {
      // Clic en botones rápidos de cantidad en el modal de subdivisión
      const quickBtn = e.target.closest('.quick-num-btn');
      if (quickBtn) {
        const count = parseInt(quickBtn.dataset.count, 10);
        const countInput = document.getElementById('subdivide-custom-count');
        const nameInput = document.getElementById('subdivide-base-name');
        if (countInput) countInput.value = count;
        document.querySelectorAll('.quick-num-btn').forEach((b) => b.classList.remove('active'));
        quickBtn.classList.add('active');
        const course = state.courses.find((c) => c.id === subdivideTarget.courseId);
        const unit = course?.units.find((u) => u.id === subdivideTarget.unitId);
        const ev = unit?.evals.find((item) => item.id === subdivideTarget.evalId);
        if (ev) {
          updateSubdividePreview(ev.weight, count, nameInput?.value.trim() || 'Control');
        }
        return;
      }

      // Clic en confirmar subdivisión
      if (e.target.id === 'confirm-subdivide-btn' || e.target.closest('#confirm-subdivide-btn')) {
        confirmSubdivideModal();
        return;
      }

      // Clic en el fondo oscuro para cerrar el modal
      if (e.target.id === 'subdivide-modal') {
        closeSubdivideModal();
        return;
      }

      const navEl = e.target.closest('[data-nav]');
      if (navEl) {
        navigateTo(navEl.dataset.nav, null);
        return;
      }

      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const courseId = btn.dataset.courseId;
      const course = state.courses.find((c) => c.id === courseId);

      switch (action) {
        case 'open-course-grades':
          navigateTo('promedios', courseId);
          break;

        case 'open-course-attendance':
          navigateTo('asistencias', courseId);
          break;

        case 'back-to-promedios':
          goBackToList('promedios');
          break;

        case 'toggle-course-edit':
          courseEditMode = !courseEditMode;
          renderAll();
          break;

        case 'toggle-eval-menu': {
          const target = document.getElementById(btn.dataset.target);
          if (!target) return;
          const willOpen = target.hidden;
          document.querySelectorAll('.ed-menu').forEach((menu) => {
            if (menu !== target) menu.hidden = true;
          });
          target.hidden = !willOpen;
          btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
          break;
        }

        case 'toggle-subnotes': {
          const target = document.getElementById(btn.dataset.target);
          if (!target) return;
          const willOpen = target.hidden;
          target.hidden = !willOpen;
          if (willOpen) openSubnotes.add(btn.dataset.target);
          else openSubnotes.delete(btn.dataset.target);
          btn.textContent = willOpen ? '−' : '+';
          btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
          break;
        }

        case 'confirm-simulated-grade': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          const ev = unit?.evals.find((item) => item.id === btn.dataset.evalId);
          if (!ev) return;
          const card = btn.closest('.ro-eval-card');
          const input = card?.querySelector('input[data-action="edit-simulated-grade"]');
          const g = normalizeGrade(input ? input.value : ev.simulatedGrade);
          if (g === null) return;
          ev.grade = g;
          ev.simulatedGrade = null;
          saveState();
          renderAll();
          break;
        }

        case 'discard-simulated-grade': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          const ev = unit?.evals.find((item) => item.id === btn.dataset.evalId);
          if (!ev) return;
          ev.simulatedGrade = null;
          saveState();
          renderAll();
          break;
        }

        case 'confirm-sub-simulated-grade': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          const ev = unit?.evals.find((item) => item.id === btn.dataset.evalId);
          const sub = ev?.subEvals?.find((item) => item.id === btn.dataset.subId);
          if (!sub) return;
          const row = btn.closest('.ro-subrow');
          const input = row?.querySelector('input[data-action="edit-sub-simulated-grade"]');
          const g = normalizeGrade(input ? input.value : sub.simulatedGrade);
          if (g === null) return;
          sub.grade = g;
          sub.simulatedGrade = null;
          saveState();
          renderAll();
          break;
        }

        case 'discard-sub-simulated-grade': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          const ev = unit?.evals.find((item) => item.id === btn.dataset.evalId);
          const sub = ev?.subEvals?.find((item) => item.id === btn.dataset.subId);
          if (!sub) return;
          sub.simulatedGrade = null;
          saveState();
          renderAll();
          break;
        }

        case 'back-to-asistencias':
          goBackToList('asistencias');
          break;

        case 'normalize-unit-weights': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          if (!unit || unit.evals.length === 0) return;
          const sum = unit.evals.reduce((acc, ev) => acc + (parseFloat(ev.weight) || 0), 0);
          if (sum > 0) {
            let running = 0;
            unit.evals.forEach((ev, idx) => {
              if (idx === unit.evals.length - 1) {
                ev.weight = Math.max(0, Math.round((100 - running) * 10) / 10);
              } else {
                const w = Math.round(((parseFloat(ev.weight) || 0) / sum) * 1000) / 10;
                ev.weight = w;
                running += w;
              }
            });
          } else {
            const eq = Math.round((100 / unit.evals.length) * 10) / 10;
            unit.evals.forEach((ev) => (ev.weight = eq));
          }
          saveState();
          renderAll();
          break;
        }

        case 'toggle-delete-promedios':
          isDeleteModePromedios = !isDeleteModePromedios;
          renderAll();
          break;

        case 'toggle-delete-asistencias':
          isDeleteModeAsistencias = !isDeleteModeAsistencias;
          renderAll();
          break;

        case 'delete-course':
          if (course && confirm(`¿Eliminar el ramo "${formatDisplayCourseName(course.name)}" definitivamente?`)) {
            state.courses = state.courses.filter((c) => c.id !== courseId);
            saveState();
            if (selectedCourseId === courseId) {
              navigateTo('promedios', null);
            } else {
              renderAll();
            }
          }
          break;

        case 'remove-attendance-from-list':
          if (course && confirm(`¿Quitar el ramo "${formatDisplayCourseName(course.name)}" de Control de Asistencias?`)) {
            course.attendance = course.attendance || {};
            course.attendance.enabled = false;
            saveState();
            renderAll();
          }
          break;

        case 'remove-attendance-only':
          if (course && confirm(`¿Quitar el ramo "${formatDisplayCourseName(course.name)}" de Control de Asistencias?`)) {
            course.attendance = course.attendance || {};
            course.attendance.enabled = false;
            saveState();
            navigateTo('asistencias', null);
          }
          break;

        case 'add-eval': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          if (!unit) return;
          const used = unit.evals.reduce((acc, ev) => acc + (parseFloat(ev.weight) || 0), 0);
          const rem = used < 100 ? Math.max(5, Math.round((100 - used) * 10) / 10) : 20;
          unit.evals.push({
            id: uid(),
            name: `Evaluación ${unit.evals.length + 1}`,
            date: '',
            weight: rem,
            grade: null
          });
          saveState();
          renderAll();
          break;
        }

        case 'delete-eval': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          if (!unit || unit.evals.length <= 1) return;
          const ev = unit.evals.find((e) => e.id === btn.dataset.evalId);
          if (confirm(`¿Eliminar la evaluación "${ev?.name || 'Evaluación'}"?`)) {
            unit.evals = unit.evals.filter((e) => e.id !== btn.dataset.evalId);
            saveState();
            renderAll();
          }
          break;
        }

        case 'open-subdivide-modal':
          openSubdivideModal(btn.dataset.courseId, btn.dataset.unitId, btn.dataset.evalId);
          break;

        case 'close-subdivide-modal':
          closeSubdivideModal();
          break;

        case 'add-subeval': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          const ev = unit?.evals.find((e) => e.id === btn.dataset.evalId);
          if (!ev) return;
          if (!Array.isArray(ev.subEvals)) ev.subEvals = [];
          ev.subEvals.push({
            id: uid(),
            name: nextSubEvalName(ev),
            grade: null
          });
          saveState();
          renderAll();
          break;
        }

        case 'delete-subeval': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          const ev = unit?.evals.find((e) => e.id === btn.dataset.evalId);
          if (!ev || !ev.subEvals) return;
          const sub = ev.subEvals.find((s) => s.id === btn.dataset.subId);
          if (sub && sub.grade !== null) {
            if (!confirm(`¿Eliminar la sub-nota "${sub.name}" que ya tiene nota ${sub.grade}?`)) {
              return;
            }
          }
          ev.subEvals = ev.subEvals.filter((s) => s.id !== btn.dataset.subId);
          if (ev.subEvals.length === 0) {
            delete ev.subEvals;
          }
          saveState();
          renderAll();
          break;
        }

        case 'add-unit': {
          if (!course) return;
          const n = course.units.length + 1;
          const newWeight = Math.round(100 / n);
          course.units.forEach((u) => (u.weight = newWeight));
          course.units.push({
            id: uid(),
            name: `Unidad ${n}`,
            weight: 100 - newWeight * (n - 1),
            exigible: true,
            evals: [
              { id: uid(), name: 'Evaluación 1', date: '', weight: 50, grade: null },
              { id: uid(), name: 'Evaluación 2', date: '', weight: 50, grade: null }
            ]
          });
          saveState();
          renderAll();
          break;
        }

        case 'delete-unit': {
          const unit = course?.units.find((u) => u.id === btn.dataset.unitId);
          if (!course || course.units.length <= 1 || !unit) return;
          if (confirm(`¿Eliminar la unidad "${unit.name}" y todas sus evaluaciones?`)) {
            course.units = course.units.filter((u) => u.id !== btn.dataset.unitId);
            if (course.units.length === 1) course.units[0].weight = 100;
            saveState();
            renderAll();
          }
          break;
        }

        case 'toggle-acum':
          if (!course) return;
          course.acumOpcional = course.acumOpcional || { enabled: false, weight: 30, grade: null };
          course.acumOpcional.enabled = !course.acumOpcional.enabled;
          saveState();
          renderAll();
          break;

        case 'toggle-attendance':
          if (!course) return;
          course.attendance = course.attendance || {
            enabled: false,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          course.attendance.enabled = !course.attendance.enabled;
          saveState();
          renderAll();
          break;

        case 'toggle-passmark':
          if (!course) return;
          course.passMark = course.passMark === 4.0 ? 3.95 : 4.0;
          saveState();
          renderAll();
          break;

        case 'att-present':
          if (!course) return;
          course.attendance = course.attendance || {
            enabled: true,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          {
            const dateInput = document.querySelector(
              `input[data-action="att-session-date"][data-course-id="${course.id}"]`
            );
            const date = (dateInput && dateInput.value) || todayIso();
            addAttendanceRecord(course.attendance, 'present', date);
          }
          saveState();
          refreshAttendanceUi(course.id);
          break;

        case 'att-absent':
          if (!course) return;
          course.attendance = course.attendance || {
            enabled: true,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          {
            const dateInput = document.querySelector(
              `input[data-action="att-session-date"][data-course-id="${course.id}"]`
            );
            const date = (dateInput && dateInput.value) || todayIso();
            addAttendanceRecord(course.attendance, 'absent', date);
          }
          saveState();
          refreshAttendanceUi(course.id);
          break;

        case 'delete-att-record':
          if (!course || !course.attendance) return;
          removeAttendanceRecord(course.attendance, btn.dataset.recordId);
          saveState();
          refreshAttendanceUi(course.id);
          break;

        case 'att-catchup-mark': {
          if (!course) return;
          course.attendance = course.attendance || {
            enabled: true,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          addAttendanceRecord(
            course.attendance,
            btn.dataset.status === 'absent' ? 'absent' : 'present',
            btn.dataset.date,
            uid(),
            btn.dataset.start || '',
            btn.dataset.end || ''
          );
          saveState();
          refreshAttendanceUi(course.id);
          break;
        }

        case 'toggle-manual-schedule':
          manualScheduleOpen = !manualScheduleOpen;
          renderAll();
          break;

        case 'set-import-tab':
          importTab = btn.dataset.tab === 'texto' ? 'texto' : 'captura';
          renderAll();
          break;

        case 'toggle-day-chip': {
          if (!course) return;
          const day = btn.dataset.day;
          course.attendance = course.attendance || {
            enabled: true,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          course.attendance.schedule = course.attendance.schedule || {};
          if (course.attendance.schedule[day]) {
            delete course.attendance.schedule[day];
          } else {
            course.attendance.schedule[day] = [{ start: '08:30', end: '09:30' }];
          }
          saveState();
          refreshAttendanceUi(course.id);
          break;
        }

        case 'att-add-range': {
          if (!course) return;
          const day = btn.dataset.day;
          course.attendance = course.attendance || {
            enabled: true,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          course.attendance.schedule = course.attendance.schedule || {};
          const list = course.attendance.schedule[day] || (course.attendance.schedule[day] = []);
          const last = list[list.length - 1];
          const lastEnd =
            last && typeof last === 'object'
              ? typeof last.end === 'number'
                ? last.end
                : parseTimeToMinutes(last.end)
              : null;
          const start = lastEnd !== null ? lastEnd + 10 : 510;
          list.push({ start: minutesToTime(start), end: minutesToTime(start + 60) });
          saveState();
          refreshAttendanceUi(course.id);
          break;
        }

        case 'att-remove-range': {
          if (!course) return;
          const day = btn.dataset.day;
          const idx = parseInt(btn.dataset.idx, 10);
          course.attendance = course.attendance || {
            enabled: true,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          const schedule = course.attendance.schedule || {};
          if (schedule[day]) {
            schedule[day].splice(idx, 1);
            if (schedule[day].length === 0) delete schedule[day];
          }
          saveState();
          refreshAttendanceUi(course.id);
          break;
        }

        case 'toggle-schedule-import-all':
          if (!pendingScheduleImport) break;
          pendingScheduleImport.showAll = !pendingScheduleImport.showAll;
          renderScheduleImportPreview();
          break;

        case 'apply-schedule-import': {
          if (!pendingScheduleImport) break;
          const pending = pendingScheduleImport;
          const { courseId, parsed } = pending;
          const focusCourse = courseId
            ? state.courses.find((c) => c.id === courseId)
            : null;
          const selectedRows = [];
          parsed.forEach((pc, i) => {
            const checkbox = document.getElementById(`sched-import-${i}`);
            if (!checkbox || !checkbox.checked) return;
            const select = document.querySelector(
              `select[data-action="map-schedule-import"][data-idx="${i}"]`
            );
            let target = null;
            if (select && select.value) {
              target = state.courses.find((c) => c.id === select.value);
            } else if (focusCourse && normalizeMatchKey(focusCourse.name) === pc.key) {
              target = focusCourse;
            } else {
              target = state.courses.find((c) => normalizeMatchKey(c.name) === pc.key);
            }
            if (target) selectedRows.push({ pc, i, target });
          });
          if (selectedRows.length === 0) {
            showCloudBanner('Marca al menos un ramo para aplicar el horario.', 'warn');
            break;
          }

          const periodStart = pending.globalStart || '';
          const periodEnd = pending.globalEnd || '';
          let dateError = '';
          const plans = selectedRows.map(({ pc, i, target }) => {
            const ownStartEl = pending.customDates
              ? document.querySelector(`input[data-action="sched-row-start"][data-idx="${i}"]`)
              : null;
            const ownEndEl = pending.customDates
              ? document.querySelector(`input[data-action="sched-row-end"][data-idx="${i}"]`)
              : null;
            const start = (ownStartEl && ownStartEl.value) || periodStart;
            const end = (ownEndEl && ownEndEl.value) || periodEnd;
            if ((start && !end) || (!start && end)) {
              dateError = 'Completa la fecha de inicio y fin del período.';
            } else if (start && end && start > end) {
              dateError = 'La fecha de inicio del período no puede ser posterior al fin.';
            }
            return { pc, target, start, end };
          });
          if (dateError) {
            showCloudBanner(dateError, 'warn');
            break;
          }

          const appliedTargets = new Set();
          plans.forEach(({ pc, target, start, end }) => {
            target.attendance = target.attendance || {
              enabled: true,
              minPct: 80,
              attended: 0,
              held: 0,
              totalEstimated: null
            };
            // Aplicar un horario implica querer controlar la asistencia de ese
            // ramo: si no se activa, el ramo queda fuera de la lista.
            target.attendance.enabled = true;
            target.attendance.schedule = {};
            SCHEDULE_DAYS.forEach(({ key }) => {
              const ranges = pc.days[key];
              if (ranges && ranges.length > 0) {
                target.attendance.schedule[key] = ranges.map(([start, end]) => ({
                  start,
                  end
                }));
              }
            });
            if (start && end) {
              target.attendance.startDate = start;
              target.attendance.endDate = end;
            }
            if (pc.room && !target.room) target.room = pc.room;
            appliedTargets.add(target.id);
          });
          pendingScheduleImport = null;
          const previewEl = document.getElementById('schedule-import-preview');
          if (previewEl) {
            previewEl.hidden = true;
            previewEl.style.display = 'none';
            previewEl.innerHTML = '';
          }
          const statusEl = document.getElementById('schedule-import-status');
          if (statusEl) {
            statusEl.textContent = '';
            statusEl.hidden = true;
            statusEl.style.display = 'none';
          }
          saveState();
          const applied = appliedTargets.size;
          showCloudBanner(
            `Horario aplicado a ${applied} ramo${applied === 1 ? '' : 's'}.`,
            'ok'
          );
          if (courseId) refreshAttendanceUi(courseId);
          else renderAll();
          break;
        }

        case 'discard-schedule-import': {
          pendingScheduleImport = null;
          const previewEl = document.getElementById('schedule-import-preview');
          if (previewEl) {
            previewEl.hidden = true;
            previewEl.style.display = 'none';
            previewEl.innerHTML = '';
          }
          const statusEl = document.getElementById('schedule-import-status');
          if (statusEl) {
            statusEl.textContent = '';
            statusEl.hidden = true;
            statusEl.style.display = 'none';
          }
          break;
        }

        case 'apply-selected-attendance':
        case 'apply-detected-attendance': {
          const selectEl = btn.dataset.selectId ? document.getElementById(btn.dataset.selectId) : null;
          const courseId = selectEl ? selectEl.value : btn.dataset.courseId;
          const targetCourse = state.courses.find((c) => c.id === courseId);
          if (!targetCourse) return;
          const att = parseInt(btn.dataset.att, 10);
          const held = parseInt(btn.dataset.held, 10);
          const min = parseInt(btn.dataset.min, 10);

          targetCourse.attendance = targetCourse.attendance || {
            enabled: true,
            minPct: 80,
            attended: 0,
            held: 0,
            totalEstimated: null
          };
          targetCourse.attendance.enabled = true;
          let dateRecords = [];
          try {
            const parsedDates = JSON.parse(btn.dataset.dates || '[]');
            if (Array.isArray(parsedDates)) {
              dateRecords = parsedDates
                .map((entry) => {
                  const iso = dmyToIso(entry && entry.date);
                  if (!iso) return null;
                  return {
                    id: uid(),
                    date: iso,
                    status: String(entry.status || '').toLowerCase().includes('ausente')
                      ? 'absent'
                      : 'present',
                    createdAt: new Date().toISOString()
                  };
                })
                .filter(Boolean);
            }
          } catch {
            dateRecords = [];
          }
          if (dateRecords.length > 0) {
            const present = dateRecords.filter((record) => record.status === 'present').length;
            const targetAttended = isNaN(att) ? present : att;
            const targetHeld = isNaN(held) ? dateRecords.length : held;
            targetCourse.attendance.records = dateRecords;
            targetCourse.attendance.recordBase = {
              attended: Math.max(0, targetAttended - present),
              held: Math.max(0, targetHeld - dateRecords.length)
            };
            syncAttendanceCounters(targetCourse.attendance);
          } else {
            if (!isNaN(att)) targetCourse.attendance.attended = att;
            if (!isNaN(held)) targetCourse.attendance.held = held;
          }
          if (!isNaN(min) && min >= 50 && min <= 100) targetCourse.attendance.minPct = min;

          saveState();
          renderAll();
          alert(`¡Asistencia de "${formatDisplayCourseName(targetCourse.name)}" actualizada con éxito (${targetCourse.attendance.attended}/${targetCourse.attendance.held} clases)!`);
          break;
        }

        case 'paste-attendance-text': {
          try {
            const text = await navigator.clipboard.readText();
            if (text && text.trim()) {
              const detected = extractAttendanceData(text, null, state.courses);
              const statusEl = document.getElementById('att-ocr-status');
              const previewEl = document.getElementById('att-ocr-preview');
              if (detected.length === 0) {
                alert('No se detectaron datos claros de asistencia en el portapapeles.');
              } else {
                if (statusEl) {
                  statusEl.hidden = false;
                  statusEl.style.display = 'block';
                  statusEl.textContent = `Texto analizado: se detectó asistencia para ${detected.length} ramo(s):`;
                }
                if (previewEl) {
                  previewEl.hidden = false;
                  previewEl.style.display = 'block';
                  previewEl.innerHTML = `
                    <div style="font-weight:600; color:var(--red); font-size:0.86rem; margin-bottom:0.6rem;">
                      Asistencia detectada del texto:
                    </div>
                    <div style="display:flex; flex-direction:column; gap:0.65rem; width:100%; max-width:100%;">
                      ${detected
                        .map(
                          (d, idx) => `
                          <div class="att-result-card">
                            <div class="att-result-header">
                              <div style="margin-bottom:0.25rem;">
                                ${d.courseCode ? `<strong style="color:var(--red);">${escapeHtml(d.courseCode)}</strong> · ` : ''}
                                <strong>${escapeHtml(formatDisplayCourseName(d.course.name))}</strong>: <strong>${d.attended}</strong> asistidas de <strong>${d.held}</strong> realizadas · <strong>${d.pct}%</strong>
                                <span style="color:var(--text-muted); font-size:0.72rem;">(Mín ${d.minPct}%)</span>
                              </div>
                            </div>
                            <div class="att-result-assign-box">
                              <label class="att-result-label">Asignar al ramo:</label>
                              <div class="att-result-actions">
                                <select id="att-paste-select-${idx}" class="att-result-select">
                                  ${state.courses.map((c) => `<option value="${c.id}" ${c.id === d.course.id ? 'selected' : ''}>${escapeHtml(formatDisplayCourseName(c.name))}</option>`).join('')}
                                </select>
                                <button type="button" class="btn btn-sm btn-red att-result-btn" data-action="apply-selected-attendance" data-select-id="att-paste-select-${idx}" data-att="${d.attended}" data-held="${d.held}" data-min="${d.minPct}" data-dates="${escapeHtml(JSON.stringify(d.classDates || []))}">Aplicar Asistencia</button>
                              </div>
                            </div>
                          </div>
                        `
                        )
                        .join('')}
                    </div>
                  `;
                }
              }
            } else {
              alert('El portapapeles está vacío.');
            }
          } catch {
            alert('No se pudo acceder al portapapeles.');
          }
          break;
        }

        case 'paste-clipboard': {
          try {
            const text = await navigator.clipboard.readText();
            if (text && text.trim()) {
              const ta = document.getElementById('import-textarea');
              if (ta) ta.value = text;
              updateImportPreview(text);
            } else {
              alert('El portapapeles está vacío. Toca el cuadro de texto y selecciona "Pegar".');
            }
          } catch {
            alert('Toca dentro del cuadro de texto y selecciona "Pegar".');
          }
          break;
        }

        case 'load-sample-1': {
          const sample = `MODULO I DE INTEGRACION DE COMPETENCIAS PSICOLOGICAS: INVESTIGACION
Tipo\tCalidad\tFecha de Prueba\tPorcentaje\tProrroga\tNota
Informe de investigación\tObligatoria\t11/12/2026\t25
Laboratorio\tObligatoria\t02/10/2026\t10\t\t6.5\t0.650
Laboratorio\tObligatoria\t23/10/2026\t30
Presentación oral\tObligatoria\t04/12/2026\t35`;
          const ta = document.getElementById('import-textarea');
          if (ta) ta.value = sample;
          updateImportPreview(sample);
          break;
        }

        case 'load-sample-2': {
          const sample = `FUNDAMENTOS DE PSICOTERAPIA I
Area\tEvaluación\tTipo\tCalidad\tFecha de Prueba\tPorcentaje\tProrroga\tNota
PSICOTERAPIA COGNITIVO CONDUCTUAL\tEXIGIBLE\t50
Evaluación 1\tPrueba escrita\tObligatoria\t10/12/2026\t40
Evaluación 2\tInforme de caso\tObligatoria\t03/12/2026\t30
Evaluación 3\tRole playing\tObligatoria\t04/12/2026\t20
Evaluación 4\tSimulación de situación práctica\tObligatoria\t26/11/2026\t10
Evaluación 5\tExamen escrito\tAcum.Opcional\t25/11/2026\t30
PSICOTERAPIA PSICOANALÍTICA\tEXIGIBLE\t50
Evaluación 1\tPrueba escrita\tObligatoria\t29/10/2026\t40
Evaluación 2\tInforme de caso\tObligatoria\t30/10/2026\t30
Evaluación 3\tRole playing\tObligatoria\t30/10/2026\t20
Evaluación 4\tSimulación de situación práctica\tObligatoria\t15/10/2026\t10
Evaluación 5\tExamen escrito\tAcum.Opcional\t15/12/2026\t30
Asistencia\tEXIGIBLE\tRequisito de aprobación
Evaluación 1\tAsistencia\tObligatoria\t01/01/1880\t80% mínimo\t%`;
          const ta = document.getElementById('import-textarea');
          if (ta) ta.value = sample;
          updateImportPreview(sample);
          break;
        }

        case 'export-data': {
          const dataStr = JSON.stringify(state, null, 2);
          const blob = new Blob([dataStr], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `notas-utalca-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          showCloudBanner('Respaldo descargado.', 'ok', 2000);
          break;
        }

        case 'open-semester-form':
          semesterFormMode = 'new';
          semesterFormDraft = suggestNewSemester();
          semesterMoveMode = false;
          semesterImportTargetId = null;
          semesterImportCourses = [];
          semesterImportText = '';
          semesterBatchMode = false;
          semesterBatchGroups = [];
          semesterBatchText = '';
          renderAll();
          break;

        case 'edit-semester': {
          const id = btn.dataset.semesterId;
          const semester = allSemesters().find((item) => item.id === id);
          if (!semester) break;
          semesterFormMode = id;
          semesterFormDraft = {
            name: semester.name,
            startDate: semester.startDate,
            endDate: semester.endDate
          };
          semesterMoveMode = false;
          semesterImportTargetId = null;
          semesterImportCourses = [];
          semesterImportText = '';
          semesterBatchMode = false;
          semesterBatchGroups = [];
          semesterBatchText = '';
          renderAll();
          break;
        }

        case 'cancel-semester-form':
          semesterFormMode = null;
          semesterFormDraft = null;
          renderAll();
          break;

        case 'save-semester': {
          const nameEl = document.getElementById('semester-form-name');
          const startEl = document.getElementById('semester-form-start');
          const endEl = document.getElementById('semester-form-end');
          const name = (nameEl && nameEl.value ? nameEl.value : '').trim();
          const startDate = (startEl && startEl.value) || '';
          const endDate = (endEl && endEl.value) || '';
          if (
            !name ||
            !parseIsoDate(startDate) ||
            !parseIsoDate(endDate) ||
            endDate < startDate
          ) {
            showCloudBanner('Revisa el nombre y las fechas del semestre.', 'warn');
            break;
          }
          const duplicate = allSemesters().some(
            (semester) =>
              semester.id !== semesterFormMode &&
              semester.name.trim().toLowerCase() === name.toLowerCase()
          );
          if (duplicate) {
            showCloudBanner('Ya existe un semestre con ese nombre.', 'warn');
            break;
          }
          if (semesterFormMode === 'new') {
            createSemester(name, startDate, endDate);
            semesterFormMode = null;
            semesterFormDraft = null;
            saveState();
            showCloudBanner(`Semestre ${name} creado.`, 'ok');
            navigateTo('home');
          } else if (semesterFormMode) {
            updateSemesterMeta(semesterFormMode, {
              name,
              startDate,
              endDate
            });
            semesterFormMode = null;
            semesterFormDraft = null;
            saveState();
            showCloudBanner('Semestre actualizado.', 'ok');
            renderAll();
          }
          break;
        }

        case 'activate-semester': {
          const id = btn.dataset.semesterId;
          const target = allSemesters().find((item) => item.id === id);
          if (!target) break;
          if (activateSemesterById(id)) {
            saveState();
            showCloudBanner(`Semestre ${target.name} abierto.`, 'ok');
            navigateTo('home');
          }
          break;
        }

        case 'delete-semester': {
          const id = btn.dataset.semesterId;
          const target = state.semesterArchives.find((item) => item.id === id);
          if (!target) break;
          if (
            confirm(
              `¿Eliminar el semestre ${target.name} y sus ${target.courses.length} ramo${
                target.courses.length === 1 ? '' : 's'
              }?`
            )
          ) {
            deleteSemesterArchive(id);
            saveState();
            renderAll();
            showCloudBanner('Semestre eliminado.', 'ok');
          }
          break;
        }

        case 'split-semester-courses': {
          const changed = splitCoursesIntoInferredSemesters();
          state.semesterSplitVersion = SEMESTER_SPLIT_VERSION;
          if (changed) {
            autoActivateSemesterForToday();
            saveState();
            renderAll();
            showCloudBanner('Ramos separados por su fecha de semestre.', 'ok');
          } else {
            showCloudBanner('No hay ramos con fechas de otro semestre.', 'warn');
          }
          break;
        }

        case 'create-missing-semester': {
          const name = (btn.dataset.name || '').trim();
          const startDate = btn.dataset.start || '';
          const endDate = btn.dataset.end || '';
          if (!name || !parseIsoDate(startDate) || !parseIsoDate(endDate)) break;
          const exists = allSemesters().some(
            (semester) => semester.name.trim().toLowerCase() === name.toLowerCase()
          );
          if (exists) {
            showCloudBanner('Ese semestre ya existe.', 'warn');
            break;
          }
          const archive = createSemesterArchive(name, startDate, endDate);
          semesterImportTargetId = archive.id;
          semesterImportCourses = [];
          semesterImportText = '';
          saveState();
          renderAll();
          showCloudBanner(
            `Semestre ${name} creado. Pega sus ramos aquí abajo para cargarlos.`,
            'ok',
            6000
          );
          break;
        }

        case 'recover-backup-semester': {
          const name = (btn.dataset.semesterName || '').trim();
          const backup = readBackup();
          const source = listBackupSemesters(backup).find(
            (semester) => semester.name === name
          );
          if (!source) {
            showCloudBanner('Esa copia del semestre ya no está disponible.', 'warn');
            break;
          }
          const courses = normalizeCourses(source.courses);
          const current = allSemesters().find(
            (semester) => semester.name.trim().toLowerCase() === name.toLowerCase()
          );
          if (current) {
            let added = 0;
            let skipped = 0;
            if (current.active) {
              courses.forEach((course) => {
                if (findCourseForSync(state.courses, course)) {
                  skipped += 1;
                } else {
                  state.courses.push(course);
                  added += 1;
                }
              });
            } else {
              const result = addCoursesToSemesterArchive(current.id, courses);
              added = result.added;
              skipped = result.skipped;
            }
            if (added === 0) {
              showCloudBanner('La copia no tiene ramos nuevos para agregar.', 'warn');
              break;
            }
            saveState();
            renderAll();
            showCloudBanner(
              `${added} ramo${added === 1 ? '' : 's'} recuperado${added === 1 ? '' : 's'} en ${current.name}.` +
                (skipped > 0 ? ` ${skipped} ya existía${skipped === 1 ? '' : 'n'}.` : ''),
              'ok',
              6000
            );
            break;
          }
          const meta = normalizeSemesterMeta(source, suggestSemesterForDate(todayIso()));
          const existingIds = new Set(allSemesters().map((semester) => semester.id));
          if (existingIds.has(meta.id)) meta.id = uid();
          state.semesterArchives.unshift({ ...meta, courses });
          saveState();
          renderAll();
          showCloudBanner(
            `Semestre ${name} recuperado con ${courses.length} ramo${courses.length === 1 ? '' : 's'}.`,
            'ok',
            6000
          );
          break;
        }

        case 'expediente-tab':
          expedienteTab = btn.dataset.tab === 'malla' ? 'malla' : 'semestres';
          if (expedienteTab === 'semestres') {
            mallaImportOpen = false;
            plannerOpen = false;
          }
          renderAll();
          break;

        case 'open-malla-import':
          expedienteTab = 'malla';
          mallaImportOpen = true;
          plannerOpen = false;
          mallaDraftName = state.curriculum ? state.curriculum.name : 'Mi carrera';
          mallaDraftUniversity = state.curriculum ? state.curriculum.university : '';
          mallaDraftBase = state.curriculum ? state.curriculum.creditsBase : 0;
          mallaDraftText = state.curriculum ? state.curriculum.sourceText : '';
          renderAll();
          if (mallaDraftText.trim()) updateMallaImportPreview(mallaDraftText);
          break;

        case 'close-malla-import':
          mallaImportOpen = false;
          renderAll();
          break;

        case 'save-malla': {
          const nameEl = document.getElementById('malla-form-name');
          const universityEl = document.getElementById('malla-form-university');
          const baseEl = document.getElementById('malla-form-base');
          const textEl = document.getElementById('malla-form-text');
          const name = ((nameEl && nameEl.value) || 'Mi carrera').trim();
          const university = ((universityEl && universityEl.value) || '').trim();
          const base = Math.max(0, parseInt(baseEl && baseEl.value, 10) || 0);
          const text = (textEl && textEl.value) || '';
          let levels = null;
          let sourceText = '';

          if (text.trim()) {
            const parsed = UtalcaParser.parseCurriculum(text);
            if (!parsed.courseCount) {
              showCloudBanner(
                'No se detectaron ramos. Revisa que la malla tenga Nivel, Asignatura y Créditos.',
                'warn',
                5000
              );
              break;
            }
            levels = parsed.levels;
            sourceText = text;
          } else if (state.curriculum) {
            levels = state.curriculum.levels;
            sourceText = state.curriculum.sourceText || '';
          }

          if (!levels || levels.length === 0) {
            showCloudBanner('Pega la malla antes de guardar.', 'warn');
            break;
          }

          const curriculum = normalizeCurriculum({
            name,
            university,
            creditsBase: base,
            levels,
            sourceText,
            importedAt: new Date().toISOString()
          });
          state.curriculum = curriculum;
          saveState();
          mallaImportOpen = false;
          renderAll();
          showCloudBanner(
            `Malla guardada: ${curriculum.levels.length} niveles · ${curriculum.courseCount} ramos · ${curriculum.totalCredits} créditos.`,
            'ok',
            6000
          );
          break;
        }

        case 'open-planner':
          expedienteTab = 'malla';
          plannerOpen = true;
          mallaImportOpen = false;
          renderAll();
          break;

        case 'close-planner':
          plannerOpen = false;
          renderAll();
          break;

        case 'create-planned-semester': {
          if (!state.curriculum) {
            showCloudBanner('Primero importa tu malla.', 'warn');
            break;
          }
          const checked = Array.from(
            document.querySelectorAll('.planner-check:checked')
          );
          if (checked.length === 0) {
            showCloudBanner('Selecciona al menos un ramo.', 'warn');
            break;
          }
          const meta = nextSemesterMeta(latestPastSemester());
          const mallaById = new Map(
            allCurriculumCourses().map((course) => [course.id, course])
          );
          const courses = [];
          const seen = new Set();
          checked.forEach((input) => {
            const malla = mallaById.get(input.dataset.mallaId);
            if (!malla || seen.has(malla.id)) return;
            seen.add(malla.id);
            courses.push(
              createCourseFromMalla(
                malla,
                meta.name,
                input.dataset.plannerKind === 'retake' ||
                  input.dataset.retake === '1'
              )
            );
          });
          if (courses.length === 0) {
            showCloudBanner('No se pudieron armar los ramos seleccionados.', 'warn');
            break;
          }

          const existing = allSemesters().find(
            (semester) => semester.name === meta.name
          );
          let added = 0;
          let skipped = 0;
          if (existing) {
            const result = existing.active
              ? addCoursesToCourseList(state.courses, courses)
              : addCoursesToSemesterArchive(existing.id, courses);
            added = result.added;
            skipped = result.skipped;
          } else if (semesterContainsDate(meta, todayIso())) {
            createSemester(meta.name, meta.startDate, meta.endDate);
            state.courses = normalizeCourses(courses);
            added = courses.length;
          } else {
            state.semesterArchives.unshift({
              id: uid(),
              name: meta.name,
              startDate: meta.startDate,
              endDate: meta.endDate,
              courses: normalizeCourses(courses)
            });
            added = courses.length;
          }

          if (added === 0 && skipped > 0) {
            showCloudBanner(
              `Esos ${skipped} ramo${skipped === 1 ? '' : 's'} ya estaban en ${meta.name}.`,
              'warn'
            );
            break;
          }

          plannerOpen = false;
          saveState();
          renderAll();
          showCloudBanner(
            `Semestre ${meta.name} creado con ${added} ramo${added === 1 ? '' : 's'}.` +
              (skipped > 0
                ? ` ${skipped} ya existía${skipped === 1 ? '' : 'n'}.`
                : ''),
            'ok',
            6000
          );
          navigateTo('semestres');
          break;
        }

        case 'open-move-semester':
          semesterMoveMode = true;
          semesterFormMode = null;
          semesterFormDraft = null;
          semesterImportTargetId = null;
          semesterImportCourses = [];
          semesterImportText = '';
          semesterBatchMode = false;
          semesterBatchGroups = [];
          semesterBatchText = '';
          renderAll();
          break;

        case 'cancel-move-semester':
          semesterMoveMode = false;
          renderAll();
          break;

        case 'open-semester-import': {
          const id = btn.dataset.semesterId;
          const target = state.semesterArchives.find((semester) => semester.id === id);
          if (!target) break;
          semesterImportTargetId = id;
          semesterImportCourses = [];
          semesterImportText = '';
          semesterFormMode = null;
          semesterFormDraft = null;
          semesterMoveMode = false;
          semesterBatchMode = false;
          semesterBatchGroups = [];
          semesterBatchText = '';
          renderAll();
          break;
        }

        case 'cancel-semester-import':
          semesterImportTargetId = null;
          semesterImportCourses = [];
          semesterImportText = '';
          renderAll();
          break;

        case 'save-semester-import': {
          const target = state.semesterArchives.find(
            (semester) => semester.id === semesterImportTargetId
          );
          if (!target || semesterImportCourses.length === 0) {
            showCloudBanner('Pega al menos un ramo antes de guardar.', 'warn');
            break;
          }
          const { added, skipped } = addCoursesToSemesterArchive(
            target.id,
            semesterImportCourses
          );
          if (added === 0 && skipped > 0) {
            showCloudBanner(
              `Esos ${skipped} ramo${skipped === 1 ? '' : 's'} ya estaban en ${target.name}.`,
              'warn'
            );
            break;
          }
          const summary =
            `${added} ramo${added === 1 ? '' : 's'} guardado${added === 1 ? '' : 's'} en ${target.name}.` +
            (skipped > 0 ? ` ${skipped} ya existía${skipped === 1 ? '' : 'n'}.` : '');
          semesterImportTargetId = null;
          semesterImportCourses = [];
          semesterImportText = '';
          saveState();
          renderAll();
          showCloudBanner(summary, 'ok', 6000);
          break;
        }

        case 'open-semester-batch':
          semesterBatchMode = true;
          semesterBatchGroups = [];
          semesterBatchText = '';
          semesterFormMode = null;
          semesterFormDraft = null;
          semesterMoveMode = false;
          semesterImportTargetId = null;
          semesterImportCourses = [];
          semesterImportText = '';
          renderAll();
          break;

        case 'cancel-semester-batch':
          semesterBatchMode = false;
          semesterBatchGroups = [];
          semesterBatchText = '';
          renderAll();
          break;

        case 'save-semester-batch': {
          const groups = semesterBatchGroups.filter(
            (group) => Array.isArray(group.courses) && group.courses.length > 0
          );
          if (groups.length === 0) {
            showCloudBanner('Pega el historial antes de agregar semestres.', 'warn');
            break;
          }
          const results = [];
          groups.forEach((group) => {
            const courseKey = (course) =>
              String(course.code || '').toUpperCase() ||
              normalizeMatchKey(course.name);
            const groupKeys = new Set(group.courses.map(courseKey));
            const overlapThreshold = Math.max(1, Math.ceil(group.courses.length * 0.7));
            const samePeriodCandidate = allSemesters()
              .filter(
                (semester) =>
                  semester.name !== group.name &&
                  semester.startDate === group.startDate &&
                  semester.endDate === group.endDate &&
                  Array.isArray(semester.courses)
              )
              .map((semester) => ({
                semester,
                overlap: semester.courses.filter((course) =>
                  groupKeys.has(courseKey(course))
                ).length
              }))
              .sort((a, b) => b.overlap - a.overlap)[0];
            let renamedFrom = '';
            if (
              samePeriodCandidate &&
              samePeriodCandidate.overlap >= overlapThreshold
            ) {
              renamedFrom = samePeriodCandidate.semester.name;
              updateSemesterMeta(samePeriodCandidate.semester.id, {
                name: group.name,
                startDate: group.startDate,
                endDate: group.endDate
              });
            }

            const existing = allSemesters().find(
              (semester) => semester.name === group.name
            );
            if (existing) {
              const result = existing.active
                ? addCoursesToCourseList(state.courses, group.courses)
                : addCoursesToSemesterArchive(existing.id, group.courses);
              results.push({ name: group.name, ...result, existed: true, renamedFrom });
              return;
            }
            const courses = normalizeCourses(group.courses);
            state.semesterArchives.unshift({
              id: uid(),
              name: group.name,
              startDate: group.startDate,
              endDate: group.endDate,
              courses
            });
            results.push({
              name: group.name,
              added: courses.length,
              skipped: 0,
              existed: false,
              renamedFrom
            });
          });

          const addedTotal = results.reduce((total, item) => total + item.added, 0);
          const skippedTotal = results.reduce((total, item) => total + item.skipped, 0);
          const renamedTotal = results.filter((item) => item.renamedFrom).length;
          if (addedTotal === 0 && renamedTotal === 0) {
            showCloudBanner('Esos semestres ya tenían todos sus ramos.', 'warn');
            break;
          }

          const importedCodes = new Set(
            groups.flatMap((group) =>
              group.courses
                .map((course) => String(course.code || '').toUpperCase())
                .filter(Boolean)
            )
          );
          const repeated = allSemesters()
            .filter(
              (semester) =>
                !groups.some((group) => group.name === semester.name) &&
                Array.isArray(semester.courses) &&
                semester.courses.some((course) =>
                  importedCodes.has(String(course.code || '').toUpperCase())
                )
            )
            .map((semester) => semester.name);

          const summary = results
            .filter((item) => item.added > 0 || item.renamedFrom)
            .map((item) => {
              const name = item.renamedFrom
                ? `${item.renamedFrom} → ${item.name}`
                : item.name;
              const added =
                item.added > 0
                  ? ` (${item.added} ramo${item.added === 1 ? '' : 's'})`
                  : '';
              return `${name}${added}`;
            })
            .join(' · ');
          const repeatedNote =
            repeated.length > 0
              ? ` Revisa ${repeated.join(', ')}: tiene ramos repetidos.`
              : '';

          semesterBatchMode = false;
          semesterBatchGroups = [];
          semesterBatchText = '';
          saveState();
          renderAll();
          showCloudBanner(
            `Semestres ${addedTotal > 0 ? 'agregados' : 'actualizados'}: ${summary}.` +
              (addedTotal > 0 && skippedTotal > 0
                ? ` ${skippedTotal} ramo${skippedTotal === 1 ? '' : 's'} ya existía${skippedTotal === 1 ? '' : 'n'}.`
                : '') +
              repeatedNote,
            'ok',
            9000
          );
          break;
        }

        case 'select-all-move-courses': {
          const boxes = Array.from(document.querySelectorAll('.semester-move-course'));
          const allChecked = boxes.length > 0 && boxes.every((box) => box.checked);
          boxes.forEach((box) => {
            box.checked = !allChecked;
          });
          break;
        }

        case 'move-semester-courses': {
          const targetEl = document.getElementById('semester-move-target');
          const targetId = targetEl ? targetEl.value : '';
          const checked = Array.from(
            document.querySelectorAll('.semester-move-course:checked')
          ).map((box) => box.value);
          const target = state.semesterArchives.find(
            (semester) => semester.id === targetId
          );
          if (!target || checked.length === 0) {
            showCloudBanner('Elige un semestre y al menos un ramo.', 'warn');
            break;
          }
          const moved = moveCoursesToSemester(checked, targetId);
          semesterMoveMode = false;
          saveState();
          renderAll();
          showCloudBanner(
            `${moved} ramo${moved === 1 ? '' : 's'} movido${moved === 1 ? '' : 's'} a ${target.name}.`,
            'ok'
          );
          break;
        }

        case 'logout': {
          if (confirm('¿Cerrar sesión en este dispositivo?')) {
            await window.NotasAuth.logout();
          }
          break;
        }

        case 'delete-all-courses': {
          if (
            confirm(
              '¿Borrar todos los ramos del semestre actual? Los semestres archivados se mantienen.'
            )
          ) {
            state.courses = [];
            saveState();
            renderAll();
            showCloudBanner('Ramos del semestre actual eliminados.', 'ok', 2000);
          }
          break;
        }

        case 'restore-backup': {
          const backup = readBackup();
          if (!backup) {
            showCloudBanner('No hay copia local disponible.', 'warn', 3000);
            break;
          }
          const when =
            backup.savedAt && !Number.isNaN(new Date(backup.savedAt).getTime())
              ? new Date(backup.savedAt).toLocaleString('es-CL')
              : 'fecha desconocida';
          if (
            confirm(
              `¿Restaurar la copia local de ${countCoursesInState(backup)} ramos del ${when}?\n` +
                `Se reemplazarán tus ${state.courses.length} ramos actuales.`
            )
          ) {
            state = normalizeStatePayload(backup);
            finalizeLoadedSemesters();
            remoteDirty = true;
            saveState(true);
            renderAll();
            showCloudBanner('Copia local restaurada.', 'ok', 3000);
          }
          break;
        }

        case 'import-clipboard': {
          try {
            let text = '';
            if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
              text = await navigator.clipboard.readText();
            }
            if (!text || !text.trim()) {
              text = window.prompt('Pega el JSON o el código sync del respaldo:') || '';
            }
            if (!text.trim()) break;
            await importBackupText(text);
          } catch (error) {
            console.warn('No se pudo leer el portapapeles:', error);
            window.alert(
              'No se pudo leer el portapapeles. Copia el respaldo y usa "Importar respaldo JSON" con un archivo.'
            );
          }
          break;
        }

        case 'reload-cloud': {
          if (!confirm('Se descartarán los cambios locales que no se hayan guardado en la nube. ¿Continuar?')) {
            break;
          }
          try {
            const remote = await window.NotasCloud.loadState(currentUser.id);
            if (remote && remote.state) {
              state = normalizeStatePayload(remote.state);
              stateVersion = Number(remote.version) || 0;
              remoteDirty = finalizeLoadedSemesters();
              writeLocalCache();
              renderAll();
              if (remoteDirty) scheduleRemoteSave(true);
              setSyncStatus('synced');
            } else {
              showCloudBanner('La nube no tiene datos todavía.', 'warn', 3000);
            }
          } catch (error) {
            setSyncStatus('error');
            showCloudBanner('No se pudo leer la nube. Revisa tu conexión.', 'warn', 4000);
          }
          break;
        }

        case 'reset-demo':
          if (confirm('¿Cargar los ramos de ejemplo? Se reemplazarán los ramos actuales.')) {
            state = normalizeStatePayload({
              courses: getDefaultCourses(),
              curriculum: state.curriculum
            });
            finalizeLoadedSemesters();
            saveState();
            navigateTo('home', null);
          }
          break;
      }
    });

    window.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            if (currentSection !== 'agregar') navigateTo('agregar', null);
            setTimeout(() => runOcrOnImageFile(file), 50);
            return;
          }
        }
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSubdivideModal();
    });

    window.addEventListener('pagehide', () => {
      saveState(true);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveState(true);
      else checkForUpdates();
    });
  }

  let lastUpdateCheckAt = 0;

  function showUpdateBanner() {
    let banner = document.getElementById('update-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'update-banner';
      banner.className = 'update-banner';
      banner.hidden = true;
      const text = document.createElement('span');
      text.textContent = 'Nueva versión disponible';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'update-banner-btn';
      btn.textContent = 'Recargar';
      btn.addEventListener('click', () => location.reload());
      banner.appendChild(text);
      banner.appendChild(btn);
      document.body.appendChild(banner);
    }
    if (!banner.hidden) return;
    banner.hidden = false;
  }

  // Comprueba si GitHub Pages ya sirve una versión más nueva que la cacheada
  // (la PWA instalada cachea fuerte). Si la hay, muestra el aviso "Recargar".
  async function checkForUpdates() {
    const now = Date.now();
    if (now - lastUpdateCheckAt < 10000) return;
    lastUpdateCheckAt = now;
    try {
      const res = await fetch(`app.js?t=${now}`, { cache: 'no-store' });
      if (!res.ok) return;
      const text = await res.text();
      const match = text.match(/const APP_VERSION = '(\d+)'/);
      if (!match) return;
      const remoteVersion = Number(match[1]);
      if (Number.isFinite(remoteVersion) && remoteVersion > Number(APP_VERSION)) {
        showUpdateBanner();
      }
    } catch {
      // Sin conexión: no molestar.
    }
  }

  async function boot() {
    if (!window.NotasAuth || !window.NotasCloud) {
      window.alert('No se pudieron cargar los módulos de cuentas. Revisa auth.js y cloud.js.');
      return;
    }

    const session = await window.NotasAuth.init();
    if (!session) return;

    currentUser = session.user;
    await loadState();
    renderAll();
    initHistory();
    setupEvents();
    startRemoteSync();
    setSyncStatus(
      remoteLoadFailed ? 'error' : window.NotasCloud.getMode() === 'demo' ? 'local' : 'synced'
    );

    if (window.NotasCloud.getMode() === 'demo') {
      showCloudBanner(
        'Modo demo local: las cuentas y los ramos se guardan solo en este navegador.',
        'warn',
        6000
      );
    }

    checkForUpdates();
  }

  document.addEventListener('DOMContentLoaded', boot);

  // Exponer helpers puros para los tests en Node.
  appTestExports = {
    nextSubEvalName,
    simulatedGradeCount,
    courseWithSimulatedGrades,
    unitHasSimulatedGrades,
    isPlaceholderUnit,
    suggestSemesterForDate,
    inferSemesterFromCourses,
    inferSemesterForCourse,
    groupCoursesBySemester,
    normalizeStatePayload,
    semesterContainsDate,
    countCoursesInState
  };
}

if (typeof module !== 'undefined' && module.exports) {
  Object.assign(module.exports, {
    normalizeGrade,
    computeUnitStats,
    computeCourseStats,
    computeAttendanceStats,
    normalizeAttendanceRecords,
    attendanceBase,
    syncAttendanceCounters,
    addAttendanceRecord,
    removeAttendanceRecord,
    latestScheduledClassDate,
    listScheduledSessions,
    attendanceSessionsWithRecords,
    attendancePendingRecord,
    todayIso,
    dmyToIso,
    displayCurrentGrade,
    UtalcaParser,
    getDefaultCourses,
    findBestMatchingCourse,
    extractAttendanceData,
    parseTimeToMinutes,
    minutesToTime,
    normalizeSchedule,
    normalizeRangeList,
    mergeRangesForDisplay,
    estimateScheduleTotals,
    parseSchedulePdfText,
    parseSchedulePdfRows,
    SCHEDULE_DAYS
  });
  if (appTestExports) Object.assign(module.exports, appTestExports);
}
