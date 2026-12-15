#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync, spawnSync } from 'node:child_process';
import { ZipArchive } from 'archiver';
import { runAllTests } from './run-tests.mjs';

// Enforce English language across all child processes (.NET CLI, MSBuild, Git, etc.)
process.env.DOTNET_CLI_UI_LANGUAGE = 'en-US';
process.env.VSLANG = '1033';
process.env.LC_ALL = 'en_US.UTF-8';
process.env.LANG = 'en_US.UTF-8';
process.env.MSBUILDDISABLENODEREUSE = '1';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
let profile = null;
let targetVersion = null;
let skipTests = false;
let includeLive = false;
let createTag = false;

for (const arg of args) {
  if (arg === '--skip-tests') {
    skipTests = true;
  } else if (arg === '--live') {
    includeLive = true;
  } else if (arg === '--create-tag' || arg === '-t') {
    createTag = true;
  } else if (arg === '-h' || arg === '--help') {
    printHelp();
    process.exit(0);
  } else if (!arg.startsWith('-')) {
    if (!profile) {
      profile = arg.trim();
    } else if (!targetVersion) {
      targetVersion = arg.trim();
    }
  }
}

function printHelp() {
  console.log(`
AI Agent Hub - Release Packaging Script

Usage:
  npm run release <profile> [version] [options]
  node scripts/release.mjs <profile> [version] [options]

Supported Profiles:
  win64                      Windows x64 single-file standalone package
  portable                   Framework-dependent cross-platform package

Examples:
  npm run release win64
  npm run release win64 0.1.0
  npm run release win64 0.1.0 -- --create-tag
  npm run release portable 0.1.0
  npm run release win64 0.1.0 -- --live
  npm run release portable 0.2.0-beta.1 --skip-tests

Options:
  --create-tag, -t         Create a local Git tag (e.g. v0.1.0) if it does not exist
  --live                   Include live CLI provider tests (Category=LiveProvider)
  --skip-tests             Skip running test suites before publishing
  -h, --help               Show this help message
`);
}

// 0. Validate required profile argument and resolve pubxml configuration
if (!profile) {
  console.error(`\n❌ Error: Missing required <profile> argument.\n`);
  console.error(`Usage:`);
  console.error(`  npm run release <profile> [version] [options]`);
  console.error(`  node scripts/release.mjs <profile> [version] [options]\n`);
  console.error(`Supported profiles (from src/AIAgentHub.Web/Properties/PublishProfiles):`);
  console.error(`  - win64`);
  console.error(`  - portable\n`);
  console.error(`Examples:`);
  console.error(`  npm run release win64 0.1.0`);
  console.error(`  npm run release portable 0.1.0 --create-tag\n`);
  process.exit(1);
}

const projectDir = path.join(rootDir, 'src', 'AIAgentHub.Web');
const projectFile = path.join(projectDir, 'AIAgentHub.Web.csproj');
const pubxmlFile = path.join(projectDir, 'Properties', 'PublishProfiles', `${profile}.pubxml`);

if (!fs.existsSync(pubxmlFile)) {
  console.error(`\n❌ Error: Publish profile '${profile}.pubxml' was not found.`);
  console.error(`   Looked at: ${pubxmlFile}\n`);
  console.error(`Available profiles in src/AIAgentHub.Web/Properties/PublishProfiles:`);
  try {
    const profilesDir = path.join(projectDir, 'Properties', 'PublishProfiles');
    if (fs.existsSync(profilesDir)) {
      const available = fs.readdirSync(profilesDir)
        .filter(f => f.endsWith('.pubxml'))
        .map(f => f.replace(/\.pubxml$/, ''));
      available.forEach(p => console.error(`   - ${p}`));
    }
  } catch { }
  console.error('');
  process.exit(1);
}

let publishUrl = null;
const pubxmlContent = fs.readFileSync(pubxmlFile, 'utf-8');
const match = pubxmlContent.match(/<PublishUrl>(.*?)<\/PublishUrl>/i);
if (match && match[1]?.trim()) {
  publishUrl = match[1].trim();
}

if (!publishUrl) {
  console.error(`\n❌ Error: <PublishUrl> tag is missing or empty in publish profile '${pubxmlFile}'.\n`);
  process.exit(1);
}

const normalizedPublishUrl = publishUrl.replace(/[\\/]+/g, path.sep);
const targetPublishDir = path.isAbsolute(normalizedPublishUrl)
  ? normalizedPublishUrl
  : path.resolve(projectDir, normalizedPublishUrl);

