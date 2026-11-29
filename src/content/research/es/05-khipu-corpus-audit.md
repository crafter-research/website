---
title: "685 khipus, cuatro revisiones hostiles y lo que sobrevivió"
description: "685 khipus reconciliados cuerda por cuerda, cuatro revisiones hostiles de K8 a K11a.1, pistas inter-quipu, khipu-null 0.2.0 y /khipu."
abstract: |
  Tras nuestro estudio sobre color y valor numérico (K1 a K7), construimos un corpus canónico reproducible de 685 khipus incas (62.640 cuerdas en el tier abierto) y corrimos dos olas de pruebas con nulos que preservan estructura (K8 a K11a.1) sobre espaciado, error inter-observador, alineamiento inter-quipu, sumas entre quipus y gramática de subsidiarias.

  Cuatro auditorías hostiles independientes hechas por dos familias distintas de modelos obligaron a varias retractaciones y dejaron un núcleo claro y verificable: cuatro auditorías concretas de bases de datos (incluyendo la doble semántica de SPACING en OKR y 769 cuerdas ausentes de OKR), rechazos limpios en sintaxis de espaciado y sumas inter-quipu a escala de corpus, la extensión a subsidiarias (56 de 75) del gemelo conocido KH0049-KH0362, y tres alineamientos candidatos exactos en índice de cuerda ±1. Todo puede inspeccionarse en crafter.ing/khipu y reproducirse con khipu-null 0.2.0.
date: 2026-11-29T20:00:00Z
status: result
urlSlug: khipu-corpus-audit
lang: es
project: khipu
author: railly
tags: [khipu, quipu, desciframiento, auditoria-datos, codigo-abierto, peru]
---

## La respuesta corta

La mayoría de las hipótesis que probamos en la segunda fase del programa de khipus no sobrevivió a la revisión hostil, y publicamos cada rechazo y retractación junto con lo que sí aguantó.

Lo que sobrevivió es más acotado, más concreto y verificable cuerda por cuerda:

1. **Un corpus abierto y determinista de 685 khipus** que reconcilia el Open Khipu Repository v2.1.0 (incluyendo `AS1-AS9.db`) y 677 archivos live MIT del Khipu Field Guide sin perder subsidiarias (`681` khipus con cuerdas, `62.640` cuerdas, `271` cuerdas superiores, `18.008` subsidiarias y `7.572` discrepancias registradas), base del [Khipu Atlas](/khipu).
2. **Cuatro auditorías de datos** que afectan cualquier estudio computacional sobre khipus, incluyendo la doble semántica física de la columna `cord_cluster.SPACING` en OKR y `769` cuerdas ausentes de OKR en `KH0601` a `KH0603`.
3. **Resultados negativos limpios** en sintaxis de brechas entre grupos (`K8.1`), sumas exactas entre quipus a escala de corpus (`K10b.2`) y gramática universal de subsidiarias (`K11b`).
4. **Pistas numéricas inter-quipu auditadas**, incluyendo una extensión en subsidiarias (`56/75`) del par transoceánico conocido `KH0049` (Lima) y `KH0362` (Gotemburgo), más tres alineamientos candidatos exactos en el mismo índice de cuerda `±1` entre números de inventario distintos (`KH0128-KH0137`, `KH0377-KH0590` y `KH0175-KH0190`).

## Por qué reconstruimos primero el corpus

