import { type DengueSnapshot, fmt, fmt1, fmt2 } from "./types";

export interface LedgerRow {
	key: string;
	label: string;
	macro: string;
	kind: "dept" | "diris";
	total: number;
	inc100k: number;
	se46: number;
	accel4w: number | null;
	jump26vs24: number | null;
	pctProbTail: number;
	deaths: number;
	cfr: number;
	projSe47: number;
	spark12: number[];
}

export type SortCol =
	| "total"
	| "inc100k"
	| "se46"
	| "accel4w"
	| "jump26vs24"
	| "pctProbTail"
	| "deaths"
	| "cfr"
	| "projSe47";

function sparkSvg(vals: number[], hot: boolean): string {
	const W = 72;
	const H = 20;
	const max = Math.max(1, ...vals);
	const pts = vals
		.map((v, i) => {
			const x = (i / Math.max(1, vals.length - 1)) * (W - 4) + 2;
			const y = H - 2 - (v / max) * (H - 5);
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(" ");
	return `<svg class="dg-svg db-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts}" class="${hot ? "spark-hot" : "spark-sig"}"/></svg>`;
}

export function buildLedgerRows(data: DengueSnapshot): LedgerRow[] {
	const deptRows: LedgerRow[] = data.mapDepts.map((m) => ({
		key: m.key,
		label: m.label,
		macro: m.macro,
		kind: "dept",
		total: m.total,
		inc100k: m.inc100k,
		se46: m.se46,
		accel4w: m.accel4w,
		jump26vs24: m.jump26vs24,
		pctProbTail: m.pctProbTail,
		deaths: m.deaths,
		cfr: m.cfr,
		projSe47: m.projSe47,
		spark12: m.spark12,
	}));
	const dirisRows: LedgerRow[] = data.limaDiris
		.filter((d) => d.key !== "callao")
		.map((d) => ({
			key: d.key,
			label: d.label,
			macro: d.macro,
			kind: "diris",
			total: d.total,
			inc100k: d.inc100k,
			se46: d.se46,
			accel4w: d.accel4w,
			jump26vs24: d.jump26vs24,
			pctProbTail: d.pctProbTail,
			deaths: d.deaths,
			cfr: d.cfr,
			projSe47: d.projSe47,
			spark12: d.spark12,
		}));
	return [...deptRows, ...dirisRows];
}

export function renderLedgerTable(
	rows: LedgerRow[],
	query: string,
	macroFilter: string,
	sortCol: SortCol,
	sortAsc: boolean,
	activeKey: string,
	onSelect: (key: string) => void,
) {
	const tbody = document.getElementById("db-table-body");
	const countEl = document.getElementById("db-table-count");
	if (!tbody || !countEl) return;

	const q = query.trim().toLowerCase();
	const filtered = rows
		.filter((r) => macroFilter === "all" || r.macro === macroFilter)
		.filter(
			(r) =>
				!q ||
				r.label.toLowerCase().includes(q) ||
				r.macro.toLowerCase().includes(q),
		)
		.sort((a, b) => {
			const av = a[sortCol] ?? -1;
			const bv = b[sortCol] ?? -1;
			return sortAsc ? av - bv : bv - av;
		});

	countEl.textContent = `${filtered.length} de ${rows.length} jurisdicciones`;

	tbody.innerHTML = filtered
		.map((r) => {
			const isAct = r.key === activeKey ? ' class="is-active"' : "";
			const hotAcc = (r.accel4w ?? 0) >= 1.8;
			const hotCfr = r.cfr >= 0.22;
			return `<tr data-row-key="${r.key}" tabindex="0"${isAct}>
				<td>
					<span class="db-row-name">${r.label}</span>
					<span class="db-row-macro">${r.macro}${r.kind === "diris" ? " · DIRIS" : ""}</span>
				</td>
				<td class="num"><strong>${fmt(r.total)}</strong></td>
				<td class="num">${fmt1(r.inc100k)}</td>
				<td class="num">${fmt(r.se46)}</td>
				<td class="num${hotAcc ? " is-anom" : ""}">${r.accel4w != null ? `${fmt2(r.accel4w)}x` : "-"}</td>
				<td class="num">${r.jump26vs24 != null ? `${fmt1(r.jump26vs24)}x` : "-"}</td>
				<td class="num">${fmt1(r.pctProbTail)}%</td>
				<td class="num">${r.deaths}</td>
				<td class="num${hotCfr ? " is-anom" : ""}">${fmt2(r.cfr)}%</td>
				<td class="num">~${fmt(r.projSe47)}</td>
				<td class="num">${sparkSvg(r.spark12, hotAcc)}</td>
			</tr>`;
		})
		.join("");

	tbody
		.querySelectorAll<HTMLTableRowElement>("tr[data-row-key]")
		.forEach((tr) => {
			const pick = () => {
				const k = tr.dataset.rowKey;
				if (k) onSelect(k);
			};
			tr.addEventListener("click", pick);
			tr.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					pick();
				}
			});
		});
}
