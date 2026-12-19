/**
 * Compiles src/ to dist/ one file at a time, without type checking. A full `tsc` build loads every library's types and
 * needs ~600 MB, more than small hosts (Render, 512 MB) allow. Types are checked by `pnpm lint` instead.
 * Usage: node scripts/build.js [outDir]
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const host = { fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, readDirectory: ts.sys.readDirectory, useCaseSensitiveFileNames: true, getCurrentDirectory: () => root, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); } };
const config = ts.getParsedCommandLineOfConfigFile(path.join(root, 'tsconfig.build.json'), {}, host);
const { rootDir, outDir: defaultOut } = config.options;
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : defaultOut;

const errors = [...config.errors];
let count = 0;
for (const file of config.fileNames.filter((f) => !f.endsWith('.d.ts'))) {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: config.options, fileName: file, reportDiagnostics: true });
  errors.push(...out.diagnostics);
  const target = path.join(outDir, path.relative(rootDir, file)).replace(/\.ts$/, '.js');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, out.outputText);
  count++;
}
if (errors.length) {
  console.error(ts.formatDiagnostics(errors, { getCanonicalFileName: (f) => f, getCurrentDirectory: () => root, getNewLine: () => '\n' }));
  process.exit(1);
}
console.log(`Compiled ${count} files to ${path.relative(root, outDir) || outDir}`);
