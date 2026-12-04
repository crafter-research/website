import {
	type DengueSnapshot,
	fmt,
	fmt1,
	fmt2,
	HATCH_DEFS,
	type MomentumMetrics,
} from "./types";

function computeLocalMomentum(y26: (number | null)[]): MomentumMetrics {
	const wPrev = y26.slice(40, 43).reduce<number>((a, b) => a + (b ?? 0), 0);
	const wCurr = y26.slice(43, 46).reduce<number>((a, b) => a + (b ?? 0), 0);
	const accel4w =
		wPrev >= 5
			? Math.round((wCurr / wPrev) * 100) / 100
			: wCurr === 0
				? null
				: Math.round((wCurr / Math.max(1, wPrev)) * 100) / 100;
	const ys = [42, 43, 44, 45].map((i) => Math.log((y26[i] ?? 0) + 1));
	const xs = [0, 1, 2, 3];
	const mx = 1.5;
	const my = ys.reduce((a, b) => a + b, 0) / 4;
	const rawSlope =
		xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) /
		xs.reduce((s, x) => s + (x - mx) ** 2, 0);
	const slope = Math.max(-0.45, Math.min(0.45, rawSlope));
	const intercept = my - slope * mx;
	const se46 = y26[45] ?? 0;
	const se47Obs = y26[46] ?? 0;
	const raw47 = Math.max(
		se47Obs,
		Math.round(Math.exp(intercept + slope * 4) - 1),
	);
	const raw48 = Math.max(0, Math.round(Math.exp(intercept + slope * 5) - 1));
	return {
		se46,
		se47Obs,
		accel4w,
		projSe47: raw47,
		projSe47Lo: Math.max(se47Obs, Math.round(raw47 * 0.8)),
		projSe47Hi: Math.round(raw47 * 1.25),
		projSe48: raw48,
		spark12: y26.slice(34, 46).map((v) => v ?? 0),
	};
}

function getJurisdictionSummary(data: DengueSnapshot, key: string) {
	if (key === "peru") {
		return {
			label: "Perú (Nacional)",
			macro: "25 departamentos",
			total: 140594,
			inc100k: 410.5,
			deaths: 204,
			cfr: 0.15,
			momentum: data.peruMomentum,
		};
	}
	if (key === "lima_metro") {
		const four = data.limaDiris.filter((d) => d.key !== "callao");
		const total = four.reduce((s, d) => s + d.total, 0);
		const deaths = four.reduce((s, d) => s + d.deaths, 0);
		const pop = four.reduce(
			(s, d) => s + (d.inc100k > 0 ? d.total / (d.inc100k / 100000) : 0),
			0,
		);
		const inc100k =
			pop > 0 ? Math.round((total / (pop / 100000)) * 10) / 10 : 0;
		const cfr = total > 0 ? Math.round((deaths / total) * 10000) / 100 : 0;
		const reg = data.regions.lima_metro;
		return {
			label: "Lima Metropolitana (4 DIRIS)",
			macro: "Lima y Callao",
			total,
			inc100k,
			deaths,
			cfr,
			momentum: reg ? computeLocalMomentum(reg.y2026) : data.peruMomentum,
		};
	}
	const mapMatch = data.mapDepts.find((m) => m.key === key);
	if (mapMatch) {
		return {
			label: mapMatch.label,
			macro: mapMatch.macro,
			total: mapMatch.total,
			inc100k: mapMatch.inc100k,
			deaths: mapMatch.deaths,
			cfr: mapMatch.cfr,
			momentum: mapMatch as MomentumMetrics,
		};
	}
	const dirisMatch = data.limaDiris.find((d) => d.key === key);
	if (dirisMatch) {
		return {
			label: dirisMatch.label,
			macro: dirisMatch.macro,
			total: dirisMatch.total,
			inc100k: dirisMatch.inc100k,
			deaths: dirisMatch.deaths,
			cfr: dirisMatch.cfr,
			momentum: dirisMatch as MomentumMetrics,
		};
	}
	const reg = data.regions[key];
	const tot = reg ? reg.y2026.reduce<number>((a, b) => a + (b ?? 0), 0) : 0;
	return {
		label: reg?.label ?? key,
		macro: "Lima y Callao",
		total: tot,
		inc100k: 0,
		deaths: 0,
		cfr: 0,
		momentum: reg ? computeLocalMomentum(reg.y2026) : data.peruMomentum,
	};
}

