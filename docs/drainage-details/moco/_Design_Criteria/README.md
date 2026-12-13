# MCDOT Drainage Design Criteria – General Criteria
**Agency:** Montgomery County Department of Transportation (MCDOT)
**Source:** [`docs/moco-mcdot-drainage-details/MCDOT_Drainage_Design_Criteria_10th_Rev1.pdf`](../../../moco-mcdot-drainage-details/MCDOT_Drainage_Design_Criteria_10th_Rev1.pdf) · [online](https://www.montgomerycountymd.gov/department-transportation/about-mcdot/divisions/division-transportation-engineering-dte/design-standards)
**Type:** Design criteria

## Overview
*Drainage Design Criteria*, November 2013, Revised Final June 10, 2014. It replaces the 1988 criteria (Preface, p. iv). These are the minimum criteria for County storm drain systems that MCDPS permits and MCDOT maintains. MSHA, state and federal land, and municipalities use their own rules (§1.1, p. 1; Preface, p. iv). It covers easements, submittals, hydrology (Rational, TR-55, TR-20, GIS Hydro), pavement drainage, storm drain and HGL design, culverts, outfalls, channels, riprap, lot drainage and driveway culverts.

The 15 MC standard-drawing summaries in this folder cite the per-structure rules. This page covers the general criteria.

Page numbers below are the printed page numbers (PDF page = printed page + 6). The local PDF has 76 pages and **does not include Appendices A–D**, which hold the checklists, Manning's n, K<sub>b</sub> loss coefficients, the RCP loading/bedding charts and the design spreadsheets. Values the text sends to those appendices are marked "Appendix – not in local copy."

## Applicability and Permits
| Item | Value | Section / page |
|---|---|---|
| Permit-submission waiver | All of the following must apply: the site is entirely on private property, the 10-yr peak discharge is < 3 cfs, and there is no connection to a County storm drain | §1.1, p. 1 |
| Concentrated flow that must be engineered | ≥ 3 cfs entering or crossing a ROW, or entering a site, must go in an engineered ditch, channel, culvert or enclosed system inside an easement | §1.3.1, p. 3 |
| Basis of design | Ultimate development of the tributary watershed (latest zoning or master plan from M-NCPPC) | §2.1.1, p. 8; §4.1, p. 34 |
| Off-site flow into County ROW (residential) | Max. 3 cfs of concentrated flow from off-site | §4.2.4, p. 41 |
| Private connection to a County system | Must not surcharge the County system. With SWM: post ≤ pre. If design Q > existing, analyze downstream until **three consecutive pipe runs** carry the design Q without surcharge | §1.3.5, p. 7 |
| Water-quality credits | Green roofs and porous pavement count as impervious. No storm-drain size reduction for water-quality measures | §3.2.3.1, p. 22 |
| SWM upstream | Analyze with and without SWM. The "without" run is for information only | §4.3, p. 41 |
| Hydraulic analysis | Without SWM, for the 10-yr storm | §2.1.4, p. 10 |
| Unsewered subdivisions | Pipe extends 50 ft beyond the existing or approved septic field, then may discharge to a ditch | §4.1, p. 34 |

## Hydrology
### Design storms
The 10-yr storm applies to pavement drainage. Culverts use the storm in Table 3-1 (§3.1, p. 16).

**Table 3-1 – Context Sensitive Design Classification** (§3.1, p. 16)

| Standard No. | Road Classification | Pavement (yr) | Culverts (yr) |
|---|---|---|---|
| — | Driveway | n/a | 10-Year |
| 2001.01-.03 | Tertiary Residential Street | 10-Year | 10-Year |
| 2002.01-.04 | Secondary Residential Street | 10-Year | 10-Year |
| 2003.08-.14 | Primary / Principal Secondary Residential Streets | 10-Year | 25-Year |
| 2004.01-.05 | Country Road | 10-Year | 25-Year |
| 2004.01-.06 | Urban Arterial Road | 10-Year | 25-Year |
| 2004.07-.16 | Suburban Arterial Road | 10-Year | 25-Year |
| 2004.18 | Rural Arterial Road | 10-Year | 25-Year |
| 2004.19-.24 | Urban Minor Arterial Road | 10-Year | 25-Year |
| 2004.25-.31 | Suburban Minor Arterial Road | 10-Year | 25-Year |
| 2004.33 | Rural Minor Arterial Road | 10-Year | 25-Year |
| 2004.34 | Country Road | 10-Year | 25-Year |
| 2004.35 | Country Arterial | 10-Year | 25-Year |
| 2005.01-.04 | Business District Street | 10-Year | 25-Year |
| 2006.01-.04 | Industrial Street | 10-Year | 25-Year |
| 2007.01-.03 | Parkway | 10-Year | 50-Year |
| 2008.01-.02 | Urban Major Highway | 10-Year | 50-Year |
| 2008.04 | Suburban Major Highway | 10-Year | 50-Year |
| 2008.05 | Rural Major Highway | 10-Year | 50-Year |
| 2008.07-.08 | Urban Controlled Major Highway | 10-Year | 50-Year |
| 2008.09-.11 | Suburban Controlled Major Highway | 10-Year | 50-Year |
| 2008.09-.12 | Rural Controlled Major Highway | 10-Year | 50-Year |

**Table 3-2 – Hydrologic Methods by Drainage Area** (§3.1, p. 17)

| Lower (ac) | Upper (ac) | Method |
|---|---|---|
| 0 | 40 | Rational Method |
| 1 | 100 | TR-55 Method |
| 5 | 2,000 | TR-20 Method |
| 400 | Undefined | GIS Hydro or TR-20 |

- **Rational Method limits:** up to 5 ac for a single inlet feeding an enclosed system. Enclosed systems up to 40 ac (§3.2.3, p. 21).
- **TR-55:** the County limits it to 100 ac, with a Type II rainfall distribution (§3.3.1, p. 31).
- **TR-20:** 5–2,000 ac (§3.3.2, p. 31).
- **GIS Hydro:** for areas over 400 ac. It needs agency approval before use in final design (§3.4, p. 32).
- Any method not named in the criteria must be documented and approved by MCDPS (§3.1, p. 17).

### Time of concentration
At each point where flow enters the system, Tc = the upstream Tc plus the pipe travel time. Use the longest such Tc (§3.2, p. 17).

**Table 3-3 – Small Drainage Area Time of Concentration** (drainage areas ≤ 2.0 ac; §3.2.1, p. 17)

| 'C' Factor | TC (minutes) |
|---|---|
| ≥ 0.8 | 5 |
| 0.65-0.79 | 7 |
| 0.40-0.64 | 10 |
| ≤ 0.39 | 15 |

For areas > 2 ac (§3.2.1, pp. 17–18): take Tt for the first 100 ft (300 ft for special conditions) from Table 3-3. Then use V = 7 fps for the rest of the path if the average slope is ≤ 7%, or V = 10 fps if it is > 7%.
```
Tc = Tt + (L − 100) / (60·V)                                  (Eq. 3-1)
  Tc = time of concentration (min)
  Tt = travel time for the first 100 ft, from Table 3-3 (min)
  L  = hydraulic length (ft)
  V  = 7 fps (avg. slope ≤ 7%) or 10 fps (avg. slope > 7%)
```
On subdivisions with lots ≥ 2 ac that will never get a closed system, TR-55 Chapter 3 may be used (§3.2.1, p. 18).

**TR-55 segments** (§3.2.2, pp. 18–20):
```
Tt_SF = 0.007·(n·L)^0.8 / (P2^0.4 · S^0.4)                    (Eq. 3-2, sheet flow)
  Tt_SF = sheet-flow travel time (min); n = roughness (Table 3-4 / Appendix B)
  L = flow length (ft); P2 = 2-yr 24-hr rainfall (in); S = land slope (ft/ft)
V = 16.1345·√S  (unpaved)                                     (Eq. 3-3)
V = 20.3282·√S  (paved)                                       (Eq. 3-4)
  V = average velocity (fps); S = watercourse slope (ft/ft)
Tt = L / (3600·V)                                             (Eq. 3-5; Tt in hr, L in ft)
V = (Ku/n)·R^(2/3)·S^(1/2)                                    (Eq. 3-6, Manning)
  Ku = 1.49; n = roughness (Appendix B); R = hydraulic radius = area/wetted perimeter (ft)
Tt_i = L / (60·V)                                             (Eq. 3-7; Tt_i in min)
```
- Sheet flow: max. 300 ft, most likely 100 ft. Above 100 ft, show that the mean depth stays ≤ 0.002 ft (paved) or ≤ 0.02 ft (vegetated) (§3.2.2.1, pp. 18–19).
- NRCS limits: tc between 0.1 and 10 hr, and the same Tc method for pre- and post-development (§3.2.4.3, p. 30).

**Table 3-4 – Common Overland Flow Roughness Coefficients (n)** (p. 19)

| Land Cover | n | Land Cover | n |
|---|---|---|---|
| Smooth Asphalt | 0.011 | Short Grass | 0.150 |
| Smooth Concrete | 0.012 | Dense Grass | 0.240 |
| Ordinary Concrete | 0.013 | Bermuda Grass | 0.410 |
| Corrugated Metal Pipe | 0.024 | Woods – Light Underbrush | 0.400 |
| Fallow (No Crop Residue) | 0.050 | Woods – Dense Underbrush | 0.800 |
| Cultivated, Crop Residue ≤ 20% | 0.060 | Range (Natural) | 0.130 |
| Cultivated, Crop Residue > 20% | 0.170 | | |

### Rational Method
```
Q = Cf·C·i·A / K                                              (Eq. 3-8)
  Q  = peak discharge (cfs)
  Cf = frequency correction factor (Table 3-6)
  C  = runoff coefficient (Table 3-5), dimensionless
  i  = rainfall intensity (in/hr), from Table 3-7 at t = Tc
  A  = contributing drainage area (ac)
  K  = 1 (English), 360 (SI)
C_weighted = Σ(Cx·Ax) / A_total                              (Eq. 3-9)
  x = incremental areas of consistent land cover
```
Use the ultimate-development C for every tributary area. Where zoning is unknown, use a C comparable to adjacent developed areas (§3.2.3.1, p. 22).

**Table 3-5 – Runoff Coefficients** (pp. 23–24; columns are HSG A / B / C / D, each at slopes 0-2% | 2-7% | >7%)

| Area Description | Zoning | Green Area | Avg % Imp | A | B | C | D |
|---|---|---|---|---|---|---|---|
| Single-Family (2 acre) | RE-2 | – | 12 | 0.23 0.26 0.29 | 0.24 0.27 0.32 | 0.27 0.30 0.35 | 0.30 0.33 0.39 |
| Single-Family (1 acre) | RE-1 | – | 20 | 0.28 0.31 0.34 | 0.29 0.32 0.37 | 0.32 0.35 0.40 | 0.35 0.38 0.44 |
| Single-Family (3/5 acre) | RE-2C | – | 25 | 0.31 0.34 0.37 | 0.32 0.35 0.40 | 0.35 0.38 0.43 | 0.38 0.41 0.47 |
| Single-Family (1/2 acre) | R-200 | – | 25 | 0.31 0.34 0.37 | 0.32 0.35 0.40 | 0.35 0.38 0.43 | 0.38 0.41 0.47 |
| Single-Family (1/3 acre) | R-150 | – | 30 | 0.35 0.38 0.41 | 0.36 0.39 0.44 | 0.39 0.42 0.47 | 0.42 0.45 0.51 |
| Single-Family (1/5 acre) | R-90 | – | 38 | 0.40 0.43 0.46 | 0.41 0.44 0.49 | 0.44 0.47 0.52 | 0.47 0.50 0.56 |
| Single-Family (1/8 acre) | R-60 | – | 65 | 0.57 0.60 0.63 | 0.58 0.61 0.66 | 0.61 0.64 0.69 | 0.64 0.67 0.73 |
| Single-Family (1/10 acre) | R-40 | – | 70 | 0.61 0.64 0.67 | 0.62 0.65 0.70 | 0.65 0.68 0.73 | 0.68 0.71 0.77 |
| Townhouse | RT | 50 | – | 0.48 0.51 0.54 | 0.49 0.52 0.57 | 0.52 0.55 0.60 | 0.55 0.58 0.64 |
| Multi-Family, High Density | R-10 | 45 | – | 0.51 0.54 0.57 | 0.52 0.55 0.60 | 0.55 0.58 0.63 | 0.58 0.61 0.67 |
| Multi-Family, Medium Density | R-20 | 47 | – | 0.49 0.52 0.55 | 0.50 0.53 0.58 | 0.53 0.56 0.61 | 0.56 0.59 0.65 |
| Multi-Family, Low Density | R-30 | 53 | – | 0.46 0.49 0.52 | 0.47 0.50 0.55 | 0.50 0.53 0.58 | 0.53 0.56 0.62 |
| Multi-Family, High Rise | R-H | 50 | – | 0.48 0.51 0.54 | 0.49 0.52 0.57 | 0.52 0.55 0.60 | 0.55 0.58 0.64 |
| Mobile Home Park | R-MH | 30 | – | 0.61 0.64 0.67 | 0.62 0.65 0.70 | 0.65 0.68 0.73 | 0.68 0.71 0.77 |
| County Inn Zone | C-INN | 50 | – | 0.48 0.51 0.54 | 0.49 0.52 0.57 | 0.52 0.55 0.60 | 0.55 0.58 0.64 |
| Industrial, Light | I-1 | 10 | – | 0.74 0.77 0.80 | 0.75 0.78 0.83 | 0.78 0.81 0.86 | 0.81 0.84 0.90 |
| Industrial, Heavy | I-2 | 10 | – | 0.74 0.77 0.80 | 0.75 0.78 0.83 | 0.78 0.81 0.86 | 0.81 0.84 0.90 |
| Technology and Business Park | I-3 | 15 | – | 0.70 0.73 0.76 | 0.71 0.74 0.79 | 0.74 0.77 0.82 | 0.77 0.80 0.86 |
| Industrial, Low Intensity | I-4 | 20 | – | 0.67 0.70 0.73 | 0.68 0.71 0.76 | 0.71 0.74 0.79 | 0.74 0.77 0.83 |
| Impervious | – | – | – | 0.90 0.90 0.90 | 0.90 0.90 0.90 | 0.90 0.90 0.90 | 0.90 0.90 0.90 |
| Unimproved Areas | – | – | – | 0.50 0.55 0.65 | 0.50 0.55 0.65 | 0.50 0.55 0.65 | 0.50 0.55 0.65 |
| Open Space, Lawns, etc. | – | – | – | 0.08 0.12 0.15 | 0.11 0.16 0.21 | 0.14 0.19 0.24 | 0.20 0.24 0.28 |
| Lawns, sandy soil | – | – | – | 0.05 0.10 0.15 | 0.10 0.15 0.20 | – | – |
| Lawns, heavy soil | – | – | – | – | – | 0.13 0.18 0.28 | 0.20 0.25 0.35 |
| Pasture or Range | – | – | – | 0.25 0.30 0.35 | 0.30 0.35 0.40 | 0.33 0.38 0.48 | 0.40 0.45 0.55 |
| Meadow | – | – | – | 0.20 0.25 0.30 | 0.25 0.30 0.35 | 0.28 0.33 0.43 | 0.35 0.40 0.45 |
| Wooded | – | – | – | 0.10 0.15 0.20 | 0.15 0.20 0.25 | 0.18 0.23 0.33 | 0.25 0.30 0.35 |

The p. 24 agricultural rows (fallow, row crops, small grain, rotation meadow) are omitted here; see the source. Table notes: use HSG D when the site has topsoil stripping or embankment placement. Use HSG A only for off-site areas within the drainage area (pp. 23–24). Zoning and green area come from the County Zoning Code; average % impervious comes from TR-55.

**Table 3-6 – Correction Factor** (from HEC-22; §3.2.3.2, p. 25)

| Design Storm | Correction Factor |
|---|---|
| ≤ 25-Years | 1.00 |
| 25-Years | 1.10 |
| 50-Years | 1.20 |
| 100-Years | 1.25 |

**Table 3-7 – Intensity-Duration-Frequency (IDF) Data** (in/hr; §3.2.3.3, pp. 25–26; Montgomery County rainfall data dated June 20, 1988; valid for Tc 5–60 min)

| Tc (min) | 2 YR | 5 YR | 10 YR | 25 YR | 50 YR | 100 YR |
|---|---|---|---|---|---|---|
| 5 | 5.52 | 6.39 | 7.07 | 8.05 | 8.89 | 9.60 |
| 6 | 5.21 | 6.10 | 6.78 | 7.76 | 8.57 | 9.30 |
| 7 | 4.94 | 5.83 | 6.52 | 7.49 | 8.28 | 9.01 |
| 8 | 4.70 | 5.59 | 6.28 | 7.23 | 8.01 | 8.74 |
| 9 | 4.48 | 5.37 | 6.06 | 6.99 | 7.75 | 8.48 |
| 10 | 4.28 | 5.16 | 5.85 | 6.77 | 7.51 | 8.24 |
| 11 | 4.11 | 4.98 | 5.66 | 6.56 | 7.28 | 8.01 |
| 12 | 3.95 | 4.80 | 5.48 | 6.37 | 7.07 | 7.79 |
| 13 | 3.80 | 4.64 | 5.31 | 6.18 | 6.87 | 7.58 |
| 14 | 3.67 | 4.50 | 5.15 | 6.01 | 6.68 | 7.39 |
| 15 | 3.54 | 4.36 | 5.00 | 5.84 | 6.50 | 7.20 |
| 16 | 3.43 | 4.23 | 4.86 | 5.68 | 6.33 | 7.02 |
| 17 | 3.32 | 4.11 | 4.73 | 5.54 | 6.16 | 6.85 |
| 18 | 3.22 | 3.99 | 4.60 | 5.40 | 6.01 | 6.68 |
| 19 | 3.13 | 3.89 | 4.48 | 5.26 | 5.86 | 6.52 |
| 20 | 3.04 | 3.78 | 4.37 | 5.13 | 5.72 | 6.37 |
| 21 | 2.96 | 3.69 | 4.26 | 5.01 | 5.59 | 6.23 |
| 22 | 2.88 | 3.60 | 4.16 | 4.90 | 5.46 | 6.09 |
| 23 | 2.81 | 3.51 | 4.06 | 4.79 | 5.34 | 5.96 |
| 24 | 2.74 | 3.43 | 3.97 | 4.68 | 5.22 | 5.83 |
| 25 | 2.67 | 3.36 | 3.88 | 4.58 | 5.11 | 5.71 |
| 26 | 2.61 | 3.28 | 3.79 | 4.48 | 5.01 | 5.59 |
| 27 | 2.55 | 3.21 | 3.71 | 4.39 | 4.90 | 5.48 |
| 28 | 2.50 | 3.15 | 3.64 | 4.30 | 4.80 | 5.37 |
| 29 | 2.45 | 3.08 | 3.56 | 4.21 | 4.71 | 5.26 |
| 30 | 2.40 | 3.02 | 3.49 | 4.13 | 4.62 | 5.16 |
| 31 | 2.35 | 2.96 | 3.42 | 4.05 | 4.53 | 5.06 |
| 32 | 2.30 | 2.91 | 3.36 | 3.97 | 4.45 | 4.97 |
| 33 | 2.26 | 2.85 | 3.29 | 3.90 | 4.37 | 4.87 |
| 34 | 2.22 | 2.80 | 3.23 | 3.83 | 4.29 | 4.78 |
| 35 | 2.18 | 2.75 | 3.17 | 3.76 | 4.21 | 4.70 |
| 36 | 2.14 | 2.71 | 3.12 | 3.70 | 4.14 | 4.62 |
| 37 | 2.10 | 2.66 | 3.06 | 3.63 | 4.07 | 4.54 |
| 38 | 2.06 | 2.62 | 3.01 | 3.57 | 4.00 | 4.46 |
| 39 | 2.03 | 2.57 | 2.96 | 3.51 | 3.93 | 4.38 |
| 40 | 2.00 | 2.53 | 2.91 | 3.45 | 3.87 | 4.31 |
| 41 | 1.97 | 2.49 | 2.86 | 3.40 | 3.81 | 4.24 |
| 42 | 1.94 | 2.45 | 2.82 | 3.34 | 3.75 | 4.17 |
| 43 | 1.91 | 2.42 | 2.77 | 3.29 | 3.69 | 4.10 |
| 44 | 1.88 | 2.38 | 2.73 | 3.24 | 3.63 | 4.04 |
| 45 | 1.85 | 2.35 | 2.69 | 3.19 | 3.58 | 3.97 |
| 46 | 1.82 | 2.31 | 2.65 | 3.14 | 3.52 | 3.91 |
| 47 | 1.80 | 2.28 | 2.61 | 3.10 | 3.47 | 3.85 |
| 48 | 1.77 | 2.25 | 2.57 | 3.05 | 3.42 | 3.80 |
| 49 | 1.75 | 2.22 | 2.54 | 3.01 | 3.37 | 3.74 |
| 50 | 1.72 | 2.19 | 2.50 | 2.97 | 3.33 | 3.69 |
| 51 | 1.70 | 2.16 | 2.47 | 2.92 | 3.28 | 3.63 |
| 52 | 1.68 | 2.13 | 2.43 | 2.88 | 3.24 | 3.58 |
| 53 | 1.66 | 2.10 | 2.40 | 2.84 | 3.19 | 3.53 |
| 54 | 1.64 | 2.08 | 2.37 | 2.81 | 3.15 | 3.48 |
| 55 | 1.62 | 2.05 | 2.34 | 2.77 | 3.11 | 3.43 |
| 56 | 1.60 | 2.03 | 2.31 | 2.73 | 3.07 | 3.38 |
| 57 | 1.58 | 2.00 | 2.28 | 2.70 | 3.03 | 3.34 |
| 58 | 1.56 | 1.98 | 2.25 | 2.65 | 2.99 | 3.29 |
| 59 | 1.54 | 1.96 | 2.22 | 2.63 | 2.95 | 3.25 |
| 60 | 1.52 | 1.93 | 2.19 | 2.60 | 2.92 | 3.21 |

The source misprints several values ("5.66.", "2,96", "3,80", "1,70", "2,19"). They are shown above with the stray punctuation corrected.

### NRCS (TR-55 graphical peak) method
```
QD = (P − 0.2·SR)² / (P + 0.8·SR)                             (Eq. 3-10)
SR = Ku·(1000/CN − 10)                                        (Eq. 3-11)
qp = qu · Ak · QD                                             (Eq. 3-12)
log(qu) = C0 + C1·log(tc) + C2·[log(tc)]²   (× Ku)            (Eq. 3-13)
Ia = 0.2·SR                                                   (Eq. 3-14)
qa = qp · Fp                                                  (Eq. 3-15)
  QD = direct runoff depth (in); P = 24-hr rainfall depth (in, Table 3-11)
  SR = potential retention (in); CN = curve number (Table 3-8; weight for mixed cover)
  Ku = 1 (English) in Eq. 3-11 (25.4 SI); 1.0 (0.000431 SI) in Eq. 3-13
  qp = peak flow (cfs); qu = unit peak flow (cfs/mi²/in); Ak = basin area (mi²)
  tc = time of concentration (hr); C0, C1, C2 from Table 3-9; Ia = initial abstraction (in)
  qa = adjusted peak flow (cfs); Fp = pond/swamp adjustment factor (Table 3-10)
```
(§3.2.4, pp. 26–29)

**Table 3-8 – NRCS Curve Numbers** (average watershed condition, Ia = 0.2·SR; p. 28)

| Land Use Description | % Imp | A | B | C | D |
|---|---|---|---|---|---|
| Lawns/open space – Good (grass ≥ 75%) | | 39 | 61 | 74 | 80 |
| Lawns/open space – Fair (grass 50–75%) | | 49 | 69 | 79 | 84 |
| Lawns/open space – Poor (grass ≤ 50%) | | 68 | 79 | 86 | 89 |
| Streets and roads | | 98 | 98 | 98 | 98 |
| Paved with curbs and storm sewers (excl. ROW) | | 98 | 98 | 98 | 98 |
| Gravel (incl. ROW) | | 76 | 85 | 89 | 91 |
| Dirt (incl. ROW) | | 72 | 82 | 87 | 89 |
| Paved with open ditches (incl. ROW) | | 83 | 89 | 92 | 93 |
| Commercial and Business Areas | 85 | 89 | 92 | 94 | 95 |
| Industrial Districts | 72 | 81 | 88 | 91 | 93 |
| Residential 2 acre lots | 12 | 46 | 65 | 77 | 82 |
| Residential 1 acre lots | 20 | 51 | 68 | 79 | 84 |
| Residential 1/2 acre lots | 25 | 54 | 70 | 80 | 85 |
| Residential 1/3 acre lots | 30 | 57 | 72 | 81 | 86 |
| Residential 1/4 acre lots | 38 | 61 | 75 | 83 | 87 |
| 1/8 acre lots or less (incl. row/town houses) | 65 | 77 | 85 | 90 | 92 |
| Newly graded area | | 77 | 86 | 91 | 94 |
| Fallow – Straight Row or Bare Soil | | 77 | 86 | 91 | 94 |
| Fallow – Conservation Tillage (Poor) | | 76 | 85 | 90 | 93 |
| Fallow – Conservation Tillage (Good) | | 74 | 83 | 88 | 90 |

**Table 3-9 – Coefficients for 24-hour Rainfall** (p. 29) · **Table 3-10 – Fp** (p. 29) · **Table 3-11 – 24-hr Rainfall** (§3.2.4.2, p. 30; from the NRCS WinTR-55 model, superseding TP-40 and the 1981 MSHA Drainage Manual)

| Ia/P | C0 | C1 | C2 |
|---|---|---|---|
| 0.10 | 2.55323 | -0.61512 | -0.16403 |
| 0.30 | 2.46532 | -0.62257 | -0.11657 |
| 0.35 | 2.41896 | -0.61594 | -0.08820 |
| 0.40 | 2.36409 | -0.59857 | -0.05621 |
| 0.45 | 2.29238 | -0.57005 | -0.02281 |
| 0.50 | 2.20282 | -0.51599 | -0.01259 |

| Pond/Swamp Area (%) | Fp |
|---|---|
| 0.0 | 1.00 |
| 0.2 | 0.97 |
| 1.0 | 0.87 |
| 3.0 | 0.75 |
| 5.0 | 0.72 |

| Storm (yr) | 1 | 2 | 5 | 10 | 25 | 50 | 100 |
|---|---|---|---|---|---|---|---|
| 24-hr depth (in) | 2.57 | 3.10 | 3.99 | 4.77 | 5.97 | 7.03 | 8.23 |

NRCS limits (§3.2.4.3, p. 30):
- CN ≥ 40.
- Sub-area sizes within a factor of 5.
- Ia/P between 0.1 and 0.5.
- Accuracy drops when runoff is < 0.5 in.
- Fp applies only to ponds and swamps outside the tc flow path.

### Concurrent flood and bankfull
**Table 3-12 – Concurrent Flood Ratios** (from the AASHTO Model Drainage Manual; §3.5, p. 32). Round the area ratio down.

| Area Ratio | 10-yr Design: Main / Trib | | 100-yr Design: Main / Trib | |
|---|---|---|---|---|
| 10,000:1 | 1 / 10 | 10 / 1 | 2 / 100 | 100 / 2 |
| 1,000:1 | 2 / 10 | 10 / 2 | 10 / 100 | 100 / 10 |
| 100:1 | 5 / 10 | 10 / 5 | 25 / 100 | 100 / 25 |
| 10:1 | 10 / 10 | 10 / 10 | 50 / 100 | 100 / 50 |
| 1:1 | 10 / 10 | 10 / 10 | 100 / 100 | 100 / 100 |

Bankfull equations, from the USFWS Piedmont regional curves CBFO S02-01 (2002); field identification still governs (§3.6, p. 33):
```
Q_BKF = 84.59·DA^0.76   (cfs)      A_BKF = 17.42·DA^0.73   (ft²)
W_BKF = 14.78·DA^0.39   (ft)       D_BKF = 1.18·DA^0.34    (ft)
  DA = drainage area (mi²)                                   (Eqs. 3-16 to 3-19)
```

## Pavement Drainage – Spread and Inlets
All pavement drainage values are for the 10-yr storm (§4.2, p. 35).

| Item | Limit | Section / page |
|---|---|---|
| Spread – primary and higher roads | ≤ 8 ft | §4.2.1, p. 35 |
| Spread – tertiary and secondary roads | Must not cross the centerline; ≤ 13 ft | §4.2.1, p. 35 |
| Inlet type | Curb-opening inlets on every curb-and-gutter road. No grate-only inlets unless MCDPS/MCDOT approves | §4.2.2.1, p. 36 |
| Sump minimum | Curb opening ≥ 10 ft (MC-501.01 "A-10" is the minimum). Flanking inlets where clogging could flood structures or main streets | §4.2.2.1, p. 36 |
| Sump 100-yr overflow | Must stay in a surface drainage easement, or affect no more property than under existing conditions | §4.2.2.1, p. 36 |
| On-grade inlet triggers | Spread > 8 ft, interception < 70%, or bypass > 3 cfs. Also in all sags and upgrade of intersections and driveways (unless < 3 cfs) | §4.2.2.2, p. 36 |
| Ditch inlet triggers | Sumps and ditch ends, design flow depth > 1 ft, freeboard < 0.5 ft, or 100-yr flow breaches the easement | §4.2.2.2, p. 36 |
| Sump curb inlet capture | 100% of the design storm with spread ≤ 8 ft | §4.2.2.3, p. 38 |
| Sump yard inlet | 100% capture, ponding ≤ 1 ft, ditch freeboard ≥ 0.5 ft | §4.2.2.3, p. 39 |
| Placement | Not in crosswalks. Outside ramp transition slopes. ≥ 3 ft from the curb-fillet P.C. and from the ramp/top-of-curb junction | §4.2.2.1–4.2.2.2, p. 36 |
| Grates | Only where curb openings are precluded. Bicycle-safe (reticulated, curved vane, parallel bar; Fig. 4-1 shows 6-in. max. spacing) and HS-20 in the clear zone or bike path. Combination curb opening to act as a sweeper and prevent clogging. Approved grates listed in Table 4-4 (MD 374.02, 374.12, 374.85-01, 374.86-01, 376.12-01, 379.02-01, 379.05-01, 379.08) | §4.2.3, pp. 39–40 |
| Clogging factors | Not specified. The only anti-clogging rules are flanking sump inlets and combination curb openings on grates | §4.2.2.1, p. 36; §4.2.3, p. 39 |
| Yard inlets | Flat-grate yard inlet with a safe overflow path. 10-yr ponding before overflow ≤ 6 in. if blocked | §4.8.1, p. 66 |

**Table 4-2 – MCDOT & MSHA Gutter Widths and Cross Slopes** (p. 35; verify against current details)

| Standard No. | Gutter Type | Width (in) | Depth (in) | Gutter Cross Slope (ft/ft) |
|---|---|---|---|---|
| MC-101.01 | Type A | 16.00 | 1.50 | 0.0938 |
| MC-101.02 | Type C | 9.63 | 0.88 | 0.0909 |
| MC-101.03 | Type F | 13.50 | 1.25 | 0.0926 |
| MD-620.02 | Type A | 12.00 | 0.50 | 0.0417 |
| MD-620.02 | Type B | 12.00 | 0.50 | 0.0417 |
| MD-620.02-01 | Type C | 12.00 | 0.50 | 0.0417 |
| MD-620.02-01 | Type D | 12.00 | 0.50 | 0.0417 |

```
Q  = (0.56/n)·Sx^(5/3)·S^(1/2)·T^(8/3)                        (Eq. 4-1, uniform gutter)
d  = T·Sx                                                     (Eq. 4-2)
LT = 0.6·Q^0.42·S^0.3·[1/(n·Sx)]^0.6                          (Eq. 4-3, 100% interception on grade)
Sw = Sx + a/W                                                 (Eq. 4-4, depressed gutter)
E  = 1 − (1 − L/LT)^1.8                                       (Eq. 4-5, efficiency if L < LT)
Q  = 3.0·L·d^1.5                                              (Eq. 4-6, sump weir, simple gutter)
  Q = gutter or inlet flow (cfs); n = Manning's n (Appendix – not in local copy)
  Sx = road cross slope (ft/ft); S = longitudinal slope (ft/ft); T = spread (ft)
  d = flow depth at the flowline, or ponding depth at the inlet (ft)
  LT = curb-opening length for 100% interception (ft); L = curb-opening length (ft)
  Sw = equivalent gutter cross slope; a = gutter depression (in); W = gutter width (in)
  E = efficiency; Eo = Qw/Q, with Qw = Q − Qs and Q = Qs/(1 − Eo)
```
(§4.2.1–4.2.2.3, pp. 35–39)

The MCDOT and MSHA gutters are composite gutters, so use HEC-22 or FHWA/MCDOT-approved software (e.g. Visual Urban). Qw must be computed algebraically, not read from HEC-22 charts (pp. 36–38). Use the HEC-22 orifice equation once a curb opening is submerged (p. 39).

## Structures
| Item | Requirement | Section / page |
|---|---|---|
| Structure types | MCDOT standards first; then MSHA inlets or WSSC details; special designs last. Table 4-3 lists MC-501.01 Type A (COS – curb opening, center access), MC-502.01 Type B (COG – curb opening), MC-502.02 Type B (Rev.) (COG – curb opening, reverse), MC-503.01 Type D (terminal inlet), MC-504.01 Type E, MC-505.01 Type E-4, MC-506.01 Type J (ditch inlets) and MC-506.02 Type J (ditch inlet – terminus) | §4.2.4(1), p. 40; Table 4-3, p. 37 |
| Non-standard structures | Structural details and strength/hydraulic computations go on the plans | §2.2.2.2, p. 12; §2.1.5, p. 11 |
| "B" inlets | Not in sumps | §4.2.4(g), p. 41 |
| Max. depth | 12 ft unless MCDPS/MCDOT approves. Deeper structures need safe landing areas and caged step ladders | §4.2.4, p. 41 |
| Steps | No general step spacing in the criteria (see MC-520.01 / MC-520.02) | — |

**Table 4-5 – Access Spacing** (§4.2.4(2), p. 40)

| Pipe Range | Access Spacing |
|---|---|
| 15" through 24" | 400' Maximum |
| 27" through 42" | 500' Maximum |
| ≥ 48" | 600' Maximum |

Other spacings need special MCDOT approval.

**Drops through structures** (§4.2.4(2)(a)–(b), p. 40; Plan Note 1(b), p. 14):
- Minimum slope of 1% or 0.1 ft drop through inverts, whichever is greater.
- A shaped, rounded channel up to the pipe crowns where the drop fits a 1.5H:1V invert slope.
- Otherwise, a granite-block floor ≥ 4 in. thick, sloped ≥ ½ in./ft to the outlet.
- Branch lines entering high above the bottom may need a special channel lining.
- No maximum drop height is stated.

**Field connections:** only where the main line is ≥ 27 in. The branch may be at most ⅔ of the main diameter (§4.2.4(2)(c), pp. 40–41; §4.3.3(n), p. 48).

**Structure schedule** (§4.2.4(h), p. 41): type; agency and standard number; station and location; size, top elevation, inverts and slot elevation; modification notes; precast standard number and supplier. County and private systems get separate schedules.

**Private drains:** connect to a County inlet or manhole (§4.2.4, p. 41). Private structures are prohibited inside County easements (§1.3.1(7), p. 5).

## Storm Drain Pipes
| Item | Requirement | Section / page |
|---|---|---|
| Minimum size | 15 in. for all materials. 12 in. RCP only with an MCDPS/MCDOT waiver | §4.3.3(f), p. 48 |
| Material – under pavement | RCP and HDPE for cross and longitudinal pipes (and under driveways). CMP not recommended | §4.3.3(1), p. 47 |
| Material – not under pavement | RCP and HDPE. HDPE ≤ 36 in., meets AASHTO, Class E trench bedding (Appendix C), labelled "HDPE" on plans, no substitution, no sun-exposed HDPE end sections. RCP, HDPE or CMP allowed at endwalls and end sections reachable by maintenance vehicles | §4.3.3(2)(a)–(d), pp. 47–48 |
| Private pipes connecting to County | RCP, CMP, HDPE or solid (rigid) PVC. No private structure under the paved road | §4.3.3(2)(e), p. 48 |
| Uniform material | Same material through the system wherever possible | §4.3.3(f), p. 48 |
| Pipe class | MCDPS "RCP Supporting Strengths" charts (Appendix C – not in local copy). Outside chart limits, compute for H-20 truck or E-80 Cooper load | §4.3.3(h), p. 48 |
| Bedding | Class "C" bedding per the RCP charts (Plan Note 1(e)). Fill sections: select fill at 95% AASHTO T-99 | §2.2.4, p. 14 |
| Minimum cover | 1 ft over the outside of the pipe. Show a typical section | §4.3.3(i), p. 48 |
| Minimum slope | 0.5%. 15 in. and 18 in. pipe ≥ 1.0% actual slope for self-cleaning | §4.3.3(k), p. 48 |
| Velocity | No general min./max. pipe velocity stated. Outlet partial-flow velocity < 10 fps (10-yr) unless dissipated (see Outfalls). Profiles show actual partial-flow velocity where the pipe will not flow full | §4.5.3.1, p. 57; §2.2.3, p. 13 |
| Inlet/outlet angle | Inlet pipes ≥ 90° to the outlet pipe at all structures | §4.3.3(g), p. 48 |
| Size changes | No decrease for ≤ 21 in. Max. decrease is one standard size (e.g. 42 → 36 in.). Manhole at every size change. Downsizing allowed only once per system; a larger pipe straight into a smaller one needs matched inverts and a waiver | §4.3.3(l)–(m), p. 48 |
| Curved pipe | ≥ 27 in. may curve. Joint opening ≤ ⅓ of tongue length (horizontal and crest), ≤ ¼ (sag). Show curve data and max. laying length | §4.3.3(j), p. 48 |
| Surcharge | Set grades to avoid hydrostatic surcharge. If MCDPS approves head > 1 ft, joints need rubber gaskets or concrete collars | §4.3.3(p), p. 49 |
| Pond outfalls | Not below the pond's normal water surface unless approved | §4.3.3(q), p. 49 |
| Elliptical pipe | ASTM C507, with a plan note, wire mesh and sand bedding. Table 4-6 gives elliptical/circular equivalents (e.g. 23×14 ≈ 18 in.; 30×19 ≈ 24 in.; 38×24 ≈ 30 in.; 45×29 ≈ 36 in.; 53×34 ≈ 42 in.; 60×38 ≈ 48 in.) | §4.3.3(s), p. 49 |
| Deep pipe | > 12 ft deep: concrete only, diameter +6 in. for future lining, approval before design. > 20 ft needs approval before final design | §1.3.2.2, p. 6 |
| Utility clearance | ≥ 12 in. vertical, ≥ 5 ft horizontal (wall to wall). Crossings within 45° of perpendicular | §2.4.4, p. 15; §2.2.2.2, p. 12 |
| Pipe in ROW | Keep storm drains in the context-sensitive ROW where possible. ≥ 5 ft from the outside of pipe/structure to the ROW line (more for deep systems). Consider ROW acquisition where the easement would overlap the ROW or fall within 10 ft of it | §1.3.1(1), p. 3 |
| Helical CMP n | Use annular n for partial flow, high sediment, culverts shorter than 20 diameters, or non-circular pipe. Composite n by wetted perimeter | §4.3.1, pp. 41–42 |

## Hydraulic Grade Line
**Criterion:** the 10-yr HGL must be ≤ 1 ft above the pipe crown and ≥ 1 ft below the top of any inlet grate or manhole cover. Compute it for all pipe sizes (§4.3.1, p. 41; §4.3.2, p. 43). Manning sizing assumes non-pressurized flow, with the HGL below the crown of the inlet pipe (§4.3.1, p. 41).

**Starting elevation** (§4.3.2.1, p. 43):
- Free outfall: start at the crown of the outfall pipe.
- Into a SWM facility: the same storm's facility WSE.
- Into an existing system: that system's computed HGL. If it can't be computed, its highest possible flooding elevation (e.g. pond embankment top, or top of the nearest receiving structure).
- Show the existing and proposed 10- and 100-yr WSE at all outlets.

```
Hf = Sf·L ;  Sf = [ Q·n / (Kq·D^2.67) ]²                      (Eqs. 4-7, 4-9, friction)
Hb = Kb · Vf² / (2g)                                          (Eq. 4-8, inlet / access hole / bend)
  Hf = friction head loss (ft); Sf = friction slope (ft/ft); L = pipe length (ft)
  Q = discharge (cfs); n = Manning's n; Kq = 1.49; D = pipe diameter (ft)
  Hb = structure head loss (ft); Kb = loss coefficient (Appendix B – not in local copy)
  Vf = friction velocity in the outlet pipe (fps); g = gravitational acceleration (ft/s²)
```
(§4.3.2.2–4.3.2.3, pp. 44–45)

- Work upstream from E1, adding losses: inlet, access hole, bend, junction, transition and field connection. Method: MSHA Highway Drainage Manual storm drain chapter, or HEC-22 Ch. 7 (p. 44).
- **Junctions** use the 10-yr discharge. Compute the structure loss for each incoming pipe from its flow's velocity in the outlet pipe (V1/3, V2/3) and its angle. The angle of the pipe with the *smaller* loss is the controlling angle (if Lθ1 > Lθ2, θ2 controls). Then Hb uses Q3's velocity in the outlet pipe with that controlling angle (Fig. 4-3, p. 46).
- **Transitions** use HEC-22 Ch. 7 (p. 46).
- **Field connections** take the manhole loss (Fig. 4-4, p. 47).

## Culverts
| Item | Requirement | Section / page |
|---|---|---|
| Design storm | Table 3-1, using fully developed or currently zoned conditions (whichever is denser) | §4.4.3, p. 50 |
| Headwater method | HDS-5 or similar. Tailwater from historic or FEMA WSE, or Manning calibrated to them, or normal depth | §4.4.3, pp. 50–51 |
| Bridge designation | Culvert diameter > 6 ft, box wider than 6 ft, or multi-cell with gap ≤ ½ diameter and total span > 6 ft. Reviewed by the MCDOT Bridge Review Section | §4.4.2, p. 50 |
| HW/D | ≤ 2.0 for the design storm. More only with MCDOT approval and an embankment designed to NRCS MD Pond Code 378 | §4.4.3.7, p. 54 |
| Headwater freeboard | ≥ 1 ft below the shoulder for the design storm. No encroachment on upstream property | §4.4.3.7, p. 54 |
| FEMA floodplain | No increase in the 100-yr WSE, or contain the increase in a floodplain easement. MCDPS floodplain district = drainage area ≥ 30 ac | §4.4.3.2, p. 51 |
| Material | RCP unless MCDOT Structures approves | §4.4.3.3, p. 51 |
| Skew | ≤ 45° | §4.4.3.5, p. 53 |
| Multiple barrels | Spacing ≥ ½ diameter or 3 ft, whichever is less. One barrel carries bankfull. Others set slightly higher in the floodplain | §4.4.3.6, p. 53 |
| 2-yr channel | Culvert span at least the existing channel span where practical. Sub-channel matching existing; countersink closed-bottom barrels where a JPA is needed (informational) | §4.4.3.1, p. 51 |
| Driveway culverts | HW ≤ 6 in. above the crown. Ditch depth to the culvert ≤ 1 ft. DA ≤ 2.5 ac (otherwise closed pipe). Pipe-stem lot crossing without a culvert ≤ 1.0 ac. Min. cover 1 ft. End sections or endwalls (endwalls outside the clear zone per MC-500.01). Owner maintains | §5.2, pp. 67–68 |

**Table 4-7 – Culvert Service Life** (p. 52): 100-yr for expressways and principal arterials; 75-yr for roadways > 27 ft wide and/or > 10 ft cover; 50-yr for all other pipes in the ROW.

**Table 4-8 – Material Rating for Service Life** (p. 52):
- 100-yr: no material qualifies; the designer must demonstrate adequacy.
- 75-yr: RCP Class IV (unless chloride > 500 ppm, sulfate > 150 ppm or pH < 4.5), CPP, PVC profile wall.
- 50-yr: non-asbestos fiber cement (FCP).

## Entrances, End Treatments, Outfalls and Energy Dissipation
| Item | Requirement | Section / page |
|---|---|---|
| End treatment | Required on every culvert and pipe end. Headwall/endsection where the pipe is the terminus; cutoff wall where future extension is expected | §4.5.1.1–4.5.1.2, p. 55; §4.5.2.2(4), p. 56 |
| Headwalls | Anchor against uplift. Outside the AASHTO clear zone. Beveled per standard. Improved inlets only with MCDOT approval | §4.5.1.2, p. 55 |
| Wingwalls | Culverts with rise ≥ 4 ft, unstable side slopes, or skew | §4.5.1.2, p. 55 |
| End sections | No base flow, no backwater, span < 36 in. (30 in. in the clear zone). Pipes < 30 in. in the clear zone use a safety-slope end section or sloped headwall | §4.5.1.2, p. 55 |
| Entrance ponding | Show design and 100-yr ponding limits. 100-yr backwater off lots or in a ponding easement. A ≥ 1 ft rise in off-site 100-yr headwater needs a floodplain easement | §4.5.1.1, p. 55 |
| Headwalls instead of inlets (longitudinal) | Design and 100-yr headwater computations. 100-yr ponding in an easement (may top the road into the gutter) | §4.5.1.3, p. 56 |
| Outlet standard | MC-521.01 at all temporary outfalls; end walls at permanent outfalls | §4.5.2.2(7), p. 56 |
| Fence | Vertical height > 4 ft at an inlet or outlet → 48 in. min. chain link fence | §4.5.2.2(6), p. 56 |
| Location | Outlets and entrances not on developed lots without MCDPS permission. Show field-run topo to an established drainage course, and outfall topo 100 ft downstream | §4.5.2, p. 56; §2.2.2.2, p. 12 |
| Outlet velocity (storm drain) | Partial-flow velocity at actual slope < 10 fps (10-yr) unless a dissipater is provided. Velocity into the existing channel ≤ 5 fps | §4.5.3.1, p. 57 |
| Outlet velocity (culvert) | Gabion or riprap where the grade beyond the protection pushes velocity > 5 fps, unless soil and vegetation are shown to resist erosion | §4.5.3.2, p. 57 |
| Riprap apron | Reduce the 10-yr velocity to ≤ 5 fps at the downhill end. Slope 0.1–0.5%. Bottom width = flared end section width, or 1.75 × pipe ID / outlet width. Side slopes ≤ 3:1. Up the bank to at least pipe height. Blanket thickness = 2.0·d50 or the spherical diameter of the max. stone, whichever is greater. Toe (cutoff) wall the full riprap width, with width and depth = riprap class depth. Filter (gravel or approved geotextile) | §4.7.1.1, pp. 63–64; §4.7.2, p. 65 |
| Plunge pools / aprons | Per the MDE Erosion and Sediment Control Manual | §4.5.2.2(8), p. 56 |
| Scour | HEC-18 at culvert outlets. Concrete endwall with a footing of appropriate depth | §4.5.4.1, p. 57 |
| Stabilization order | None → vegetative/biological → geotextile → riprap with pilot channel → riprap. Outlet riprap no longer than needed to reach < 5 fps (10-yr). Shade riprap and fill voids with streambed material | §4.5.4.2, p. 58 |

Riprap apron sizing, from USACE WES TR H-74-9 (§4.7.1.1, pp. 63–64). Use the greater of the receiving-stream tailwater and the normal depth in the riprap channel.
```
d50/D = 0.020·(D/TW)·(Q/D^(5/2))^(4/3)                        (Eq. 4-9, circular/square)
d50/D = 0.020·(D/TW)·(q/D^(3/2))^(4/3)                        (Eq. 4-10, rectangular/other)
L/D = 1.8·(Q/D^(5/2)) + 7    if TW < 0.5D                     (Eq. 4-11, circular/square)
L/D = 3·(Q/D^(5/2))          if TW ≥ 0.5D                     (Eq. 4-12)
L/D = 1.8·(q/D^(3/2)) + 7    if TW < 0.5D                     (Eq. 4-13, rectangular/other)
L/D = 3·(q/D^(3/2))          if TW ≥ 0.5D                     (Eq. 4-14)
D50 = 0.0125·(d²/TW)·(Q/d^2.5)^1.333                          (Eq. 4-15, scour pool Type I: depth = ½ rise)
D50 = 0.0082·(d²/TW)·(Q/d^2.5)^1.333                          (Eq. 4-16, scour pool Type II: depth = full rise)
  d50, D50 = median stone diameter (ft); D, d = outlet diameter or height (ft)
  TW = tailwater depth above the outlet invert (ft); Q = discharge (cfs)
  q = unit discharge (cfs/ft of width); L = length of stone protection (ft)
```

**Table 4-10 – Riprap Classification** (matches MSHA/MDE classes; §4.7.2, p. 65)

| Class | 0% (lb) | 50% (lb) | 10% (max) (lb) | D50 (in) | D100 (in) | Min. Thickness (in) |
|---|---|---|---|---|---|---|
| 0 | 33 | 10 | (1) | 5.5 | 7 | 11 |
| I | 150 | 40 | (2) | 9.5 | 15 | 19 |
| II | 700 | 200 | (20) | 16 | 24 | 32 |
| III | 2000 | 600 | (40) | 23 | 34 | 46 |

Bank riprap uses the greater of the Isbash equation (MGWC §2.1) and HEC-22 tractive force (§4.7.3, pp. 65–66).

## Open Channels and Ditches
| Item | Requirement | Section / page |
|---|---|---|
| Designed channels | Appropriate design storm. Freeboard ≥ 0.5 ft. Non-erosive or stabilized. Manning's equation. Cross section shows dimensions, side slopes, design WSE, bankfull/base flood (if a JPA is needed), riprap class and thickness | §4.6.2, p. 59 |
| Natural channels | Field-run survey up to 200 ft to show stability. Show the 100-yr floodplain or surface drainage easement (not a standard S.D. easement). Avoid or span where possible. JPA (401/404) and a pre-permit meeting with MCDOT and MCDEP | §4.6.1, p. 59; §4.6.3, p. 60 |
| Floodplain district | Drainage area ≥ 30 ac. Needs an MCDPS permit | §4.6.2, p. 59; §1.3.1(4)(c), p. 4 |
| Roadside ditches | Trapezoidal per MC-2001.01–MC-2008.12. 10-yr at non-erosive velocity | §4.6.4, p. 61 |
| Ditch grade | Grass V-ditch ≥ 2.0%. Grass flat-bottom ≥ 2.5%. Concrete ≥ 1.0% (use concrete when grass velocity is exceeded or grade < 2.0%). Waiver available (not a road code waiver) | §4.6.4, p. 62 |
| Ditch depth | ≤ 1 ft. Above that, intercept with an inlet and pipe. Use enclosed pipe instead of culverts except at driveway and street crossings | §4.6.4, p. 62 |
| Ditch data on plans | 10-yr V, D, Q at intersections, every 500 ft, uphill of inlets, both sides of sumps, and at changes. Inverts at fillets, every 50 ft through vertical curves, cul-de-sac bulbs, transitions, high and low points | §4.6.4, pp. 62–63 |
| Lot swales | 10-yr with 0.5 ft freeboard. No ponding inside the BRL. Centerline ≥ 15 ft from a house. DA ≤ 2.5 ac (front/back yard) or ≤ 1.0 ac (between two houses). Private easement starts downstream of the property line where DA reaches 1.0 ac (recommended; not MCDPS-reviewed) | §4.8.1, p. 66 |

**Table 4-9 – Ditch Lining & Velocity** (permissible velocity, fps; §4.6.4, p. 62)

| Channel Lining | Permissible Velocity (fps) |
|---|---|
| Earth, no vegetation | 1.0 to 3.0 |
| Seed and Mulch | 0.0 to 2.5 |
| Grains, Stiff Stemmed grasses | 2.0 to 3.0 |
| Bunch Grass | 2.0 to 4.0 |
| Solid Sodding | 0.0 to 4.0 |
| Stiff Clay or Clay & Gravel | 3.0 to 5.0 |
| Fine Gravel | 0.0 to 5.0 |
| Well Established Grasses, short pliant blades | 0.0 to 5.0 |
| Soil Stabilization Matting, over seed & Mulch | 0.0 to 5.0 |
| Shale and Rock | 0.0 to 5.6 |
| Coarse Gravel | 0.0 to 6.0 |
| Riprap | Varies (refer to SHA 61.1 – 405.1) |
| Concrete Channel | 0.0 to 20.0 |

## Easements and Right-of-Way
| Item | Requirement | Section / page |
|---|---|---|
| S.D. easement width | Pipe or channel width + 10 ft (min.) equipment access on one side + 2 ft on the other. Extends ≥ 20 ft upstream/downstream of the inlet or outlet. Add more if outfall riprap extends > 20 ft beyond the ROW | §1.3.1(2)(a), p. 3 |
| Minimum offset | ≥ 5 ft from all outside edges of pipes and structures | §1.3.2.1, p. 5 |
| Channels and outlets | 10 ft access + 2 ft opposite side. Extends 20 ft beyond the construction limits | §1.3.3, p. 6 |
| Maintenance without an easement | The County maintains only to the ROW limit or 20 ft from the feature (with owner access) | §1.3.4, pp. 6–7 |
| Discharge easements (downstream) | Required if flow changes from sheet to concentrated, the discharge point moves, or the design peak increases | §1.3.1(6)(a), p. 4 |
| Upstream S.D. easements | Required if the crossing point moves or concentrates, the upstream HGL rises above pre-development, or the 100-yr backwater rises > 1 ft at the property line. No increase allowed if it floods structures | §1.3.1(6)(b), pp. 4–5 |
| Floodplain | Montgomery County 100-yr floodplain = DA ≥ 30 ac. FEMA floodplain impacts go in an S.D. easement | §1.3.1(4), p. 4 |
| SWM facilities | County-maintained facilities in the ROW per Standard 040.00, or in a SWM easement with an access strip | §1.3.1(3), pp. 3–4 |

**Table 1-1 – Minimum Right-of-Way Easement Width** (≤ 12 ft deep, standard 12-ft trench box; §1.3.2.1, p. 5)

| Pipe Size (in) | Easement Width (ft) |
|---|---|
| 15'' to 24'' | 20' |
| 27'' to 48'' | 25' |
| 54'' to 72'' | 30' |

Deep pipe (12–20 ft) easement estimate. This is for estimating only; the final width is set at permit approval (§1.3.2.2, p. 6).
```
WE = BD + 4·(D − 12') + 12'                                   (Eq. 1-1)
  WE = easement width for deep pipe (ft)
  BD = trench width = 2·O.D. or (O.D. + 3'), whichever is narrower (ft); O.D. = outside diameter
  D − 12' = depth from ground to pipe invert minus the 12-ft trench box depth (ft)
  4 → 2:1 slopes on both sides of the trench; 12' → 10-ft equipment passage + 2-ft other side
```

## Submittals – Drainage Study, Plans and Profiles
**Drainage Study** (§2.1, pp. 8–11): drainage area map, hydrology, hydraulics, structural computations for non-standard structures, and HGL profiles. It must be sealed by a Maryland PE or PLS. MCDOT reviews private projects at preliminary plan for downstream County capacity. CIP projects are reviewed by MCDOT only.
- **Hydrologic items:** DA, C, rainfall, Tc, discharges, site inventory (§2.1.3, p. 10).
- **Hydraulic items:** ditch V, depth and shear; spread; inlet interception and bypass; pipe size, capacity, cleanout velocity and HGL; culverts; inlet and outfall protection (§2.1.4, pp. 10–11).

| Item | Requirement | Section / page |
|---|---|---|
| Drainage area map | 24×36 in. min. (30×42 in. max. for large off-site areas). 1" = 200'. ≥ 500 ft of downstream course. 1- or 2-ft contours. 100-yr floodplain where DA > 30 ac. Solid overall boundary, dashed sub-areas with acreage, dot-dash Tc path, asterisk study points, legend, north arrow, title block | §2.1.2, pp. 9–10 |
| Plan sheets | 24×36 in. max., 18×24 in. min. Supporting data ≥ 8½×11 in. Special-structure details at 1" = 4' or 1" = 5'. Each sheet sealed by a MD PE/PLS; first sheet certifies conformance with these criteria. "General Notes for Storm Drain Construction" on sheet 1 | §2.2.2.2, p. 12 |
| Plan content | Existing and proposed easements (plat numbers for private connections), pipes and culverts (type, size, elevation, flow arrows), ditches, 100-yr floodplain elevation, pipe schedule (lengths, sizes, material, class/gauge), structure schedule with MC/WSSC/MSHA standard numbers, outfall treatment and topo 100 ft below the outfall, utilities, stake-out data. Material labels per Table 2-1 (RCP, HERCP, CMP, HDPE, CPP-S, PVCWP, FCP, DIP, etc.) | §2.2.2, pp. 11–13 |
| Profiles | Horizontal 1" = 50', vertical 1" = 5'. Structure numbers, stationing, pipe size, material and class, Q, actual and minimum slope, velocity (partial-flow if not full), HGL, utility crossings, outfall riprap class and length, filter cloth, outfall channel section. Also Q10, Q10/A, invert elevations at both ends | §2.2.3, p. 13; §4.3.3(o), p. 48 |
| Checklists | MCDPS Grade Establishment and Storm Drain/Paving checklists (Appendix A – not in local copy). Storm drain and paving plans are not reviewed until the grade establishment plan is approved | §2.2.1, p. 11 |
| GIS deliverable | Storm drain system as a shapefile in Maryland State Plane after approval. Updated at as-built | §2.2.1, p. 11 |
| Revisions | Revisions to approved plans need MCDPS review before construction | §2.3.2, p. 14 |
| Software | Federal/State: TR-55/WinTR-55, TR-20/WinTR-20, HEC-HMS, GIS Hydro, HEC-1 (approval only), MPADD, BCAP, HDS-5 (estimate only), HY-8, HEC-RAS, WSPRO. Third-party software needs County approval and a County license | §6, pp. 69–70 |

**Standard plan notes** (§2.2.4, pp. 13–14):
- Construct to the MSHA and County specifications.
- Brick channel to the crown where the drop fits a 1.5:1 invert.
- Test-pit utilities; contact MCDPS if clearance is < 12 in. or less than specified.
- 95% T-99 select fill in fill sections.
- Class "C" bedding.
- Call Miss Utility 48 hr ahead.
- MCDOT maintains everything except driveway culverts.
- Field changes need MCDPS inspector approval.

## Key Points / Notes
**Gaps.** The criteria give no general minimum or maximum pipe velocity, no inlet clogging factors, no maximum drop height and no step spacing. They name "cleanout velocity" as a required calculation (§2.1.4, p. 10) but give no value. Step and channel-step details live only in [MC-520.01](../MC-520.01_Manhole_and_Inlet_Steps/) and [MC-520.02](../MC-520.02_Manhole_and_Inlet_Steps_in_Channels/).

**Conflicts with the MC standard drawings:**
- **12-ft structure depth cap vs. wall tables.** §4.2.4 (p. 41) caps inlets and manholes at 12 ft without approval. The wall-thickness tables on [MC-501.01](../MC-501.01_A_Inlet/) (16" walls for depth > 12'-0") and [MC-510.01](../MC-510.01_A_Manhole/) ("over 8'") already cover deeper structures. Treat depths over 12 ft as approval-only.
- **MC-521.01 use.** §4.5.2.2(7) (p. 56) requires MC-521.01 at all temporary outfalls. Note 3 on the drawing says it is used "only on approval by the Department of Transportation." See [MC-521.01](../MC-521.01_Cutoff_Wall_with_Concrete_Outfall/) and [MC-521.02](../MC-521.02_Cutoff_Wall_with_Riprap_Outfall/).
- **"B" inlets in sumps.** §4.2.4(g) bars "B" inlets ([MC-502.01](../MC-502.01_B_Inlet/), [MC-502.02](../MC-502.02_Reverse_B_Inlet/)) from sumps. The minimum sump inlet is A-10 ([MC-501.01](../MC-501.01_A_Inlet/)); see also [MC-507.01](../MC-507.01_Precast_Curb_Inlet_Guidelines/).
- **Brick channels and drops.** The 1.5H:1V drop/granite-block rule (§4.2.4(2)(b); Note 1(b)) matches the "sewer brick on edge, built to crown" notes on the MC inlet and manhole drawings. Terminal inlets ([MC-503.01](../MC-503.01_D_Inlet/), [MC-506.02](../MC-506.02_J_Inlet_as_a_Terminus/)) use their own floor-fall notes.
- **Ditch inlets** ([MC-504.01](../MC-504.01_E_Inlet/), [MC-505.01](../MC-505.01_E-4_Inlet/), [MC-506.01](../MC-506.01_J_Inlet/)) are governed by the 1-ft ditch depth / 0.5-ft freeboard triggers and the yard-inlet sump rule (≤ 1 ft ponding). These are general criteria, not drawing values. The B manhole is [MC-515.01](../MC-515.01_B_Manhole/).

**Internal inconsistencies in the source** (read the table by content, not by the cross-reference):
- Text cites "Table 3-6" for C (it is Table 3-5), "Table 3-7" for Cf (it is 3-6), and "Table 3-8" for IDF (it is 3-7).
- It cites "Table 4-4" for standard inlets (it is 4-3) and "Table 4-11" for permissible velocities (it is 4-9).
- It cites "Equation 4-7" for sump ponding (it is 4-6) and "§4.4.3.2" for HW/D (it is §4.4.3.7).
- Two different equations are both numbered 4-9.
- Table 3-6 lists both "≤ 25-Years 1.00" and "25-Years 1.10"; the 25-yr factor is ambiguous as printed.
- §4.2.4 restarts its numbering at "1)" for private drains.

**Other agencies.** Within MSHA ROW, MSHA criteria govern (§1.1, p. 1). Drainage approval is separate from SWM approval (MCDPS Water Resources) (Preface, p. iv). Where these criteria conflict with another agency's, MCDPS issues a written interpretation (§2.3.1, p. 14).

## Citation (retrieved 2026-12-12)
Montgomery County Department of Transportation. *Drainage Design Criteria*. Rockville, MD: November 2013, Revised Final June 10, 2014. 76 pp. (appendices not included in the local copy). Retrieved 2026-12-12 from https://www.montgomerycountymd.gov/department-transportation/about-mcdot/divisions/division-transportation-engineering-dte/design-standards. Local copy: `docs/moco-mcdot-drainage-details/MCDOT_Drainage_Design_Criteria_10th_Rev1.pdf`.