// Auto-detect version if omitted
if (!targetVersion) {
  // Try exact Git tag on HEAD first
  try {
    const gitTagResult = spawnSync('git', ['describe', '--tags', '--exact-match', 'HEAD'], { // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
      cwd: rootDir,
      encoding: 'utf-8',
    });
    if (gitTagResult.status === 0 && gitTagResult.stdout?.trim()) {
      targetVersion = gitTagResult.stdout.trim();
      console.log(`🏷️ Detected release version from current Git tag: ${targetVersion}`);
    }
  } catch { }

  // Fallback to root package.json version
  if (!targetVersion) {
    const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
    targetVersion = rootPkg.version || '0.1.0';
    console.log(`📦 Using release version from package.json: ${targetVersion}`);
  }
}

// Strip leading 'v' if provided e.g. v0.1.0 -> 0.1.0
targetVersion = targetVersion.replace(/^v/i, '');

const semverRegex = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;
if (!semverRegex.test(targetVersion)) {
  console.error(`❌ Error: Invalid semantic version '${targetVersion}'. Format must be X.Y.Z (e.g. 0.1.0 or 0.2.0-beta.1).`);
  process.exit(1);
}

// Validate Git tag vs HEAD state and clean-tree hygiene to guarantee reproducibility
let tagExistsForTarget = false;
try {
  const tagName = `v${targetVersion}`;
  const tagResolve = spawnSync('git', ['rev-parse', '-q', '--verify', `refs/tags/${tagName}^{commit}`], { // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
    cwd: rootDir,
    encoding: 'utf-8',
  });

  if (tagResolve.status === 0 && tagResolve.stdout?.trim()) {
    tagExistsForTarget = true;
    const tagCommit = tagResolve.stdout.trim();
    const headResolve = spawnSync('git', ['rev-parse', 'HEAD'], { // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
      cwd: rootDir,
      encoding: 'utf-8',
    });
    const headCommit = headResolve.stdout?.trim();

    if (headCommit && tagCommit !== headCommit) {
      console.error(`\n❌ Error: Git tag '${tagName}' already exists in this repository, but current HEAD does not point to it.`);
      console.error(`   Tagged commit:  ${tagCommit.slice(0, 8)}`);
      console.error(`   Current HEAD:   ${headCommit.slice(0, 8)}`);
      console.error(`\nTo build or verify release ${tagName}, please checkout the tag first:`);
      console.error(`  git checkout ${tagName}`);
      console.error(`  npm run release ${profile}\n`);
      process.exit(1);
    }

    const dirtyCheck = spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], {
      cwd: rootDir,
      encoding: 'utf-8',
    });
    if (dirtyCheck.status === 0 && dirtyCheck.stdout?.trim()) {
      console.warn(`\n⚠️  WARNING: Git tag '${tagName}' exists, but tracked files have uncommitted modifications:`);
      console.warn(dirtyCheck.stdout.trimEnd());
      console.warn('   Generated archive checksum may not match a clean checkout of the tag.\n');
    }
  }
} catch { }

console.log(`\n======================================================`);
console.log(`🚀 Preparing AI Agent Hub Release: v${targetVersion} [Profile: ${profile}]`);
console.log(`======================================================\n`);

// 1. Synchronize version across project files (only if changed)
console.log('📝 Synchronizing version across repository files...');

// 1.1 Root package.json
const rootPkgPath = path.join(rootDir, 'package.json');
const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf-8'));
if (rootPkg.version !== targetVersion) {
  rootPkg.version = targetVersion;
  fs.writeFileSync(rootPkgPath, JSON.stringify(rootPkg, null, 2) + '\n', 'utf-8');
  console.log(`  ✓ package.json -> ${targetVersion}`);
} else {
  console.log(`  ✓ package.json (already ${targetVersion})`);
}

// 1.2 Frontend package.json
const frontendPkgPath = path.join(rootDir, 'src', 'AIAgentHub.Web', 'frontend', 'package.json');
if (fs.existsSync(frontendPkgPath)) {
  const fePkg = JSON.parse(fs.readFileSync(frontendPkgPath, 'utf-8'));
  if (fePkg.version !== targetVersion) {
    fePkg.version = targetVersion;
    fs.writeFileSync(frontendPkgPath, JSON.stringify(fePkg, null, 2) + '\n', 'utf-8');
    console.log(`  ✓ src/AIAgentHub.Web/frontend/package.json -> ${targetVersion}`);
  } else {
    console.log(`  ✓ src/AIAgentHub.Web/frontend/package.json (already ${targetVersion})`);
  }
}