export function drawDashboardHeroPanel(
	data: DengueSnapshot,
	activeKey: string,
	onResetPeru: () => void,
) {
	const headerEl = document.getElementById("db-focus-head");
	const svg = document.getElementById("db-svg-curve");
	const tip = document.getElementById("db-tip-curve");
	if (!headerEl || !svg || !tip) return;

	const info = getJurisdictionSummary(data, activeKey);
	const r = data.regions[activeKey] ?? data.regions.peru;
	const m = info.momentum;

	headerEl.innerHTML = `
		<div class="db-focus-top">
			<div>
				<span class="db-kicker-mini">${info.macro}</span>
				<h2 class="db-focus-title">${info.label}</h2>
			</div>
			<div class="db-focus-actions">
				<button type="button" class="dg-chip" id="db-copy-zone-link">Copiar enlace</button>
				${activeKey !== "peru" ? '<button type="button" class="dg-chip" id="db-reset-peru">Volver a Perú</button>' : ""}
			</div>
		</div>
		<div class="db-focus-kpis">
			<div><span>Casos 2026</span><b>${fmt(info.total)}</b></div>
			<div><span>Inc. / 100k</span><b>${info.inc100k > 0 ? fmt1(info.inc100k) : "-"}</b></div>
			<div><span>Fallecidos (CFR)</span><b class="${info.cfr >= 0.22 ? "is-anom" : ""}">${info.deaths} (${fmt2(info.cfr)}%)</b></div>
			<div><span>Acel. 4 sem</span><b class="${(m.accel4w ?? 0) >= 1.5 ? "is-anom" : ""}">${m.accel4w != null ? `${fmt2(m.accel4w)}x` : "-"}</b></div>
			<div><span>Proy. SE 47 (expl.)</span><b>~${fmt(m.projSe47)} <small>(obs: ${fmt(m.se47Obs)})</small></b></div>
		</div>
	`;

	document
		.getElementById("db-reset-peru")
		?.addEventListener("click", onResetPeru);
	const copyZoneBtn = document.getElementById("db-copy-zone-link");
	copyZoneBtn?.addEventListener("click", () => {
		const url = window.location.href;
		void navigator.clipboard?.writeText(url).then(() => {
			copyZoneBtn.textContent = "Enlace copiado";
			setTimeout(() => {
				copyZoneBtn.textContent = "Copiar enlace";
			}, 1800);
		});
	});

	// Weekly curve 2023..2026 + exploratory SE 47-48 lag-corrected band
	const W = 720;
	const H = 260;
	const ml = 50;
	const mr = 58;
	const mt = 18;
	const mb = 28;
	const pw = W - ml - mr;
	const ph = H - mt - mb;
	const allVals = [
		...r.y2023,
		...r.y2024,
		...r.y2025,
		...r.y2026,
		m.projSe47Hi,
		m.projSe48,
	].filter((v): v is number => v != null);
	const maxY = Math.max(10, ...allVals) * 1.08;
	const sx = (se: number) => ml + ((se - 1) / 51) * pw;
	const sy = (v: number) => mt + ph - (v / maxY) * ph;
	const pathOf = (arr: (number | null)[], maxSe = 52) => {
		let d = "";
		arr.slice(0, maxSe).forEach((v, i) => {
			if (v == null) return;
			d += `${d ? " L " : "M "}${sx(i + 1).toFixed(1)} ${sy(v).toFixed(1)}`;
		});
		return d;
	};

	let grid = "";
	for (let i = 0; i <= 4; i++) {
		const val = (maxY / 4) * i;
		const y = sy(val).toFixed(1);
		grid += `<line x1="${ml}" y1="${y}" x2="${W - mr}" y2="${y}" class="${i === 0 ? "base" : "grid"}"/>`;
		grid += `<text x="${ml - 7}" y="${Number(y) + 3.5}" text-anchor="end">${fmt(val)}</text>`;
	}
	let xTicks = "";
	for (const se of [1, 10, 20, 30, 40, 46, 52]) {
		xTicks += `<text x="${sx(se).toFixed(1)}" y="${H - 8}" text-anchor="middle">SE ${se}</text>`;
	}

	const v46 = r.y2026[45] ?? 0;
	const v47 = r.y2026[46] ?? 0;
	const v48 = r.y2026[47] ?? 0;
	const bandPoly =
		m.projSe47 > 0
			? `<polygon points="${sx(46).toFixed(1)},${sy(v46).toFixed(1)} ${sx(47).toFixed(1)},${sy(m.projSe47Hi).toFixed(1)} ${sx(48).toFixed(1)},${sy(m.projSe48 * 1.25).toFixed(1)} ${sx(48).toFixed(1)},${sy(m.projSe48 * 0.75).toFixed(1)} ${sx(47).toFixed(1)},${sy(m.projSe47Lo).toFixed(1)}" class="proj-band"/>
				<path d="M ${sx(46).toFixed(1)} ${sy(v46).toFixed(1)} L ${sx(47).toFixed(1)} ${sy(m.projSe47).toFixed(1)} L ${sx(48).toFixed(1)} ${sy(m.projSe48).toFixed(1)}" class="proj-line"/>
				<text x="${(sx(48) + 5).toFixed(1)}" y="${(sy(m.projSe48) + 3).toFixed(1)}" class="t-ink">expl. 7d</text>`
			: "";

	svg.innerHTML = `
		${HATCH_DEFS}
		${grid}
		<rect x="${sx(40).toFixed(1)}" y="${mt}" width="${(sx(47) - sx(40)).toFixed(1)}" height="${ph}" class="band"/>
		<path d="${pathOf(r.y2023)}" class="ctx-dash"/>
		<path d="${pathOf(r.y2024)}" class="ctx"/>
		<path d="${pathOf(r.y2025)}" class="ctx-faint"/>
		${bandPoly}
		<path d="${pathOf(r.y2026, 46)}" class="sig"/>
		<path d="M ${sx(46).toFixed(1)} ${sy(v46).toFixed(1)} L ${sx(47).toFixed(1)} ${sy(v47).toFixed(1)} L ${sx(48).toFixed(1)} ${sy(v48).toFixed(1)}" class="tail"/>
		<circle cx="${sx(46).toFixed(1)}" cy="${sy(v46).toFixed(1)}" r="3" class="pt"/>
		<circle cx="${sx(47).toFixed(1)}" cy="${sy(v47).toFixed(1)}" r="2.8" class="pt-open"/>
		<text x="${(sx(46) - 6).toFixed(1)}" y="${Math.max(mt + 12, sy(v46) - 8).toFixed(1)}" text-anchor="end" class="t-ink t-strong">2026</text>
		<text x="${(sx(48) + 5).toFixed(1)}" y="${(sy(v47) + 4).toFixed(1)}" class="t-anom">obs. lag</text>
		<line id="db-c1-x" x1="0" y1="${mt}" x2="0" y2="${mt + ph}" class="xhair" visibility="hidden"/>
		${xTicks}
		<rect id="db-c1-hit" x="${ml}" y="${mt}" width="${pw}" height="${ph}" class="hit"/>
	`;

	const hit = document.getElementById("db-c1-hit");
	const hl = document.getElementById("db-c1-x");
	if (!hit || !hl) return;
	hit.addEventListener("mousemove", (e) => {
		const rect = svg.getBoundingClientRect();
		const xSvg = ((e.clientX - rect.left) / rect.width) * W;
		const se = Math.max(
			1,
			Math.min(52, Math.round(1 + ((xSvg - ml) / pw) * 51)),
		);
		const xPos = sx(se);
		hl.setAttribute("x1", String(xPos));
		hl.setAttribute("x2", String(xPos));
		hl.setAttribute("visibility", "visible");
		const i = se - 1;
		const v26 = r.y2026[i];
		const projTxt =
			se === 47
				? `<div><span class="sw prov"></span>Proy. expl.: ~${fmt(m.projSe47)} (${fmt(m.projSe47Lo)}-${fmt(m.projSe47Hi)})</div>`
				: se === 48
					? `<div><span class="sw prov"></span>Proy. expl.: ~${fmt(m.projSe48)}</div>`
					: "";
		tip.innerHTML =
			`<strong>${info.label} · SE ${se}</strong>` +
			`<div><span class="sw ${se >= 47 ? "anom" : "sig"}"></span>2026 obs.: ${v26 != null ? fmt(v26) : "-"}</div>` +
			projTxt +
			`<div><span class="sw ctx"></span>2024: ${fmt(r.y2024[i])} · 2023: ${fmt(r.y2023[i])} · 2025: ${fmt(r.y2025[i])}</div>`;
		tip.style.opacity = "1";
		tip.style.left = `${Math.min(rect.width - 230, Math.max(10, (xPos / W) * rect.width + 12))}px`;
		tip.style.top = "10px";
	});
	hit.addEventListener("mouseleave", () => {
		hl.setAttribute("visibility", "hidden");
		tip.style.opacity = "0";
	});
}

