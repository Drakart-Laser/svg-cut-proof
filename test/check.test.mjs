import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { inspectSvg } from '../check.mjs';

const root = join(import.meta.dirname, '..');
const page = 'width="96mm" height="48mm" viewBox="0 0 96 48"';
const svg = (body, attrs = page) => '<svg xmlns="http://www.w3.org/2000/svg" ' + attrs + '>' + body + '</svg>';
const rect = (x = 0, y = 0, width = 96, height = 48) =>
  '<rect x="' + x + '" y="' + y + '" width="' + width + '" height="' + height + '"/>';
const inspect = (source, w = 96, h = 48, tolerance) => inspectSvg(source, w, h, tolerance);

function measured(result, width, height) {
  for (const [axis, expected] of Object.entries({ width, height })) {
    const actual = result.measuredMm[axis];
    assert(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-9,
      axis + ' expected ' + expected + ' mm, got ' + actual);
  }
}

function review(source) {
  const result = inspect(source);
  assert.equal(result.status, 'REVIEW');
  assert(result.reasons.includes('SCOPE'));
  assert(!result.measuredMm, 'Partial measurements should not be released after a scope error');
}

for (const [file, status, code, reasons] of [
  ['clean.svg', 'MATCH', 0, []],
  ['pixels.svg', 'HOLD', 1, ['SIZE']],
  ['double.svg', 'HOLD', 1, ['DUPLICATE']],
  ['curve.svg', 'REVIEW', 2, ['SCOPE']]
]) {
  test('CLI and API agree on ' + file, () => {
    const path = join('fixtures', file);
    const result = inspect(readFileSync(join(root, path), 'utf8'));
    assert.equal(result.status, status);
    assert.deepEqual(result.reasons, reasons);
    if (file === 'pixels.svg') measured(result, 25.4, 12.7);
    else if (status !== 'REVIEW') measured(result, 96, 48);
    if (file === 'double.svg') {
      assert.equal(result.duplicates.length, 4);
      for (const { first, again } of result.duplicates) {
        assert(first != null && again != null);
        assert.notDeepEqual(first, again);
      }
    }
    const run = spawnSync(process.execPath, ['check.mjs', path, '96', '48'],
      { cwd: root, encoding: 'utf8', timeout: 10000 });
    assert.ifError(run.error);
    assert.equal(run.status, code, run.stderr);
    const json = JSON.parse(run.stdout);
    assert.equal(json.status, status);
    assert.deepEqual(json.reasons, reasons);
    assert.deepEqual(json.measuredMm, result.measuredMm);
    assert.deepEqual(json.evidence, result.evidence);
    const topics = status === 'REVIEW' ? ['scope'] : ['scope', 'scale', 'contract', 'duplicate'];
    for (const topic of topics) {
      const ref = json.evidence.find(item => item.rule === 'rules/' + topic + '.md');
      assert(ref, 'Missing evidence for ' + topic);
      assert.equal(ref.bundle, 'proof/' + topic + '.bundle.json');
      const { receipt } = JSON.parse(readFileSync(join(root, ref.bundle), 'utf8'));
      assert.equal(ref.receiptId, receipt.receiptId);
    }
  });
}

test('root units convert each axis independently', () => {
  for (const attrs of ['width="1in" height="36pt"', 'width="96" height="48px"']) {
    const source = svg(rect(), attrs + ' viewBox="0 0 96 48"');
    const result = inspect(source, 25.4, 12.7);
    assert.equal(result.status, 'MATCH');
    measured(result, 25.4, 12.7);
  }
});

test('without a viewBox, child coordinates are CSS pixels even on a millimetre page', () => {
  const result = inspect(svg(rect(), 'width="96mm" height="48mm"'));
  assert.equal(result.status, 'HOLD');
  measured(result, 25.4, 12.7);
});

test('default meet centres a shifted viewBox and none stretches each axis', () => {
  const attrs = 'width="96mm" height="48mm" viewBox="10 20 48 48"';
  const square = rect(10, 20, 48, 48);
  const meet = inspect(svg(square, attrs));
  measured(meet, 48, 48);
  assert.deepEqual(meet.reasons, ['SIZE']);
  // There is 24 mm of visible space on either side of the viewBox.
  assert.equal(inspect(svg(rect(-14, 20), attrs)).status, 'MATCH');
  assert.equal(inspect(svg(square, attrs + ' preserveAspectRatio="none"')).status, 'MATCH');
});

