// Tests del userscript de sincronización Utalmático.
// Valida que el parser compartido (UtalcaParser) y normalizeGrade se comporten
// igual que el parser de la app, y que la exportación Node funcione.
const assert = require('assert');
const {
  UtalcaParser,
  normalizeGrade,
  normalizeText,
  matchKey,
  SCRIPT_VERSION
} = require('./utalmatico-sync.user.js');

// 1. normalizeGrade del userscript (escala chilena + entrada rápida)
assert.strictEqual(normalizeGrade('6.5'), 6.5);
assert.strictEqual(normalizeGrade('6,5'), 6.5);
assert.strictEqual(normalizeGrade('65'), 6.5);
assert.strictEqual(normalizeGrade('395'), 3.95);
assert.strictEqual(normalizeGrade('8.5'), null);
assert.strictEqual(normalizeGrade('abc'), null);
assert.strictEqual(normalizeGrade(''), null);

// 2. Helpers de texto
assert.strictEqual(normalizeText('  Hola   mundo  '), 'Hola mundo');
assert.strictEqual(
  matchKey('Área Psicología'),
  'area psicologia'.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
);

// 3. Parser en pantallazo de una unidad (mismo fixture que la app)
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
assert.strictEqual(parsed1.units[0].evals[1].grade, 6.5);

// 4. Parser con 2 unidades EXIGIBLE + Acum.Opcional + Asistencia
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
assert.strictEqual(parsed2.units[0].evals.length, 4);
assert.strictEqual(parsed2.units[1].evals.length, 4);
assert.strictEqual(parsed2.acumOpcional.enabled, true);
assert.strictEqual(parsed2.acumOpcional.weight, 30);
assert.strictEqual(parsed2.attendance.enabled, true);
assert.strictEqual(parsed2.attendance.minPct, 80);

// 5. Versión exportada para UI/telemetría
assert.strictEqual(typeof SCRIPT_VERSION, 'string');
assert.ok(/^\d+\.\d+\.\d+$/.test(SCRIPT_VERSION));

console.log('✓ Todos los tests del userscript (parser Utalca, normalizeGrade y helpers) pasaron con éxito.');
