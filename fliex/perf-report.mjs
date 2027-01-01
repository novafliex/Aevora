#!/usr/bin/env node
// Aggregates Aevora process-tree sampler CSVs (fliex/sample.ps1) into a summary
// table, an optional Markdown comparison and dependency-free SVG trend charts.
//
// Usage:
//   node fliex/perf-report.mjs --out reports/perf <A.csv> [B.csv ...]
//   node fliex/perf-report.mjs --labels A,B --markdown out.md a.csv b.csv
//
// A CSV may contain one run (normally) or be the concatenation of several runs
// with the same schema; statistics are computed per file.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let outDir = null;
let markdownPath = null;
let labels = null;
const files = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--out') outDir = args[++i];
  else if (a === '--markdown') markdownPath = args[++i];
  else if (a === '--labels') labels = args[++i].split(',');
  else if (a === '--help' || a === '-h') {
    console.log('Usage: node fliex/perf-report.mjs [--out DIR] [--markdown FILE] [--labels A,B] <csv...>');
    process.exit(0);
  } else files.push(a);
}
if (files.length === 0) {
  console.error('No CSV files provided. Use --help for usage.');
  process.exit(1);
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function readCsv(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '');
  const header = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    const row = {};
    for (let j = 0; j < header.length; j++) {
      const v = cells[j];
      row[header[j]] = v === '' || v === undefined ? null : v;
    }
    rows.push(row);
  }
  return rows;
}

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

function stats(values) {
  const xs = values.filter((v) => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length === 0) return null;
  const sum = xs.reduce((a, b) => a + b, 0);
  const mean = sum / xs.length;
  const median = xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
  const p95 = xs[Math.min(xs.length - 1, Math.ceil(xs.length * 0.95) - 1)];
  return {
    n: xs.length,
    mean: round(mean),
    median: round(median),
    p95: round(p95),
    min: round(xs[0]),
    max: round(xs[xs.length - 1]),
  };
}

function round(v) { return Math.round(v * 100) / 100; }

function summarize(file) {
  const rows = readCsv(file);
  const metrics = {
    privateMB: rows.map((r) => num(r.privateMB)),
    workingSetMB: rows.map((r) => num(r.workingSetMB)),
    cpu: rows.map((r) => num(r.cpu)),
    gpu: rows.map((r) => num(r.gpu)),
    threads: rows.map((r) => num(r.threads)),
    handles: rows.map((r) => num(r.handles)),
    processes: rows.map((r) => num(r.processes)),
    renderer: rows.map((r) => num(r.webviewRenderer)),
    browser: rows.map((r) => num(r.webviewBrowser)),
    gpuProc: rows.map((r) => num(r.webviewGpu)),
    utility: rows.map((r) => num(r.webviewUtility)),
  };
  const result = { file, samples: rows.length, metrics: {} };
  for (const [k, v] of Object.entries(metrics)) result.metrics[k] = stats(v);
  return { result, rows };
}

