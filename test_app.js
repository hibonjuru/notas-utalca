const assert = require('assert');

// Stubs mínimos para que el controlador de UI (bloque de navegador) se defina
// en Node y exponga sus helpers puros vía appTestExports.
global.window = { matchMedia: () => ({ matches: false }) };
global.document = { addEventListener() {} };

const {
  normalizeGrade,
  computeUnitStats,
  computeCourseStats,
  computeAttendanceStats,
  normalizeAttendanceRecords,
  attendanceBase,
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
  nextSubEvalName,
  simulatedGradeCount,
  courseWithSimulatedGrades,
  unitHasSimulatedGrades,
  isPlaceholderUnit,
  parseTimeToMinutes,
  minutesToTime,
  normalizeSchedule,
  mergeRangesForDisplay,
  estimateScheduleTotals,
  parseSchedulePdfRows,
  suggestSemesterForDate,
  inferSemesterFromCourses,
  inferSemesterForCourse,
  groupCoursesBySemester,
  normalizeStatePayload,
  semesterContainsDate,
  countCoursesInState,
  SCHEDULE_DAYS
} = require('./app.js');
const {
  normalizeRut,
  rutToSyntheticEmail,
  maskRut,
  validatePassword
} = require('./auth_utils.js');

// 0. Tests de RUT y contraseña
assert.strictEqual(normalizeRut('12.345.678'), '12345678');
assert.strictEqual(normalizeRut('12345678'), '12345678');
assert.strictEqual(normalizeRut('12 345 678'), '12345678');
assert.strictEqual(normalizeRut('123456'), '123456');
assert.strictEqual(normalizeRut('1234567'), '1234567');
assert.strictEqual(normalizeRut('12345678-9'), null); // el DV no se acepta
assert.strictEqual(normalizeRut('12345'), null);
assert.strictEqual(normalizeRut('abc123456'), null);
assert.strictEqual(normalizeRut(''), null);
assert.strictEqual(normalizeRut(null), null);

assert.strictEqual(rutToSyntheticEmail('12.345.678'), 'rut12345678@alumnos.utalca.cl');
assert.strictEqual(
  rutToSyntheticEmail('12.345.678', 'example.com'),
  'rut12345678@example.com'
);
assert.strictEqual(rutToSyntheticEmail('12345'), null);
assert.strictEqual(maskRut('12345678'), '•••••678');
assert.strictEqual(validatePassword('1234567').ok, false);
assert.strictEqual(validatePassword('12345678').ok, true);

// 1. Test normalizeGrade (incluyendo entrada rápida de iPhone sin punto decimal)
assert.strictEqual(normalizeGrade('6.5'), 6.5);
assert.strictEqual(normalizeGrade('6,5'), 6.5);
assert.strictEqual(normalizeGrade('65'), 6.5);
assert.strictEqual(normalizeGrade('395'), 3.95);
assert.strictEqual(normalizeGrade('8.5'), null);
assert.strictEqual(normalizeGrade('0.8'), null);
assert.strictEqual(normalizeGrade('6.5.4'), null);
assert.strictEqual(normalizeGrade('abc'), null);
assert.strictEqual(normalizeGrade(''), null);

// 2. Test Parser en Pantallazo 1 (Módulo I: Investigación)
const rawModulo1 = `
MODULO I DE INTEGRACION DE COMPETENCIAS PSICOLOGICAS: INVESTIGACION
Tipo	Calidad	Fecha de Prueba	Porcentaje	Prorroga	Nota
Informe de investigación	Obligatoria	11/12/2026	25
Laboratorio	Obligatoria	02/10/2026	10		6.5	0.650
Laboratorio	Obligatoria	23/10/2026	30
Presentación oral	Obligatoria	04/12/2026	35
`;

const parsed1 = UtalcaParser.parse(rawModulo1);
assert.strictEqual(parsed1.units.length, 1);
assert.strictEqual(parsed1.units[0].evals.length, 4);
assert.strictEqual(parsed1.units[0].evals[1].weight, 10);
assert.strictEqual(parsed1.units[0].evals[1].grade, 6.5); // Ignoró el 0.650 final

const stats1 = computeCourseStats(parsed1);
assert.strictEqual(stats1.globalPoints, 0.65);
assert.strictEqual(stats1.globalGradedWeight, 10);
assert.strictEqual(stats1.globalPendingWeight, 90);
// (3.95 - 0.65) / 0.90 = 3.6666... -> 3.7 en escala chilena 1 dec y 3.67 exacto
assert.strictEqual(stats1.effectiveNeeded, 3.7);
assert.strictEqual(stats1.effectiveNeededExact2Dec, 3.67);
assert.strictEqual(stats1.currentAvg, 6.5);
assert.strictEqual(displayCurrentGrade(stats1), 0.65);

