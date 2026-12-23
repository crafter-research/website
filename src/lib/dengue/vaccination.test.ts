import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
	buildSiteMapsUrl,
	evaluateVaccinationEligibility,
	isVaccinationCampaignVisible,
	sitesToGeoJson,
	type VaccinationDataset,
} from "./vaccination";

const dataset = JSON.parse(
	readFileSync(
		new URL(
			"../../../public/dengue/data/vacunacion-lima-2026-12-26.json",
			import.meta.url,
		),
		"utf8",
	),
) as VaccinationDataset;

describe("vacunacion-lima-2026-12-26 dataset invariants", () => {
	test("contains exactly 59 unique IPRESS sites across 43 Lima districts", () => {
		assert.equal(dataset.sites.length, 59);
		assert.equal(dataset.districts.length, 43);
		assert.equal(new Set(dataset.sites.map((s) => s.id)).size, 59);
		assert.equal(new Set(dataset.sites.map((s) => s.ubigeo)).size, 43);
	});

	test("includes Santa María del Mar (150138) and flags Jaime Zubieta and Musa", () => {
		const smm = dataset.districts.find((d) => d.ubigeo === "150138");
		assert.equal(smm?.name, "Santa María del Mar");
		assert.equal(smm?.inEpiMap, false);

		const flagged = dataset.sites
			.filter((s) => s.verifyEntrance)
			.map((s) => s.id)
			.sort();
		assert.deepEqual(flagged, ["00005624", "00034973"]);
	});

	test("all 59 sites have valid Lima coordinates", () => {
		for (const s of dataset.sites) {
			assert.ok(s.lat > -12.6 && s.lat < -11.6, `lat out of range: ${s.id}`);
			assert.ok(s.lng > -77.3 && s.lng < -76.5, `lng out of range: ${s.id}`);
		}
	});
});

describe("isVaccinationCampaignVisible auto-retirement", () => {
	test("visible before and during campaign, hidden at 27 dic 19:00 Lima", () => {
		assert.equal(
			isVaccinationCampaignVisible(
				dataset,
				new Date("2026-12-23T00:00:00-05:00"),
			),
			true,
		);
		assert.equal(
			isVaccinationCampaignVisible(
				dataset,
				new Date("2026-12-27T18:59:59-05:00"),
			),
			true,
		);
		assert.equal(
			isVaccinationCampaignVisible(
				dataset,
				new Date("2026-12-27T19:00:00-05:00"),
			),
			false,
		);
		assert.equal(
			isVaccinationCampaignVisible(
				dataset,
				new Date("2026-12-28T09:00:00-05:00"),
			),
			false,
		);
		assert.equal(
			isVaccinationCampaignVisible(
				dataset,
				new Date("2026-12-28T09:00:00-05:00"),
				true,
			),
			true,
		);
	});
});

describe("evaluateVaccinationEligibility", () => {
	test("general eligible (6-20 years + Lima DNI district)", () => {
		const res = evaluateVaccinationEligibility(
			{
				age: 14,
				scope: "lima",
				ubigeo: "150113",
				isHealthWorker: false,
				day: "2026-12-26",
			},
			dataset,
		);
		assert.equal(res.status, "eligible_general");
		assert.equal(res.sites.length, 1);
		assert.equal(res.sites[0]?.id, "00006201");
		assert.equal(res.notContraindicationNote, null);
	});

	test("health worker up to 59 years is never discarded by age >20 or non-Lima DNI", () => {
		const resLima = evaluateVaccinationEligibility(
			{
				age: 42,
				scope: "lima",
				ubigeo: "150116",
				isHealthWorker: true,
				day: "both",
			},
			dataset,
		);
		assert.equal(resLima.status, "verify_health_worker");
		assert.equal(resLima.badge, "Verificar acreditación y sede");
		assert.equal(resLima.sites.length, 1);

		const resOtherDomicile = evaluateVaccinationEligibility(
			{
				age: 59,
				scope: "other",
				ubigeo: "",
				isHealthWorker: true,
				day: "both",
			},
			dataset,
		);
		assert.equal(resOtherDomicile.status, "verify_health_worker");
		assert.equal(resOtherDomicile.badge, "Verificar acreditación y sede");
	});

	test("outside coverage clarifies not-a-contraindication and honest private offer note", () => {
		const res = evaluateVaccinationEligibility(
			{
				age: 29,
				scope: "lima",
				ubigeo: "150113",
				isHealthWorker: false,
				day: "both",
			},
			dataset,
		);
		assert.equal(res.status, "outside_coverage");
		assert.ok(
			res.notContraindicationNote?.includes(
				"no implica una contraindicación médica",
			),
		);
		assert.ok(res.privateOfferNote?.includes("autorización excepcional"));
		assert.equal(res.sites.length, 0);
	});

	test("Callao directs to Minsa 7-point roster", () => {
		const res = evaluateVaccinationEligibility(
			{
				age: 11,
				scope: "callao",
				ubigeo: "",
				isHealthWorker: false,
				day: "2026-12-27",
			},
			dataset,
		);
		assert.equal(res.status, "outside_callao");
		assert.ok(res.detail.includes("7 puntos adicionales en el Callao"));
	});

	test("sitesToGeoJson and Google Maps URL builder work cleanly", () => {
		const gj = sitesToGeoJson(dataset.sites, "150132", "00005624");
		assert.equal(gj.features.length, 59);
		const zubieta = gj.features.find((f) => f.properties.id === "00005624");
		assert.equal(zubieta?.properties.isSelected, 1);
		assert.equal(zubieta?.properties.verifyEntrance, 1);

		const site = dataset.sites.find((s) => s.id === "00005624");
		assert.ok(site);
		assert.ok(buildSiteMapsUrl(site).includes("google.com/maps/search"));
	});
});
