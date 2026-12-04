#!/usr/bin/env node
/**
 * Verifica que las versiones del userscript y de utalmatico-sync.meta.js
 * estén sincronizadas.
 *
 * Uso:
 *   node tools/check-userscript.js          -> valida (exit 1 si hay diferencias)
 *   node tools/check-userscript.js --write  -> regenera utalmatico-sync.meta.js
 *                                               desde el bloque ==UserScript==
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const userPath = path.join(root, 'utalmatico-sync.user.js');
const metaPath = path.join(root, 'utalmatico-sync.meta.js');

const userSrc = fs.readFileSync(userPath, 'utf8');

const metaMatch = userSrc.match(/^\/\/ ==UserScript==\n([\s\S]*?)^\/\/ ==\/UserScript==/m);
if (!metaMatch) {
  console.error('✗ No se encontró el bloque ==UserScript== en utalmatico-sync.user.js');
  process.exit(1);
}
const metaBlock = `// ==UserScript==\n${metaMatch[1]}// ==/UserScript==`;

const versionMeta = (metaBlock.match(/@version\s+([^\s]+)/) || [])[1];
const versionConst = (userSrc.match(/const SCRIPT_VERSION = '([^']+)'/) || [])[1];

if (!versionMeta) {
  console.error('✗ Falta @version en el bloque ==UserScript==');
  process.exit(1);
}
if (!versionConst) {
  console.error('✗ Falta const SCRIPT_VERSION en el userscript');
  process.exit(1);
}
if (versionMeta !== versionConst) {
  console.error(
    `✗ Versión desincronizada dentro del userscript: @version=${versionMeta} vs SCRIPT_VERSION=${versionConst}`
  );
  process.exit(1);
}

if (process.argv.includes('--write')) {
  fs.writeFileSync(metaPath, metaBlock + '\n');
  console.log(`✓ utalmatico-sync.meta.js regenerado (v${versionMeta})`);
  process.exit(0);
}

const existingMeta = fs.readFileSync(metaPath, 'utf8');
const existingVersion = (existingMeta.match(/@version\s+([^\s]+)/) || [])[1];
if (existingVersion !== versionMeta) {
  console.error(
    `✗ meta.js desactualizado: meta.js=@${existingVersion} vs user.js=@${versionMeta}. Corre: node tools/check-userscript.js --write`
  );
  process.exit(1);
}

console.log(`✓ Userscript y meta.js sincronizados en v${versionMeta}`);