// 3. Test Parser en Pantallazo 2 (Fundamentos de Psicoterapia I: 2 Unidades EXIGIBLE + Acum.Opcional + Asistencia)
const rawPsicoterapia = `
FUNDAMENTOS DE PSICOTERAPIA I
Area	Evaluación	Tipo	Calidad	Fecha de Prueba	Porcentaje	Prorroga	Nota
PSICOTERAPIA COGNITIVO CONDUCTUAL	EXIGIBLE	50
Evaluación 1	Prueba escrita	Obligatoria	10/12/2026	40
Evaluación 2	Informe de caso	Obligatoria	03/12/2026	30
Evaluación 3	Role playing	Obligatoria	04/12/2026	20
Evaluación 4	Simulación de situación práctica	Obligatoria	26/11/2026	10
Evaluación 5	Examen escrito	Acum.Opcional	25/11/2026	30
PSICOTERAPIA PSICOANALÍTICA	EXIGIBLE	50
Evaluación 1	Prueba escrita	Obligatoria	29/10/2026	40
Evaluación 2	Informe de caso	Obligatoria	30/10/2026	30
Evaluación 3	Role playing	Obligatoria	30/10/2026	20
Evaluación 4	Simulación de situación práctica	Obligatoria	15/10/2026	10
Evaluación 5	Examen escrito	Acum.Opcional	15/12/2026	30
Asistencia	EXIGIBLE	Requisito de aprobación
Evaluación 1	Asistencia	Obligatoria	01/01/1880	80% mínimo	%
`;

const parsed2 = UtalcaParser.parse(rawPsicoterapia);
assert.strictEqual(parsed2.units.length, 2);
assert.strictEqual(parsed2.units[0].weight, 50);
assert.strictEqual(parsed2.units[0].exigible, true);
assert.strictEqual(parsed2.units[0].evals.length, 4); // Acum.Opcional fue separada
assert.strictEqual(parsed2.units[1].weight, 50);
assert.strictEqual(parsed2.units[1].evals.length, 4);
assert.strictEqual(parsed2.acumOpcional.enabled, true);
assert.strictEqual(parsed2.acumOpcional.weight, 30);
assert.strictEqual(parsed2.attendance.enabled, true);
assert.strictEqual(parsed2.attendance.minPct, 80);

// 3b. Test importación de varios ramos pegados juntos (formato con código de curso)
const rawMulti = `
RAMO UNO DE PRUEBA | CÓDIGO CURSO: ABC123 | SECCIÓN: A | PROFESOR UNO
Tipo	Calidad	Fecha de Prueba	Porcentaje	Prorroga	Nota
Prueba 1	Obligatoria	10/04/2026	50		5.5
Prueba 2	Obligatoria	10/06/2026	50		6.0

RAMO DOS DE PRUEBA | CÓDIGO CURSO: DEF456 | SECCIÓN: B | PROFESORA DOS
Tipo	Calidad	Fecha de Prueba	Porcentaje	Prorroga	Nota
Control	Obligatoria	15/04/2026	100		4.0
`;
const parsedMulti = UtalcaParser.parseMany(rawMulti);
assert.strictEqual(parsedMulti.length, 2);
assert.strictEqual(parsedMulti[0].name, 'RAMO UNO DE PRUEBA');
assert.strictEqual(parsedMulti[0].code, 'ABC123');
assert.strictEqual(parsedMulti[0].section, 'A');
assert.strictEqual(parsedMulti[0].teacher, 'PROFESOR UNO');
assert.strictEqual(parsedMulti[0].units[0].evals.length, 2);
assert.strictEqual(parsedMulti[0].units[0].evals[0].grade, 5.5);
assert.strictEqual(parsedMulti[1].name, 'RAMO DOS DE PRUEBA');
assert.strictEqual(parsedMulti[1].units[0].evals[0].weight, 100);
assert.strictEqual(UtalcaParser.parseMany('Solo un ramo sin encabezado').length, 0);
assert.strictEqual(
  UtalcaParser.parse('RAMO ÚNICO | CÓDIGO CURSO: XYZ | SECCIÓN: C | PROFESOR TRES\nPrueba 1\tObligatoria\t10/04/2026\t100\t\t6.0').name,
  'RAMO ÚNICO'
);

// 3c. Test historial completo con varios períodos (resumen + detalle)
const rawHistory = `
2025-1	RAMO HISTORICO UNO	HIS101	RAMO HISTORICO UNO	
HIS101
A	Semestral	5.5	4
2024-2	RAMO HISTORICO DOS	HIS202	RAMO HISTORICO DOS	
HIS202
B	Semestral	4.2	3
DETALLE DE EVALUACIONES PARCIALES DE LOS CURSOS
RAMO HISTORICO UNO | CÓDIGO CURSO: HIS101 | SECCIÓN: A | PROFESOR UNO
Tipo	Calidad	Fecha de Prueba	Porcentaje	Prorroga	Nota
Prueba 1	Obligatoria	10/04/2025	50		5.0
Prueba 2	Obligatoria	10/06/2025	50		6.0

RAMO HISTORICO DOS | CÓDIGO CURSO: HIS202 | SECCIÓN: B | PROFESOR DOS
Tipo	Calidad	Fecha de Prueba	Porcentaje	Prorroga	Nota
Control	Obligatoria	15/09/2024	100		4.2
`;
const historyGroups = UtalcaParser.parseHistory(rawHistory);
assert.strictEqual(historyGroups.length, 2);
assert.strictEqual(historyGroups[0].name, '2025/1');
assert.strictEqual(historyGroups[0].startDate, '2025-03-01');
assert.strictEqual(historyGroups[0].courses.length, 1);
assert.strictEqual(historyGroups[0].courses[0].name, 'RAMO HISTORICO UNO');
assert.strictEqual(historyGroups[0].courses[0].officialFinalGrade, 5.5);
assert.strictEqual(historyGroups[0].courses[0].units[0].evals.length, 2);
assert.strictEqual(historyGroups[1].name, '2024/2');
assert.strictEqual(historyGroups[1].startDate, '2024-08-01');
assert.strictEqual(historyGroups[1].courses[0].code, 'HIS202');
assert.strictEqual(historyGroups[1].courses[0].officialFinalGrade, 4.2);

