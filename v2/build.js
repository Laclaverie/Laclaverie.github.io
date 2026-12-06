/* Build script: generates dist/ from content JSON + role templates + applications.
   - dist/index.html            → default CV (role: qa-tools), indexable
   - dist/<company>/<role>/     → per-application variants, noindex
   - cv-en.pdf / cv-fr.pdf next to each page (skip with --no-pdf)
   - --all-roles: also renders every role template at dist/_roles/<id>/ (local check only,
     so the 2-page test covers templates no application uses yet; never deployed)
   Usage: node v2/build.js [--no-pdf] [--all-roles] */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const PORT = 9877;
const NO_PDF = process.argv.includes('--no-pdf');
const ALL_ROLES = process.argv.includes('--all-roles');
const DEFAULT_ROLE = 'qa-tools';

const t = (field, lang) => (field == null ? '' : typeof field === 'string' ? field : field[lang] || field.en || '');

function readJson(p) {
	return JSON.parse(fs.readFileSync(p, 'utf8'));
}

/* Years are computed from start dates at build time, so the CV never goes stale.
   Rounded DOWN to the half year (never overstate). Content uses {{tokens}}. */
const UBISOFT_START = new Date('2023-05-08');
const MATROX_MONTHS = 6; // Oct 2022 – Apr 2023 internship
function monthsSince(d) {
	const now = new Date();
	return (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth()) - (now.getDate() < d.getDate() ? 1 : 0);
}
const halfYears = (months) => Math.floor(months / 6) / 2;
const fmtYears = (y, lang) => (Number.isInteger(y) ? String(y) : lang === 'fr' ? String(y).replace('.', ',') : String(y));
const ubisoftMonths = monthsSince(UBISOFT_START);
const TOKENS = {
	ubisoftYears: (lang) => fmtYears(halfYears(ubisoftMonths), lang), // "3.5" / "3,5"
	cppProYears: (lang) => fmtYears(halfYears(ubisoftMonths + MATROX_MONTHS), lang), // C++ professional
	csharpProYears: () => String(Math.floor(ubisoftMonths / 12)), // used as "N+"
};
function fillTokens(node, lang) {
	if (typeof node === 'string') {
		return node.replace(/\{\{(\w+)\}\}/g, (m, k) => {
			if (!TOKENS[k]) throw new Error(`Unknown content token ${m}`);
			return TOKENS[k](lang || 'en');
		});
	}
	if (Array.isArray(node)) return node.map((x) => fillTokens(x, lang));
	if (node && typeof node === 'object') {
		const isLangPair = Object.keys(node).every((k) => k === 'en' || k === 'fr');
		return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, fillTokens(v, isLangPair ? k : lang)]));
	}
	return node;
}

const content = fillTokens(readJson(path.join(ROOT, 'content', 'cv.json')));
const applications = readJson(path.join(ROOT, 'content', 'applications.json'));
const { renderHtml, renderMarkdown, renderJsonResume } = require('./render');

const roles = {};
for (const file of fs.readdirSync(path.join(ROOT, 'content', 'roles'))) {
	const role = fillTokens(readJson(path.join(ROOT, 'content', 'roles', file)));
	roles[role.id] = role;
}

function resolveVariant(roleId, application) {
	const role = roles[roleId];
	if (!role) throw new Error(`Unknown role template: ${roleId}`);

	const bulletIndex = {};
	for (const job of content.experience) {
		for (const b of job.bullets) bulletIndex[`${job.id}/${b.id}`] = b;
	}
	const projectIndex = {};
	for (const p of content.projects) projectIndex[p.id] = p;

	const experience = content.experience.map((job) => {
		const ids = role.experience[job.id];
		if (!ids) return null;
		return {
			...job,
			bullets: ids.map((id) => {
				const b = bulletIndex[`${job.id}/${id}`];
				if (!b) throw new Error(`Unknown bullet "${id}" for job "${job.id}" (role ${roleId})`);
				return b;
			}),
		};
	}).filter(Boolean);

	const projects = role.projects.map((id) => {
		const p = projectIndex[id];
		if (!p) throw new Error(`Unknown project "${id}" (role ${roleId})`);
		return p;
	});

	return {
		pdfBaseName: null, // set by writePage
		meta: content.meta,
		labels: content.labels,
		headline: role.headline,
		profile: content.profiles[role.profile],
		// A role overrides only the skill lines it lists (matched by id); the rest stay global,
		// so shared lines (years, languages, residency) can't drift per role.
		skills: content.skills.map((s) => (role.skills || []).find((r) => r.id === s.id) || s),
		highlights: role.highlights === false ? [] : content.highlights,
		teamNote: content.teamNote,
		experience,
		projects,
		education: content.education,
		application: application
			? { company: application.company, jobTitle: application.jobTitle }
			: null,
	};
}

