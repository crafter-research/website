import { type DengueSnapshot, fmt, fmt1, fmt2, HATCH_DEFS } from "./types";

export function drawThermalDiagram(
	tempSlider: HTMLInputElement,
	tempReadout: HTMLElement,
) {
	const T = Number.parseFloat(tempSlider.value);
	tempReadout.textContent = `${fmt1(T)} °C`;
	const eip = Math.exp(Math.exp(2.9 - 0.08 * T) + 1 / (2 * 4.9));
	const humanInc = 5.9;
	const mosquitoLife = 20.0;
	const infectiousWindow = Math.max(0, mosquitoLife - eip);
	const cycleSum = humanInc + eip;
	const eip25 = Math.exp(Math.exp(2.9 - 0.08 * 25) + 1 / (2 * 4.9));
	const speedUp = eip25 / eip;

	const statsEl = document.getElementById("c3-stats");
	if (statsEl) {
		statsEl.innerHTML = `
			<div class="dg-mini-stat"><span>EIP(T) puntual (Tabla 2)</span><b>${fmt1(eip)} días</b></div>
			<div class="dg-mini-stat"><span>Tramo sobre ref. 20 d</span><b class="${infectiousWindow > 8 ? "is-anom" : ""}">${fmt1(infectiousWindow)} días</b></div>
			<div class="dg-mini-stat"><span>IIP humano + EIP</span><b>${eip > 35 ? "> 40 días" : `${fmt1(cycleSum)} días`}</b></div>
			<div class="dg-mini-stat"><span>Relación frente a 25 °C</span><b>${fmt2(speedUp)}x</b></div>
		`;
	}

	const svg = document.getElementById("svg-thermal");
	if (!svg) return;

	const W = 740;
	const ml = 148;
	const mr = 28;
	const maxD = 28;
	const pw = W - ml - mr;
	const sx = (d: number) => ml + (Math.min(maxD, d) / maxD) * pw;

	let ticks = "";
	for (let d = 0; d <= maxD; d += 5) {
		const x = sx(d).toFixed(1);
		ticks += `<line x1="${x}" y1="28" x2="${x}" y2="178" class="grid"/>`;
		ticks += `<text x="${x}" y="194" text-anchor="middle">Día ${d}</text>`;
	}

	const xLife = sx(mosquitoLife);
	const xEip = sx(eip);
	const xHum = sx(humanInc);
	const infW = Math.max(0, xLife - xEip);
	const brakeActive = eip >= mosquitoLife;
	const eipCapped = eip > maxD;
	const eipBarW = xEip - sx(0);
	const statusTxt = brakeActive
		? "EIP supera la referencia ilustrativa de 20 días"
		: `Con referencia ilustrativa de 20 días, quedan ${fmt1(infectiousWindow)} días con virus transmisible`;

	svg.innerHTML = `
		${ticks}
		<line x1="${ml}" y1="178" x2="${W - mr}" y2="178" class="base"/>
		<text x="${ml - 12}" y="62" text-anchor="end" class="t-ink">1. Humano infectado</text>
		<rect x="${sx(0)}" y="46" width="${(xHum - sx(0)).toFixed(1)}" height="24" class="seg-a"/>
		<text x="${(xHum + 8).toFixed(1)}" y="62" class="t-ink">IIP humano medio 5,9 d (Chan y Johansson, 2012)</text>

		<text x="${ml - 12}" y="114" text-anchor="end" class="t-ink">2. Virus en mosquito</text>
		<rect x="${sx(0)}" y="98" width="${eipBarW.toFixed(1)}" height="24" class="seg-b"/>
		${
			eipBarW > 118
				? `<text x="${(sx(0) + 8).toFixed(1)}" y="113" class="t-ink t-strong">EIP(${fmt1(T)} °C) = ${fmt1(eip)} d${eipCapped ? " ->" : ""}</text>`
				: `<text x="${(sx(0) + 2).toFixed(1)}" y="91" class="t-ink">EIP = ${fmt1(eip)} d</text>`
		}
		${infW > 3 ? `<rect x="${xEip.toFixed(1)}" y="98" width="${infW.toFixed(1)}" height="24" class="seg-hot"/>` : ""}
		${
			infW > 118
				? `<text x="${(xEip + 8).toFixed(1)}" y="113" class="t-on-hot t-strong">Transmite (${fmt1(infectiousWindow)} d)</text>`
				: infW > 3
					? `<text x="${(xLife + 8).toFixed(1)}" y="113" class="t-anom t-strong">Transmite (${fmt1(infectiousWindow)} d)</text>`
					: ""
		}

		<line x1="${xLife.toFixed(1)}" y1="28" x2="${xLife.toFixed(1)}" y2="178" class="ref-ink"/>
		<text x="${(xLife - 6).toFixed(1)}" y="21" text-anchor="end" class="t-ink">Referencia ilustrativa (20 d)</text>

		<rect x="${ml}" y="151" width="6" height="6" class="${brakeActive ? "seg-a" : "seg-hot"}"/>
		<text x="${ml + 13}" y="157" class="${brakeActive ? "t-ink" : "t-anom"} t-strong">${statusTxt}</text>
	`;
}

