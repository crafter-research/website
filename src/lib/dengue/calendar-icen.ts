import { type DengueSnapshot, fmt, fmt1, fmt2, HATCH_DEFS } from "./types";

export function drawCalendarChart(data: DengueSnapshot, currentRegion: string) {
	const r = data.regions[currentRegion];
	const svg = document.getElementById("svg-calendar");
	const tip = document.getElementById("tip-calendar");
	const statsEl = document.getElementById("c1-stats");
	if (!r || !svg || !tip || !statsEl) return;

	const W = 740;
	const H = 310;
	const ml = 54;
	const mr = 58;
	const mt = 20;
	const mb = 32;
	const pw = W - ml - mr;
	const ph = H - mt - mb;
	const allVals = [...r.y2023, ...r.y2024, ...r.y2025, ...r.y2026].filter(
		(v): v is number => v != null,
	);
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
		grid += `<text x="${ml - 8}" y="${Number(y) + 3.5}" text-anchor="end">${fmt(val)}</text>`;
	}
	let xTicks = "";
	for (const se of [1, 10, 20, 30, 40, 46, 52]) {
		xTicks += `<text x="${sx(se).toFixed(1)}" y="${H - 10}" text-anchor="middle">SE ${se}</text>`;
	}

	const x40 = sx(40);
	const x47 = sx(47);
	const se40to46 = (arr: (number | null)[]) =>
		arr.slice(39, 46).reduce<number>((a, b) => a + (b ?? 0), 0);
	const s24 = se40to46(r.y2024);
	const s26 = se40to46(r.y2026);
	const ratio = s24 > 0 ? s26 / s24 : null;
	const peak24 = Math.max(0, ...r.y2024.map((v) => v ?? 0));
	const peak24Se = r.y2024.indexOf(peak24) + 1;
	const peak23 = Math.max(0, ...r.y2023.map((v) => v ?? 0));
	const peak23Se = r.y2023.indexOf(peak23) + 1;
	const v46 = r.y2026[45] ?? 0;
	const v47 = r.y2026[46] ?? 0;
	const v48 = r.y2026[47] ?? 0;
	const v52_24 = r.y2024[51] ?? 0;

	statsEl.innerHTML = `
		<div class="dg-mini-stat"><span>SE 40-46 en 2024</span><b>${fmt(s24)}</b></div>
		<div class="dg-mini-stat"><span>SE 40-46 en 2026</span><b>${fmt(s26)}</b></div>
		<div class="dg-mini-stat"><span>Salto nov 26/24</span><b class="is-anom">${ratio ? `${fmt1(ratio)}x` : "N/A"}</b></div>
		<div class="dg-mini-stat"><span>Pico previo 2024</span><b>SE ${peak24Se} (${fmt(peak24)})</b></div>
	`;

	const directLabels = `
		<text x="${(sx(46) - 6).toFixed(1)}" y="${Math.max(mt + 12, sy(v46) - 9).toFixed(1)}" text-anchor="end" class="t-ink t-strong">2026</text>
		<text x="${(sx(48) + 6).toFixed(1)}" y="${(sy(v47) + 4).toFixed(1)}" class="t-anom">cola lag</text>
		${peak24 > maxY * 0.1 ? `<text x="${(sx(peak24Se) + 6).toFixed(1)}" y="${Math.max(mt + 12, sy(peak24) - 4).toFixed(1)}">2024</text>` : `<text x="${(sx(52) + 5).toFixed(1)}" y="${(sy(v52_24) + 3).toFixed(1)}">2024</text>`}
		${peak23 > maxY * 0.1 ? `<text x="${(sx(peak23Se) + 6).toFixed(1)}" y="${Math.max(mt + 12, sy(peak23) - 4).toFixed(1)}">2023</text>` : ""}
	`;

	svg.innerHTML = `
		${grid}
		<rect x="${x40.toFixed(1)}" y="${mt}" width="${(x47 - x40).toFixed(1)}" height="${ph}" class="band"/>
		<text x="${((x40 + x47) / 2).toFixed(1)}" y="${mt + 12}" text-anchor="middle">SE 40-47</text>
		<path d="${pathOf(r.y2023)}" class="ctx-dash"/>
		<path d="${pathOf(r.y2024)}" class="ctx"/>
		<path d="${pathOf(r.y2025)}" class="ctx-faint"/>
		<path d="${pathOf(r.y2026, 46)}" class="sig"/>
		<path d="M ${sx(46).toFixed(1)} ${sy(v46).toFixed(1)} L ${sx(47).toFixed(1)} ${sy(v47).toFixed(1)} L ${sx(48).toFixed(1)} ${sy(v48).toFixed(1)}" class="tail"/>
		<circle cx="${sx(46).toFixed(1)}" cy="${sy(v46).toFixed(1)}" r="3.2" class="pt"/>
		<circle cx="${sx(47).toFixed(1)}" cy="${sy(v47).toFixed(1)}" r="3" class="pt-open"/>
		<circle cx="${sx(48).toFixed(1)}" cy="${sy(v48).toFixed(1)}" r="2.6" class="pt-open"/>
		${directLabels}
		<line id="c1-hover-line" x1="0" y1="${mt}" x2="0" y2="${mt + ph}" class="xhair" visibility="hidden"/>
		<circle id="c1-dot-26" cx="0" cy="0" r="3.2" class="pt-ink" visibility="hidden"/>
		<circle id="c1-dot-24" cx="0" cy="0" r="2.4" class="pt-ink" visibility="hidden"/>
		${xTicks}
		<rect id="c1-hit" x="${ml}" y="${mt}" width="${pw}" height="${ph}" class="hit"/>
	`;

	const hit = document.getElementById("c1-hit");
	const hline = document.getElementById("c1-hover-line");
	const d26 = document.getElementById("c1-dot-26");
	const d24 = document.getElementById("c1-dot-24");
	if (!hit || !hline || !d26 || !d24) return;

	hit.addEventListener("mousemove", (e) => {
		const rect = svg.getBoundingClientRect();
		const xSvg = ((e.clientX - rect.left) / rect.width) * W;
		const se = Math.max(
			1,
			Math.min(52, Math.round(1 + ((xSvg - ml) / pw) * 51)),
		);
		const xPos = sx(se);
		hline.setAttribute("x1", String(xPos));
		hline.setAttribute("x2", String(xPos));
		hline.setAttribute("visibility", "visible");
		const i = se - 1;
		const v26 = r.y2026[i];
		const v24 = r.y2024[i];
		if (v26 != null) {
			d26.setAttribute("cx", String(xPos));
			d26.setAttribute("cy", String(sy(v26)));
			d26.setAttribute("visibility", "visible");
		} else {
			d26.setAttribute("visibility", "hidden");
		}
		if (v24 != null) {
			d24.setAttribute("cx", String(xPos));
			d24.setAttribute("cy", String(sy(v24)));
			d24.setAttribute("visibility", "visible");
		} else {
			d24.setAttribute("visibility", "hidden");
		}
		const p26 = r.prob26[i];
		const pct = v26 ? ` (${Math.round(((p26 ?? 0) / v26) * 100)}% prob.)` : "";
		const swClass = se >= 47 ? "anom" : "sig";
		tip.innerHTML =
			`<strong>${r.label} · SE ${se}</strong>` +
			`<div><span class="sw ${swClass}"></span>2026: ${v26 != null ? fmt(v26) + pct : "-"}</div>` +
			`<div><span class="sw ctx"></span>2024: ${fmt(v24)} · 2023: ${fmt(r.y2023[i])} · 2025: ${fmt(r.y2025[i])}</div>`;
		tip.style.opacity = "1";
		const px = Math.min(
			rect.width - 230,
			Math.max(10, (xPos / W) * rect.width + 12),
		);
		tip.style.left = `${px}px`;
		tip.style.top = "12px";
	});
	hit.addEventListener("mouseleave", () => {
		hline.setAttribute("visibility", "hidden");
		d26.setAttribute("visibility", "hidden");
		d24.setAttribute("visibility", "hidden");
		tip.style.opacity = "0";
	});
}