// 3d. Test parser de malla curricular (niveles, créditos, prerrequisitos)
const rawMalla = `1\tRAMO UNO\tFD\t\tAnual\t6\t8.0
2\tRAMO DOS\tFD\t
- RAMO UNO (PRERREQUISITO)

\tSemestral (O)\t6\t4.0
7\tELECTIVO I\tFD\t
- (Por cantidad de creditos ECTS (150))

\tSemestral (O)\t5\t3.0
98\tDEPORTES I\tFC\t\tSemestral\t2\t1.0`;
const malla = UtalcaParser.parseCurriculum(rawMalla);
assert.strictEqual(malla.courseCount, 4);
assert.strictEqual(malla.totalCredits, 16);
assert.deepStrictEqual(malla.levels.map((level) => level.level), [1, 2, 7, 98]);
const mallaDos = malla.levels.find((level) => level.level === 2).courses[0];
assert.deepStrictEqual(mallaDos.prerequisites, ['RAMO UNO']);
assert.strictEqual(mallaDos.credits, 4);
const mallaElectivo = malla.levels.find((level) => level.level === 7).courses[0];
assert.strictEqual(mallaElectivo.creditsRequired, 150);
const mallaDeporte = malla.levels.find((level) => level.level === 98).courses[0];
assert.strictEqual(mallaDeporte.isSport, true);
assert.strictEqual(mallaDeporte.credits, 1);

// 4. Test Regla de Unidad EXIGIBLE y Acumulativa Opcional Global (70% / 30%)
// Si en Unidad 1 tiene promedio 6.0 y Unidad 2 está sin notas, Unidad 2 sigue exigiendo 3.95 por sí sola
parsed2.units[0].evals.forEach((e) => (e.grade = 6.0));
const stats2 = computeCourseStats(parsed2);
assert.strictEqual(stats2.unitStats[0].points, 6.0);
assert.strictEqual(stats2.rawGlobalNeeded, 1.9); // Globalmente necesitaría 1.9
assert.strictEqual(stats2.effectiveNeeded, 4.0); // Unidad 2 es EXIGIBLE (4.0 a 1 dec, 3.95 exacto)
assert.strictEqual(stats2.effectiveNeededExact2Dec, 3.95);

// Si un alumno cierra presentación con 3.60 y va a la Acumulativa Opcional (30%):
// (3.95 - 3.60 * 0.70) / 0.30 = 4.7666... -> 4.8 a 1 dec, 4.77 a 2 dec
parsed2.units[0].evals.forEach((e) => (e.grade = 3.6));
parsed2.units[1].evals.forEach((e) => (e.grade = 3.6));
const statsAcum = computeCourseStats(parsed2);
assert.strictEqual(statsAcum.neededInAcum, 4.8);
assert.strictEqual(statsAcum.neededInAcumExact2Dec, 4.77);

// 5. Test Asistencia (80% mínimo y 100% límite)
const attEmpty = computeAttendanceStats({ enabled: true, minPct: 80, attended: 0, held: 0 });
assert.strictEqual(attEmpty.currentPct, null, 'sin sesiones no hay porcentaje inventado');
assert.strictEqual(attEmpty.isAtRisk, false);
const attOk = computeAttendanceStats({ enabled: true, minPct: 80, attended: 8, held: 9, totalEstimated: 30 });
assert.strictEqual(attOk.currentPct, 88.9);
assert.strictEqual(attOk.canMissConsecutiveNow, 1);
assert.strictEqual(attOk.maxAbsencesSemester, 6);
assert.strictEqual(attOk.remainingAbsencesSemester, 5);

const attLow = computeAttendanceStats({ enabled: true, minPct: 80, attended: 7, held: 10, totalEstimated: 30 });
assert.strictEqual(attLow.isAtRisk, true);
assert.strictEqual(attLow.mustAttendNext, 5); // (7+5)/(10+5) = 12/15 = 80%

const att100Fail = computeAttendanceStats({ enabled: true, minPct: 100, attended: 4, held: 5, totalEstimated: 20 });
assert.strictEqual(att100Fail.isAtRisk, true);
assert.strictEqual(att100Fail.mustAttendNext, null); // No se puede recuperar 100%

// 5b. Registros fechados: cada sesión cuenta y se puede eliminar.
const attRecords = { enabled: true, minPct: 80, attended: 0, held: 0, records: [] };
addAttendanceRecord(attRecords, 'present', '2026-03-09', 'r1');
addAttendanceRecord(attRecords, 'absent', '2026-03-16', 'r2');
const statsRecords = computeAttendanceStats(attRecords);
assert.strictEqual(statsRecords.attended, 1);
assert.strictEqual(statsRecords.held, 2);
assert.strictEqual(statsRecords.currentPct, 50);
assert.strictEqual(statsRecords.records.length, 2);
assert.strictEqual(attRecords.attended, 1);
assert.strictEqual(attRecords.held, 2);
removeAttendanceRecord(attRecords, 'r2');
assert.strictEqual(computeAttendanceStats(attRecords).held, 1);