// 1.3 Directory.Build.props
const propsPath = path.join(rootDir, 'Directory.Build.props');
if (fs.existsSync(propsPath)) {
  let propsContent = fs.readFileSync(propsPath, 'utf-8');
  const baseVerMatch = propsContent.match(/<BaseVersion>(.*?)<\/BaseVersion>/);
  if (!baseVerMatch || baseVerMatch[1] !== targetVersion) {
    propsContent = propsContent.replace(/<BaseVersion>.*?<\/BaseVersion>/, `<BaseVersion>${targetVersion}</BaseVersion>`);
    fs.writeFileSync(propsPath, propsContent, 'utf-8');
    console.log(`  ✓ Directory.Build.props -> BaseVersion: ${targetVersion}`);
  } else {
    console.log(`  ✓ Directory.Build.props (BaseVersion already ${targetVersion})`);
  }
}

// 1.4 Changelog.md
const changelogPath = path.join(rootDir, 'docs', 'product', 'Changelog.md');
if (fs.existsSync(changelogPath)) {
  let changelogContent = fs.readFileSync(changelogPath, 'utf-8');
  const utcTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (changelogContent.includes('## [Unreleased]')) {
    changelogContent = changelogContent.replace(
      '## [Unreleased]',
      `## [${targetVersion}] - ${utcTimestamp}`
    );
    fs.writeFileSync(changelogPath, changelogContent, 'utf-8');
    console.log(`  ✓ docs/product/Changelog.md -> [${targetVersion}] - ${utcTimestamp}`);
  }
}

// 2. Run Test Suites
if (!skipTests) {
  runAllTests(rootDir, 'release', { includeLive });
}

// 3. Publish Release Artifacts
console.log(`\n📦 Building & Publishing Release (Profile: ${profile})...`);
console.log(`📁 Target publish directory: ${targetPublishDir}`);