export function drawIcenChart(data: DengueSnapshot, icenStartYear: number) {
	const pts = data.icen.filter(([y]) => y >= icenStartYear);
	const svg = document.getElementById("svg-icen");
	const tip = document.getElementById("tip-icen");
	if (!svg || !tip) return;

	const W = 740;
	const H = 260;
	const ml = 46;
	const mr = 20;
	const mt = 20;
	const mb = 30;
	const pw = W - ml - mr;
	const ph = H - mt - mb;
	const minY = -2.5;
	const maxY = 5.0;
	const sx = (idx: number) => ml + (idx / Math.max(1, pts.length - 1)) * pw;
	const sy = (v: number) => mt + ph - ((v - minY) / (maxY - minY)) * ph;
	const y0 = sy(0);

	let grid = "";
	for (const v of [-2, 0, 1.7, 3.0, 4.5]) {
		const y = sy(v).toFixed(1);
		const cls = v === 3.0 ? "ref" : v === 0 ? "base" : "grid";
		grid += `<line x1="${ml}" y1="${y}" x2="${W - mr}" y2="${y}" class="${cls}"/>`;
		grid += `<text x="${ml - 6}" y="${Number(y) + 3.5}" text-anchor="end">${v > 0 ? `+${v}` : v}</text>`;
	}

	const bw = Math.max(1.2, pw / pts.length);
	let bars = "";
	pts.forEach(([y, m, v], idx) => {
		const x = sx(idx) - bw / 2;
		const yv = sy(v);
		const h = Math.abs(yv - y0);
		const top = v >= 0 ? yv : y0;
		const isPrelim = y === 2026 && m === 9;
		const cls = isPrelim
			? "icen prelim"
			: v >= 3.0
				? "icen xtra"
				: v >= 0.4
					? "icen pos"
					: "icen";
		bars += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(bw + 0.3).toFixed(1)}" height="${h.toFixed(1)}" class="${cls}"/>`;
	});

	const peaks = [
		{ y: 1983, m: 6, lbl: "1983 (+4.32)" },
		{ y: 1997, m: 11, lbl: "1997 (+4.08)" },
		{ y: 2017, m: 3, lbl: "2017 (+1.31)" },
		{ y: 2023, m: 7, lbl: "2023 (+2.92)" },
		{ y: 2026, m: 9, lbl: "Sep 2026 (+4.50*)" },
	];
	let ann = "";
	for (const p of peaks) {
		const idx = pts.findIndex(([y, m]) => y === p.y && m === p.m);
		if (idx < 0) continue;
		const x = sx(idx);
		const yv = sy(pts[idx][2]);
		const anchor = idx > pts.length * 0.85 ? "end" : "middle";
		const dx = idx > pts.length * 0.85 ? -4 : 0;
		const tCls = p.y === 2026 ? "t-anom t-strong" : "t-ink";
		ann += `<circle cx="${x.toFixed(1)}" cy="${yv.toFixed(1)}" r="2.5" class="pt-ink"/>`;
		ann += `<text x="${(x + dx).toFixed(1)}" y="${(yv - 7).toFixed(1)}" text-anchor="${anchor}" class="${tCls}">${p.lbl}</text>`;
	}

	const step = icenStartYear <= 1955 ? 10 : icenStartYear <= 1985 ? 5 : 2;
	let xlbl = "";
	pts.forEach(([y, m], idx) => {
		if (m === 1 && y % step === 0) {
			xlbl += `<text x="${sx(idx).toFixed(1)}" y="${H - 9}" text-anchor="middle">${y}</text>`;
		}
	});

	svg.innerHTML = `
		${HATCH_DEFS}
		${grid}
		<text x="${(ml + pw * 0.56).toFixed(1)}" y="${sy(3.0) - 5}" text-anchor="middle">UMBRAL NIÑO EXTRAORDINARIO (+3,0)</text>
		${bars}
		${ann}
		${xlbl}
		<line id="c2-hline" x1="0" y1="${mt}" x2="0" y2="${mt + ph}" class="xhair" visibility="hidden"/>
		<rect id="c2-hit" x="${ml}" y="${mt}" width="${pw}" height="${ph}" class="hit"/>
	`;

	const hit = document.getElementById("c2-hit");
	const hl = document.getElementById("c2-hline");
	if (!hit || !hl) return;

	hit.addEventListener("mousemove", (e) => {
		const rect = svg.getBoundingClientRect();
		const xSvg = ((e.clientX - rect.left) / rect.width) * W;
		const idx = Math.max(
			0,
			Math.min(
				pts.length - 1,
				Math.round(((xSvg - ml) / pw) * (pts.length - 1)),
			),
		);
		const [y, m, v] = pts[idx];
		const xPos = sx(idx);
		hl.setAttribute("x1", String(xPos));
		hl.setAttribute("x2", String(xPos));
		hl.setAttribute("visibility", "visible");
		const cat =
			v >= 3.0
				? "Niño Extraordinario"
				: v >= 1.7
					? "Niño Fuerte"
					: v >= 0.4
						? "Niño Débil/Mod."
						: v <= -1.0
							? "La Niña"
							: "Neutro";
		const swCls = y === 2026 && m === 9 ? "prov" : v >= 3.0 ? "anom" : "ctx";
		tip.innerHTML = `<strong>${y}-${String(m).padStart(2, "0")}</strong><div><span class="sw ${swCls}"></span>ICEN: ${v > 0 ? "+" : ""}${fmt2(v)} · ${cat}</div>`;
		tip.style.opacity = "1";
		tip.style.left = `${Math.min(rect.width - 210, Math.max(10, (xPos / W) * rect.width + 10))}px`;
		tip.style.top = "12px";
	});
	hit.addEventListener("mouseleave", () => {
		hl.setAttribute("visibility", "hidden");
		tip.style.opacity = "0";
	});
}
