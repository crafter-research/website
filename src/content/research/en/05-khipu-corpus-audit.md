---
title: "685 khipus, four hostile reviews, and what survived"
description: "685 khipus reconciled cord by cord, four hostile reviews across K8 to K11a.1, audited cross-khipu leads, khipu-null 0.2.0, and /khipu."
abstract: |
  Following our colour-legend study (K1 to K7), we built a reproducible multi-source canonical corpus of 685 Inka khipus (62,640 cords in the open tier) and ran two waves of structure-preserving tests (K8 to K11a.1) across spacing, inter-rater error, cross-khipu alignment, inter-khipu sums, and subsidiary grammar.

  Four independent read-only audits by two separate model families forced multiple retractions and left a clear, verifiable core: three concrete database audits (including dual semantics in OKR's SPACING column and 769 cords missing from OKR), clean kills on spacing syntax and corpus-wide inter-khipu summation, a 56-of-75 subsidiary extension on the known KH0049-KH0362 twin, and three unpublished exact candidate runs aligned at matching cord index ±1. Everything is inspectable at crafter.ing/khipu and reproducible with khipu-null 0.2.0.
date: 2026-11-29T20:00:00Z
status: result
urlSlug: khipu-corpus-audit
lang: en
project: khipu
author: railly
tags: [khipu, quipu, decipherment, data-audit, open-source, peru]
---

## The short answer

Most hypotheses we tested in the second phase of our khipu programme did not survive hostile review, and we are publishing every kill and retraction alongside what held up.

What held up is narrower, more concrete, and directly verifiable cord by cord:

1. **An open, deterministic 685-khipu corpus** reconciling the Open Khipu Repository v2.1.0 (including `AS1-AS9.db`) and 677 live MIT Khipu Field Guide workbooks without dropping subsidiaries (`681` khipus with cords, `62,640` cords, `271` top cords, `18,008` subsidiaries, `7,572` recorded discrepancies), powering the interactive [Khipu Atlas](/khipu).
2. **Four database audits** that affect downstream computational khipu work, including dual physical semantics in OKR's `cord_cluster.SPACING` column and `769` cords absent from OKR in `KH0601` to `KH0603`.
3. **Clean negative results** on inter-group gap syntax (`K8.1`), corpus-wide exact inter-khipu summation (`K10b.2`), and a universal subsidiary accounting grammar (`K11b`).
4. **Audited cross-khipu numerical leads**, including a `56/75` subsidiary-layer extension on the known trans-oceanic pair `KH0049` (Lima) and `KH0362` (Gothenburg), plus three exact candidate alignments at matching cord index `±1` across distinct museum accessions (`KH0128-KH0137`, `KH0377-KH0590`, and `KH0175-KH0190`).

## Why we rebuilt the corpus first

In [Part 1](/research/khipu-colour-legend) we noticed that OKR v2.1.0 and the Khipu Field Guide disagreed by a factor of ten on `KH0326` and `KH0472`. Recent community work showed the gap was wider: María Contreras documented OKR-KFG concordance and subsidiary drops in summary CSVs ([Disentangle-Lab](https://github.com/Disentangle-Lab), Zenodo `10.5281/zenodo.24619587`; [arXiv:2607.00185](https://arxiv.org/abs/2607.00185) v2), and Edinson Sánchez & Claude recovered the 2012 Harvard Khipu Database dump containing `14` alternate recordings of previously recorded khipus (`2,323` cords) and `AB001`/`KH0701` (Zenodo `10.5281/zenodo.21514490`).

We wrote a single reproducible builder (`scripts/build_canonical_corpus.py`) with two strict tiers:

- **`--tier open`** (MIT/CC releasable, powering `/khipu`): OKR v2.1.0 + `AS1-AS9.db` + 677 live KFG `.xlsx` workbooks parsed directly (preserving every subsidiary) + 370 KFG sum pages + 115 museum photograph metadata links. Two rebuilds produce byte-identical `SHA256SUMS`.
- **`--tier full`** (local analysis only, never redistributed): adds the recovered Harvard KDB 2012 tables locally to respect Sánchez & Claude's non-republication notice.

## Four database audits that survived review

| Audit finding | Measured evidence | Why it matters |
|---|---|---|
| Dual semantics in `cord_cluster.SPACING` | In raw OKR `khipu.db`, `3,700 / 5,213` (71.0%) level-1 clusters sit within 0.5 cm of group width `END_POSITION - START_POSITION`. On comparable boundaries, `24.7%` match trailing gap only, `20.8%` match width only, and `54.1%` match both. | Treating `SPACING` uniformly as "distance after the group" mixes group widths with empty gaps across cataloguing traditions (`AS`/`QU` mostly gap; `JC`/`LL`/`HP` mostly width). Computing `START_{g+1} - END_g` from coordinates avoids the mix. |
| Empty OKR records alive in KFG | `KH0601` (`367` cords), `KH0602` (`249`), and `KH0603` (`153`) hold `0` cords in OKR v2.1.0 (`769` cords recovered from KFG). | Any study built solely on `khipu.db` drops these Dallas specimens, including `KH0602`. |
| `cord.group_ordinal` semantic split | Constant inside every group on `42/42` KFG-only khipus (group index), vs `11/582` OKR khipus (within-group slot). | Permutation nulls that read `group_ordinal` directly behave differently on OKR and KFG-only records unless group and slot are derived explicitly. |
| Additional transcription anomalies | `117` tens-as-hundreds suspects across 15 khipus; `3` KFG workbooks (`KH0016`, `KH0273`, `KH0279`) count a primary-cord knot as pendant 1 (`offset+1`, `472` cords); all `15` non-reproducing KFG sum pages sit inside `KH0521` (the other `3,629 / 3,644 = 99.59%` reproduce). | Silent positional shifts corrupt naive cord-by-cord merges. |

## What failed or was retracted after hostile review

Every Wave 1 and Wave 2 result was audited by two separate read-only model families (GPT-6.2 Sol and Claude Fable 5.2, archived verbatim in `reviews/03` through `06`). All Part 2 locks were committed locally before running, not pushed to a remote, so every statistical test below is reported honestly as locally locked exploratory work rather than externally timestamped confirmation.

- **`K8` (`not testable`) and `K8.1` (`killed`).** `K8` stopped at Step 0 (`78.7% < 80%`) after exposing the `SPACING` width-vs-gap mix. Replacing `SPACING` with real coordinate gaps `START_{g+1} - END_g` (`K8.1`) yielded a small pooled correlation `T = 0.054` that failed four of five registered survival criteria (`T < 0.10`, sign test `p = 0.280`, Ascher rotation `p = 0.076`, 5%-trimmed `T = 0.0355`).
- **`K9` (`withdrawn`) and `K9.1` (`exploratory`, two parameters retracted).** On the 14 alternate recordings in Harvard KDB 2012, cord length separates re-recordings from random same-provenance pairs (`1.0 cm` vs `10.5 cm`, `0/200` false same-object calls), and two pairs (`KH0001`, `KH0228`) were recorded in opposite directions. However, hostile review caught two serious parameter bugs we immediately retracted: `kappa = 0.257` was driven by `13.4%` blank codes and KDB-to-OKR code remappings (`B->AB`, `CB->KB`, `BY->W`; shared-vocabulary agreement is `60%`, harmonized `75%`), and `epsilon = 0.397` counted both-missing cords as presence errors (among `801` jointly valued aligned cords, the discrepancy rate is `106 / 801 = 13.2%`).
- **`K10b`, `K10b.1`, and `K10b.2` (`retracted` / `killed`).** `K10b` leaked single-cord copies; `K10b.1`'s headline run `KH0349 -> KH0172` (`[70, 70, 60, 70, 60]`) turned out to be a two-value band broken by `within_slot` shuffling (the same null failure mode that killed `K6`), while `R2` slot totals were invariant under `within_slot`. Under `K10b.2`'s local-window permutation (`N_LP4`, requiring at least 3 distinct values), `KH0349 -> KH0172` produced `0` hits and the sweep failed its family gate (`family_p = 0.07`, Urton archive `F1 p = 0.795`). We also retracted `K10b.2`'s `p_count = 0.005` after review caught a NaN-mask bias in `permute_sequence`.
- **`K11b` (`killed`, zero confirmed primaries).** Testing `17,985` resolved subsidiaries under `10,000` group/khipu rotations found no confirmed corpus-wide subsidiary grammar. Review caught a key-stride collision in `S2c` (retracted completely) and a `worst = 1.0` initialization bug in LOO (fixing it leaves the `killed` verdict unchanged). A follow-up discriminating diagnostic showed two clean facts:
  - Requiring `>= 2` strictly positive children (excluding recorded zero subsidiaries) collapses `S2a` (`parent == sum(children)`) from `77` hits down to `10` trivial small-integer sums (`1+2=3`, `4+4=8`).
  - `S1` mixes selection (subsidiary-bearing pendants are `1.20x` larger than non-bearing mates in the same group, `+0.081 log10`) with a smaller exploratory residual when rotating strictly among valued bearing pendants (`-0.049`, `p = 0.003`, `n = 37`).

## Cross-khipu candidate leads that held up

Using a native C Smith-Waterman-Gotoh kernel (`~660x` faster than Python, completing `193,753` pairs × 2 orientations × `200` symmetric `within_group` sweeps in `133.6 s`), `K10a.2` used the corrected `epsilon = 106/801`, exact-match diversity guards (`G1`), and partner-rank specificity (`G2`). It eliminated every Wave 1 low-entropy false positive (`KH0028-KH0079`, `KH0104-KH0293`) and `KH0601-KH0143`.

No previously unseen pair cleared `K10a.2` beyond declared controls and prior candidates (`killed` on novel discovery count), while the following audited runs held up cleanly under cord-by-cord inspection:

| Pair | Museums / Provenance | Exact alignment | Status & caveats |
|---|---|---|---|
| [`KH0049 ↔ KH0362`](/khipu/compare?a=KH0049&b=KH0362) | MNAAHP Lima / Gothenburg | Known pendant twin, now extended to **`56 / 75` exact subsidiaries** (`20` distinct, `12 >= 10`, `Z = 14.59`, `p_row = 0.005` in `K11a.1`) | Known control; high-credence two-level hierarchical confirmation. |
| [`KH0128 ↔ KH0137`](/khipu/compare?a=KH0128&b=KH0137) | Berlin `VA16148` (Ica-Pisco, 1904) / Berlin `VA47085` (Ica, 1907) | **`p40-p49` vs `p41-p50`**: `40, 9, 57, 30, 56, 80, 21, 8, 22, 12` (10/10 exact, bounded by blank cords, #1 of `193,753` pairs in `K10a.2`, `Z = 27.04`, `p_fwer = 0.005`) | Distinct physical objects (`HB` vs `EB`, `dL = 10.75 cm`, knot pos `13.5` vs `17 cm`). Strongest candidate lead. |
| [`KH0377 ↔ KH0590`](/khipu/compare?a=KH0377&b=KH0590) | Lowe Art Museum Miami (Chancay) / Dallas Museum of Art (`QU02`, unknown) | **`p11-p18` vs `p10-p17`**: `22, 24/25, 28, 12, 14, 14, 8, 1` (all `AB`, `Z = 10.28`, `p_fwer = 0.02`) | Candidate lead; Dallas provenance unrecorded, needs worksheet audit. |
| [`KH0175 ↔ KH0190`](/khipu/compare?a=KH0175&b=KH0190) | Berlin `VA16138B` / `VA16145B` (both 1904 Ica-Pisco lot) | **`p1-p7 + p1s1` vs `p2-p8 + p2s1`**: `1, [sub 20], 17, 16, 16, 18, 12, 16`, identical colour sequence (`W`, `W` sub, six `B`) | Exploratory lead (`K11a.1` Module 4, no per-run null); distinct objects (`35p/18s` vs `13p/2s`). |
| [`KH0358 ↔ KH0602`](/khipu/compare?a=KH0358&b=KH0602) | Gothenburg (Paracas) / Dallas `1983.W.2177` (empty in OKR) | `6/6` exact: `16, 105, 55, 239, 31, 52` (`K10a.1` candidate; missed `K10a.2` Tier 1 under within-group SD scaling) | Exploratory candidate; invisible in OKR-only corpora. |

One pattern stands out across `KH0128-KH0137` (`p40/p41`), `KH0377-KH0590` (`p11/p10`), and `KH0175-KH0190` (`p1/p2`): all three align at the **same cord index `±1`** across distinct museum accessions. Whether that reflects fixed positional ledger templates or shared cataloguing conventions requires checking original museum worksheets, not another corpus scan.

We also audited the Berlin-Basel cluster (`{KH0147, KH0450}` against `{KH0682, KH0683, KH0689, KH0690}`): while pendant-level runs are strong (including `KH0683` `6/6` reverse against `KH0147`), the subsidiary layer does **not** match globally (`0/6` on `KH0147-KH0682`, `2/10` overall), and all Basel accessions belong to one museum group (`IVc.366.03`), so we treat it as one joint fragment cluster rather than independent discoveries.

## The open tools: `khipu-null 0.2.0` and the Khipu Atlas

Everything behind these measurements is packaged for reuse:

- **[khipu-null 0.2.0](https://github.com/crafter-research/khipu-null)** adds `import-canonical`, `import-kfg`, `import-open-quipu`, `spacing-test`, `error-model`, `match`, `align`, and `sum-links`, while remaining byte-identical to `0.1.2` on `import-okr` and `rank`.
- **[crafter.ing/khipu](/khipu)** renders all `685` open-tier khipus in a virtualized 12-column research ledger with Ascher chromatogram sequence strips, schematic and physical (`cm`) cord diagrams with upward top cords and vertical subsidiary elbows, side-by-side [alignment comparison](/khipu/compare), a full [discrepancy audit table](/khipu/audit), and read-only **WebMCP** tools (`document.modelContext`) built on `@ui-sdk/core` and `@ui-sdk/web` so both researchers and browser agents can inspect any cord directly.

## Credits and full trace

This programme builds directly on the Open Khipu Repository v2.1.0 (`10.5281/zenodo.18025748`), the Khipu Field Guide (`khipufieldguide.com`), Edinson Sánchez & Claude's Harvard KDB 2012 recovery record (`10.5281/zenodo.21514490`), and María Contreras's concordance and cataloguer-confound work (`arXiv:2607.00185` v2; `10.5281/zenodo.24619587`). Every preregistration, script, committed result, and verbatim hostile review is archived in [crafter-research/khipu](https://github.com/crafter-research/khipu).