// Los contadores antiguos se conservan como base al empezar a usar fechas.
const attLegacyRecords = { enabled: true, minPct: 80, attended: 8, held: 9, totalEstimated: 30 };
addAttendanceRecord(attLegacyRecords, 'present', '2026-04-01', 'r3');
const statsLegacyRecords = computeAttendanceStats(attLegacyRecords);
assert.strictEqual(statsLegacyRecords.attended, 9);
assert.strictEqual(statsLegacyRecords.held, 10);
assert.strictEqual(statsLegacyRecords.legacyHeld, 9);
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(todayIso()), 'todayIso usa formato ISO');
assert.strictEqual(dmyToIso('12/03/2026'), '2026-03-12');
assert.strictEqual(dmyToIso('3-7-2026'), '2026-07-03');

// 5c. Ponte al día: sesiones desde el inicio y primera clase sin registro.
const attAlert = {
  enabled: true,
  minPct: 80,
  startDate: '2026-03-09',
  endDate: '2026-03-20',
  schedule: { lun: [{ start: '08:30', end: '09:30' }] },
  records: []
};
assert.strictEqual(latestScheduledClassDate(attAlert, '2026-03-16'), '2026-03-16');
assert.strictEqual(latestScheduledClassDate(attAlert, '2026-03-01'), null);
const scheduledSessions = listScheduledSessions(attAlert, '2026-03-16');
assert.strictEqual(scheduledSessions.length, 2);
assert.deepStrictEqual(scheduledSessions.map((s) => s.date), ['2026-03-09', '2026-03-16']);
const alertPending = attendancePendingRecord(attAlert, '2026-03-16');
assert.strictEqual(alertPending.date, '2026-03-09');
assert.strictEqual(alertPending.reason, 'empty');
addAttendanceRecord(attAlert, 'present', '2026-03-09', 'alert1', '08:30', '09:30');
const alertPending2 = attendancePendingRecord(attAlert, '2026-03-16');
assert.strictEqual(alertPending2.date, '2026-03-16');
assert.strictEqual(alertPending2.reason, 'pending');
const matchedSessions = attendanceSessionsWithRecords(attAlert, '2026-03-16');
assert.ok(matchedSessions[0].record);
assert.strictEqual(matchedSessions[1].record, undefined);
addAttendanceRecord(attAlert, 'absent', '2026-03-16', 'alert2', '08:30', '09:30');
assert.strictEqual(attendancePendingRecord(attAlert, '2026-03-16'), null);
const attAlertOldRecord = {
  ...attAlert,
  records: [{ id: 'old', date: '2026-03-09', status: 'present' }],
  recordBase: { attended: 0, held: 0 }
};
assert.strictEqual(attendancePendingRecord(attAlertOldRecord, '2026-03-16').date, '2026-03-16');

// 6. Test findBestMatchingCourse y extractAttendanceData
const defaultCourses = getDefaultCourses();
const cosmoStats = computeCourseStats(defaultCourses.find((c) => c.id === 'ramo-cosmovisiones'));
assert.strictEqual(cosmoStats.globalGradedWeight, 30);
assert.strictEqual(cosmoStats.globalPoints, 1.83);
assert.strictEqual(cosmoStats.currentAvg, 6.1);
assert.strictEqual(displayCurrentGrade(cosmoStats), 1.83);
const emptyStats = computeCourseStats(defaultCourses.find((c) => c.id === 'ramo-comunitaria'));
assert.strictEqual(emptyStats.globalGradedWeight, 0);
assert.strictEqual(displayCurrentGrade(emptyStats), null);
const matchPsi = findBestMatchingCourse('Constancia de Asistencia Psicoterapia Conductual', defaultCourses);
assert.strictEqual(matchPsi !== null, true);

const ocrTextSample = `
CCCTA035 - FUNDAMENTOS DE PSICOTERAPIA I
12/03/2026 Presente
19/03/2026 Presente
26/03/2026 Ausente
02/04/2026 Presente
`;
const detectedAtt = extractAttendanceData(ocrTextSample, null, defaultCourses);
assert.strictEqual(detectedAtt.length >= 1, true);
assert.strictEqual(detectedAtt[0].attended, 3);
assert.strictEqual(detectedAtt[0].held, 4);
assert.strictEqual(detectedAtt[0].pct, 75);

// 7. Test Subdivisión y Decimales (ej. 33.3% * 3)
const unit33 = {
  id: 'u-dec',
  name: 'Unidad Decimal',
  weight: 100,
  exigible: true,
  evals: [
    { id: 'e1', name: 'Ev 1', weight: 33.3, grade: 5.0 },
    { id: 'e2', name: 'Ev 2', weight: 33.3, grade: null },
    { id: 'e3', name: 'Ev 3', weight: 33.4, grade: null }
  ]
};
const u33Stats = computeUnitStats(unit33, 3.95, false);
assert.strictEqual(u33Stats.isWeightValid, true);
assert.strictEqual(u33Stats.gradedWeight, 33.3);
assert.strictEqual(u33Stats.pendingWeight, 66.7);

