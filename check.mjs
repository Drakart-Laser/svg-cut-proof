import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SaxesParser } from 'saxes';

const maxBytes = 1_048_576;
const px = 25.4 / 96;
const mm = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, px };
const ns = 'http://www.w3.org/2000/svg';
const number = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
class Review extends Error {}
function need(ok, why) { if (!ok) throw new Review(why); }
function value(x) {
  need(number.test(String(x).trim()) && Number.isFinite(+x) && Math.abs(+x) <= 1e8, 'Invalid or extreme coordinate');
  return +x;
}
function size(n) {
  need(value(n) > 0, 'Expected a positive length');
  return +n;
}
function length(raw) {
  const s = String(raw).trim();
  const unit = s.match(/(mm|cm|in|pt|px)$/)?.[0];
  const n = unit ? s.slice(0, -2) : s;
  need(number.test(n), 'Use explicit dimensions in mm, cm, in, pt or px');
  return size(n) * mm[unit ?? 'px'];
}
function numbers(s) {
  const items = s.trim().split(/\s*,\s*|\s+/);
  need(items.length <= 40000, 'Too many coordinates');
  return items.map(value);
}

// [scaleX, scaleY, offsetX, offsetY]. Compose the inner transform on the right.
function local(parent, text) {
  if (text === undefined) return parent;
  let [x, y, u, v] = parent;
  let rest = text.trim();
  for (let count = 0; ; count++) {
    const part = /^(translate|scale)\s*\(([^()]*)\)/.exec(rest);
    need(part && count < 32, 'Expected a short list of translate or scale transforms');
    const args = numbers(part[2]);
    need(args.length <= 2, 'Transform arity');
    const [a,b] = args;
    if (part[1] === 'translate') {
      u += x * a; v += y * (b ?? 0);
    } else {
      x *= a; y *= b ?? a;
    }
    rest = rest.slice(part[0].length).trimEnd();
    if (!rest) break;
    need(/^[,\s]/.test(rest), 'Missing transform separator');
    rest = rest.replace(/^\s*,?\s*/, '');
  }
  need(x && y && [x,y,u,v].every(Number.isFinite), 'Invalid transform');
  return [x,y,u,v];
}
function viewport(a) {
  const width = length(a.width), height = length(a.height);
  const mode = (a.preserveAspectRatio ?? 'xMidYMid meet').trim().replace(/\s+/g,' ');
  need(['none','xMidYMid','xMidYMid meet'].includes(mode), 'Unsupported aspect ratio mode');
  let matrix = [px,px,0,0];
  if (a.viewBox !== undefined) {
    const box = numbers(a.viewBox);
    need(box.length === 4, 'Incomplete viewBox');
    const [x,y,w,h] = box;
    let sx = width / size(w), sy = height / size(h);
    if (mode !== 'none') sx = sy = Math.min(sx, sy);
    matrix = [sx,sy,(width - w*sx)/2 - x*sx,(height - h*sy)/2 - y*sy];
  }
  return { width, height, matrix };
}
function outline(kind,a) {
  if (kind === 'rect') {
    const x = value(a.x ?? 0), y = value(a.y ?? 0);
    const right = x + size(a.width), bottom = y + size(a.height);
    return [[x,y],[right,y],[right,bottom],[x,bottom]];
  }
  let coords;
  if (kind === 'polygon') coords = numbers(a.points ?? '');
  else {
    const d = (a.d ?? '').trim();
    need(/^M[^MmZz]*[Zz]$/.test(d), 'Expected one closed absolute M/L outline');
    const runs = d.slice(1,-1).split('L');
    need(runs.length <= 20000, 'Too many path commands');
    coords = runs.flatMap(run => {
      const line = numbers(run);
      need(line.length % 2 === 0, 'Incomplete coordinate pair');
      return line;
    });
  }
  need(coords.length >= 6 && coords.length % 2 === 0, 'Incomplete outline');
  const points = [];
  for (let i=0; i<coords.length; i+=2) points.push([coords[i],coords[i+1]]);
  if (points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]) points.pop();
  return points;
}