En la [Parte 1](/es/research/khipu-colour-legend) detectamos que OKR v2.1.0 y el Khipu Field Guide diferían en un factor de diez en `KH0326` y `KH0472`. Trabajos recientes mostraron que la brecha era mayor: María Contreras documentó la concordancia OKR-KFG y la pérdida de subsidiarias en CSVs de resumen ([Disentangle-Lab](https://github.com/Disentangle-Lab), Zenodo `10.5281/zenodo.24619587`; [arXiv:2607.00185](https://arxiv.org/abs/2607.00185) v2), y Edinson Sánchez & Claude recuperaron el volcado 2012 de la base de Harvard con `14` evaluaciones alternas de khipus ya registrados (`2.323` cuerdas) y `AB001`/`KH0701` (Zenodo `10.5281/zenodo.21514490`).

Construimos un único generador reproducible (`scripts/build_canonical_corpus.py`) con dos tiers estrictos:

- **`--tier open`** (publicable MIT/CC, base de `/khipu`): OKR v2.1.0 + `AS1-AS9.db` + 677 `.xlsx` live de KFG leídos directo (conservando todas las subsidiarias) + 370 páginas de sumas KFG + 115 enlaces verificados a fotografías de museos. Dos ejecuciones producen `SHA256SUMS` idénticos byte a byte.
- **`--tier full`** (solo análisis local, sin redistribución): suma localmente las tablas recuperadas de Harvard KDB 2012 respetando el aviso de no republicación de Sánchez & Claude.

## Cuatro auditorías de datos que sobrevivieron la revisión

| Hallazgo de auditoría | Evidencia medida | Por qué importa |
|---|---|---|
| Doble semántica en `cord_cluster.SPACING` | En `khipu.db` de OKR, `3.700 / 5.213` (71,0%) grupos de nivel 1 coinciden en <= 0,5 cm con el ancho del grupo `END_POSITION - START_POSITION`. En fronteras comparables, `24,7%` calza solo con la brecha posterior, `20,8%` solo con el ancho y `54,1%` con ambos. | Usar `SPACING` como "distancia después del grupo" mezcla anchos de grupo con espacios vacíos según tradición (`AS`/`QU` mayormente brecha; `JC`/`LL`/`HP` mayormente ancho). Calcular `START_{g+1} - END_g` desde coordenadas evita la mezcla. |
| Fichas vacías en OKR con datos completos en KFG | `KH0601` (`367` cuerdas), `KH0602` (`249`) y `KH0603` (`153`) tienen `0` cuerdas en OKR v2.1.0 (`769` cuerdas recuperadas desde KFG). | Todo análisis basado solo en `khipu.db` descarta estos ejemplares de Dallas, incluido `KH0602`. |
| Cambio de significado en `cord.group_ordinal` | Constante dentro de cada grupo en `42/42` khipus exclusivos de KFG (índice de grupo), frente a `11/582` en OKR (posición dentro del grupo). | Un nulo que lee `group_ordinal` sin derivar grupo y slot por separado permuta de forma distinta en OKR y KFG. |
| Otras anomalías de transcripción | `117` sospechosos de decenas-como-centenas en 15 khipus; `3` archivos KFG (`KH0016`, `KH0273`, `KH0279`) cuentan un nudo de la cuerda primaria como colgante 1 (`offset+1`, `472` cuerdas); las `15` páginas de sumas KFG que no reproducen se concentran en `KH0521` (las otras `3.629 / 3.644 = 99,59%` reproducen). | Los corrimientos silenciosos corrompen cualquier cruce ingenuo por ordinal. |

## Qué falló o se retractó tras cuatro revisiones hostiles

Cada resultado de las Olas 1 y 2 pasó auditoría independiente de dos familias distintas de modelos en solo lectura (GPT-6.2 Sol y Claude Fable 5.2, archivadas verbatim en `reviews/03` a `06`). Los bloqueos de la Parte 2 se commitearon localmente antes de correr, sin push remoto, por lo que todas las pruebas estadísticas de esta fase se reportan honestamente como análisis bloqueados localmente / exploratorios y no como preregistros externos.

- **`K8` (`not testable`) y `K8.1` (`killed`).** `K8` frenó en el Paso 0 (`78,7% < 80%`) al exponer la mezcla ancho/brecha en `SPACING`. Al usar brechas físicas reales `START_{g+1} - END_g` (`K8.1`), la correlación `T = 0,054` falló cuatro de cinco criterios (`T < 0,10`, signo `p = 0,280`, rotación Ascher `p = 0,076`, recorte del 5% `T = 0,0355`).
- **`K9` (`withdrawn`) y `K9.1` (`exploratorio`, dos parámetros retractados).** En las 14 re-transcripciones de Harvard KDB 2012, la longitud de cuerda separa re-registros de pares aleatorios de igual procedencia (`1,0 cm` frente a `10,5 cm`, `0/200` falsos positivos), y dos pares (`KH0001`, `KH0228`) se leyeron en sentidos opuestos. Pero la revisión atrapó dos errores de estimación que retractamos: `kappa = 0,257` provenía de `13,4%` vacíos y cambios de código KDB a OKR (`B->AB`, `CB->KB`, `BY->W`; la concordancia en vocabulario compartido es `60%`, armonizado `75%`), y `epsilon = 0,397` contaba cuerdas con ambos valores vacíos como error de presencia (sobre los `801` pares alineados con ambos valores, el error real es `106 / 801 = 13,2%`).
- **`K10b`, `K10b.1` y `K10b.2` (`retractados` / `killed`).** `K10b` filtró copias de una cuerda; el ganador de `K10b.1` (`KH0349 -> KH0172`, `[70, 70, 60, 70, 60]`) era una banda de dos valores destruida por `within_slot` (el mismo fallo de nulo que mató a `K6`), mientras que los totales por slot `R2` eran invariantes bajo `within_slot`. Bajo la permutación de ventana local `N_LP4` de `K10b.2` (con al menos 3 valores distintos), `KH0349 -> KH0172` dio `0` hits y el barrido falló (`family_p = 0,07`, archivo Urton `F1 p = 0,795`). También retractamos `p_count = 0,005` en `K10b.2` al detectarse un sesgo de máscara `NaN` en `permute_sequence`.
- **`K11b` (`killed`, cero primarios confirmados).** Probar `17.985` subsidiarias resueltas con `10.000` rotaciones por grupo/khipu no dejó ningún primario confirmado a escala de corpus. La revisión detectó una colisión de claves en `S2c` (retractado) y un bug de inicialización `worst = 1.0` en LOO (corregirlo mantiene el veredicto `killed`). Un diagnóstico discriminante mostró dos hechos claros:
  - Al exigir `>= 2` subsidiarias estrictamente positivas (excluyendo ceros registrados), `S2a` (`padre == suma de hijas`) cae de `77` hits a solo `10` sumas triviales de enteros pequeños (`1+2=3`, `4+4=8`).
  - `S1` mezcla selección (los colgantes que llevan subsidiarias son `1,20x` más grandes que sus pares del mismo grupo, `+0,081 log10`) con un residuo exploratorio menor al rotar solo entre colgantes portadores con valor (`-0,049`, `p = 0,003`, `n = 37`).

## Pistas inter-quipu que aguantaron el escrutinio

Con un kernel nativo en C de Smith-Waterman-Gotoh (`~660x` más rápido que Python, corriendo `193.753` pares × 2 orientaciones × `200` barridos simétricos `within_group` en `133,6 s`), `K10a.2` usó el `epsilon = 106/801` corregido, filtros de diversidad sobre coincidencias exactas (`G1`) y especificidad por rango de pareja (`G2`). Eliminó todos los falsos positivos de baja entropía de la Ola 1 (`KH0028-KH0079`, `KH0104-KH0293`) y `KH0601-KH0143`.

Ningún par previamente no visto superó `K10a.2` más allá de controles declarados y candidatos previos (`killed` en conteo de hallazgos nuevos), pero las siguientes coincidencias auditadas cuerda por cuerda sí se sostienen:

| Par | Museos / Procedencia | Alineamiento exacto | Estado y matices |
|---|---|---|---|
| [`KH0049 ↔ KH0362`](/khipu/compare?a=KH0049&b=KH0362) | MNAAHP Lima / Gotemburgo | Gemelo conocido en colgantes, ahora extendido a **`56 / 75` subsidiarias exactas** (`20` distintas, `12 >= 10`, `Z = 14,59`, `p_row = 0,005` en `K11a.1`) | Control conocido; confirmación jerárquica sólida en dos niveles. |
| [`KH0128 ↔ KH0137`](/khipu/compare?a=KH0128&b=KH0137) | Berlín `VA16148` (Ica-Pisco, 1904) / Berlín `VA47085` (Ica, 1907) | **`p40-p49` vs `p41-p50`**: `40, 9, 57, 30, 56, 80, 21, 8, 22, 12` (10/10 exactas flanqueadas por cuerdas en blanco, #1 de `193.753` pares en `K10a.2`, `Z = 27,04`, `p_fwer = 0,005`) | Objetos físicamente distintos (`HB` vs `EB`, `dL = 10,75 cm`, nudos a `13,5` vs `17 cm`). Pista candidata más sólida. |
| [`KH0377 ↔ KH0590`](/khipu/compare?a=KH0377&b=KH0590) | Lowe Art Museum Miami (Chancay) / Dallas Museum of Art (`QU02`, desconocida) | **`p11-p18` vs `p10-p17`**: `22, 24/25, 28, 12, 14, 14, 8, 1` (todas `AB`, `Z = 10,28`, `p_fwer = 0,02`) | Pista candidata; procedencia de Dallas sin registro, requiere revisión de fichas. |
| [`KH0175 ↔ KH0190`](/khipu/compare?a=KH0175&b=KH0190) | Berlín `VA16138B` / `VA16145B` (ambos lote Ica-Pisco 1904) | **`p1-p7 + p1s1` vs `p2-p8 + p2s1`**: `1, [sub 20], 17, 16, 16, 18, 12, 16`, secuencia idéntica de color (`W`, sub `W`, seis `B`) | Pista exploratoria (`K11a.1` Módulo 4, sin nulo propio); objetos distintos (`35p/18s` vs `13p/2s`). |
| [`KH0358 ↔ KH0602`](/khipu/compare?a=KH0358&b=KH0602) | Gotemburgo (Paracas) / Dallas `1983.W.2177` (vacío en OKR) | `6/6` exactas: `16, 105, 55, 239, 31, 52` (candidato de `K10a.1`; no alcanza Tier 1 en `K10a.2` bajo escalado por SD) | Candidato exploratorio; invisible en corpus basados solo en OKR. |

Un patrón llama la atención entre `KH0128-KH0137` (`p40/p41`), `KH0377-KH0590` (`p11/p10`) y `KH0175-KH0190` (`p1/p2`): los tres coinciden en el **mismo índice de cuerda `±1`** en números de inventario distintos. Saber si eso refleja formatos posicionales fijos o convenciones de registro exige revisar las fichas originales de museo, no otro barrido estadístico.

También auditamos el clúster Berlín-Basilea (`{KH0147, KH0450}` frente a `{KH0682, KH0683, KH0689, KH0690}`): aunque los alineamientos de colgantes son fuertes (incluyendo `KH0683` `6/6` en reversa contra `KH0147`), la capa de subsidiarias **no** coincide de forma global (`0/6` en `KH0147-KH0682`, `2/10` en total), y los fragmentos de Basilea pertenecen al mismo grupo de inventario (`IVc.366.03`), así que lo contamos como un único clúster multifragmento y no como descubrimientos independientes.

## Las herramientas abiertas: `khipu-null 0.2.0` y el Khipu Atlas

Todo lo que respalda estas mediciones queda empaquetado para reutilizarse:

- **[khipu-null 0.2.0](https://github.com/crafter-research/khipu-null)** añade `import-canonical`, `import-kfg`, `import-open-quipu`, `spacing-test`, `error-model`, `match`, `align` y `sum-links`, manteniendo compatibilidad byte a byte con `0.1.2` en `import-okr` y `rank`.
- **[crafter.ing/khipu](/khipu)** despliega los `685` khipus del tier abierto en un ledger virtualizado de 12 columnas con pistas cromatográficas Ascher, diagramas esquemáticos y físicos (`cm`) con cuerdas superiores hacia arriba y codos curvos en subsidiarias, [comparación lado a lado](/khipu/compare), [tabla completa de auditoría](/khipu/audit), y herramientas **WebMCP** (`document.modelContext`) de solo lectura construidas sobre `@ui-sdk/core` y `@ui-sdk/web` para que tanto investigadores como agentes de navegador inspeccionen cualquier cuerda.

## Créditos y traza completa

Este programa se apoya en el Open Khipu Repository v2.1.0 (`10.5281/zenodo.18025748`), el Khipu Field Guide (`khipufieldguide.com`), el registro de recuperación de Harvard KDB 2012 de Edinson Sánchez & Claude (`10.5281/zenodo.21514490`), y los trabajos de concordancia y control de catalogadores de María Contreras (`arXiv:2607.00185` v2; `10.5281/zenodo.24619587`). Cada preregistro, script, resultado commiteado y revisión hostil verbatim vive en [crafter-research/khipu](https://github.com/crafter-research/khipu).