// 7b. Sub-notas: el aporte de la evaluación usa su nota redondeada a 1 decimal,
// igual que la app oficial de la U (evita 3.95 vs 3.97).
const roundedSubUnit = {
  id: 'u-sub-round',
  name: 'Unidad con subnotas',
  weight: 100,
  exigible: true,
  evals: [
    { id: 'r1', name: 'Prueba', weight: 20, grade: 4.8 },
    {
      id: 'r2',
      name: 'Tareas',
      weight: 30,
      subEvals: [
        { id: 's1', grade: 4.6 },
        { id: 's2', grade: 4.8 },
        { id: 's3', grade: 4.7 },
        { id: 's4', grade: 4.7 }
      ]
    },
    {
      id: 'r3',
      name: 'Control',
      weight: 50,
      subEvals: [
        { id: 't1', grade: 3.1 },
        { id: 't2', grade: 3.2 },
        { id: 't3', grade: 3.2 },
        { id: 't4', grade: 3.14 }
      ]
    }
  ]
};
const roundedStats = computeUnitStats(roundedSubUnit, 3.95, false);
assert.strictEqual(roundedStats.currentAvg, 3.97);
assert.strictEqual(roundedStats.points, 3.97);

// 8. Ramo terminado bajo la nota mínima (sin unidad exigible reprobada)
const completeFailed = computeCourseStats({
  id: 'c-failed',
  name: 'Ramo terminado reprobado',
  passMark: 3.95,
  units: [
    {
      id: 'u-failed',
      name: 'Única',
      weight: 100,
      exigible: false,
      evals: [{ id: 'e-failed', name: 'Evaluación', weight: 100, grade: 3.0 }]
    }
  ],
  acumOpcional: { enabled: false, weight: 30, grade: null, date: '' },
  attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
});
assert.strictEqual(completeFailed.isComplete, true);
assert.strictEqual(completeFailed.effectiveFinalGrade, 3);
assert.strictEqual(completeFailed.hasFailedExigibleUnit, false);
assert.strictEqual(completeFailed.acumPending, false);
assert.strictEqual(displayCurrentGrade(completeFailed), 3);

// 9. Acumulativa pendiente: no marcar reprobado antes de rendirla
const acumPending = computeCourseStats({
  id: 'c-acum',
  name: 'Ramo con acumulativa pendiente',
  passMark: 3.95,
  units: [
    {
      id: 'u-acum',
      name: 'Única',
      weight: 100,
      exigible: true,
      evals: [{ id: 'e-acum', name: 'Evaluación', weight: 100, grade: 3.5 }]
    }
  ],
  acumOpcional: { enabled: true, weight: 30, grade: null, date: '' },
  attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
});
assert.strictEqual(acumPending.isComplete, true);
assert.strictEqual(acumPending.acumPending, true);
assert.strictEqual(acumPending.neededInAcum, 5.0);

// 10. nextSubEvalName: sigue el patrón de las sub-notas existentes
const evTaller = {
  name: 'Tareas de resolución de problemas',
  subEvals: [
    { id: 't1', name: 'Taller 1', grade: 3.9 },
    { id: 't2', name: 'Taller 2', grade: 5.5 }
  ]
};
assert.strictEqual(nextSubEvalName(evTaller), 'Taller 3');

const evControl = {
  name: 'Control, Quiz',
  subEvals: [
    { id: 'c1', name: 'Control 1', grade: 3.1 },
    { id: 'c2', name: 'Control 2', grade: 4.9 },
    { id: 'c3', name: 'Control 3', grade: 3.0 },
    { id: 'c4', name: 'Control 4', grade: 1.7 }
  ]
};
assert.strictEqual(nextSubEvalName(evControl), 'Control 5');

// Sin sub-notas: deriva del nombre de la evaluación
const evNuevo = { name: 'Prueba escrita', subEvals: [] };
assert.strictEqual(nextSubEvalName(evNuevo), 'Prueba escrita 1');

// 11. Simulaciones: conteo, proyección y detección por unidad
const courseSim = {
  id: 'c-sim',
  name: 'Ramo con simulaciones',
  passMark: 3.95,
  units: [
    {
      id: 'u-sim',
      name: 'Única',
      weight: 100,
      exigible: true,
      evals: [
        { id: 'e-s1', name: 'Prueba', weight: 40, grade: null, simulatedGrade: 4.5 },
        { id: 'e-s2', name: 'Tarea', weight: 30, grade: 5.0 },
        {
          id: 'e-s3',
          name: 'Controles',
          weight: 30,
          subEvals: [
            { id: 's-s1', name: 'Control 1', grade: null, simulatedGrade: 3.2 },
            { id: 's-s2', name: 'Control 2', grade: 4.8 }
          ]
        }
      ]
    }
  ],
  acumOpcional: { enabled: false, weight: 30, grade: null, date: '' },
  attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
};
assert.strictEqual(simulatedGradeCount(courseSim), 2);
assert.strictEqual(unitHasSimulatedGrades(courseSim.units[0]), true);
const projected = courseWithSimulatedGrades(courseSim);
assert.strictEqual(projected.units[0].evals[0].grade, 4.5);
assert.strictEqual(projected.units[0].evals[2].subEvals[0].grade, 3.2);

