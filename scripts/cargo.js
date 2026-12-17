'use strict';

/**
 * Runs cargo with the Visual Studio C++ environment on Windows.
 * On macOS and Linux it simply forwards to cargo.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);

function findVsDevCmd() {
  if (process.platform !== 'win32') return null;
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const candidates = [];
  const vswhere = path.join(programFilesX86, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');

  if (fs.existsSync(vswhere)) {
    const query = spawnSync(vswhere, [
      '-latest',
      '-products',
      '*',
      '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
      '-property',
      'installationPath'
    ], { encoding: 'utf8' });
    const root = (query.stdout || '').trim().split(/\r?\n/)[0];
    if (root) candidates.push(path.join(root, 'Common7', 'Tools', 'VsDevCmd.bat'));
  }

  for (const edition of ['BuildTools', 'Community', 'Professional', 'Enterprise']) {
    for (const base of [programFilesX86, programFiles]) {
      candidates.push(
        path.join(base, 'Microsoft Visual Studio', '2022', edition, 'Common7', 'Tools', 'VsDevCmd.bat')
      );
    }
  }

  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function quoteArg(value) {
  const text = String(value);
  return /[\s"&|<>^()]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function findWindowsSdk() {
  if (process.platform !== 'win32') return null;
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const kits = path.join(programFilesX86, 'Windows Kits', '10');
  let versions = [];
  try {
    versions = fs.readdirSync(path.join(kits, 'Lib'))
      .filter((name) => /^10\./.test(name))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  } catch {
    return null;
  }
  for (const version of versions.reverse()) {
    const lib = path.join(kits, 'Lib', version, 'um', 'x64');
    const bin = path.join(kits, 'bin', version, 'x64');
    if (fs.existsSync(path.join(lib, 'kernel32.lib'))) {
      return { lib, bin: fs.existsSync(bin) ? bin : null };
    }
  }
  return null;
}

const cargoBin = process.platform === 'win32'
  ? path.join(process.env.USERPROFILE || '', '.cargo', 'bin', 'cargo.exe')
  : 'cargo';
const cargoPath = fs.existsSync(cargoBin) ? cargoBin : 'cargo';
const devCmd = findVsDevCmd();

let result;
if (devCmd) {
  const script = path.join(os.tmpdir(), `hackdeck-cargo-${process.pid}.cmd`);
  const command = [quoteArg(cargoPath), ...args.map(quoteArg)].join(' ');
  const sdk = findWindowsSdk();
  const lines = [
    '@echo off',
    `call "${devCmd}" -arch=x64 -host_arch=x64 >nul`
  ];
  if (sdk) {
    lines.push(`set "LIB=%LIB%;${sdk.lib}"`);
    if (sdk.bin) lines.push(`set "PATH=%PATH%;${sdk.bin}"`);
  }
  lines.push(command, 'exit /b %ERRORLEVEL%');
  fs.writeFileSync(script, lines.join('\r\n'));
  result = spawnSync('cmd.exe', ['/d', '/c', script], { stdio: 'inherit' });
  fs.unlinkSync(script);
} else {
  result = spawnSync(cargoPath, args, { stdio: 'inherit' });
}

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
