import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "public/og");
const TMP = join(ROOT, ".og-dengue-tmp");
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

interface DeptMapItem {
	key: string;
	label: string;
	d: string;
	cx: number;
	cy: number;
	total: number;
	inc100k: number;
	qInc: number;
}
interface Snapshot {
	regions: Record<
		string,
		{
			y2023: (number | null)[];
			y2024: (number | null)[];
			y2025: (number | null)[];
			y2026: (number | null)[];
		}
	>;
	mapDepts: DeptMapItem[];
}

const snap = JSON.parse(
	readFileSync(join(ROOT, "public/dengue/data/snapshot-2026-12-03.json"), "utf8"),
) as Snapshot;
const glyph = readFileSync(join(ROOT, "brand/mark-dark.svg"), "utf8").replace(
	"<svg ",
	'<svg class="glyph" ',
);

function buildCurveSvg(): string {
	const r = snap.regions.peru;
	const W = 400;
	const H = 260;
	const ml = 34;
	const mr = 14;
	const mt = 20;
	const mb = 28;
	const pw = W - ml - mr;
	const ph = H - mt - mb;
	const maxY = 23000;
	const sx = (se: number) => ml + ((se - 1) / 51) * pw;
	const sy = (v: number) => mt + ph - (v / maxY) * ph;
	const pathOf = (arr: (number | null)[], maxIdx = 52) => {
		let d = "";
		let started = false;
		for (let i = 0; i < Math.min(arr.length, maxIdx); i++) {
			const v = arr[i];
			if (v == null) continue;
			d += `${started ? "L" : "M"}${sx(i + 1).toFixed(1)},${sy(v).toFixed(1)} `;
			started = true;
		}
		return d.trim();
	};
	const bandX1 = sx(40).toFixed(1);
	const bandW = (sx(46) - sx(40)).toFixed(1);
	const tail = `M${sx(46).toFixed(1)},${sy(r.y2026[45] ?? 0).toFixed(1)} L${sx(47).toFixed(1)},${sy(r.y2026[46] ?? 0).toFixed(1)} L${sx(48).toFixed(1)},${sy(r.y2026[47] ?? 0).toFixed(1)}`;
	let grid = "";
	for (const v of [0, 5000, 10000, 15000, 20000]) {
		const y = sy(v).toFixed(1);
		grid += `<line x1="${ml}" y1="${y}" x2="${W - mr}" y2="${y}" stroke="rgba(207,231,210,0.09)" stroke-width="1"/>`;
		grid += `<text x="${ml - 6}" y="${Number(y) + 3}" text-anchor="end" fill="#708477" font-family="Geist Mono, monospace" font-size="9">${v === 0 ? "0" : `${v / 1000}k`}</text>`;
	}
	return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
		${grid}
		<rect x="${bandX1}" y="${mt}" width="${bandW}" height="${ph}" fill="rgba(207,231,210,0.08)"/>
		<text x="${((sx(40) + sx(46)) / 2).toFixed(1)}" y="${mt + 12}" text-anchor="middle" fill="#8da093" font-family="Geist Mono, monospace" font-size="8.5" letter-spacing="0.08em">SE 40-46</text>
		<path d="${pathOf(r.y2023)}" fill="none" stroke="rgba(207,231,210,0.18)" stroke-width="1.3"/>
		<path d="${pathOf(r.y2024)}" fill="none" stroke="rgba(207,231,210,0.34)" stroke-width="1.5"/>
		<path d="${pathOf(r.y2025)}" fill="none" stroke="rgba(207,231,210,0.14)" stroke-width="1.1" stroke-dasharray="3 3"/>
		<path d="${pathOf(r.y2026, 46)}" fill="none" stroke="#cfe7d2" stroke-width="2.6" stroke-linejoin="round"/>
		<path d="${tail}" fill="none" stroke="#f08a6b" stroke-width="2.2" stroke-dasharray="4 3"/>
		<circle cx="${sx(46).toFixed(1)}" cy="${sy(r.y2026[45] ?? 0).toFixed(1)}" r="4.2" fill="#cfe7d2"/>
		<text x="${(sx(46) - 6).toFixed(1)}" y="${(sy(r.y2026[45] ?? 0) - 9).toFixed(1)}" text-anchor="end" fill="#eef4ec" font-family="Geist Mono, monospace" font-size="10.5" font-weight="600">2026 · 14.210</text>
		<text x="${sx(14).toFixed(1)}" y="${(sy(21628) - 6).toFixed(1)}" text-anchor="middle" fill="#8da093" font-family="Geist Mono, monospace" font-size="9">2024</text>
		<text x="${ml}" y="${H - 8}" fill="#708477" font-family="Geist Mono, monospace" font-size="9">SE 01</text>
		<text x="${sx(26).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#708477" font-family="Geist Mono, monospace" font-size="9">SE 26</text>
		<text x="${W - mr}" y="${H - 8}" text-anchor="end" fill="#f08a6b" font-family="Geist Mono, monospace" font-size="9">SE 48 (LAG)</text>
	</svg>`;
}

function buildPeruMapSvg(): string {
	const ramp = ["#0f1d17", "#1e3a2d", "#33624c", "#589578", "#97c9ac", "#cfe7d2"];
	const paths = snap.mapDepts
		.map((d) => {
			const isHot = d.key === "lambayeque" || d.key === "madre_de_dios";
			const fill = isHot
				? "rgba(240,138,107,0.72)"
				: ramp[Math.max(0, Math.min(5, d.qInc))] ?? "#1e3a2d";
			const stroke = isHot ? "#f08a6b" : "rgba(207,231,210,0.28)";
			return `<path d="${d.d}" fill="${fill}" stroke="${stroke}" stroke-width="${isHot ? 1.2 : 0.7}"/>`;
		})
		.join("");
	const lima = snap.mapDepts.find((d) => d.key === "lima");
	const lamb = snap.mapDepts.find((d) => d.key === "lambayeque");
	const pinLeft = (x: number, y: number, lbl: string, color: string, dy = 0) =>
		`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" fill="${color}" stroke="#040a08" stroke-width="1.3"/>
		<line x1="${(x - 4).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x - 28).toFixed(1)}" y2="${(y + dy).toFixed(1)}" stroke="${color}" stroke-width="1"/>
		<text x="${(x - 33).toFixed(1)}" y="${(y + dy + 3.5).toFixed(1)}" text-anchor="end" fill="${color}" font-family="Geist Mono, monospace" font-size="11" font-weight="600">${lbl}</text>`;
	return `<svg viewBox="-105 12 455 460" width="385" height="365" xmlns="http://www.w3.org/2000/svg">
		${paths}
		${lamb ? pinLeft(lamb.cx, lamb.cy, "LAMBAYEQUE · 66", "#f08a6b", -4) : ""}
		${lima ? pinLeft(lima.cx, lima.cy, "LIMA · 153x NOV", "#cfe7d2", 8) : ""}
	</svg>`;
}

const baseStyle = `
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;overflow:hidden;background:#040a08;color:#eef4ec;font-family:Geist,sans-serif;position:relative}
body::before{content:"";position:absolute;inset:0;background:radial-gradient(58% 82% at 80% 48%,rgba(207,231,210,.09),transparent 70%)}
.shell{position:absolute;inset:52px 58px;display:grid;grid-template-columns:1fr 440px;gap:46px;align-items:stretch}
.left{display:flex;flex-direction:column}
.kicker{font-family:"Geist Mono",monospace;font-size:15px;letter-spacing:.14em;color:#8da093;text-transform:uppercase}
h1{font-weight:600;font-size:56px;line-height:1.05;letter-spacing:-.035em;margin-top:26px}
.sub{font-size:21px;line-height:1.45;color:#bac9bd;margin-top:22px;max-width:580px}
.foot{margin-top:auto;display:flex;align-items:center;gap:14px;font-family:"Geist Mono",monospace;font-size:19px;color:#cfe7d2}
.glyph{width:28px;height:28px}
.plate{position:relative;border:1px solid rgba(207,231,210,.16);background:#08120e;display:flex;flex-direction:column;justify-content:space-between;padding:20px 20px 18px}
.plate::before,.plate::after{content:"";position:absolute;width:10px;height:10px;border-color:rgba(207,231,210,.55);border-style:solid}
.plate::before{top:-1px;left:-1px;border-width:1px 0 0 1px}
.plate::after{bottom:-1px;right:-1px;border-width:0 1px 1px 0}
.phead{display:flex;justify-content:space-between;align-items:center;font-family:"Geist Mono",monospace;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#8da093;padding-bottom:12px;border-bottom:1px solid rgba(207,231,210,.12)}
.pbody{flex:1;display:flex;align-items:center;justify-content:center;padding:8px 0}
.pstats{display:grid;grid-template-columns:repeat(2,1fr);border-top:1px solid rgba(207,231,210,.12);padding-top:14px;gap:12px}
.pstats.cols3{grid-template-columns:repeat(3,1fr)}
.pstat span{display:block;font-family:"Geist Mono",monospace;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:#8da093}
.pstat strong{display:block;font-family:"Geist Mono",monospace;font-size:22px;font-weight:600;color:#eef4ec;margin-top:4px;font-variant-numeric:tabular-nums}
.pstat strong.anom{color:#f08a6b}
`;

const essayHtml = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;600&family=Geist+Mono:wght@400;600&display=block" rel="stylesheet">
<style>${baseStyle}</style></head><body>
<div class="shell">
	<div class="left">
		<div class="kicker">Nota de investigación · Experimento X2 · 03 dic 2026</div>
		<h1>El brote de dengue de 2026 llegó antes del verano.</h1>
		<p class="sub">64.636 casos en siete semanas de primavera, ICEN preliminar +4,50 y registro público de predicciones sobre la Sala Diaria del CDC.</p>
		<div class="foot">${glyph}crafter.ing/dengue</div>
	</div>
	<div class="plate">
		<div class="phead"><span>FIG. 01 · PERÚ SE 01-48</span><span>2023-2026</span></div>
		<div class="pbody">${buildCurveSvg()}</div>
		<div class="pstats">
			<div class="pstat"><span>Casos 2026</span><strong>140.594</strong></div>
			<div class="pstat"><span>ICEN sep 2026</span><strong class="anom">+4,50*</strong></div>
		</div>
	</div>
</div></body></html>`;

const dashHtml = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;600&family=Geist+Mono:wght@400;600&display=block" rel="stylesheet">
<style>${baseStyle}</style></head><body>
<div class="shell">
	<div class="left">
		<div class="kicker">Observatorio territorial · Dengue Perú 2026</div>
		<h1>Mapa distrital y curvas en vivo del Perú.</h1>
		<p class="sub">573 distritos INEI con búsqueda por dirección, guía pediátrica NTS 211, rezago de laboratorio NetLab e ICEN 1950-2026.</p>
		<div class="foot">${glyph}dengue.crafter.ing/dashboard</div>
	</div>
	<div class="plate">
		<div class="phead"><span>LÁMINA 01 · PERÚ INEI</span><span>573 DISTRITOS</span></div>
		<div class="pbody">${buildPeruMapSvg()}</div>
		<div class="pstats cols3">
			<div class="pstat"><span>Casos</span><strong>140.594</strong></div>
			<div class="pstat"><span>Fallecidos</span><strong>204</strong></div>
			<div class="pstat"><span>Acel. 4s</span><strong class="anom">1,83x</strong></div>
		</div>
	</div>
</div></body></html>`;

writeFileSync(join(TMP, "dengue.html"), essayHtml);
writeFileSync(join(TMP, "dengue-dashboard.html"), dashHtml);

const session = `og-dengue-${Date.now()}`;
const run = (args: string[]) => {
	const r = spawnSync("agent-browser", ["--session", session, ...args], {
		stdio: "inherit",
	});
	if (r.status !== 0) throw new Error(`agent-browser failed: ${args.join(" ")}`);
};

try {
	run(["set", "viewport", "1200", "630"]);
	for (const name of ["dengue", "dengue-dashboard"]) {
		run(["open", `file://${join(TMP, `${name}.html`)}`]);
		run(["wait", "--load", "load"]);
		run(["wait", "600"]);
		run(["screenshot", join(OUT, `${name}.png`)]);
	}
} finally {
	spawnSync("agent-browser", ["--session", session, "close"], {
		stdio: "ignore",
	});
	rmSync(TMP, { recursive: true, force: true });
}
console.log("Generated public/og/dengue.png and public/og/dengue-dashboard.png");