const DESCRIPTION = 'Pierre Laclaverie — Test Automation Programmer / Tools Programmer. CV available in English and French (PDF).';
const FAVICON = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20100%20100'%3E%3Crect%20width='100'%20height='100'%20rx='20'%20fill='%230056b3'/%3E%3Ctext%20x='50'%20y='50'%20font-family='Arial,sans-serif'%20font-size='48'%20font-weight='bold'%20fill='white'%20text-anchor='middle'%20dominant-baseline='central'%3EPL%3C/text%3E%3C/svg%3E";

/* Writes a fully static page (no JS needed to read it) in EN at <dir>/ and FR at <dir>/fr/,
   plus Markdown (cv-en.md, cv-fr.md) and JSON Resume (resume.json) next to it. */
function writePage(dir, variant, { noindex, pdfBaseName, pageUrl }) {
	variant.pdfBaseName = pdfBaseName;
	const urlPath = new URL(pageUrl).pathname; // '/', '/company/role/'
	const frUrl = pageUrl + 'fr/';
	for (const lang of ['en', 'fr']) {
		const outDir = lang === 'en' ? dir : path.join(dir, 'fr');
		fs.mkdirSync(outDir, { recursive: true });
		const html = renderHtml(variant, lang, {
			pageUrl: lang === 'en' ? pageUrl : frUrl,
			altUrl: lang === 'en' ? frUrl : pageUrl,
			altHref: lang === 'en' ? urlPath + 'fr/' : urlPath,
			pdfHref: `${urlPath}${pdfBaseName}-${lang}.pdf`,
			mdHref: `${urlPath}cv-${lang}.md`,
			noindex,
			description: DESCRIPTION,
			favicon: FAVICON,
		});
		fs.writeFileSync(path.join(outDir, 'index.html'), html);
		fs.writeFileSync(path.join(dir, `cv-${lang}.md`), renderMarkdown(variant, lang, { pageUrl: lang === 'en' ? pageUrl : frUrl, pdfUrl: `${new URL(pageUrl).origin}${urlPath}${pdfBaseName}-${lang}.pdf` }));
	}
	fs.writeFileSync(path.join(dir, 'resume.json'), renderJsonResume(variant, 'en', { pageUrl }));
}

// Hidden index of every generated CV version. Not linked from any page; noindex.
// Reachable only if you know the URL: /versions/
function writeVersionsIndex() {
	const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	function row(title, company, url, base) {
		const label = company ? `${esc(company)} — ${esc(title)}` : esc(title);
		return `<li><a href="${url}">${label}</a> · <a href="${url}${base}-en.pdf">PDF (EN)</a> · <a href="${url}${base}-fr.pdf">PDF (FR)</a></li>`;
	}
	const rows = [row('Default CV', '', '/', 'pierre-laclaverie-cv')];
	for (const app of applications) {
		const base = `pierre-laclaverie-cv-${app.path.split('/').join('-')}`;
		rows.push(row((app.jobTitle && app.jobTitle.en) || app.path, app.company || '', `/${app.path}/`, base));
	}
	const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>CV versions</title>
<link rel="icon" href="${FAVICON}">
<style>body{font-family:system-ui,"Segoe UI",Arial,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#222}h1{font-size:1.3rem}li{margin:.45rem 0}a{color:#0056b3}</style>
</head><body>
<h1>CV versions</h1>
<p>Each role has its own tailored CV, generated from a single content source.</p>
<ul>${rows.join('\n')}</ul>
</body></html>`;
	const dir = path.join(DIST, 'versions');
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, 'index.html'), html);
	console.log('Page: /versions/ (hidden index, noindex)');
}

function copyAssets() {
	fs.cpSync(path.join(ROOT, 'assets'), path.join(DIST, 'assets'), { recursive: true });
}

// ---- PDF generation ----

const MIME = {
	'.html': 'text/html',
	'.css': 'text/css',
	'.js': 'application/javascript',
	'.pdf': 'application/pdf',
	'.woff2': 'font/woff2',
	'.md': 'text/markdown; charset=utf-8',
	'.json': 'application/json',
};

function startServer() {
	const server = http.createServer((req, res) => {
		const urlPath = decodeURIComponent(req.url.split('?')[0]);
		let filePath = path.join(DIST, urlPath);
		if (filePath !== DIST && !filePath.startsWith(DIST + path.sep)) { res.writeHead(403); res.end(); return; }
		if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
			filePath = path.join(filePath, 'index.html');
		}
		fs.readFile(filePath, (err, data) => {
			if (err) { res.writeHead(404); res.end(); return; }
			res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
			res.end(data);
		});
	});
	return new Promise((resolve) => server.listen(PORT, () => resolve(server)));
}

function chromePath() {
	if (process.env.PUPPETEER_EXECUTABLE_PATH) return process.env.PUPPETEER_EXECUTABLE_PATH;
	const winChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
	if (process.platform === 'win32' && fs.existsSync(winChrome)) return winChrome;
	return undefined; // let puppeteer use its bundled browser
}

async function generatePdfs(pages) {
	const puppeteer = require(path.join(ROOT, '..', 'node_modules', 'puppeteer'));
	const server = await startServer();
	const browser = await puppeteer.launch({
		headless: 'new',
		executablePath: chromePath(),
		args: ['--no-sandbox'],
	});
	try {
		const page = await browser.newPage();
		for (const { dir, urlPath, pdfBaseName } of pages) {
			for (const lang of ['en', 'fr']) {
				await page.goto(`http://localhost:${PORT}${urlPath}${lang === 'fr' ? 'fr/' : ''}`, {
					waitUntil: 'networkidle0',
					timeout: 20000,
				});
				await page.evaluate(() => document.fonts.ready);
				const pdf = await page.pdf({
					format: 'Letter',
					printBackground: false,
					margin: { top: '0.5in', bottom: '0.5in', left: '0.5in', right: '0.5in' },
				});
				const pdfPath = path.join(dir, `${pdfBaseName}-${lang}.pdf`);
				fs.writeFileSync(pdfPath, pdf);
				console.log(`  PDF: ${path.relative(DIST, pdfPath)}`);
			}
		}
	} finally {
		await browser.close();
		server.close();
	}
}