if (fs.existsSync(targetPublishDir)) {
  try {
    fs.rmSync(targetPublishDir, { recursive: true, force: true });
  } catch {
    console.log('🔍 Releasing locking processes for publish directory...');
    try {
      if (process.platform === 'win32') {
        execSync(String.raw`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name = 'AIAgentHub.Web.exe'\" | Where-Object { \$_.ExecutablePath -like '*publish*' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force }"`, { stdio: 'ignore' });
      } else {
        execSync('/usr/bin/pkill -f AIAgentHub.Web', { stdio: 'ignore' });
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
      fs.rmSync(targetPublishDir, { recursive: true, force: true });
    } catch { }
  }
}

const publishArgs = [
  'publish',
  projectFile,
  '-c',
  'Release',
  `/p:PublishProfile=${profile}`,
  `/p:PublishDir=${targetPublishDir}${path.sep}`,
];

const publishResult = spawnSync('dotnet', publishArgs, { // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
  stdio: 'inherit',
  cwd: rootDir,
});

if (publishResult.status !== 0) {
  console.error(`\n❌ dotnet publish failed with exit code ${publishResult.status}`);
  process.exit(publishResult.status ?? 1);
}

console.log(`\n✅ dotnet publish succeeded -> ${targetPublishDir}`);

// 3.1 Resolve release timestamp (from Git tag/HEAD, Changelog release datetime, or deterministic fallback)
function getChangelogReleaseTimestamp(version) {
  const changelogFile = path.join(rootDir, 'docs', 'product', 'Changelog.md');
  if (!fs.existsSync(changelogFile)) {
    return null;
  }

  const content = fs.readFileSync(changelogFile, 'utf-8');
  const escapedVersion = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const versionPattern = new RegExp(
    `^#{1,2}\\s*\\[${escapedVersion}\\]\\s*-\\s*(\\d{4}-\\d{2}-\\d{2}(?:T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:?\\d{2}))?)`,
    'm'
  );
  const dateMatch = content.match(versionPattern);
  if (!dateMatch || !dateMatch[1]) {
    return null;
  }

  const rawDate = dateMatch[1].includes('T')
    ? dateMatch[1]
    : `${dateMatch[1]}T00:00:00Z`;
  const parsed = new Date(rawDate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getReleaseTimestamp(version, tagExists = false) {
  let gitDate = null;
  let targetRef = 'HEAD';

  try {
    const tagRef = `v${version}`;
    const tagCheck = spawnSync('git', ['rev-parse', '-q', '--verify', `refs/tags/${tagRef}`], { // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
      cwd: rootDir,
      encoding: 'utf-8',
    });

    targetRef = (tagCheck.status === 0 && tagCheck.stdout?.trim()) ? tagRef : 'HEAD';
    const gitLog = spawnSync('git', ['log', '-1', '--format=%cI', targetRef], { // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
      cwd: rootDir,
      encoding: 'utf-8',
    });

    if (gitLog.status === 0 && gitLog.stdout?.trim()) {
      const parsedGit = new Date(gitLog.stdout.trim());
      if (!Number.isNaN(parsedGit.getTime())) {
        gitDate = parsedGit;
      }
    }
  } catch { }

  const changelogDate = getChangelogReleaseTimestamp(version);

  if (gitDate && changelogDate && gitDate.getTime() !== changelogDate.getTime()) {
    if (tagExists) {
      console.error(`\n❌ Error: Release timestamp mismatch between Git tag '${targetRef}' and docs/product/Changelog.md!`);
      console.error(`   Git (${targetRef}):      ${gitDate.toISOString()}`);
      console.error(`   Changelog.md (v${version}): ${changelogDate.toISOString()}`);
      console.error('   Update Changelog.md and the tagged commit (with GIT_COMMITTER_DATE) before packaging.\n');
      process.exit(1);
    }

    console.warn(`\n⚠️  WARNING: Git ${targetRef} commit timestamp (${gitDate.toISOString()}) differs from docs/product/Changelog.md (${changelogDate.toISOString()}).`);
    console.warn('   Align both with GIT_COMMITTER_DATE before creating the release tag so cloned and ZIP builds match.\n');
  } else if (tagExists && !changelogDate) {
    console.warn(`\n⚠️  WARNING: Tag 'v${version}' exists, but no dated '# [${version}] - <UTC>' entry was found in docs/product/Changelog.md.`);
    console.warn('   Users building from a GitHub source ZIP without .git will not match the tagged archive checksum.\n');
  }

  if (gitDate) {
    console.log(`⏱️ Using release timestamp from Git (${targetRef}): ${gitDate.toISOString()}`);
    return gitDate;
  }

  if (changelogDate) {
    console.log(`⏱️ Using release timestamp from docs/product/Changelog.md (v${version}): ${changelogDate.toISOString()}`);
    return changelogDate;
  }

  console.warn(`
⚠️  WARNING: Git repository/tag commit timestamp not detected and no release datetime was found in docs/product/Changelog.md for v${version}.
   Using fallback deterministic timestamp: 2026-01-01T00:00:00Z.
   Notice: If you are building from loose files without a release entry timestamp in Changelog.md,
   the generated release checksum may not match the official GitHub release.
`);

  return new Date('2026-01-01T00:00:00Z');
}

const releaseDate = getReleaseTimestamp(targetVersion, tagExistsForTarget);
const rfc1123Date = releaseDate.toUTCString();

// 3.2 Normalize ASP.NET Core staticwebassets manifest timestamps for deterministic builds
const manifestFiles = fs.readdirSync(targetPublishDir).filter(f => f.endsWith('.staticwebassets.endpoints.json'));
for (const mf of manifestFiles) {
  const mfPath = path.join(targetPublishDir, mf);
  let content = fs.readFileSync(mfPath, 'utf-8');
  content = content.replace(/\{"Name":"Last-Modified","Value":"[^"]*"\}/g, `{"Name":"Last-Modified","Value":"${rfc1123Date}"}`);
  fs.writeFileSync(mfPath, content, 'utf-8');
}

// 4. Create Archive & SHA-256 Checksum (Deterministic & Reproducible)
function getAllFilesSync(dir, baseDir = dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  let files = [];
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replaceAll('\\', '/');
    if (entry.isDirectory()) {
      files = files.concat(getAllFilesSync(fullPath, baseDir));
    } else {
      files.push({ fullPath, relPath });
    }
  }
  return files;
}

function createZipArchive(sourceDir, zipFilePath) {
  const archiveDir = path.dirname(zipFilePath);
  if (!fs.existsSync(archiveDir)) {
    fs.mkdirSync(archiveDir, { recursive: true });
  }

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipFilePath);
    const archive = new ZipArchive({ zlib: { level: 9 } });

    output.on('close', () => resolve());
    archive.on('warning', (err) => {
      if (err.code === 'ENOENT') {
        console.warn('⚠️ Archiver warning:', err);
      } else {
        reject(err);
      }
    });
    archive.on('error', (err) => reject(err));
    archive.pipe(output);

    // Normalize timestamp, file order, and buffer contents for deterministic bitwise-identical builds
    const allFiles = getAllFilesSync(sourceDir);
    for (const file of allFiles) {
      const buffer = fs.readFileSync(file.fullPath);
      archive.append(buffer, { name: file.relPath, date: releaseDate, mode: 0o644 });
    }

    archive.finalize();
  });
}