test('a matching page size does not excuse a smaller outline', () => {
  const result = inspect(svg(rect(5, 5, 86, 38)));
  measured(result, 86, 38);
  assert.deepEqual(result.reasons, ['SIZE']);
});

test('position is checked even when the measured dimensions agree', () => {
  const result = inspect(svg(rect(-1, 0)));
  measured(result, 96, 48);
  assert.equal(result.status, 'HOLD');
  assert.deepEqual(result.reasons, ['OUTSIDE']);
});

test('the inclusive tolerance applies to each axis in the requested order', () => {
  const source = svg(rect());
  assert.equal(inspect(source, 96.05, 47.95).status, 'MATCH');
  assert.equal(inspect(source, 96, 48.051).status, 'HOLD');
  assert.equal(inspect(source, 96.01, 48, 0).status, 'HOLD');
  assert.equal(inspect(source, 48, 96).status, 'HOLD');
});

test('the CLI accepts an explicit per-axis tolerance in millimetres', () => {
  const run = spawnSync(process.execPath, ['check.mjs', 'fixtures/clean.svg', '96.2', '48', '0.25'],
    { cwd: root, encoding: 'utf8', timeout: 10000 });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(run.stdout).status, 'MATCH');
});

test('a reversed shared closing edge counts once across separate shapes', () => {
  const source = svg(rect(0, 0, 48) + '<path d="M 48 0 L 96 0 L 96 48 L 48 48 Z"/>');
  const result = inspect(source);
  measured(result, 96, 48);
  assert.deepEqual(result.reasons, ['DUPLICATE']);
  assert.equal(result.duplicates.length, 1);
});

test('a third copy still refers back to the first occurrence of each edge', () => {
  const { duplicates } = inspect(svg(rect().repeat(3)));
  assert.equal(duplicates.length, 8);
  assert.deepEqual(duplicates.slice(0, 4).map(edge => edge.first),
    duplicates.slice(4).map(edge => edge.first));
});

test('partial overlap alone is outside the endpoint-pair test', () => {
  const source = svg(rect(0, 0, 48, 40) + rect(48, 8, 48, 40));
  const result = inspect(source);
  assert.equal(result.status, 'MATCH');
  assert.deepEqual(result.duplicates, []);
});

test('the duplicate comparison grid does not round away a size discrepancy', () => {
  const pair = shift => svg(rect(0, 0, 48) + rect(shift, 0, 48));
  const result = inspect(pair(0.0000004), 48, 48, 0);
  assert.equal(result.duplicates.length, 4);
  assert(result.reasons.includes('SIZE'));
  assert.equal(inspect(pair(0.0000006), 48, 48).duplicates.length, 0);
});

for (const [description, extra] of [
  ['text', '<text x="0" y="10">label</text>'],
  ['hidden group', '<g display="none">' + rect() + '</g>'],
  ['stylesheet', '<style>rect { display: none }</style>'],
  ['external paint', '<rect width="1" height="1" fill="url(https://example.invalid/a)"/>'],
  ['clipping', '<g clip-path="url(#clip)">' + rect() + '</g>'],
  ['shape reference', '<use href="#copy"/>'],
  ['unsupported transform', '<g transform="rotate(45)">' + rect() + '</g>'],
  ['physical child units', '<rect width="5mm" height="5mm"/>'],
  ['rounded corners', '<rect width="5" height="5" rx="1"/>'],
  ['open path', '<path d="M 0 0 L 20 0 L 20 10"/>'],
  ['relative commands', '<path d="m 0 0 l 20 0 l 0 10 z"/>'],
  ['two subpaths', '<path d="M 0 0 L 1 1 L 0 1 Z M 2 2 L 3 3 L 2 3 Z"/>'],
  ['odd point count', '<polygon points="0,0 5,1 3,2 4"/>'],
  ['malformed XML', '<g>']
]) {
  test('REVIEW takes priority over a detected duplicate with ' + description, () => {
    review(svg(rect() + rect() + extra));
  });
}

test('a drawing needs explicit, finite dimensions and a nonempty viewport', () => {
  for (const attrs of [
    'height="48mm"', 'width="96mm" height="100%"', 'width="96mm" height="0mm"',
    'width="1e999px" height="48mm"', 'width="96mm" height="48mm" viewBox="0 0 0 48"'
  ]) review(svg(rect(), attrs));
});
