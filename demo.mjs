// Offline round trip. The pack is reproducible. Each new MCP search gets a fresh receipt.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import {
  copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const verify = process.argv[2] === '--verify';
if (process.argv.length !== (verify ? 3 : 2)) throw new Error('Usage: node demo.mjs [--verify]');

const root = import.meta.dirname;
const tool = (pkg, bin) => join(root, 'node_modules', '@knolo', pkg, 'bin', bin + '.mjs');
const proof = join(root, 'proof');
const pack = 'pack/knowledge.v5';
const config = 'knolo-mcp.json';
const queries = { scale: 'viewport', duplicate: 'retraced', scope: 'unsupported', contract: 'dimensions' };
const guidance = [
  '---',
  'name: svg-cut-proof',
  'description: Explain outline dimensions and repeated straight edges in standalone SVG drawings.',
  '---', '',
  '# SVG cut proof', '',
  'Search the pinned image for unsupported input before interpreting measurements.',
  'Check the viewport mapping, the requested dimensions and any retraced edges.',
  'Cite the matching rule and receipt ID with each finding. Keep the original drawing unchanged.',
  'A receipt is an integrity check. It cannot validate a drawing or authorise a machine operation.', ''
].join('\n');

const scratch = mkdtempSync(join(tmpdir(), 'svg-cut-proof-'));
const work = file => join(scratch, file);
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
// No registry credentials, user configuration, or ambient Node options in child processes.
const options = {
  cwd: scratch, windowsHide: true, timeout: 30000,
  env: {
    HOME: scratch, USERPROFILE: scratch, TMPDIR: scratch, TMP: scratch, TEMP: scratch,
    ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {})
  }
};

function cli(...args) {
  const output = execFileSync(process.execPath, [tool('cli', 'knolo'), ...args],
    { ...options, encoding: 'utf8' });
  return JSON.parse(output);
}

function build() {
  // Only these four text files enter the CLI's knowledge directory. Keep source names portable.
  assert(lstatSync(join(root, 'rules')).isDirectory());
  mkdirSync(work('svg-cut-proof/knowledge'), { recursive: true });
  writeFileSync(work('svg-cut-proof/SKILL.md'), guidance);
  for (const name of Object.keys(queries)) {
    const file = join(root, 'rules', name + '.md');
    assert(lstatSync(file).isFile(), 'Expected a regular rule file');
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    writeFileSync(work('svg-cut-proof/knowledge/' + name + '.md'), text);
  }
  cli('skill', 'pack', 'svg-cut-proof', '--query', queries.scale, '--out', 'pack', '--json');
  const { image } = readJson(work('pack/manifest.json'));
  assert.equal(sha256(work(pack)), image.sha256);
  const mount = cli('mount', 'add', 'sha256:' + image.sha256, '--path', pack,
    '--policy', 'pack/policy.json', '--id', 'rules', '--config', config, '--audit-dir', 'audit');
  assert.equal(mount.stateRoot, image.stateRoot);
  return image;
}