// 12. isPlaceholderUnit: solo la unidad fantasma del parser
assert.strictEqual(
  isPlaceholderUnit({
    name: 'Evaluaciones del Ramo',
    evals: [{ name: 'Evaluación 1', weight: 100, grade: null }]
  }),
  true
);
assert.strictEqual(
  isPlaceholderUnit({
    name: 'Evaluaciones del Ramo',
    evals: [{ name: 'Prueba 1', weight: 100, grade: 5.0 }]
  }),
  false
);
assert.strictEqual(
  isPlaceholderUnit({
    name: 'Unidad real',
    evals: [{ name: 'Evaluación 1', weight: 100, grade: null }]
  }),
  false
);

// 13. Horario semanal: horas, estimación y unión de bloques
assert.strictEqual(parseTimeToMinutes('08:30'), 510);
assert.strictEqual(parseTimeToMinutes('09:40'), 580);
assert.strictEqual(parseTimeToMinutes('bad'), null);
assert.strictEqual(minutesToTime(510), '08:30');
assert.strictEqual(minutesToTime(580), '09:40');

const schedMyJ = normalizeSchedule({
  lun: [{ start: '08:30', end: '09:30' }],
  mar: [
    { start: '08:30', end: '09:30' },
    { start: '09:40', end: '10:40' }
  ],
  jue: [
    { start: '08:30', end: '09:30' },
    { start: '09:40', end: '10:40' }
  ],
  sab: [{ start: '09:00', end: '10:00' }] // sábado no es día válido → se ignora
});
assert.deepStrictEqual(Object.keys(schedMyJ), ['lun', 'mar', 'jue']);
assert.strictEqual(schedMyJ.mar[1].start, 580);

// Marzo 2026-03-09 (lunes) a 2026-07-03 (viernes):
// Lunes 1 bloque (17 lunes) + M y J con 2 bloques (17+17) → 17 + 68 = 85 clases
const est68 = estimateScheduleTotals('2026-03-09', '2026-07-03', schedMyJ);
assert.strictEqual(est68.total, 85);
assert.strictEqual(est68.blocksPerWeek, 5);

// Solo M y J con 2 bloques → 68 clases (ejemplo documentado)
const schedMyJSolo = { mar: schedMyJ.mar, jue: schedMyJ.jue };
const estSolo = estimateScheduleTotals('2026-03-09', '2026-07-03', schedMyJSolo);
assert.strictEqual(estSolo.total, 68);
assert.strictEqual(estSolo.blocksPerWeek, 4);

const estInvalid = estimateScheduleTotals('2026-07-03', '2026-03-09', schedMyJ);
assert.strictEqual(estInvalid.valid, false);
assert.strictEqual(estInvalid.total, 0);

// Unión de bloques consecutivos con recreos
const merged = mergeRangesForDisplay([
  { start: '08:30', end: '09:30' },
  { start: '09:40', end: '10:40' },
  { start: '10:50', end: '11:50' }
]);
assert.strictEqual(merged.length, 1);
assert.strictEqual(merged[0].blocks, 3);
assert.strictEqual(merged[0].recreos.length, 2);
assert.strictEqual(minutesToTime(merged[0].recreos[0].start), '09:30');
assert.strictEqual(minutesToTime(merged[0].recreos[1].end), '10:50');

// Bloques con hueco grande NO se unen
const separated = mergeRangesForDisplay([
  { start: '08:30', end: '09:30' },
  { start: '14:20', end: '15:20' }
]);
assert.strictEqual(separated.length, 2);

// computeAttendanceStats con horario: usa la estimación para el total semestral
const attWithSchedule = computeAttendanceStats({
  enabled: true,
  minPct: 80,
  attended: 8,
  held: 10,
  startDate: '2026-03-09',
  endDate: '2026-07-03',
  schedule: schedMyJ
});
assert.strictEqual(attWithSchedule.estTotal, 85);
assert.strictEqual(attWithSchedule.totalEstimated, 85);
assert.strictEqual(attWithSchedule.blocksPerWeek, 5);
assert.strictEqual(attWithSchedule.maxAbsencesSemester, 17); // 85 * 0.20