function generateSha256(filePath, checksumFilePath) {
  const fileBuffer = fs.readFileSync(filePath);
  const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
  const filename = path.basename(filePath);

  let lines = [];
  if (fs.existsSync(checksumFilePath)) {
    lines = fs.readFileSync(checksumFilePath, 'utf-8')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0 && !l.endsWith(filename));
  }
  lines.push(`${hash}  ${filename}`);
  fs.writeFileSync(checksumFilePath, lines.join('\n') + '\n', 'utf-8');
  return hash;
}

function verifyArchiveIntegrity(zipFilePath, checksumFilePath, expectedHash) {
  const stats = fs.statSync(zipFilePath);
  if (stats.size <= 0) {
    console.error(`\n❌ Error: Generated archive is empty: ${zipFilePath}\n`);
    process.exit(1);
  }

  const verifiedHash = crypto.createHash('sha256').update(fs.readFileSync(zipFilePath)).digest('hex');
  if (verifiedHash !== expectedHash) {
    console.error(`\n❌ Error: SHA-256 verification mismatch after writing ${zipFilePath}!`);
    console.error(`   Expected: ${expectedHash}`);
    console.error(`   Actual:   ${verifiedHash}\n`);
    process.exit(1);
  }

  const filename = path.basename(zipFilePath);
  const checksumLines = fs.readFileSync(checksumFilePath, 'utf-8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.endsWith(`  ${filename}`));
  if (checksumLines.length !== 1 || !checksumLines[0].startsWith(`${expectedHash}  `)) {
    console.error(`\n❌ Error: Checksum entry in ${checksumFilePath} failed verification for ${filename}.\n`);
    process.exit(1);
  }
}

console.log(`\n📦 Creating release archive & checksum...`);
const archiveDir = path.join(rootDir, 'archive');
const zipFilename = `AIAgentHub-v${targetVersion}_${profile}.zip`;
const resolvedZipPath = path.join(archiveDir, zipFilename);
const resolvedChecksumPath = path.join(archiveDir, 'SHA256.txt');

await createZipArchive(targetPublishDir, resolvedZipPath);

const stats = fs.statSync(resolvedZipPath);
const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
const sha256Hash = generateSha256(resolvedZipPath, resolvedChecksumPath);
verifyArchiveIntegrity(resolvedZipPath, resolvedChecksumPath, sha256Hash);

if (createTag) {
  const tagName = `v${targetVersion}`;
  try {
    const existingTag = spawnSync('git', ['tag', '-l', tagName], { cwd: rootDir, encoding: 'utf-8' }); // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
    if (existingTag.stdout?.trim() === tagName) {
      console.log(`🏷️ Git tag '${tagName}' already exists.`);
    } else {
      const tagResult = spawnSync('git', ['tag', '-a', tagName, '-m', `Release ${tagName}`], { cwd: rootDir, encoding: 'utf-8' }); // NOSONAR - dev-only build script; hardcoding absolute path not portable across machines/CI
      if (tagResult.status === 0) {
        console.log(`🏷️ Created Git tag '${tagName}' successfully.`);
      } else {
        console.warn(`⚠️ Could not create Git tag: ${tagResult.stderr}`);
      }
    }
  } catch (err) {
    console.warn(`⚠️ Failed to create Git tag:`, err.message);
  }
}

console.log(`\n======================================================`);
console.log(`🎉 Release v${targetVersion} [${profile}] Created Successfully!`);
console.log(`======================================================`);
console.log(`📁 Archive:  ${path.relative(rootDir, resolvedZipPath)} (${sizeMb} MB)`);
console.log(`🔒 Checksum: ${path.relative(rootDir, resolvedChecksumPath)}`);
console.log(`🔑 SHA-256:  ${sha256Hash}`);
console.log(`======================================================\n`);