// ---- Main ----

async function main() {
	fs.rmSync(DIST, { recursive: true, force: true });
	fs.mkdirSync(DIST, { recursive: true });
	copyAssets();

	const pages = [];

	const defaultBase = 'pierre-laclaverie-cv';
	writePage(DIST, resolveVariant(DEFAULT_ROLE, null), { noindex: false, pdfBaseName: defaultBase, pageUrl: 'https://laclaverie.github.io/' });
	pages.push({ dir: DIST, urlPath: '/', pdfBaseName: defaultBase });
	console.log('Page: / (default, role ' + DEFAULT_ROLE + ')');

	for (const app of applications) {
		const dir = path.join(DIST, ...app.path.split('/'));
		const base = `pierre-laclaverie-cv-${app.path.split('/').join('-')}`;
		const variant = resolveVariant(app.role, app);
		variant.applicationUrl = `https://laclaverie.github.io/${app.path}/`;
		writePage(dir, variant, { noindex: true, pdfBaseName: base, pageUrl: `https://laclaverie.github.io/${app.path}/` });
		pages.push({ dir, urlPath: '/' + app.path + '/', pdfBaseName: base });
		console.log(`Page: /${app.path}/ (${app.company}, role ${app.role})`);
	}

	if (ALL_ROLES) {
		for (const id of Object.keys(roles).filter((r) => r !== DEFAULT_ROLE)) {
			const dir = path.join(DIST, '_roles', id);
			const base = `pierre-laclaverie-cv-role-${id}`;
			writePage(dir, resolveVariant(id, null), { noindex: true, pdfBaseName: base, pageUrl: `https://laclaverie.github.io/_roles/${id}/` });
			pages.push({ dir, urlPath: `/_roles/${id}/`, pdfBaseName: base });
			console.log(`Page: /_roles/${id}/ (role template preview, local only)`);
		}
	}

	writeVersionsIndex();

	fs.writeFileSync(path.join(DIST, 'robots.txt'), 'User-agent: *\nAllow: /\n');
	// llms.txt: plain entry point for AI agents (https://llmstxt.org).
	const site = 'https://laclaverie.github.io';
	fs.writeFileSync(path.join(DIST, 'llms.txt'), [
		`# ${content.meta.name} — CV`,
		'',
		`> ${t(content.experience[0].title, 'en')}, ${t(content.experience[0].company, 'en')}. Montréal, QC. French (native), English (professional).`,
		'',
		'## CV',
		'',
		`- [CV in English (Markdown)](${site}/cv-en.md)`,
		`- [CV en français (Markdown)](${site}/cv-fr.md)`,
		`- [JSON Resume](${site}/resume.json)`,
		`- [PDF (EN)](${site}/pierre-laclaverie-cv-en.pdf)`,
		`- [PDF (FR)](${site}/pierre-laclaverie-cv-fr.pdf)`,
		'',
	].join('\n'));
	fs.writeFileSync(path.join(DIST, '404.html'), `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<meta name="robots" content="noindex" />
	<title>Page not found</title>
	<link rel="icon" href="${FAVICON}" />
	<style>
		body { font-family: Arial, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
		main { text-align: center; }
		a { color: #0056b3; }
	</style>
</head>
<body>
	<main>
		<h1>Page not found</h1>
		<p><a href="/">Go to CV</a></p>
	</main>
</body>
</html>
`);

	if (!NO_PDF) {
		console.log('\nGenerating PDFs...');
		await generatePdfs(pages);
	}

	console.log(`\nBuild done: ${pages.length} page(s) in ${path.relative(process.cwd(), DIST)}`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
