import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';

import {
  DEFAULT_EXPECTED_PACKAGE_ID,
  prepareReleaseBundle,
  validateApkArtifact,
  validateIpkArtifact,
} from './release-utils.mjs';

function buildMinimalZip(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30 + nameBuf.length + data.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    data.copy(local, 30 + nameBuf.length);
    localChunks.push(local);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralChunks.push(central);

    offset += local.length;
  }

  const cdBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localChunks, cdBuf, eocd]);
}

function buildMinimalTar(files) {
  const blocks = [];
  for (const { name, data } of files) {
    const header = Buffer.alloc(512);
    Buffer.from(name, 'utf8').copy(header, 0, 0, 100);
    Buffer.from('0000644\0', 'ascii').copy(header, 100);
    Buffer.from('0000000\0', 'ascii').copy(header, 108);
    Buffer.from('0000000\0', 'ascii').copy(header, 116);
    Buffer.from(data.length.toString(8).padStart(11, '0') + '\0', 'ascii').copy(header, 124);
    Buffer.from('00000000000\0', 'ascii').copy(header, 136);
    header.fill(0x20, 148, 156);
    header[156] = '0'.charCodeAt(0);
    Buffer.from('ustar\0', 'ascii').copy(header, 257);
    Buffer.from('00', 'ascii').copy(header, 263);

    let sum = 0;
    for (let i = 0; i < 512; i += 1) sum += header[i];
    Buffer.from(sum.toString(8).padStart(6, '0') + '\0 ', 'ascii').copy(header, 148);
    blocks.push(header);

    if (data.length > 0) {
      const pad = Math.ceil(data.length / 512) * 512;
      const body = Buffer.alloc(pad);
      data.copy(body);
      blocks.push(body);
    }
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

function buildMinimalAr(members) {
  const parts = [Buffer.from('!<arch>\n', 'ascii')];
  for (const { name, data } of members) {
    const hdr = Buffer.alloc(60, 0x20);
    Buffer.from(`${name}/`.padEnd(16, ' '), 'ascii').copy(hdr, 0);
    Buffer.from('0'.padEnd(12, ' '), 'ascii').copy(hdr, 16);
    Buffer.from('0'.padEnd(6, ' '), 'ascii').copy(hdr, 28);
    Buffer.from('0'.padEnd(6, ' '), 'ascii').copy(hdr, 34);
    Buffer.from('100644'.padEnd(8, ' '), 'ascii').copy(hdr, 40);
    Buffer.from(String(data.length).padEnd(10, ' '), 'ascii').copy(hdr, 48);
    Buffer.from('`\n', 'ascii').copy(hdr, 58);
    parts.push(hdr, data);
    if (data.length % 2 === 1) parts.push(Buffer.from('\n', 'ascii'));
  }
  return Buffer.concat(parts);
}

test('validateApkArtifact and validateIpkArtifact verify structure and generate SHA256SUMS + release body', () => {
  const tmpRoot = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), 'nivrok-rel-test-'));
  try {
    const apkPath = path.join(tmpRoot, 'Nivrok-v1.0.10-rc.1.apk');
    const apkBuf = buildMinimalZip([
      { name: 'AndroidManifest.xml', data: Buffer.from('manifest') },
      { name: 'classes.dex', data: Buffer.from('dex') },
      { name: 'assets/ui/index.html', data: Buffer.from('<html></html>') },
      { name: 'assets/filters/easylist-core.txt', data: Buffer.from('||ads.example^') },
    ]);
    fs.writeFileSync(apkPath, apkBuf);

    const appPrefix = `usr/palm/applications/${DEFAULT_EXPECTED_PACKAGE_ID}`;
    const svcPrefix = `usr/palm/services/${DEFAULT_EXPECTED_PACKAGE_ID}.service`;
    const dataGz = zlib.gzipSync(
      buildMinimalTar([
        {
          name: `${appPrefix}/appinfo.json`,
          data: Buffer.from(JSON.stringify({ id: DEFAULT_EXPECTED_PACKAGE_ID, version: '1.0.10' })),
        },
        { name: `${appPrefix}/index.html`, data: Buffer.from('<html></html>') },
        { name: `${svcPrefix}/services.json`, data: Buffer.from('{}') },
        { name: `${svcPrefix}/service.js`, data: Buffer.from('// svc') },
        { name: `${svcPrefix}/proxyServer.js`, data: Buffer.from('// proxy') },
        { name: `${svcPrefix}/filters/easylist-core.txt`, data: Buffer.from('||ads.example^') },
      ])
    );

    const ipkBuf = buildMinimalAr([
      { name: 'debian-binary', data: Buffer.from('2.0\n') },
      { name: 'control.tar.gz', data: zlib.gzipSync(buildMinimalTar([])) },
      { name: 'data.tar.gz', data: dataGz },
    ]);

    const ipkCanon = path.join(tmpRoot, `${DEFAULT_EXPECTED_PACKAGE_ID}_1.0.10_all.ipk`);
    const ipkFriendly = path.join(tmpRoot, 'Nivrok-v1.0.10-rc.1.ipk');
    fs.writeFileSync(ipkCanon, ipkBuf);
    fs.writeFileSync(ipkFriendly, ipkBuf);

    assert.ok(validateApkArtifact(apkPath, 100).sha256);
    assert.ok(
      validateIpkArtifact({
        canonicalPath: ipkCanon,
        friendlyPath: ipkFriendly,
        expectedCoreVersion: '1.0.10',
        minBytes: 100,
      }).sha256
    );

    const outDir = path.join(tmpRoot, 'bundle');
    const res = prepareReleaseBundle({
      tag: 'v1.0.10-rc.1',
      fullVersion: '1.0.10-rc.1',
      coreVersion: '1.0.10',
      isPrerelease: true,
      apkPath,
      ipkCanonicalPath: ipkCanon,
      ipkFriendlyPath: ipkFriendly,
      releaseNotesPath: '',
      outDir,
      minBytes: 100,
    });

    const sums = fs.readFileSync(res.checksumPath, 'utf8');
    const body = fs.readFileSync(res.bodyPath, 'utf8');
    assert.match(sums, /Nivrok-v1\.0\.10-rc\.1\.ipk/);
    assert.match(sums, /Nivrok-v1\.0\.10-rc\.1\.apk/);
    assert.match(sums, /io\.github\.itripathiharsh\.nivrok_1\.0\.10_all\.ipk/);
    assert.match(body, /Pre-release \/ CI Verification Build/);
    assert.match(body, /SHA256SUMS\.txt/);
    assert.match(body, /io\.github\.itripathiharsh\.nivrok/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