// JSON-RPC over stdio. Send one request at a time and ignore server notifications.
async function search(image) {
  const server = spawn(process.execPath, [tool('mcp', 'knolo-mcp'), '--config', work(config)],
    { ...options, stdio: ['pipe', 'pipe', 'inherit'] });
  const closed = once(server, 'close');
  const lines = createInterface({ input: server.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  let serial = 0;
  function send(message) {
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  }
  async function call(method, params) {
    const id = ++serial;
    send({ id, method, params });
    for (;;) {
      const { value, done } = await lines.next();
      assert(!done, 'MCP stopped during ' + method);
      const reply = JSON.parse(value);
      if (reply.id === undefined) continue;
      assert.equal(reply.id, id);
      if (reply.error) throw new Error(reply.error.message);
      if (reply.result.isError) throw new Error(reply.result.content[0].text);
      return reply.result;
    }
  }
  try {
    await call('initialize', {
      protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: { name: 'svg-cut-proof', version: '1.0.0' }
    });
    send({ method: 'notifications/initialized' });
    const hits = {};
    for (const [name, query] of Object.entries(queries)) {
      const { structuredContent } = await call('tools/call', {
        name: 'knolo_search', arguments: { query, imageIds: ['rules'], limit: 1 }
      });
      const [hit] = structuredContent.hits;
      assert(hit && hit.match === 'all', 'Missing exact match for ' + query);
      assert.equal(hit.stateRoot, image.stateRoot);
      const text = readFileSync(work('svg-cut-proof/knowledge/' + name + '.md'), 'utf8');
      assert(hit.excerpt && text.startsWith(hit.excerpt), 'Wrong top rule for ' + query);
      hits[name] = hit;
    }
    return hits;
  } finally {
    server.stdin.end();
    await closed;
  }
}

function collect(image, hits) {
  const citations = {};
  const report = [
    '# SVG cut proof', '',
    'Knolo V5 [image](pack/knowledge.v5) and [manifest](pack/manifest.json)', '',
    '- SHA-256 ' + image.sha256, '- State root ' + image.stateRoot, '',
    'Each row links a redacted bundle to the first result of knolo_search over MCP stdio.', '',
    '| Query | Retrieved rule | Receipt | Verification |',
    '| --- | --- | --- | --- |'
  ];
  for (const [name, hit] of Object.entries(hits)) {
    const file = name + '.bundle.json';
    if (verify) copyFileSync(join(proof, file), work(file));
    else cli('receipt', 'export', hit.receiptId, '--config', config, '--redact', '--out', file);
    const { receipt } = readJson(work(file));
    const check = cli('receipt', 'verify', file, '--pack', pack);
    assert(check.ok && check.redactedCaller && check.decision === 'allow');
    assert.equal(check.stateRoot, image.stateRoot);
    assert.equal(receipt.query, queries[name]);
    assert.equal(receipt.queryResult.resultRoot, hit.resultRoot);
    assert.equal(receipt.queryResult.planRoot, hit.planRoot);
    assert.deepEqual(receipt.returned, [{ objectId: hit.objectId, start: hit.start, end: hit.end }]);
    if (!verify) assert.equal(check.receiptId, hit.receiptId);
    const cite = cli('receipt', 'cite', file, '--pack', pack);
    assert.equal(cite.bundleSha256, 'sha256-' + sha256(work(file)));
    assert.equal(cite.pack.byteSha256, image.sha256);
    citations[name] = cite;
    const title = hit.excerpt.split('\n')[0].replace(/^# /, '');
    report.push('| ' + receipt.query + ' | [' + title + '](../rules/' + name + '.md) | [' +
      check.receiptId + '](' + file + ') | ' + check.integrity + ' |');
    console.log(receipt.query, '->', name + '.md', check.receiptId, check.integrity);
  }
  report.push('', '[CLI citations](citations.json) bind the bundle bytes to the image. ' +
    'They verify retrieval integrity only. They cannot certify the SVG or the physical result.', '');
  writeFileSync(work('citations.json'), JSON.stringify(citations, null, 2) + '\n');
  writeFileSync(work('evidence.md'), report.join('\n'));
}

function finish() {
  // Keep the local config, absolute paths and raw audit records in scratch only.
  const files = [pack, 'pack/manifest.json', 'pack/policy.json', 'pack/SKILL.md',
    ...Object.keys(queries).map(name => name + '.bundle.json'), 'citations.json', 'evidence.md'];
  if (!verify) mkdirSync(join(proof, 'pack'), { recursive: true });
  for (const file of files) {
    const target = join(proof, file);
    if (verify) assert.equal(sha256(target), sha256(work(file)), 'Mismatch in proof/' + file);
    else copyFileSync(work(file), target);
  }
}

try {
  const image = build();
  console.log('SHA-256', image.sha256, '\nState root', image.stateRoot);
  collect(image, await search(image));
  finish();
  console.log(verify ? 'Verified proof/evidence.md' : 'Wrote proof/evidence.md');
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