const allowed = {
  svg: ['xmlns','width','height','viewBox','version','preserveAspectRatio'],
  g: ['transform'], rect: ['x','y','width','height','transform'],
  polygon: ['points','transform'], path: ['d','transform']
};
function attributes(node) {
  const a = Object.create(null);
  for (const { name, value: v } of Object.values(node.attributes)) {
    if (name === 'fill' || name === 'stroke') {
      need(/^(?:[a-zA-Z]+|#[\da-fA-F]{3,8})$/.test(v), 'Unsupported paint');
    } else if (name === 'stroke-width') {
      need(value(v) >= 0, 'Invalid stroke width');
    } else need(name === 'id' || allowed[node.name].includes(name), 'Unsupported attribute on ' + node.name);
    a[name] = v;
  }
  return a;
}
function parse(source) {
  need(typeof source === 'string' && Buffer.byteLength(source) <= maxBytes, 'Expected up to 1 MiB of SVG');
  const stack = [], edges = new Map(), duplicates = [];
  let page, shapes = 0, vertices = 0, nodes = 0;
  let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;
  const key = ([x,y]) => [Math.round(x*1e6),Math.round(y*1e6)].join(',');
  const parser = new SaxesParser({ xmlns: true });
  for (const event of ['doctype','processinginstruction','cdata']) {
    parser.on(event, () => { throw new Review('Disallowed XML content'); });
  }
  parser.on('error', () => { throw new Review('Malformed XML'); });
  parser.on('xmldecl', d => need(!d.encoding || /^utf-8$/i.test(d.encoding), 'Expected UTF-8'));
  parser.on('text', s => need(!s.trim(), 'Unexpected text'));
  parser.on('closetag', () => stack.pop());
  parser.on('opentag', node => {
    const kind = node.name, parent = stack.at(-1);
    need(++nodes <= 20000 && stack.length < 64, 'Drawing too complex');
    need(node.uri === ns && Object.hasOwn(allowed,kind), 'Unsupported SVG element or namespace');
    need(parent ? (kind !== 'svg' && ['svg','g'].includes(parent.kind)) : kind === 'svg', 'Invalid nesting');
    const a = attributes(node);
    if (!parent) page = viewport(a);
    const matrix = parent ? local(parent.matrix, a.transform) : page.matrix;
    stack.push({kind,matrix});
    if (kind === 'svg' || kind === 'g') return;
    const [sx,sy,tx,ty] = matrix;
    const points = outline(kind,a).map(([x,y]) => [sx*x+tx,sy*y+ty]);
    need((vertices += points.length) <= 20000 && points.length >= 3, 'Invalid vertex count');
    shapes++;
    let area = 0;
    const [ox,oy] = points[0];
    for (const [i,p] of points.entries()) {
      const [x,y] = p, q = points[(i+1)%points.length];
      need(Math.max(Math.abs(x),Math.abs(y)) <= 1e8, 'Invalid mapped coordinates');
      left = Math.min(left,x); top = Math.min(top,y);
      right = Math.max(right,x); bottom = Math.max(bottom,y);
      area += (x-ox)*(q[1]-oy) - (y-oy)*(q[0]-ox);
      const u = key(p), v = key(q);
      need(u !== v, 'Edge collapsed on the comparison grid');
      const pair = u < v ? u+'|'+v : v+'|'+u;
      const ref = kind + '#' + shapes + '/edge-' + (i+1);
      if (edges.has(pair)) duplicates.push({first: edges.get(pair), again: ref});
      else edges.set(pair,ref);
    }
    need(Math.abs(area) > 1e-12, 'Degenerate outline');
  });
  parser.write(source).close();
  need(shapes > 0, 'No supported outlines');
  return {page,shapes,duplicates,left,top,right,bottom};
}

// Cite saved searches for the rules used here. Run demo.mjs --verify to replay them.
function evidence(keys) {
  return keys.map(key => {
    const bundle = 'proof/' + key + '.bundle.json';
    const {receipt} = JSON.parse(readFileSync(new URL(bundle,import.meta.url), 'utf8'));
    return {rule: 'rules/' + key + '.md', bundle, receiptId: receipt.receiptId};
  });
}
const review = detail => ({
  status: 'REVIEW', reasons: ['SCOPE'], detail, duplicates: [], evidence: evidence(['scope'])
});
export function inspectSvg(source, widthMm, heightMm, toleranceMm=0.05) {
  try {
    const expectedMm = {width:size(widthMm),height:size(heightMm)};
    const tolerance = value(toleranceMm);
    need(tolerance >= 0, 'Tolerance must be non-negative');
    const {page,shapes,duplicates,left,top,right,bottom} = parse(source);
    const measuredMm = {width:right-left, height:bottom-top};
    const reasons = [];
    // Allow roundoff at the boundary without rounding the measured dimensions to the duplicate grid.
    const epsilon = 32 * Number.EPSILON * Math.max(1,page.width,page.height,right,bottom);
    if (Object.keys(expectedMm).some(k => Math.abs(expectedMm[k] - measuredMm[k]) > tolerance + epsilon)) reasons.push('SIZE');
    if (left < -epsilon || top < -epsilon || right > page.width + epsilon || bottom > page.height + epsilon) reasons.push('OUTSIDE');
    if (duplicates.length) reasons.push('DUPLICATE');
    return {status: reasons.length ? 'HOLD' : 'MATCH', reasons, expectedMm, toleranceMm: tolerance,
      viewportMm:{width:page.width,height:page.height}, measuredMm, boundsMm:{left,top,right,bottom},
      shapes, duplicates, evidence:evidence(['scope','scale','contract','duplicate'])};
  } catch (error) {
    if (error instanceof Review) return review(error.message);
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let result;
  try {
    const [file,w,h,t] = process.argv.slice(2);
    need([5,6].includes(process.argv.length), 'Usage: node check.mjs drawing.svg widthMm heightMm [toleranceMm]');
    const stat = statSync(file);
    need(stat.isFile() && stat.size <= maxBytes, 'Expected a regular file up to 1 MiB');
    const source = new TextDecoder('utf-8', {fatal:true}).decode(readFileSync(file));
    result = inspectSvg(source,w,h,t);
  } catch (error) {
    result = review(error instanceof Review ? error.message : 'Cannot read the drawing as UTF-8 or load supporting data');
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = {MATCH:0,HOLD:1,REVIEW:2}[result.status];
}
