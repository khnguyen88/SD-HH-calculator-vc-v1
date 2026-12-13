# Prince George's County Inlet Design Criteria (2014 SWM Design Manual, Ch. 8)

**Source:**
- `docs/pgco-dpwt-drainage-details/PGCO_Stormwater_Management_Design_Manual_2014.pdf`: PG County DPIE/DPW&T *Stormwater Management Design Manual*, Chapter 8 "Storm Drain Design Criteria", issue date September 30, 2014. [Online](https://www.princegeorgescountymd.gov/sites/default/files/media-document/Stormwater%20Management%20Design%20Manual%20%28PDF%29.pdf). Page numbers below are the printed manual pages (8-xx). In this PDF, Chapter 8 page 8-n is PDF page n + 143.
- `docs/pgco-dpwt-drainage-details/PGCO_DPIE_Design_Review_Checklist_Storm_Drain_and_Paving.pdf`: DPIE *Storm Drain & Paving Design Review Checklist*, last edited June 27, 2013 (13 pp.). Cited as "2013 Checklist, item X". [Online (current edition)](https://www.princegeorgescountymd.gov/sites/default/files/media-document/Design%20Review%20Checklist%20Storm%20Drain%20and%20Paving%20Plan%20%28PDF%29.pdf). The online file is a newer 2025 edition with different item numbering. It blocks automated download, so it was not re-read here. Items from it are quoted only as recorded in [AMENDMENTS.md](../../AMENDMENTS.md).
- Full checklist summary: [DPIE_Storm_Drain_and_Paving_Checklist](../DPIE_Storm_Drain_and_Paving_Checklist/).

## Overview
Collects the County's inlet rules that apply to the 2001 SD inlet sheets (SD 10.0–17.0): placement, street spread and interception, sump inlets, ponding and freeboard, grate rules, the standard inlet list (Table 8-9), structure width and pipe-entry rules, and underdrain inverts. Most of it is §8.3.5 "Inlet and Manholes" (pp. 8-30 to 8-41), plus the related HGL rule in §8.3.4.C. General structure, pipe and outfall rules are in [Storm_Drain_Structure_General_Criteria](../Storm_Drain_Structure_General_Criteria/).

## Standard Inlets (Table 8-9, p. 8-35)
| PGDER No. | Standard inlet type | Style |
|---|---|---|
| SD 10.0 | Type A COS | Curb Opening (Center Access) |
| SD 15.0 | Yard Inlet | Terminal Inlet |
| SD 14.0 | Type D | Yard Inlet |
| SD 16.0 | Type E | Yard Inlet |
| SD 17.0 | Type K | Ditch Inlet |

The table has no Type B inlet (SD 11.0/12.x), no CI/CIP (SD 13.0) and no precast A (SD 10.1). §8.3.5.B.14 (p. 8-32): **"B inlets are no longer allowed in public storm drain systems."** The stated reason is construction problems that left manhole steps short and structures hard to enter. §8.3.5.E (p. 8-38): use County standard structures where possible. MSHA structures may be used if County standards are not viable. Any modified standard detail is a non-standard structure, must be labeled "modified", and may need a special structural design sealed by a Maryland PE.

## Placement (§8.3.5.A, pp. 8-30/31)
| Rule | Value | Ref. |
|---|---|---|
| Cast-in-place inlet at an intersection | ≥ 3 ft from curb fillet P.C. or P.T. | A.1; 2013 Checklist C-26 |
| Precast inlet to curb fillet | 4.5 ft from inside face of A-inlet | A.2 |
| Residential driveway apron flare | One more foot beyond the A.2 distance. Commercial driveway or handicap ramp: no extra spacing, expansion joint only | A.2 |
| Driveway aprons (checklist) | Inlets ≥ 5 ft from driveway aprons | 2013 Checklist C-26 |
| Within curb fillet | Never | A.3 |
| Crosswalks / pedestrian paths | Do not place where they impede pedestrians | A.5 |
| Pedestrian ramps | Outside the ramp transition slope | B.7 |
| Inlet type with curb | Curb opening or combination inlets; curb opening preferred | A.7 |
| Depressed grate inlets | Not in traffic lanes | A.8 |
| Sumps | Throat opening and combination inlets may be used | A.9 |

## Spacing, Spread and Interception (§8.3.5.B, pp. 8-31 to 8-35)
| Rule | Value | Ref. |
|---|---|---|
| Sumps | Provide inlets at all sumps | B.1 |
| Upstream of intersections / commercial driveways | Inlet required if 10-yr gutter flow ≥ 3.0 cfs | B.2; 2013 Checklist C-22 (< 3 cfs, or 2 cfs where a valley gutter is required) |
| Flow across / around an intersection | Max 2 cfs | B.3 |
| Standard road cross slope for gutter/spread charts | 2% (Appendix 8-17) | B.4 |
| Max spread, public streets | < 10 ft (intermediate inlets as needed) | B.5; 2013 Checklist C-12 |
| Interception per inlet | ≥ 70% of 10-yr gutter flow, ultimate development | B.8, B.23; 2013 Checklist C-13 |
| Spread in parking lots (commercial/industrial) | Max 15 ft; 10-yr gutter depth ≤ 6 in | B.19 |
| Spread in vertical curves | Use the actual grade from 25 ft before the inlet to the inlet, not the tangent grade | B.20 |
| Private-to-public surface discharge | Max 3 cfs from any one discharge point | B.18 |
| Cross slope at intersection | ≥ 2%; if not feasible, valley gutter at ≥ 1% | B.16 |
| Combination curb-and-grate inlets, public | Not acceptable unless DPIE approves | B.10 |
| Cul-de-sac curb inlet | Max 10 LF opening, with safe overflow path | B.22; 2013 Checklist C-11 |
| MSHA inlets | Use the MSHA Highway Drainage Manual intercept tables; ≥ 70% at 10-yr | B.23 |
| Alternative method | FHWA HEC-12 may replace the street capacity charts | B.25 |

Gutter capacity where cross slope ≠ 2% and gutter pan = road slope (printed as "8-5", B.6, p. 8-31):
```
Q = 0.56 (Z/n) S^(1/2) y^(8/3)
Q = discharge (cfs)
Z = reciprocal of pavement cross slope (ft/ft); e.g. 1/4 in/ft (2.08%) -> Z = 46
n = Manning's n (0.013 concrete, 0.015 asphalt)
S = gutter slope (ft/ft)
y = depth of flow (ft)
```

Inlet computations must be tabulated: Tc, intensity, flow to each inlet including bypass, opening length, street slope, inlet capacity and bypass (B.8). Charts: Appendix 8-18 (curb inlet interception), 8-19 (MSHA COG), 8-20 (MSHA WR, inlet capacity summary).

## Inlet Efficiency Equations (§8.3.5.C, pp. 8-35 to 8-38)
Curb-opening length for 100% interception, straight cross slope, continuous grade (Eq. 8-6):
```
L_T = 0.6 · Q^0.42 · S^0.3 · (1 / (n · S_x))^0.6
L_T = curb opening length to intercept 100% of flow (ft)
Q   = design discharge (cfs)
S   = longitudinal gutter slope (ft/ft)
S_x = roadway cross slope (ft/ft)
n   = Manning's n
```
Depressed gutter, equivalent slope (C.2): `S_w = S_x + a/W`, with a = gutter depression (in), W = gutter width (in), E_o = Q_w/Q, Q_w = Q − Q_s, Q = Q_s/(1 − E_o). Composite gutters follow FHWA HEC-22 (approved software such as Visual Urban encouraged).

Efficiency of a shorter curb opening (Eq. 8-8):
```
E = 1 − (1 − L/L_T)^1.8
E = efficiency; L = curb opening length (ft); L_T = length for 100% interception (ft)
```

Sump curb-opening inlet, weir flow, simple gutter (Eq. 8-9):
```
Q = 3.0 · L · D^1.5
Q = flow to inlet (cfs); L = throat length (ft); D = ponding depth at inlet (ft)
```
If the opening is fully submerged, use the HEC-22 orifice equation.

## Sump Inlets
| Rule | Value | Ref. |
|---|---|---|
| Sump curb-opening type | Must be "A" type inlets | B.12 |
| Sump capacity | Max 6.75 cfs per 5 LF of throat; capture 100% of flow | B.12 |
| Extra length | Add 5 LF of opening beyond the length needed for the design flow | B.13 |
| Sump spread | Capture 100% of design storm with roadway spread ≤ 8 ft | C.4 (p. 8-37) |
| Minimum street sump inlet | "A-10" | 2013 Checklist K-7 |
| Overflow | Safe overflow path, 1 ft freeboard to lowest opening; overflow arrows on plan | B.15 |
| Sump yard inlets | Capture 100%; ponding ≤ 1 ft; ≥ 0.5 ft freeboard within the ditch | C.4 (p. 8-38) |

## Ponding and Yard / Off-Street Inlets
| Rule | Value | Ref. |
|---|---|---|
| Private paved areas | 10-yr ponding ≤ 6 in from low point | B.11; 2013 Checklist C-14 |
| Low point in yard or street | Max 2 ft ponding before overflow | §8.3.3.3.12 (p. 8-23); 2013 Checklist C-28 |
| Clogged yard inlet at low point | ≤ 2 ft from lower of throat/grate to overflow elevation; overflow ≥ 1 ft below lowest structure entry | E.11 (p. 8-40) |
| Off-street area / swale inlets | Weir C = 3.0, orifice C = 0.6; max 10-yr non-clogged ponding 6 in, based on 50% capacity reduction | D (p. 8-38) |
| Slot inlets | 0.5 cfs per ft of opening may replace a ponding computation (includes 50% reduction) | E.12 |
| Yard inlet WSEL | 50% capacity reduction; WSEL ≤ 6 in, or 3 cfs if crossing a lot line, whichever is smaller | E.13 |
| Yard inlets on residential lots | Minimize; grade swales to street or rear natural area | E.10 |
| Grade at yard inlet | Match top of structure on sides with no slots | B.9 |
| Positive drainage to yard inlet | > 2.5% graded, 2% sodded | 2013 Checklist C-24 |

## Grates and Bicycle Safety
| Rule | Value | Ref. |
|---|---|---|
| Grates in traffic lanes | Must be bicycle safe | A.4 |
| Grates in sidewalks / crosswalks / pedestrian paths | ADA compliant (parking lots only if in pedestrian path) | A.6 |
| Grate inlets in general | Only when curb openings are precluded or required by regulation. In clear zone or bicycle path: bicycle-safe and HS-20. Waived only case by case | B.24 (p. 8-33) |
| Bicycle-safe styles | Reticulated; curved vane; parallel bar (Figure 8-3) | B.24 |
| Sweeper | All grate inlets use combination curb openings unless the County approves otherwise | p. 8-34 |
| Plan note | Note bicycle-safe grates where grated structures are in paving | 2013 Checklist C-37 |

Table 8-8 MSHA grates meeting the bicycle-safe options (p. 8-34):

| Category | Standard No. | Inlet type description |
|---|---|---|
| Reticulated | MD 374.02 | Standard WR & WRM Inlet |
| Reticulated | MD 374.12 | Standard NR & NRM Inlet |
| ADA | MD 374.85-01 | Standard "ADA" Compliant Single Inlet |
| ADA | MD 374.86-01 | Standard "ADA" Compliant Double Inlet |
| Curved Vane | MD 376.12-01 | E-CV Curved Vane Grates |
| Curved Vane | MD 379.02-01 | S-CV Curved Vane Grates |
| Curved Vane | MD 379.05-01 | S2-CV Curved Vane Grates |

## Inlet Structures: Width, Pipe Entry, HGL (§8.3.5.E; §8.3.4.C)
| Rule | Value | Ref. |
|---|---|---|
| Pipe into 2'-6" A-inlet | Only a 15" RCP may enter the narrow side; larger pipes need a wider A-inlet (printed as "2"-6"") | E.9 (p. 8-40); 2013 Checklist K-10 (18" RCP or larger → wider structure) |
| Clearance between pipe openings | 3 in min. from outside of each precast opening or manhole joint (concrete); 6 in min. horizontal (masonry) | E.6 (p. 8-39) |
| Same (checklist) | Manholes: 6 in between precast openings, 12 in for masonry, pipes at similar elevations | 2013 Checklist K-8 |
| Pipe angle into flat wall | θ > 45° (θ measured from the wall, Eq. 8-10) | E.8. 2013 Checklist C-21 prints "shall not exceed 45 degrees", which presumably measures from the wall normal. Same limit, different reference line |
| Precast inlets | Entering pipe must clear the upper chamber | 2013 Checklist G-11 |
| Grit-collecting inlets for infiltration pretreatment | Reinforced concrete | E.4 |
| Non-standard precast | Shop drawing approval by DPIE | E.7 |
| 10-yr HGL, street inlets | ≥ 1 ft below top of grate, curb throat or bottom of curb | §8.3.4.C (p. 8-27); 2013 Checklist I-2 (≤ 12 in below grate or bottom of curb) |
| 10-yr HGL, yard inlets | ≥ 1 ft below grate or slot opening, whichever is lower | §8.3.4.C |
| 100-yr systems | 100-yr HGL ≤ grate, throat or manhole top | §8.3.4.C |
| Top structure of a system | Treat as a headwall; headwater per FHWA HDS-5 | §8.3.4.B.1 (p. 8-26) |

Minimum inside structure width for an entering pipe (Eq. 8-10, p. 8-40; example sketch Appendix 8-21):
```
W = (D + E)/sin θ + T/tan θ + 6"
W = minimum structure width (inside)
D = pipe outside diameter
E = precast opening for both sides, generally 6"
T = inlet wall thickness
θ = angle of pipe entering structure (> 45° into a flat wall)
Opening at least 3" from a joint or wall.
```

## Underdrain Inverts at Inlets (§8.3.5.E.14, pp. 8-40/41)
The underdrain invert may never be higher than 30 in below the adjacent top of curb, nor lower than the centerline of the outgoing storm drain pipe. The precast manufacturer provides knockouts. Locate per County Standards 300.13/300.14.

| Inlet / face | Underdrain invert depth below top of curb |
|---|---|
| A-Inlet (side and rear) | 30 in |
| A-Inlet (front) | 36 in |
| E-Inlet | 22 in |
| K-Inlet (front or rear) | 15 in |
| J-Inlet (ditch side) | 27 in |

## Key Points / Notes
- **Later documents govern.** The SD inlet sheets are dated January 2001 (DER). The 2014 manual and the DPIE checklist are newer. Where they conflict, follow the manual and checklist.
- **Type B inlets:** not allowed in public systems (§8.3.5.B.14). The 2025 Checklist says the same at item C-27: "No B-Type inlets are used for public storm drain." The 2013 Checklist still has item K-6, which uses "B" manholes as yard inlets ("Use modified D-1 slab with 6" x 4' opening"). The manual is later, so treat K-6 as superseded for public systems.
- **A-10 sump minimum:** 2013 Checklist K-7; 2025 Checklist C-26.
- **SD 10.0 access:** Table 8-9 calls SD 10.0 "Center Access", but the 2001 SD 10.0 sheet shows the access opening near one end (see [SD 10.0](../SD-10.0_Type_A_Inlet/)).
- **Sump spread:** street inlets on grade are held to 10 ft spread (B.5), but sump inlets are held to 8 ft (C.4).
- **Numbering slips in the source:** two equations are printed as "8-5" (Manning friction and gutter flow). §8.3.5.C.4 says "Equation 8-8" for yard-inlet weir ponding, but the weir equation is Eq. 8-9. Item B.21 is "deleted".
- Related sheets: [SD 10.0](../SD-10.0_Type_A_Inlet/), [SD 10.1](../SD-10.1_Type_A_Precast_Inlet/), [SD 11.0](../SD-11.0_Type_B_Inlet/), [SD 12.0](../SD-12.0_Type_B_Precast_Inlet/), [SD 13.0](../SD-13.0_Type_CI_and_CIP_Inlet/), [SD 14.0](../SD-14.0_Type_D1_D2_Inlets/), [SD 15.0](../SD-15.0_Precast_Yard_Inlet/), [SD 16.0](../SD-16.0_Type_E_Inlet/), [SD 17.0](../SD-17.0_Type_K_Precast_Inlet/).