// 14. Parser del PDF de horario (fixture con coordenadas, estilo Utalmático)
function row(...items) {
  return { y: items[0]?.y ?? 0, items: items.map(([x, str]) => ({ x, str })) };
}
const header = row(
  [10, '#'],
  [40, 'HORARIO'],
  [90, 'LUNES'],
  [180, 'MARTES'],
  [270, 'MIÉRCOLES'],
  [360, 'JUEVES'],
  [450, 'VIERNES'],
  [540, 'SÁBADO']
);
const block1 = row(
  [10, '1'],
  [40, '08:30 - 09:30'],
  [90, 'TECNICAS DE'],
  [180, 'DANIEL EDMUNDO EDUARDO']
);
const block1b = row(
  [90, 'INTERVENCION'],
  [90, 'GRUPAL'],
  [180, 'PSICOPATOLOGIA'],
  [180, 'DE ADULTOS'],
  [270, 'MODULO I DE INTEGRACION DE']
);
const block1c = row(
  [90, 'CATEDRA | A | 3441C227'],
  [180, 'CATEDRA | A | 3441C323'],
  [270, 'COMPETENCIAS'],
  [360, 'PSICOLOGIA DEL']
);
const block1d = row(
  [90, '802 | SEMESTRAL'],
  [180, '806 | SEMESTRAL'],
  [270, 'CATEDRA | A | 3441C327'],
  [360, 'TRABAJO Y LAS']
);
const block1e = row(
  [270, '818 | SEMESTRAL'],
  [360, 'CATEDRA | A | 3441C321']
);
const block2 = row(
  [10, '2'],
  [40, '09:40 - 10:40'],
  [90, 'TECNICAS DE'],
  [180, 'DANIEL EDMUNDO EDUARDO']
);
const block2b = row(
  [90, 'CATEDRA | A | 3441C227'],
  [180, 'CATEDRA | A | 3441C323'],
  [90, '802 | SEMESTRAL'],
  [180, '806 | SEMESTRAL']
);
const satOnly = row(
  [10, '3'],
  [40, '10:50 - 11:50'],
  [540, 'AYUDANTIA | A | 3441C323'],
  [540, '999 | SEMESTRAL']
);
const parsedSchedule = parseSchedulePdfRows([
  header,
  block1, block1b, block1c, block1d, block1e,
  block2, block2b,
  satOnly
]);
assert.ok(parsedSchedule.length >= 2, 'debe detectar al menos 2 ramos');
const tecnica = parsedSchedule.find((c) => /intervencion/i.test(c.name));
assert.ok(tecnica, 'Técnicas de Intervención Grupal debe estar');
assert.strictEqual(tecnica.room, '802');
assert.deepStrictEqual(tecnica.days.lun, [['08:30', '09:30'], ['09:40', '10:40']]);
const adultos = parsedSchedule.find((c) => /adultos/i.test(c.name));
assert.ok(adultos, 'Psicopatología de Adultos debe estar');
assert.strictEqual(adultos.room, '806');
assert.deepStrictEqual(adultos.days.mar, [['08:30', '09:30'], ['09:40', '10:40']]);
assert.ok(!parsedSchedule.some((c) => /ayudantia/i.test(c.name)), 'ayudantías se ignoran');

// 15. PDF real de Utalmático: bloque y hora en la misma celda, docente en
// fuente pequeña y sala partida en items ("802", "|", "SEMESTRAL").
const headerReal = {
  y: 100,
  items: [
    { x: 76, str: 'HORARIO', h: 8.1 },
    { x: 164, str: 'LUNES', h: 8.1 },
    { x: 245, str: 'MARTES', h: 8.1 },
    { x: 332, str: 'MIÉRCOLES', h: 8.1 },
    { x: 455, str: 'JUEVES', h: 8.1 },
    { x: 577, str: 'VIERNES', h: 8.1 },
    { x: 699, str: 'SÁBADO', h: 8.1 }
  ]
};
const realBlock = {
  y: 0,
  items: [
    { x: 58, str: '1', h: 13.5 },
    { x: 77, str: '08:30 - 09:30', h: 10.8 },
    { x: 149, str: 'CHICO RAMOS CARLOS', h: 6.5 },
    { x: 159, str: 'TECNICAS DE', h: 8.1 },
    { x: 156, str: 'INTERVENCION', h: 8.1 },
    { x: 236, str: 'DANIEL EDMUNDO', h: 6.5 },
    { x: 237, str: 'PSICOPATOLOGIA', h: 8.1 },
    { x: 242, str: 'DE ADULTOS', h: 8.1 },
    { x: 149, str: 'CATEDRA | A |', h: 6.5 },
    { x: 149, str: '3441C227', h: 6.5 },
    { x: 159, str: '802', h: 6.5 },
    { x: 165, str: '|', h: 6.5 },
    { x: 175, str: 'SEMESTRAL', h: 6.5 },
    { x: 236, str: 'CATEDRA | A | 3441C323', h: 6.5 },
    { x: 246, str: '806', h: 6.5 },
    { x: 252, str: '|', h: 6.5 },
    { x: 262, str: 'SEMESTRAL', h: 6.5 }
  ]
};
const parsedReal = parseSchedulePdfRows([headerReal, realBlock]);
const realTecnica = parsedReal.find((c) => /tecnicas/i.test(c.name));
assert.ok(realTecnica, 'nombre del ramo sin docente ni rótulo de bloque');
assert.strictEqual(realTecnica.name, 'TECNICAS DE INTERVENCION');
assert.strictEqual(realTecnica.room, '802');
assert.deepStrictEqual(realTecnica.days.lun, [['08:30', '09:30']]);
const realAdultos = parsedReal.find((c) => /psicopatologia/i.test(c.name));
assert.ok(realAdultos, 'segundo ramo del bloque');
assert.strictEqual(realAdultos.name, 'PSICOPATOLOGIA DE ADULTOS');
assert.strictEqual(realAdultos.room, '806');
assert.deepStrictEqual(realAdultos.days.mar, [['08:30', '09:30']]);
assert.ok(
  !parsedReal.some((c) => /CHICO|DANIEL|EDMUNDO/i.test(c.name)),
  'los docentes no contaminan el nombre del ramo'
);
// El encabezado puede no incluir la palabra HORARIO (u orden distinto):
// los días se detectan por sus nombres exactos.
const headerNoTitle = {
  y: 100,
  items: headerReal.items.filter((item) => item.str !== 'HORARIO')
};
const parsedNoTitle = parseSchedulePdfRows([headerNoTitle, realBlock]);
assert.strictEqual(parsedNoTitle.length, 2, 'detecta los días sin fila HORARIO');