function chartSvg(title, series, unit) {
  // series: [{ label, values: [{x,y}] }]
  const W = 760, H = 220, P = { l: 52, r: 12, t: 26, b: 28 };
  const all = series.flatMap((s) => s.values).filter((p) => Number.isFinite(p.y));
  if (all.length === 0) return '';
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanY = maxY - minY || 1;
  const sx = (x) => P.l + ((x - minX) / (maxX - minX || 1)) * (W - P.l - P.r);
  const sy = (y) => P.t + (1 - (y - minY) / spanY) * (H - P.t - P.b);
  const colors = ['#d64545', '#2f6f9f', '#3a8a5f', '#8a5fb0'];
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const y = minY + f * spanY;
    return `<line x1="${P.l}" y1="${sy(y).toFixed(1)}" x2="${W - P.r}" y2="${sy(y).toFixed(1)}" stroke="#e5e5e5" stroke-width="1"/>` +
      `<text x="${P.l - 6}" y="${(sy(y) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#666">${round(y)}</text>`;
  }).join('');
  const paths = series.map((s, i) => {
    const pts = s.values.filter((p) => Number.isFinite(p.y));
    if (pts.length === 0) return '';
    const d = pts.map((p, j) => `${j === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
    return `<path d="${d}" fill="none" stroke="${colors[i % colors.length]}" stroke-width="1.5"/>`;
  }).join('');
  const legend = series.map((s, i) =>
    `<text x="${P.l + 8 + i * 170}" y="14" font-size="11" fill="${colors[i % colors.length]}">■ ${escapeXml(s.label)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escapeXml(title)}">` +
    `<rect width="${W}" height="${H}" fill="#fff"/>` +
    `<text x="${P.l}" y="14" font-size="12" font-weight="600" fill="#222">${escapeXml(title)}${unit ? ` (${escapeXml(unit)})` : ''}</text>` +
    grid + paths + legend + `</svg>`;
}

function escapeXml(s) {
  return String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
}


const summaries = [];
const allRows = [];
for (let i = 0; i < files.length; i++) {
  const { result, rows } = summarize(files[i]);
  result.label = labels?.[i] || path.basename(files[i], '.csv');
  summaries.push(result);
  allRows.push(rows);
}

if (outDir) fs.mkdirSync(outDir, { recursive: true });

// Markdown comparison table
const metricOrder = [
  ['privateMB', 'Private Bytes (MB)', 1],
  ['workingSetMB', 'Working Set (MB)', 1],
  ['cpu', 'CPU % (of all logical cores)', 1],
  ['gpu', 'GPU engine % (counter snapshot)', 1],
  ['processes', 'Processes', 0],
  ['renderer', 'WebView2 renderers', 0],
  ['browser', 'WebView2 browser', 0],
  ['gpuProc', 'WebView2 GPU processes', 0],
  ['threads', 'Threads', 0],
  ['handles', 'Handles', 0],
];
let md = `# Aevora performance report\n\n`;
md += `Generated: ${new Date().toISOString()}\n\n`;
md += `Each column is one sampler CSV. Values are per-sample statistics over the idle window; every file also contains the raw per-sample rows.\n\n`;
md += `| Metric | ${summaries.map((s) => s.label).join(' | ')} |\n|---|${summaries.map(() => '---:').join('|')}|\n`;
md += `| Samples | ${summaries.map((s) => s.samples).join(' | ')} |\n`;
for (const [key, title, decimals] of metricOrder) {
  const cells = summaries.map((s) => {
    const st = s.metrics[key];
    if (!st) return 'n/a';
    const f = (v) => (decimals ? Number(v).toFixed(decimals) : String(v));
    return `${f(st.mean)} (med ${f(st.median)}, p95 ${f(st.p95)}, max ${f(st.max)})`;
  });
  md += `| ${title} | ${cells.join(' | ')} |\n`;
}
md += `\n**Reading the table**: Private Bytes is the sum of PrivatePageCount over the Aevora process tree (aevora.exe, aevora-service.exe, aevora-cli.exe and their descendants). Working Set may count shared pages more than once. CPU is the delta of kernel+user time over the interval divided by elapsed wall time and logical processor count. A blank or 0 GPU value means the Windows GPU engine counters were unavailable/zero for the tree, not a measured zero load.\n`;

if (markdownPath) {
  fs.mkdirSync(path.dirname(path.resolve(markdownPath)), { recursive: true });
  fs.writeFileSync(markdownPath, md);
}
console.log(md);

if (outDir) {
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summaries, null, 2));
  fs.writeFileSync(path.join(outDir, 'summary.md'), md);
  const charts = [
    ['privateMB', 'Private Bytes', 'MB'],
    ['workingSetMB', 'Working Set', 'MB'],
    ['cpu', 'CPU', '% of logical cores'],
    ['threads', 'Threads', 'count'],
    ['handles', 'Handles', 'count'],
  ];
  for (const [key, title, unit] of charts) {
    const series = summaries.map((s, i) => ({
      label: s.label,
      values: allRows[i].map((r) => ({ x: num(r.elapsed) ?? 0, y: num(r[key]) })).filter((p) => p.y !== null),
    }));
    const svg = chartSvg(title, series, unit);
    if (svg) fs.writeFileSync(path.join(outDir, `${key}.svg`), svg);
  }
  console.log(`Wrote ${path.join(outDir, 'summary.md')} and SVG charts to ${outDir}`);
}