export function drawTailChart(
	data: DengueSnapshot,
	currentRegion: string,
	lagSlider: HTMLInputElement,
	lagReadout: HTMLElement,
) {
	const r = data.regions[currentRegion];
	const svg = document.getElementById("svg-tail");
	const regionLabel = document.getElementById("c4-region-name");
	if (!r || !svg) return;

	const p47 = Number.parseFloat(lagSlider.value) / 100;
	const p48 = Math.max(0.08, p47 * 0.2);
	lagReadout.textContent = `${Math.round(p47 * 100)}% completo`;

	const weeks = [39, 40, 41, 42, 43, 44, 45, 46, 47, 48];
	const W = 740;
	const H = 290;
	const ml = 54;
	const mr = 20;
	const mt = 26;
	const mb = 42;
	const pw = W - ml - mr;
	const ph = H - mt - mb;

	const items = weeks.map((se) => {
		const i = se - 1;
		const conf = r.conf26[i] ?? 0;
		const prob = r.prob26[i] ?? 0;
		const tot = conf + prob;
		let est: number | null = null;
		if (se === 47 && p47 < 0.99) est = tot / p47;
		if (se === 48 && p47 < 0.99) est = tot / p48;
		return { se, conf, prob, tot, est };
	});

	const maxY =
		Math.max(10, ...items.map((d) => Math.max(d.tot, d.est ?? 0))) * 1.12;
	const sy = (v: number) => mt + ph - (v / maxY) * ph;
	const colW = pw / items.length;
	const bw = colW * 0.6;

	let grid = "";
	for (let i = 0; i <= 4; i++) {
		const v = (maxY / 4) * i;
		const y = sy(v).toFixed(1);
		grid += `<line x1="${ml}" y1="${y}" x2="${W - mr}" y2="${y}" class="${i === 0 ? "base" : "grid"}"/>`;
		grid += `<text x="${ml - 8}" y="${Number(y) + 3.5}" text-anchor="end">${fmt(v)}</text>`;
	}

	let bars = "";
	items.forEach((d, idx) => {
		const cx = ml + idx * colW + colW / 2;
		const x = cx - bw / 2;
		const yConf = sy(d.conf);
		const hConf = mt + ph - yConf;
		const yTot = sy(d.tot);
		const hProb = yConf - yTot;
		if (d.est && d.est > d.tot) {
			const yEst = sy(d.est);
			const hEst = yTot - yEst;
			bars += `<rect x="${x.toFixed(1)}" y="${yEst.toFixed(1)}" width="${bw.toFixed(1)}" height="${hEst.toFixed(1)}" class="bar-gap"/>`;
			bars += `<text x="${cx.toFixed(1)}" y="${(yEst - 5).toFixed(1)}" text-anchor="middle" class="t-anom">~${fmt(d.est)}</text>`;
		}
		bars += `<rect x="${x.toFixed(1)}" y="${yConf.toFixed(1)}" width="${bw.toFixed(1)}" height="${hConf.toFixed(1)}" class="bar-conf"/>`;
		bars += `<rect x="${x.toFixed(1)}" y="${yTot.toFixed(1)}" width="${bw.toFixed(1)}" height="${hProb.toFixed(1)}" class="bar-prob"/>`;
		const pctProb = d.tot > 0 ? Math.round((d.prob / d.tot) * 100) : 0;
		bars += `<text x="${cx.toFixed(1)}" y="${H - 22}" text-anchor="middle" class="${d.se >= 47 ? "t-anom" : "t-ink"}">SE ${d.se}</text>`;
		bars += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${pctProb}% P</text>`;
	});

	if (regionLabel) regionLabel.textContent = r.label;
	svg.innerHTML = `
		${HATCH_DEFS}
		${grid}
		${bars}
		<g>
			<rect x="${ml}" y="7" width="8" height="8" class="bar-conf"/><text x="${ml + 13}" y="14" class="t-ink">Confirmados</text>
			<rect x="${ml + 98}" y="7" width="8" height="8" class="bar-prob"/><text x="${ml + 111}" y="14" class="t-ink">Probables (% P abajo)</text>
			<rect x="${ml + 258}" y="7" width="8" height="8" class="bar-gap"/><text x="${ml + 271}" y="14" class="t-anom">Faltante ilustrativo por lag (SE 47-48)</text>
		</g>
	`;
}

export function drawAsymmetryChart(data: DengueSnapshot) {
	const depts = data.mapDepts
		.filter((d) => d.total >= 500)
		.sort((a, b) => b.deaths - a.deaths || b.total - a.total);
	const svg = document.getElementById("svg-asym");
	const tip = document.getElementById("tip-asym");
	if (!svg || !tip) return;

	const W = 740;
	const H = 285;
	const ml = 54;
	const mr = 24;
	const mt = 20;
	const mb = 38;
	const pw = W - ml - mr;
	const ph = H - mt - mb;
	const maxX = 31000;
	const maxY = 0.38;
	const sx = (v: number) => ml + (v / maxX) * pw;
	const sy = (v: number) => mt + ph - (v / maxY) * ph;

	let grid = "";
	for (const v of [0, 0.1, 0.15, 0.2, 0.3]) {
		const y = sy(v).toFixed(1);
		const cls = v === 0.15 ? "ref" : v === 0 ? "base" : "grid";
		grid += `<line x1="${ml}" y1="${y}" x2="${W - mr}" y2="${y}" class="${cls}"/>`;
		grid += `<text x="${ml - 8}" y="${Number(y) + 3.5}" text-anchor="end">${fmt2(v)}%</text>`;
	}
	for (const v of [0, 5000, 10000, 20000, 30000]) {
		const x = sx(v).toFixed(1);
		grid += `<text x="${x}" y="${H - 14}" text-anchor="middle">${fmt(v)}</text>`;
	}

	const labelSet = new Set([
		"lambayeque",
		"la_libertad",
		"piura",
		"san_martin",
		"madre_de_dios",
		"cusco",
		"ancash",
		"lima",
		"ucayali",
		"loreto",
	]);
	const labelOffsets: Record<
		string,
		{ dx: number; dy: number; anchor: string }
	> = {
		cusco: { dx: 7, dy: 14, anchor: "start" },
		madre_de_dios: { dx: 9, dy: 3, anchor: "start" },
		la_libertad: { dx: -14, dy: -12, anchor: "end" },
		piura: { dx: 10, dy: 14, anchor: "start" },
		lima: { dx: 0, dy: -11, anchor: "middle" },
	};

	let pts = "";
	depts.forEach((d, idx) => {
		const cx = sx(d.total);
		const cy = sy(d.cfr);
		const r = Math.max(4.5, Math.sqrt(d.deaths + 2) * 2.5);
		const hi = d.cfr >= 0.22;
		pts += `<circle data-didx="${idx}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" class="${hi ? "dot hi" : "dot"}"/>`;
		if (labelSet.has(d.key)) {
			const custom = labelOffsets[d.key];
			const anchor = custom ? custom.anchor : cx > W - 110 ? "end" : "start";
			const dx = custom ? custom.dx : anchor === "end" ? -(r + 5) : r + 5;
			const dy = custom ? custom.dy : 3.5;
			pts += `<text x="${(cx + dx).toFixed(1)}" y="${(cy + dy).toFixed(1)}" text-anchor="${anchor}" class="${hi ? "t-anom t-strong" : "t-ink"}">${d.label} (${d.deaths})</text>`;
		}
	});

	svg.innerHTML = `
		${grid}
		<text x="${W - mr}" y="${sy(0.15) - 5}" text-anchor="end">PROMEDIO NACIONAL (0,15%)</text>
		<text x="${ml + pw / 2}" y="${H - 1}" text-anchor="middle">Casos acumulados 2026 por departamento (500 o más) · área = fallecidos</text>
		${pts}
	`;

	svg.querySelectorAll<SVGCircleElement>("circle[data-didx]").forEach((c) => {
		c.addEventListener("mouseenter", () => {
			const d = depts[Number(c.dataset.didx)];
			if (!d) return;
			const sw = d.cfr >= 0.22 ? "anom" : "ctx";
			tip.innerHTML =
				`<strong>${d.label}</strong>` +
				`<div><span class="sw sig"></span>Casos: ${fmt(d.total)} (${fmt(d.conf)} C + ${fmt(d.prob)} P)</div>` +
				`<div><span class="sw ${sw}"></span>Fallecidos: ${d.deaths} · Letalidad ${fmt2(d.cfr)}%</div>` +
				`<div><span class="sw ctx"></span>Incidencia: ${fmt1(d.inc100k)} por 100.000</div>`;
			tip.style.opacity = "1";
			tip.style.left = "66px";
			tip.style.top = "12px";
		});
		c.addEventListener("mouseleave", () => {
			tip.style.opacity = "0";
		});
	});
}
