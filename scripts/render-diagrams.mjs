#!/usr/bin/env node
/**
 * Regenerates the database schema diagrams in docs/ from the .mmd sources.
 *
 *   npm run docs:diagrams                  # every diagram
 *   npm run docs:diagrams -- schema-2      # only outputs whose name contains this
 *
 * The .mmd file is the source of truth; the .png/.svg files are build output.
 * Never hand-edit an image — edit the .mmd and re-run this script, otherwise the
 * next run silently overwrites the change.
 *
 * Output matrix (chosen to match what was already committed):
 *   database-schema   .png .svg  +  -dark .png .svg   scale 3   (the master diagram)
 *   schema-1-auth     .png + -dark .png               scale 4
 *   schema-2-campaign .png + -dark .png               scale 4
 *   schema-3-vet-...  .png + -dark .png               scale 4
 *
 * Backgrounds: light master PNG is white (it sits on a white README section),
 * light sub-diagram PNGs are transparent, light SVGs are transparent, and every
 * dark variant is #0f172a to match the site's dark surface.
 *
 * Rendering needs a browser. If a Chrome/Chromium/Edge install is found (or
 * CHROME_PATH is set) it is used directly; otherwise Puppeteer falls back to the
 * browser it downloaded when @mermaid-js/mermaid-cli was installed.
 *
 * Note: mermaid-cli is not fully deterministic for the large master diagram —
 * dagre emits slightly different Bézier control points for the long edge curves
 * on each run, so re-rendering can produce a small diff with no real change. The
 * smaller sub-diagrams render byte-identically. Check the diff before committing.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');

/** Site dark surface, as rgb hex mermaid-cli expects. */
const DARK_BG = '#0f172a';

/**
 * @typedef {{src: string, out: string, scale: number, png: boolean, svg: boolean,
 *            lightPngBg: string}} DiagramJob
 * @type {DiagramJob[]}
 */
const JOBS = [
	{
		src: 'database-schema.mmd',
		out: 'database-schema',
		scale: 3,
		png: true,
		svg: true,
		lightPngBg: 'white'
	},
	{
		src: 'schema-1-auth.mmd',
		out: 'schema-1-auth',
		scale: 4,
		png: true,
		svg: false,
		lightPngBg: 'transparent'
	},
	{
		src: 'schema-2-campaign.mmd',
		out: 'schema-2-campaign',
		scale: 4,
		png: true,
		svg: false,
		lightPngBg: 'transparent'
	},
	{
		src: 'schema-3-vet-funding.mmd',
		out: 'schema-3-vet-funding',
		scale: 4,
		png: true,
		svg: false,
		lightPngBg: 'transparent'
	}
];

function findBrowser() {
	const env = process.env.CHROME_PATH;
	if (env && existsSync(env)) return env;

	const candidates =
		process.platform === 'win32'
			? [
					'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
					'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
					'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
					'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
				]
			: process.platform === 'darwin'
				? [
						'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
						'/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
						'/Applications/Chromium.app/Contents/MacOS/Chromium'
					]
				: [
						'/usr/bin/google-chrome',
						'/usr/bin/google-chrome-stable',
						'/usr/bin/chromium-browser',
						'/usr/bin/chromium',
						'/usr/bin/microsoft-edge'
					];

	return candidates.find((p) => existsSync(p)) ?? null;
}

function resolveCli() {
	try {
		// The package's `exports` map only exposes ./src/index.js, so resolve that
		// and derive the sibling CLI entry rather than deep-requiring it.
		const main = require.resolve('@mermaid-js/mermaid-cli');
		const cli = join(dirname(main), 'cli.js');
		if (!existsSync(cli)) throw new Error(`cli.js not found next to ${main}`);
		return cli;
	} catch {
		console.error(
			'mermaid-cli is not installed. Run `npm install` first — it is a devDependency of this project.'
		);
		process.exit(1);
	}
}

/**
 * Puppeteer refuses to launch a system browser as root without these, and the
 * sandbox is pointless for a throwaway render page, so they are always passed.
 */
function writePuppeteerConfig(browser) {
	const dir = mkdtempSync(join(tmpdir(), 'mmdc-'));
	const file = join(dir, 'pptr.json');
	writeFileSync(
		file,
		JSON.stringify({
			executablePath: browser,
			headless: 'new',
			args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
		})
	);
	return { dir, file };
}

function render(cli, { input, output, bg, scale, dark, pptrFile }) {
	const args = [cli, '-i', input, '-o', output, '-b', bg];
	// -s only affects raster output; passing it for SVG is a no-op but confusing.
	if (scale && !output.endsWith('.svg')) args.push('-s', String(scale));
	if (dark) args.push('-t', 'dark');
	if (pptrFile) args.push('-p', pptrFile);

	const res = spawnSync(process.execPath, args, {
		stdio: ['ignore', 'pipe', 'pipe'],
		encoding: 'utf8'
	});
	if (res.status !== 0) {
		const detail = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
		console.error(`\n✗ ${output}\n${detail}`);
		return false;
	}
	return true;
}

const filter = process.argv.slice(2).find((a) => !a.startsWith('-'));
const browser = findBrowser();
const cli = resolveCli();

let pptrDir = null;
let pptrFile = null;
if (browser) {
	({ dir: pptrDir, file: pptrFile } = writePuppeteerConfig(browser));
	console.log(`browser: ${browser}`);
} else {
	console.log('browser: puppeteer default download');
}

let failed = 0;
let rendered = 0;
try {
	for (const job of JOBS) {
		if (filter && !job.out.includes(filter)) continue;

		const input = join(docs, job.src);
		if (!existsSync(input)) {
			console.error(`✗ missing source ${job.src}`);
			failed++;
			continue;
		}

		const variants = [
			{ dark: false, suffix: '', pngBg: job.lightPngBg },
			{ dark: true, suffix: '-dark', pngBg: DARK_BG }
		];

		for (const variant of variants) {
			const name = `${job.out}${variant.suffix}`;
			const out = join(docs, name);
			let ok = true;

			if (job.png) {
				ok = render(cli, {
					input,
					output: `${out}.png`,
					bg: variant.pngBg,
					scale: job.scale,
					dark: variant.dark,
					pptrFile
				});
			}
			// SVGs stay transparent in both themes; the page supplies the backdrop.
			if (ok && job.svg) {
				ok = render(cli, {
					input,
					output: `${out}.svg`,
					bg: 'transparent',
					dark: variant.dark,
					pptrFile
				});
			}

			if (ok) {
				rendered++;
				console.log(`✓ ${name}`);
			} else {
				failed++;
			}
		}
	}
} finally {
	if (pptrDir) rmSync(pptrDir, { recursive: true, force: true });
}

console.log(`\n${rendered} file group(s) rendered${failed ? `, ${failed} failed` : ''} → ${docs}`);
if (failed) process.exit(1);