// 16. PDF impreso desde el celular (horizontal): tipo, sección y código vienen
// como items pequeños separados ("CATEDRA", "|", "A", "|", "3441C227").
const phoneBlock = {
  y: 0,
  items: [
    { x: 55, str: '1', h: 6.91 },
    { x: 65, str: '08:30 - 09:30', h: 5.53 },
    { x: 120, str: 'CHICO RAMOS CARLOS', h: 3.32 },
    { x: 109, str: 'TECNICAS DE INTERVENCION', h: 4.15 },
    { x: 131, str: 'GRUPAL', h: 4.15 },
    { x: 120, str: 'CATEDRA', h: 3.32 },
    { x: 137, str: '|', h: 3.32 },
    { x: 139, str: 'A', h: 3.32 },
    { x: 142, str: '|', h: 3.32 },
    { x: 143, str: '3441C227', h: 3.32 },
    { x: 125, str: '802', h: 3.32 },
    { x: 134, str: '|', h: 3.32 },
    { x: 135, str: 'SEMESTRAL', h: 3.32 }
  ]
};
const parsedPhone = parseSchedulePdfRows([headerReal, phoneBlock]);
assert.strictEqual(parsedPhone.length, 1, 'PDF horizontal del celular detectado');
assert.strictEqual(parsedPhone[0].name, 'TECNICAS DE INTERVENCION GRUPAL');
assert.strictEqual(parsedPhone[0].room, '802');
assert.deepStrictEqual(parsedPhone[0].days.lun, [['08:30', '09:30']]);

// 17. Semestres: inferencia por fechas y migración del estado anterior.
const semInferred1 = inferSemesterFromCourses([
  { units: [{ evals: [{ date: '14/04/2026' }, { date: '15/07/2026' }] }] }
]);
assert.strictEqual(semInferred1.name, '2026/1');
assert.strictEqual(semInferred1.startDate, '2026-03-01');
assert.strictEqual(semInferred1.endDate, '2026-07-31');
const semInferred2 = inferSemesterFromCourses([
  { units: [{ evals: [{ date: '20/09/2026' }] }] }
]);
assert.strictEqual(semInferred2.name, '2026/2');
const suggestedSemester = suggestSemesterForDate('2026-12-06');
assert.strictEqual(suggestedSemester.name, '2026/2');
assert.strictEqual(semesterContainsDate(suggestedSemester, '2026-12-06'), true);
assert.strictEqual(semesterContainsDate(suggestedSemester, '2027-01-10'), false);

const semesterCourse = {
  name: 'Curso de prueba',
  units: [
    {
      name: 'Unidad',
      weight: 100,
      exigible: true,
      evals: [
        { name: 'Evaluación', date: '14/04/2026', weight: 100, grade: null }
      ]
    }
  ],
  attendance: { enabled: false, minPct: 80, attended: 0, held: 0, totalEstimated: null }
};
const migratedState = normalizeStatePayload({ courses: [semesterCourse] });
assert.strictEqual(migratedState.courses.length, 1);
assert.strictEqual(migratedState.semester.name, '2026/1');
assert.strictEqual(migratedState.semesterArchives.length, 0);
const archivedState = normalizeStatePayload({
  courses: [],
  semester: {
    id: 'sem_2026_2',
    name: '2026/2',
    startDate: '2026-08-01',
    endDate: '2026-12-31'
  },
  semesterArchives: [
    {
      id: 'sem_2026_1',
      name: '2026/1',
      startDate: '2026-03-01',
      endDate: '2026-07-31',
      courses: [semesterCourse]
    }
  ]
});
assert.strictEqual(archivedState.semesterArchives.length, 1);
assert.strictEqual(archivedState.semesterArchives[0].name, '2026/1');
assert.strictEqual(countCoursesInState(archivedState), 1);
assert.strictEqual(semesterContainsDate(archivedState.semester, '2026-12-06'), true);

// 18. Separación de ramos mezclados por fecha dentro de un mismo semestre.
const mixed2026Course = {
  name: 'Ramo 2026/1',
  units: [{ evals: [{ date: '14/04/2026' }] }]
};
const current2026Course = {
  name: 'Ramo 2026/2',
  units: [{ evals: [{ date: '10/10/2026' }] }]
};
const noDateCourse = { name: 'Sin fechas', units: [{ evals: [{ date: '' }] }] };
assert.strictEqual(inferSemesterForCourse(mixed2026Course).name, '2026/1');
assert.strictEqual(inferSemesterForCourse(current2026Course).name, '2026/2');
assert.strictEqual(inferSemesterForCourse(noDateCourse), null);
const grouped = groupCoursesBySemester(
  [mixed2026Course, current2026Course, noDateCourse],
  { id: 'sem_2026_2', name: '2026/2' }
);
assert.deepStrictEqual(grouped.remaining.map((c) => c.name), ['Ramo 2026/2', 'Sin fechas']);
assert.strictEqual(grouped.groups.length, 1);
assert.strictEqual(grouped.groups[0].meta.name, '2026/1');
assert.deepStrictEqual(grouped.groups[0].courses.map((c) => c.name), ['Ramo 2026/1']);

console.log('✓ Todos los tests del motor chileno, unidades exigibles, acumulativa 70/30, asistencia, matching OCR, parser Utalca, sub-notas, simulaciones y horario semanal pasaron con éxito.');