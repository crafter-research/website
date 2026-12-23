import type { MapController } from "./maplibre-controller";
import {
	buildSiteMapsUrl,
	type EligibilityInput,
	escapeHtml,
	evaluateVaccinationEligibility,
	haversineKm,
	isVaccinationCampaignVisible,
	sitesToGeoJson,
	type VaccinationDataset,
	type VaccinationDay,
	type VaccinationScope,
	type VaccinationSite,
} from "./vaccination";

const VAX_DATA_URL = "/dengue/data/vacunacion-lima-2026-12-26.json";

export interface VaccinationUiHandle {
	open: (focusSiteId?: string | null) => void;
	close: () => void;
	isOpen: () => boolean;
}

export async function mountVaccinationFeature(
	mapCtrl: MapController,
	opts: { openInitially?: boolean; previewOverride?: boolean } = {},
): Promise<VaccinationUiHandle | null> {
	const toggleBtn = document.getElementById(
		"dm-vax-toggle",
	) as HTMLButtonElement | null;
	const panelEl = document.getElementById("dm-vax-panel");
	const closeBtn = document.getElementById(
		"dm-vax-close",
	) as HTMLButtonElement | null;
	const districtSelect = document.getElementById(
		"dm-vax-district",
	) as HTMLSelectElement | null;
	const ageInput = document.getElementById(
		"dm-vax-age",
	) as HTMLInputElement | null;
	const hwCheckbox = document.getElementById(
		"dm-vax-hw",
	) as HTMLInputElement | null;
	const dayButtons =
		document.querySelectorAll<HTMLButtonElement>("[data-vax-day]");
	const resultEl = document.getElementById("dm-vax-result");
	const sitesEl = document.getElementById("dm-vax-sites");
	const reqsEl = document.getElementById("dm-vax-reqs");
	const sourcesEl = document.getElementById("dm-vax-sources");

	if (!toggleBtn || !panelEl || !districtSelect || !resultEl || !sitesEl) {
		return null;
	}

	let dataset: VaccinationDataset;
	try {
		const res = await fetch(VAX_DATA_URL);
		if (!res.ok) return null;
		dataset = (await res.json()) as VaccinationDataset;
	} catch {
		return null;
	}

	if (
		!isVaccinationCampaignVisible(
			dataset,
			new Date(),
			Boolean(opts.previewOverride),
		)
	) {
		toggleBtn.hidden = true;
		panelEl.hidden = true;
		return null;
	}

	toggleBtn.hidden = false;

	const limaGroup = document.createElement("optgroup");
	limaGroup.label = `Lima Metropolitana (${dataset.districts.length} distritos)`;
	for (const d of dataset.districts) {
		const opt = document.createElement("option");
		opt.value = `lima:${d.ubigeo}`;
		opt.textContent = `${d.name} (${d.siteCount})`;
		limaGroup.appendChild(opt);
	}
	const otherGroup = document.createElement("optgroup");
	otherGroup.label = "Otras jurisdicciones";
	const callaoOpt = document.createElement("option");
	callaoOpt.value = "callao";
	callaoOpt.textContent = "Callao (ver padrón Minsa · 7 puntos)";
	otherGroup.appendChild(callaoOpt);
	const regionOpt = document.createElement("option");
	regionOpt.value = "other";
	regionOpt.textContent = "Otra región del Perú";
	otherGroup.appendChild(regionOpt);

	districtSelect.appendChild(limaGroup);
	districtSelect.appendChild(otherGroup);

	if (reqsEl) {
		reqsEl.innerHTML = `
			<ul>
				<li><strong>Esquema:</strong> ${escapeHtml(dataset.rules.doses)}</li>
				<li><strong>Documentación:</strong> ${escapeHtml(dataset.rules.consent)}</li>
				<li><strong>Restricciones Minsa:</strong> ${escapeHtml(dataset.rules.exclusions)}</li>
				<li><strong>Personal de salud:</strong> ${escapeHtml(dataset.rules.healthWorkerNote)}</li>
				<li><strong>Disponibilidad:</strong> ${escapeHtml(dataset.rules.stockNote)}</li>
			</ul>
		`;
	}

	if (sourcesEl) {
		const links = dataset.campaign.sources
			.map(
				(s) =>
					`<a href="${escapeHtml(s.url)}" target="_blank" rel="noreferrer">${escapeHtml(s.label)}</a>`,
			)
			.join(" · ");
		sourcesEl.innerHTML = `<span>Actualizado ${escapeHtml(dataset.campaign.updatedAt)} · Retiro automático 27 dic 19:00</span><div class="dm-vax-source-links">${links}</div>`;
	}

	let isOpen = false;
	let selectedSiteId: string | null = null;
	let day: VaccinationDay = "both";
	let userCoords: [number, number] | null = null;
	let sortByDistance = false;

	const parseLocationValue = (
		val: string,
	): { scope: VaccinationScope; ubigeo: string } => {
		if (val === "callao") return { scope: "callao", ubigeo: "" };
		if (val === "other") return { scope: "other", ubigeo: "" };
		if (val.startsWith("lima:")) {
			return { scope: "lima", ubigeo: val.slice(5) };
		}
		return { scope: "lima", ubigeo: "" };
	};

	const readInput = (): EligibilityInput => {
		const rawAge = ageInput?.value.trim() ?? "";
		const age = rawAge === "" ? null : Number(rawAge);
		const { scope, ubigeo } = parseLocationValue(districtSelect.value);
		return {
			age,
			scope,
			ubigeo,
			isHealthWorker: Boolean(hwCheckbox?.checked),
			day,
		};
	};

	const syncMapLayer = (activeUbigeo: string | null) => {
		const gj = sitesToGeoJson(dataset.sites, activeUbigeo, selectedSiteId);
		mapCtrl.setVaccinationOverlay(gj, isOpen);
	};

	const renderSiteCard = (site: VaccinationSite, distKm?: number) => {
		const mapsUrl = buildSiteMapsUrl(site);
		const isPicked = selectedSiteId === site.id;
		const distBadge =
			distKm != null
				? `<span class="dm-vax-pill">${distKm.toFixed(1)} km</span>`
				: "";
		const schedule =
			day === "2026-12-26"
				? `Sáb 26 dic · ${site.satHours}`
				: day === "2026-12-27"
					? `Dom 27 dic · ${site.sunHours}`
					: `Sáb 26 y Dom 27 dic · ${site.satHours}`;
		const warnHtml = site.verifyEntrance
			? `<p class="dm-vax-warn"><strong>Atención ingreso:</strong> ${escapeHtml(site.note || "Verificar ingreso antes de trazar la ruta.")}</p>`
			: "";
		const phoneHtml = site.phone
			? `<div><span>Teléfono RENIPRESS</span><b>${escapeHtml(site.phone)}</b></div>`
			: "";
		return `
			<article class="dm-vax-site${isPicked ? " is-picked" : ""}" data-vax-site="${escapeHtml(site.id)}">
				<div class="dm-vax-site-head">
					<div>
						<span class="dm-vax-kicker">${escapeHtml(site.district)} · DIRIS ${escapeHtml(site.diris)} · IPRESS ${escapeHtml(site.id)}</span>
						<strong>${escapeHtml(site.name)}</strong>
					</div>
					<div class="dm-vax-head-pills">
						${site.category ? `<span class="dm-vax-pill">${escapeHtml(site.category)}</span>` : ""}
						${distBadge}
					</div>
				</div>
				<p class="dm-vax-addr">${escapeHtml(site.address)}</p>
				<div class="dm-vax-meta">
					<div><span>Horario</span><b>${escapeHtml(schedule)}</b></div>
					<div><span>Fuente dir.</span><b>${escapeHtml(site.addressSource)}</b></div>
					${phoneHtml}
				</div>
				${warnHtml}
				<div class="dm-vax-actions">
					<button type="button" class="dg-chip" data-vax-fly="${escapeHtml(site.id)}">Ver en mapa</button>
					<a class="dg-chip dm-vax-route" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noreferrer">${
						site.verifyEntrance
							? "Referencia (confirmar ingreso)"
							: "Cómo llegar"
					}</a>
				</div>
			</article>
		`;
	};

	const render = () => {
		const input = readInput();
		const evalRes = evaluateVaccinationEligibility(input, dataset);

		const notContraHtml = evalRes.notContraindicationNote
			? `<p class="dm-vax-callout">${escapeHtml(evalRes.notContraindicationNote)}</p>`
			: "";
		const privateHtml = evalRes.privateOfferNote
			? `<p class="dm-vax-private">${escapeHtml(evalRes.privateOfferNote)} <a href="tel:113">Llamar 113 (opción 1)</a>.</p>`
			: "";
		const minsaLinksHtml =
			evalRes.status === "outside_callao" ||
			evalRes.status === "outside_coverage" ||
			evalRes.status === "verify_health_worker"
				? `<div class="dm-vax-ext-links">
						<a class="dg-chip" href="https://www.gob.pe/institucion/minsa/informes-publicaciones/8962978" target="_blank" rel="noreferrer">Padrón Minsa (22 dic)</a>
						<a class="dg-chip" href="https://www.gob.pe/institucion/minsa/campa%C3%B1as/87172" target="_blank" rel="noreferrer">Campaña Minsa</a>
						<a class="dg-chip" href="tel:113">Línea 113 · opc. 1</a>
					</div>`
				: "";

		resultEl.innerHTML = `
			<div class="dm-vax-status is-${evalRes.tone}">
				<div class="dm-vax-status-top">
					<span class="dm-vax-badge is-${evalRes.tone}">${escapeHtml(evalRes.badge)}</span>
					<span class="dm-vax-day-lbl">${escapeHtml(evalRes.dayLabel)}</span>
				</div>
				<strong>${escapeHtml(evalRes.headline)}</strong>
				<p>${escapeHtml(evalRes.detail)}</p>
				${notContraHtml}
				${privateHtml}
				${minsaLinksHtml}
			</div>
		`;

		let list = [...evalRes.sites];
		if (
			list.length === 0 &&
			selectedSiteId &&
			evalRes.status === "browse" &&
			!input.ubigeo
		) {
			const hit = dataset.sites.find((s) => s.id === selectedSiteId);
			if (hit) list = [hit];
		}

		const withDist = list.map((site) => ({
			site,
			distKm: userCoords
				? haversineKm(userCoords[1], userCoords[0], site.lat, site.lng)
				: undefined,
		}));

		if (sortByDistance && userCoords) {
			withDist.sort((a, b) => (a.distKm ?? 999) - (b.distKm ?? 999));
		}

		if (withDist.length > 0) {
			const sortRow =
				withDist.length > 1
					? `<div class="dm-vax-list-head">
							<span>Sedes del distrito seleccionado (${withDist.length})</span>
							<button type="button" class="dg-chip" id="dm-vax-sort-geo">${
								sortByDistance && userCoords
									? "Ordenado por cercanía"
									: "Ordenar por cercanía"
							}</button>
						</div>`
					: "";
			sitesEl.innerHTML =
				sortRow +
				withDist.map((x) => renderSiteCard(x.site, x.distKm)).join("");

			document
				.getElementById("dm-vax-sort-geo")
				?.addEventListener("click", () => {
					if (!navigator.geolocation) return;
					navigator.geolocation.getCurrentPosition(
						(pos) => {
							userCoords = [pos.coords.longitude, pos.coords.latitude];
							sortByDistance = true;
							render();
						},
						() => {},
						{ enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 },
					);
				});

			sitesEl
				.querySelectorAll<HTMLButtonElement>("[data-vax-fly]")
				.forEach((btn) => {
					btn.addEventListener("click", () => {
						const id = btn.dataset.vaxFly;
						const site = dataset.sites.find((s) => s.id === id);
						if (!site) return;
						selectedSiteId = site.id;
						syncMapLayer(input.ubigeo || null);
						mapCtrl.focusVaccinationPoint(site.lng, site.lat);
						render();
					});
				});
		} else {
			sitesEl.innerHTML = "";
		}

		syncMapLayer(input.scope === "lima" && input.ubigeo ? input.ubigeo : null);
	};

	const open = (focusSiteId: string | null = null) => {
		isOpen = true;
		panelEl.hidden = false;
		toggleBtn.classList.add("active");
		toggleBtn.setAttribute("aria-expanded", "true");
		if (focusSiteId) {
			const hit = dataset.sites.find((s) => s.id === focusSiteId);
			if (hit) {
				selectedSiteId = hit.id;
				districtSelect.value = `lima:${hit.ubigeo}`;
				mapCtrl.focusVaccinationPoint(hit.lng, hit.lat);
			}
		} else if (!districtSelect.value) {
			void mapCtrl.zoomPreset("lima_metro");
		}
		render();
	};

	const close = () => {
		isOpen = false;
		panelEl.hidden = true;
		toggleBtn.classList.remove("active");
		toggleBtn.setAttribute("aria-expanded", "false");
		mapCtrl.setVaccinationOverlay(sitesToGeoJson([], null, null), false);
	};

	toggleBtn.addEventListener("click", () => {
		if (isOpen) close();
		else open();
	});
	closeBtn?.addEventListener("click", () => close());

	districtSelect.addEventListener("change", () => {
		selectedSiteId = null;
		const { scope, ubigeo } = parseLocationValue(districtSelect.value);
		if (scope === "lima" && ubigeo) {
			const distSites = dataset.sites.filter((s) => s.ubigeo === ubigeo);
			if (distSites.length === 1 && distSites[0]) {
				selectedSiteId = distSites[0].id;
				mapCtrl.focusVaccinationPoint(distSites[0].lng, distSites[0].lat);
			} else if (distSites.length > 1) {
				mapCtrl.fitVaccinationPoints(
					distSites.map((s) => [s.lng, s.lat] as [number, number]),
				);
			}
		}
		render();
	});

	ageInput?.addEventListener("input", () => render());
	hwCheckbox?.addEventListener("change", () => render());

	dayButtons.forEach((btn) => {
		btn.addEventListener("click", () => {
			const next = btn.dataset.vaxDay as VaccinationDay | undefined;
			if (!next) return;
			day = next;
			dayButtons.forEach((b) => {
				b.classList.toggle("active", b === btn);
			});
			render();
		});
	});

	mapCtrl.onVaccinationPinClick((siteId) => {
		open(siteId);
	});

	if (opts.openInitially) {
		open();
	}

	return {
		open,
		close,
		isOpen: () => isOpen,
	};
}
