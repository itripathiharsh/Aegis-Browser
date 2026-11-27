#!/usr/bin/env node
/**
 * Release artifact validator, SHA-256 checksum builder, and release-notes generator
 * for cross-repository publishing to nivrokforall/nivrok-releases.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const DEFAULT_EXPECTED_PACKAGE_ID = 'io.github.itripathiharsh.nivrok';
const MIN_BINARY_BYTES = 100 * 1024;

/** Compute uppercase hex SHA-256 digest of a file or Buffer. */
export function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  };
}

/**
 * Parse ZIP Central Directory entry names cleanly without external unzip binaries.
 * Throws if End-of-Central-Directory or local ZIP signatures are invalid.
 */
export function listZipEntries(zipPath) {
  const buf = fs.readFileSync(zipPath);
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) {
    throw new Error(`Invalid ZIP/APK signature: ${zipPath}`);
  }

  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(`Missing ZIP End of Central Directory: ${zipPath}`);
  }

  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  if (cdOffset + cdSize > buf.length) {
    throw new Error(`Corrupt ZIP Central Directory bounds: ${zipPath}`);
  }

  const names = [];
  let ptr = cdOffset;
  for (let idx = 0; idx < entryCount; idx += 1) {
    if (ptr + 46 > buf.length || buf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error(`Corrupt ZIP Central Directory header at index ${idx}: ${zipPath}`);
    }
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const entryName = buf.toString('utf8', ptr + 46, ptr + 46 + nameLen);
    names.push(entryName);
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

/**
 * Parse Debian `ar` archive (used by webOS `.ipk`) and return `{ name -> Buffer }` map.
 */
export function readArArchive(arPath) {
  const buf = fs.readFileSync(arPath);
  const magic = buf.toString('ascii', 0, 8);
  if (magic !== '!<arch>\n') {
    throw new Error(`Invalid webOS IPK (ar) magic header in ${arPath}`);
  }
  const members = new Map();
  let offset = 8;
  while (offset + 60 <= buf.length) {
    const rawName = buf.toString('ascii', offset, offset + 16).trim();
    const cleanName = rawName.replace(/\/$/, '');
    const size = Number.parseInt(buf.toString('ascii', offset + 48, offset + 58).trim(), 10);
    const trailer = buf.toString('ascii', offset + 58, offset + 60);
    if (trailer !== '`\n' || !Number.isFinite(size) || size < 0) {
      throw new Error(`Corrupt ar member header at offset ${offset} in ${arPath}`);
    }
    const start = offset + 60;
    const end = start + size;
    if (end > buf.length) {
      throw new Error(`Truncated ar member '${cleanName}' in ${arPath}`);
    }
    members.set(cleanName, buf.subarray(start, end));
    offset = end + (size % 2);
  }
  return members;
}

/** Extract files/names from a POSIX ustar Buffer cleanly in Node.js. */
export function parseTarEntries(tarBuf) {
  const files = new Map();
  let offset = 0;
  while (offset + 512 <= tarBuf.length) {
    const header = tarBuf.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;

    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = (prefix ? `${prefix}/${rawName}` : rawName).replace(/^\.\//, '');
    const sizeOctal = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = sizeOctal ? Number.parseInt(sizeOctal, 8) : 0;
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Corrupt tar entry size for '${fullName}'`);
    }

    const bodyStart = offset + 512;
    const bodyEnd = bodyStart + size;
    if (bodyEnd > tarBuf.length) {
      throw new Error(`Truncated tar entry '${fullName}'`);
    }
    files.set(fullName, tarBuf.subarray(bodyStart, bodyEnd));
    offset = bodyStart + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** Validate built Android Release APK structure and bundled assets. */
export function validateApkArtifact(apkPath, minBytes = MIN_BINARY_BYTES) {
  if (!fs.existsSync(apkPath)) {
    throw new Error(`Missing Android APK artifact: ${apkPath}`);
  }
  const digest = sha256File(apkPath);
  if (digest.bytes < minBytes) {
    throw new Error(`APK artifact too small (${digest.bytes} bytes < ${minBytes}): ${apkPath}`);
  }

  const entries = new Set(listZipEntries(apkPath));
  const required = [
    'AndroidManifest.xml',
    'classes.dex',
    'assets/ui/index.html',
    'assets/filters/easylist-core.txt',
  ];
  for (const req of required) {
    if (!entries.has(req)) {
      throw new Error(`APK missing required entry '${req}': ${apkPath}`);
    }
  }

  const duplicateFilterPrefix = 'assets/ui/filters/easylist';
  for (const entry of entries) {
    if (entry.startsWith(duplicateFilterPrefix)) {
      throw new Error(`APK contains bloated duplicate filter asset '${entry}'`);
    }
  }
  return digest;
}

/** Validate built LG webOS IPK archive, bundled Luna proxy service, and package ID/version. */
export function validateIpkArtifact({
  canonicalPath,
  friendlyPath,
  expectedPackageId = DEFAULT_EXPECTED_PACKAGE_ID,
  expectedCoreVersion,
  minBytes = MIN_BINARY_BYTES,
}) {
  for (const p of [canonicalPath, friendlyPath]) {
    if (!p || !fs.existsSync(p)) {
      throw new Error(`Missing webOS IPK artifact: ${p}`);
    }
  }

  const canonDigest = sha256File(canonicalPath);
  const friendDigest = sha256File(friendlyPath);
  if (canonDigest.bytes < minBytes) {
    throw new Error(`IPK artifact too small (${canonDigest.bytes} bytes < ${minBytes}): ${canonicalPath}`);
  }
  if (canonDigest.sha256 !== friendDigest.sha256 || canonDigest.bytes !== friendDigest.bytes) {
    throw new Error(
      `IPK mismatch between canonical (${canonDigest.sha256}) and friendly (${friendDigest.sha256})`
    );
  }

  const arMembers = readArArchive(canonicalPath);
  for (const reqMember of ['debian-binary', 'control.tar.gz', 'data.tar.gz']) {
    if (!arMembers.has(reqMember)) {
      throw new Error(`IPK archive missing '${reqMember}': ${canonicalPath}`);
    }
  }

  const dataTar = zlib.gunzipSync(arMembers.get('data.tar.gz'));
  const files = parseTarEntries(dataTar);

  const appPrefix = `usr/palm/applications/${expectedPackageId}`;
  const svcPrefix = `usr/palm/services/${expectedPackageId}.service`;
  const appInfoBuf = files.get(`${appPrefix}/appinfo.json`);
  if (!appInfoBuf) {
    throw new Error(`IPK missing ${appPrefix}/appinfo.json`);
  }
  const appInfo = JSON.parse(appInfoBuf.toString('utf8'));
  if (appInfo.id !== expectedPackageId) {
    throw new Error(`IPK appinfo.json id '${appInfo.id}' != '${expectedPackageId}'`);
  }
  if (expectedCoreVersion && appInfo.version !== expectedCoreVersion) {
    throw new Error(
      `IPK appinfo.json version '${appInfo.version}' != expected '${expectedCoreVersion}'`
    );
  }

  for (const reqPath of [
    `${appPrefix}/index.html`,
    `${svcPrefix}/services.json`,
    `${svcPrefix}/service.js`,
    `${svcPrefix}/proxyServer.js`,
    `${svcPrefix}/filters/easylist-core.txt`,
  ]) {
    if (!files.has(reqPath)) {
      throw new Error(`IPK missing required payload '${reqPath}'`);
    }
  }

  return canonDigest;
}

/** Build deterministic SHA256SUMS.txt and RELEASE_BODY.md inside outDir. */
export function prepareReleaseBundle({
  tag,
  fullVersion,
  coreVersion,
  isPrerelease,
  apkPath,
  ipkCanonicalPath,
  ipkFriendlyPath,
  releaseNotesPath,
  outDir,
  expectedPackageId = DEFAULT_EXPECTED_PACKAGE_ID,
  minBytes = MIN_BINARY_BYTES,
}) {
  const apkInfo = validateApkArtifact(apkPath, minBytes);
  const ipkInfo = validateIpkArtifact({
    canonicalPath: ipkCanonicalPath,
    friendlyPath: ipkFriendlyPath,
    expectedPackageId,
    expectedCoreVersion: coreVersion,
    minBytes,
  });

  fs.mkdirSync(outDir, { recursive: true });
  const stagedFiles = [
    {
      src: ipkFriendlyPath,
      name: `Nivrok-v${fullVersion}.ipk`,
      platform: 'LG webOS Smart TV (Primary `.ipk`)',
      ...ipkInfo,
    },
    {
      src: ipkCanonicalPath,
      name: `${expectedPackageId}_${coreVersion}_all.ipk`,
      platform: 'LG webOS Smart TV (Canonical package filename)',
      ...ipkInfo,
    },
    {
      src: apkPath,
      name: `Nivrok-v${fullVersion}.apk`,
      platform: 'Android / Android TV (Secondary signed `.apk`)',
      ...apkInfo,
    },
  ];

  for (const item of stagedFiles) {
    fs.copyFileSync(item.src, path.join(outDir, item.name));
  }

  const checksumLines = stagedFiles
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((f) => `${f.sha256}  ${f.name}`);
  const checksumPath = path.join(outDir, 'SHA256SUMS.txt');
  fs.writeFileSync(checksumPath, `${checksumLines.join('\n')}\n`, 'utf8');

  let notesSection = '';
  if (releaseNotesPath && fs.existsSync(releaseNotesPath)) {
    const rawNotes = fs.readFileSync(releaseNotesPath, 'utf8').trim();
    const versionMatchesHeading =
      rawNotes.includes(`v${fullVersion}`) || (!isPrerelease && rawNotes.includes(`v${coreVersion}`));
    if (versionMatchesHeading) {
      notesSection = rawNotes;
    }
  }
  if (!notesSection) {
    notesSection = [
      `### Nivrok ${tag}`,
      `- Built and verified LG webOS Smart TV (\`.ipk\`) and companion Android (\`.apk\`) release artifacts from \`nivrokforall/Nivrok\`.`,
      `- Manifest Package ID preserved as \`${expectedPackageId}\` for seamless in-place upgrades from \`v1.0.10\`.`,
    ].join('\n');
  }

  const prereleaseBanner = isPrerelease
    ? [
        '> **Pre-release / CI Verification Build:** Marked as a pre-release on GitHub so production `/releases/latest` downloads (`v1.0.10+`) continue serving the latest stable release uninterrupted.',
        '',
      ].join('\n')
    : '';

  const formatKbOrMb = (bytes) =>
    bytes >= 1048576
      ? `${(bytes / 1048576).toFixed(2)} MB (${bytes.toLocaleString('en-US')} bytes)`
      : `${Math.round(bytes / 1024)} KB (${bytes.toLocaleString('en-US')} bytes)`;

  const tableRows = stagedFiles
    .map(
      (f) => `| \`${f.name}\` | ${f.platform} | ${formatKbOrMb(f.bytes)} | \`${f.sha256}\` |`
    )
    .join('\n');

  const body = `${prereleaseBanner}${notesSection}

### Verified Release Artifacts & SHA-256 Checksums

| File | Target | Size | SHA-256 |
|---|---|---|---|
${tableRows}

- **Manifest App / Service ID:** \`${expectedPackageId}\`
- **Verify Checksums:** Download \`SHA256SUMS.txt\` alongside the package and run \`sha256sum -c SHA256SUMS.txt\` (or \`Get-FileHash <file> -Algorithm SHA256\` in PowerShell).
- **Official Website & Legal Centre:** https://nivrok.pages.dev
- **Security Reporting:** Report security vulnerabilities privately to \`nivrok75@gmail.com\` per https://nivrok.pages.dev/security/.
`;

  const bodyPath = path.join(outDir, 'RELEASE_BODY.md');
  fs.writeFileSync(bodyPath, body, 'utf8');

  return {
    checksumPath,
    bodyPath,
    stagedFiles: stagedFiles.map(({ name, bytes, sha256 }) => ({ name, bytes, sha256 })),
  };
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith('--')) continue;
    const val = argv[i + 1];
    opts[key.slice(2)] = val;
    i += 1;
  }
  return opts;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('release-utils.mjs')) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'validate' || cmd === 'prepare') {
    const o = parseCliArgs(rest);
    const minBytes = o['min-bytes'] ? Number.parseInt(o['min-bytes'], 10) : MIN_BINARY_BYTES;
    if (cmd === 'validate') {
      const apk = validateApkArtifact(o.apk, minBytes);
      const ipk = validateIpkArtifact({
        canonicalPath: o['ipk-canonical'],
        friendlyPath: o['ipk-friendly'],
        expectedPackageId: o['expected-pkg'] || DEFAULT_EXPECTED_PACKAGE_ID,
        expectedCoreVersion: o['core-version'],
        minBytes,
      });
      console.log(JSON.stringify({ ok: true, apk, ipk }, null, 2));
    } else {
      const result = prepareReleaseBundle({
        tag: o.tag,
        fullVersion: o.version,
        coreVersion: o['core-version'],
        isPrerelease: o.prerelease === 'true',
        apkPath: o.apk,
        ipkCanonicalPath: o['ipk-canonical'],
        ipkFriendlyPath: o['ipk-friendly'],
        releaseNotesPath: o['release-notes'],
        outDir: o['out-dir'] || 'release-dist',
        expectedPackageId: o['expected-pkg'] || DEFAULT_EXPECTED_PACKAGE_ID,
        minBytes,
      });
      console.log(JSON.stringify({ ok: true, ...result }, null, 2));
    }
  }
}