export function drawDemographicsChart(data: DengueSnapshot) {
	const svg = document.getElementById("db-svg-demo");
	if (!svg) return;
	const groups = data.demographics.ageGroups;
	const W = 540;
	const H = 225;
	const ml = 114;
	const mr = 78;
	const mt = 24;
	const rowH = 38;
	const pw = W - ml - mr;
	const maxPct = 40;
	const sx = (p: number) => ml + (Math.min(maxPct, p) / maxPct) * pw;

	let rows = "";
	groups.forEach((g, idx) => {
		const y = mt + idx * rowH;
		const wCases = sx(g.pctCases) - ml;
		const wDeaths = sx(g.pctDeaths) - ml;
		const highCfr = g.cfr >= 0.22;
		rows += `
			<text x="${ml - 8}" y="${y + 11}" text-anchor="end" class="t-ink">${g.short}</text>
			<text x="${ml - 8}" y="${y + 23}" text-anchor="end">${g.range}</text>
			<rect x="${ml}" y="${y + 2}" width="${wCases.toFixed(1)}" height="10" class="bar-conf"/>
			<text x="${(ml + wCases + 5).toFixed(1)}" y="${y + 10}">${fmt1(g.pctCases)}%</text>
			<rect x="${ml}" y="${y + 14}" width="${wDeaths.toFixed(1)}" height="10" class="${highCfr ? "seg-hot" : "seg-b"}"/>
			<text x="${(ml + wDeaths + 5).toFixed(1)}" y="${y + 22}" class="${highCfr ? "t-anom t-strong" : "t-ink"}">${fmt1(g.pctDeaths)}% (${g.deaths})</text>
			<text x="${W - 4}" y="${y + 16}" text-anchor="end" class="${highCfr ? "t-anom t-strong" : ""}">CFR ${fmt2(g.cfr)}%</text>
		`;
	});

	svg.innerHTML = `
		<line x1="${ml}" y1="${mt - 4}" x2="${ml}" y2="${H - 8}" class="base"/>
		<g>
			<rect x="${ml}" y="5" width="8" height="8" class="bar-conf"/><text x="${ml + 13}" y="12" class="t-ink">% de casos (N=140.594)</text>
			<rect x="${ml + 158}" y="5" width="8" height="8" class="seg-hot"/><text x="${ml + 171}" y="12" class="t-anom">% de fallecidos (N=204)</text>
		</g>
		${rows}
	`;
}
