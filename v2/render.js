/* Build-time renderer: CV variant → static HTML, Markdown and JSON Resume.
   The page is complete WITHOUT JavaScript, so crawlers, screening agents and
   ATS link-fetchers read the full CV from the raw HTML. Same markup/classes
   as the old runtime renderer (assets/cv.css unchanged in spirit). */
'use strict';

const esc = (s) => String(s == null ? '' : s)
	.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function t(field, lang) {
	if (field == null) return '';
	if (typeof field === 'string') return field;
	return field[lang] || field.en || '';
}

// Literal bullet glyph: CSS list markers are not part of the PDF text layer,
// so parsers lose the bullet structure. A real "•" survives extraction.
const bullet = '<span class="bullet">•</span> ';

function body(C, lang, { altHref, pdfHref }) {
	const L = C.labels;
	const out = [];

	// ----- Header -----
	out.push('<header><div class="header-container"><div class="header-left">');
	out.push(`<h1>${esc(C.meta.name)}</h1>`);
	out.push(`<p class="headline">${esc(t(C.headline, lang))}</p>`);
	out.push(`<p class="header-location">${esc(C.meta.location)}</p>`);
	if (C.application) {
		out.push(`<p class="application-tag">${esc(t(L.applicationTag, lang))} ${esc(t(C.application.jobTitle, lang))} — ${esc(C.application.company)}</p>`);
	}
	out.push('</div><div class="header-right no-print">');
	out.push(`<a class="ctrl-btn" href="${altHref}" hreflang="${lang === 'en' ? 'fr' : 'en'}">${lang === 'en' ? 'FR' : 'EN'}</a>`);
	out.push(`<a class="ctrl-btn pdf-link" href="${pdfHref}" download>${esc(t(L.downloadPdf, lang))}</a>`);
	out.push(`<button class="ctrl-btn" type="button" onclick="window.print()">${esc(t(L.print, lang))}</button>`);
	out.push('</div></div></header>');

	out.push('<main>');

	// ----- Contact -----
	const siteHref = C.applicationUrl || `https://${C.meta.website}`;
	const siteText = C.applicationUrl ? C.applicationUrl.replace(/^https?:\/\//, '').replace(/\/$/, '') : C.meta.website;
	out.push('<div class="contact-header"><p>'
		+ `<a href="mailto:${esc(C.meta.email)}">${esc(C.meta.email)}</a> • `
		+ `<a href="https://${esc(C.meta.linkedin)}">${esc(C.meta.linkedin)}</a> • `
		+ `<a href="https://${esc(C.meta.github)}">${esc(C.meta.github)}</a> • `
		+ `<a href="${esc(siteHref)}">${esc(siteText)}</a>`
		+ '</p></div>');

	// ----- Profile -----
	out.push('<section class="profile">');
	out.push(`<h2>${esc(t(L.profileTitle, lang))}</h2>`);
	out.push(`<p>${esc(t(C.profile, lang))}</p>`);
	out.push('</section>');

	// ----- Skills (standard heading: parsers look for it) -----
	out.push('<section class="skills">');
	out.push(`<h2>${esc(t(L.skillsTitle, lang))}</h2>`);
	out.push('<div class="profile-skills">');
	for (const s of C.skills) {
		out.push(`<div class="skill-item"><strong>${esc(t(L[s.label], lang))}</strong><p>${esc(t(s.value, lang))}</p></div>`);
	}
	out.push('</div>');
	if (C.highlights && C.highlights.length) {
		out.push(`<div class="highlight-chips"><span class="chips-label">${esc(t(L.highlights, lang))}</span>`);
		for (const h of C.highlights) out.push(`<span class="chip">${esc(t(h.text, lang))}</span>`);
		out.push('</div>');
	}
	out.push('</section>');

	// ----- Experience -----
	out.push('<section class="experience">');
	out.push(`<h2>${esc(t(L.experience, lang))}</h2>`);
	out.push(`<p class="team-note">${esc(t(C.teamNote, lang))}</p>`);
	for (const job of C.experience) {
		out.push('<div class="experience-item">');
		out.push(`<div class="item-header"><h3>${esc(t(job.title, lang))}</h3><span class="item-date">${esc(t(job.date, lang))}</span></div>`);
		out.push(`<p class="item-company">${esc(t(job.company, lang))}</p>`);
		out.push('<ul class="item-details">');
		for (const b of job.bullets) {
			const extra = b.webExtra ? `<div class="web-extra no-print">${esc(t(b.webExtra, lang))}</div>` : '';
			out.push(`<li>${bullet}${esc(t(b.text, lang))}${extra}</li>`);
		}
		out.push('</ul></div>');
	}
	out.push('</section>');

	// ----- Projects -----
	out.push('<section class="projects">');
	out.push(`<h2>${esc(t(L.projects, lang))}</h2>`);
	out.push('<div class="projects-grid">');
	for (const p of C.projects) {
		out.push('<div class="project-item">'
			+ `<h3><a href="${esc(p.url)}">${esc(t(p.name, lang))}</a></h3>`
			+ `<p class="project-status">${esc(t(p.status, lang))}</p>`
			+ `<p class="project-desc">${esc(t(p.desc, lang))}</p>`
			+ '</div>');
	}
	out.push('</div></section>');

	// ----- Education: one entry per degree -----
	out.push('<section class="education">');
	out.push(`<h2>${esc(t(L.education, lang))}</h2>`);
	out.push('<ul class="edu-list">');
	for (const d of C.education) {
		out.push(`<li class="edu-line">${bullet}<strong>${esc(t(d.degree, lang))}</strong> — ${esc(d.school)}, ${esc(d.year)}`);
		if (d.courses && d.courses.length) {
			out.push(`<div class="edu-courses no-print"><span class="chips-label">${esc(t(L.relevantCourses, lang))}</span>`);
			for (const c of d.courses) out.push(`<span class="chip">${esc(t(c, lang))}</span>`);
			out.push('</div>');
		}
		out.push('</li>');
	}
	out.push('</ul></section>');

	out.push('</main>');
	out.push(`<footer class="no-print"><p>© ${new Date().getFullYear()} ${esc(C.meta.name)}</p></footer>`);
	return out.join('\n');
}

/* schema.org Person: structured data for search engines and agents. */
function jsonLd(C, lang, pageUrl) {
	const current = C.experience[0];
	const data = {
		'@context': 'https://schema.org',
		'@type': 'Person',
		name: C.meta.name,
		jobTitle: t(current.title, lang),
		email: `mailto:${C.meta.email}`,
		url: pageUrl,
		address: { '@type': 'PostalAddress', addressLocality: 'Montréal', addressRegion: 'QC', addressCountry: 'CA' },
		sameAs: [`https://${C.meta.linkedin}`, `https://${C.meta.github}`],
		worksFor: { '@type': 'Organization', name: 'Ubisoft Montréal' },
		alumniOf: C.education.map((d) => ({ '@type': 'CollegeOrUniversity', name: d.school })),
		knowsLanguage: ['fr', 'en'],
		knowsAbout: C.skills.filter((s) => s.id === 'programming' || s.id === 'tools')
			.flatMap((s) => t(s.value, 'en').split(',').map((x) => x.replace(/\(.*?\)/g, '').trim()).filter(Boolean)),
		description: t(C.profile, lang),
	};
	return JSON.stringify(data).replaceAll('<', '\\u003c');
}

function renderHtml(C, lang, { pageUrl, altUrl, altHref, pdfHref, mdHref, noindex, description, favicon }) {
	const title = `${C.meta.name} - CV`;
	return `<!DOCTYPE html>
<html lang="${lang}">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	${noindex ? '<meta name="robots" content="noindex, nofollow" />' : ''}
	<title>${esc(title)}</title>
	<meta name="description" content="${esc(description)}" />
	<meta property="og:title" content="${esc(title)}" />
	<meta property="og:description" content="${esc(description)}" />
	<meta property="og:type" content="profile" />
	<meta property="og:url" content="${esc(pageUrl)}" />
	<meta name="theme-color" content="#0056b3" />
	<link rel="canonical" href="${esc(pageUrl)}" />
	<link rel="alternate" hreflang="${lang}" href="${esc(pageUrl)}" />
	<link rel="alternate" hreflang="${lang === 'en' ? 'fr' : 'en'}" href="${esc(altUrl)}" />
	<link rel="alternate" type="text/markdown" href="${esc(mdHref)}" title="CV (Markdown)" />
	<link rel="icon" href="${favicon}" />
	<link rel="stylesheet" href="/assets/cv.css" />
	<script type="application/ld+json">${jsonLd(C, lang, pageUrl)}</script>
</head>
<body>
${body(C, lang, { altHref, pdfHref })}
</body>
</html>
`;
}

/* Plain Markdown: the cheapest, least ambiguous format for LLM readers. */
function renderMarkdown(C, lang, { pageUrl, pdfUrl }) {
	const L = C.labels;
	const strip = (s) => s.replace(/:$/, '').replace(/ :$/, '');
	const o = [];
	o.push(`# ${C.meta.name}`, '', `**${t(C.headline, lang)}** · ${C.meta.location}`, '');
	o.push(`- Email: ${C.meta.email}`, `- LinkedIn: https://${C.meta.linkedin}`, `- GitHub: https://${C.meta.github}`, `- Web: ${pageUrl}`, `- PDF: ${pdfUrl}`, '');
	o.push(`## ${t(L.profileTitle, lang)}`, '', t(C.profile, lang), '');
	o.push(`## ${t(L.skillsTitle, lang)}`, '');
	for (const s of C.skills) o.push(`- **${strip(t(L[s.label], lang))}:** ${t(s.value, lang)}`);
	if (C.highlights && C.highlights.length) o.push(`- **${strip(t(L.highlights, lang))}:** ${C.highlights.map((h) => t(h.text, lang)).join('; ')}`);
	o.push('', `## ${t(L.experience, lang)}`, '', `_${t(C.teamNote, lang)}_`, '');
	for (const job of C.experience) {
		o.push(`### ${t(job.title, lang)} — ${t(job.company, lang)}`, '', `${t(job.date, lang)}`, '');
		for (const b of job.bullets) o.push(`- ${t(b.text, lang)}`);
		o.push('');
	}
	o.push(`## ${t(L.projects, lang)}`, '');
	for (const p of C.projects) o.push(`- **[${t(p.name, lang)}](${p.url})** ${t(p.status, lang)} — ${t(p.desc, lang)}`);
	o.push('', `## ${t(L.education, lang)}`, '');
	for (const d of C.education) o.push(`- **${t(d.degree, lang)}** — ${d.school}, ${d.year}`);
	o.push('');
	return o.join('\n');
}

/* JSON Resume (https://jsonresume.org/schema) — standard machine-readable CV. */
function renderJsonResume(C, lang, { pageUrl }) {
	const ym = (s) => {
		const m = String(s).toLowerCase().match(/([a-zéû]+)\.?\s+(\d{4})/);
		if (!m) return undefined;
		const months = { jan: 1, feb: 2, fév: 2, mar: 3, apr: 4, avr: 4, may: 5, mai: 5, jun: 6, jui: 6, jul: 7, aug: 8, aoû: 8, sep: 9, oct: 10, nov: 11, dec: 12, déc: 12 };
		const k = Object.keys(months).find((x) => m[1].startsWith(x));
		return k ? `${m[2]}-${String(months[k]).padStart(2, '0')}` : m[2];
	};
	return JSON.stringify({
		$schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
		basics: {
			name: C.meta.name,
			label: t(C.headline, lang),
			email: C.meta.email,
			url: pageUrl,
			summary: t(C.profile, lang),
			location: { city: 'Montréal', region: 'QC', countryCode: 'CA' },
			profiles: [
				{ network: 'LinkedIn', url: `https://${C.meta.linkedin}` },
				{ network: 'GitHub', username: 'Laclaverie', url: `https://${C.meta.github}` },
			],
		},
		work: C.experience.map((job) => {
			const [start, end] = t(job.date, 'en').split(/\s+[–-]\s+/);
			return {
				name: t(job.company, lang).split(/\s+[—(]/)[0].trim(),
				position: t(job.title, lang),
				startDate: ym(start),
				endDate: /present/i.test(end || '') ? undefined : ym(end),
				summary: t(job.company, lang),
				highlights: job.bullets.map((b) => t(b.text, lang)),
			};
		}),
		education: C.education.map((d) => ({ institution: d.school, studyType: t(d.degree, lang), endDate: String(d.year) })),
		skills: C.skills.filter((s) => s.id === 'programming' || s.id === 'tools')
			.map((s) => ({ name: t(C.labels[s.label], lang).replace(/\s*:$/, ''), keywords: t(s.value, lang).split(/,\s*/) })),
		languages: [{ language: 'French', fluency: 'Native' }, { language: 'English', fluency: 'Professional' }],
		projects: C.projects.map((p) => ({ name: t(p.name, lang), description: t(p.desc, lang), url: p.url })),
	}, null, '\t');
}

module.exports = { renderHtml, renderMarkdown, renderJsonResume };
