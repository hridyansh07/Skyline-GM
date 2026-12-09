// Catalogs fixed at build time, taken only from data in this repository.
// Each enum names its source. Nothing here carries coordinates: the repo has
// none for these places, and geometry is separate work.

// The reference zone: พ.3 (red, commercial) in the Bangkok Comprehensive Plan
// 2556. Bundle bkk-2556-bma2569-p3, field `zone`.
export enum ReferenceZone {
  P3 = "พ.3",
}

// The zone and its sub-areas. Plan cl.8(3)(ค) divides พ.3 into areas พ.3-1 to
// พ.3-43 for mapping only; they share one FAR and OSR (bundle field
// `subZoneCheck`). A plot gives its sub-area, or "พ.3" when it is not known.
export enum ZoneArea {
  P3 = "พ.3",
  P3_1 = "พ.3-1",
  P3_2 = "พ.3-2",
  P3_3 = "พ.3-3",
  P3_4 = "พ.3-4",
  P3_5 = "พ.3-5",
  P3_6 = "พ.3-6",
  P3_7 = "พ.3-7",
  P3_8 = "พ.3-8",
  P3_9 = "พ.3-9",
  P3_10 = "พ.3-10",
  P3_11 = "พ.3-11",
  P3_12 = "พ.3-12",
  P3_13 = "พ.3-13",
  P3_14 = "พ.3-14",
  P3_15 = "พ.3-15",
  P3_16 = "พ.3-16",
  P3_17 = "พ.3-17",
  P3_18 = "พ.3-18",
  P3_19 = "พ.3-19",
  P3_20 = "พ.3-20",
  P3_21 = "พ.3-21",
  P3_22 = "พ.3-22",
  P3_23 = "พ.3-23",
  P3_24 = "พ.3-24",
  P3_25 = "พ.3-25",
  P3_26 = "พ.3-26",
  P3_27 = "พ.3-27",
  P3_28 = "พ.3-28",
  P3_29 = "พ.3-29",
  P3_30 = "พ.3-30",
  P3_31 = "พ.3-31",
  P3_32 = "พ.3-32",
  P3_33 = "พ.3-33",
  P3_34 = "พ.3-34",
  P3_35 = "พ.3-35",
  P3_36 = "พ.3-36",
  P3_37 = "พ.3-37",
  P3_38 = "พ.3-38",
  P3_39 = "พ.3-39",
  P3_40 = "พ.3-40",
  P3_41 = "พ.3-41",
  P3_42 = "พ.3-42",
  P3_43 = "พ.3-43",
}

// Golden fixtures: the ids of packages/engine/golden/*.json. The golden run
// checks that this list and the directory agree.
export enum GoldenFixture {
  ControlKnightsbridgeGisRow23Height = "control-knightsbridge-gis-row23-height",
  FictCornerTower = "fict-corner-tower",
  FictGreen1100Base = "fict-green-1100-base",
  FictNegCorner60_01 = "fict-neg-corner-60.01",
  FictNegGreen1100 = "fict-neg-green-1100",
  FictNegRetention297 = "fict-neg-retention-297",
  FictNegSoiUnknown70 = "fict-neg-soi-unknown-70",
  FictNegStation500_01 = "fict-neg-station-500.01",
  FictSoiPrivate70 = "fict-soi-private-70",
  FictUnknownRoadPlane1mAbove = "fict-unknown-road-plane-1m-above",
  FictUnknownRoadPlanePass = "fict-unknown-road-plane-pass",
  GreenBasisKnightsbridge700Base = "green-basis-knightsbridge-700-base",
  KnightsbridgeBmaLetter = "knightsbridge-bma-letter",
  KnightsbridgePrimeOnnut = "knightsbridge-prime-onnut",
  LifeRama4Asoke = "life-rama4-asoke",
  NegKnightsbridgeActualRowHeight = "neg-knightsbridge-actual-row-height",
  NegKnightsbridgeGisRow30NoStation = "neg-knightsbridge-gis-row30-no-station",
  NegKnightsbridgeGreen700Actual = "neg-knightsbridge-green-700-actual",
  NegKnightsbridgeLane60_01 = "neg-knightsbridge-lane-60.01",
  NegKnightsbridgeNoStation = "neg-knightsbridge-no-station",
  NegLifeFar8_41 = "neg-life-far-8.41",
  NegLifeFrontage11_99 = "neg-life-frontage-11.99",
  NegLifeHeight1mAbove = "neg-life-height-1m-above",
  NegLifeOpenSpace29_99 = "neg-life-open-space-29.99",
  NegLifeRetention1m3Short = "neg-life-retention-1m3-short",
  NegLifeSetback5_99 = "neg-life-setback-5.99",
  NegLifeSoiPublic60_01 = "neg-life-soi-public-60.01",
  NegLifeSoiUnknown60_01 = "neg-life-soi-unknown-60.01",
  NichePrideTaopoon = "niche-pride-taopoon",
  Tier15m5000_01 = "tier-15m-5000.01",
  Tier15m5000 = "tier-15m-5000",
  Tier20m10000_01 = "tier-20m-10000.01",
  Tier20m10000 = "tier-20m-10000",
  Tier20m4999_99 = "tier-20m-4999.99",
  Tier20m5000_01 = "tier-20m-5000.01",
  Tier20mBase = "tier-20m-base",
}

// Road names used in the golden fixtures. A road on a drawn plot is plain
// data with any name; these are the names the fixtures use.
export enum FixtureRoad {
  Rama4 = "Rama 4",
  SoiCharoenSuk = "Soi Charoen Suk",
  Sukhumvit77OnNut = "Sukhumvit 77 (On Nut)",
  SoiMaeThongkham = "Soi Mae Thongkham",
  PracharatSai2 = "Pracharat Sai 2",
  MainRoad = "Main Road",
  SideSoi = "Side Soi",
  TierTestRoad = "road",
}

// Rail stations named in research/reference-buildings.md: the stations the
// three reference buildings qualify through (plan cl.20 para 2 (9)). Names
// only; the repo has no station coordinates or platform outlines.
export enum Station {
  MrtQueenSirikitNationalConventionCentre = "MRT Queen Sirikit National Convention Centre",
  BtsOnNut = "BTS On Nut",
  MrtTaoPoon = "MRT Tao Poon",
}

// Landmarks: the three approved reference buildings in research/
// reference-buildings.md, the only named places in the repo besides roads
// and stations.
export enum Landmark {
  LifeRama4Asoke = "Life Rama 4–Asoke",
  KnightsbridgePrimeOnnut = "Knightsbridge Prime Onnut",
  NichePrideTaopoonInterchange = "Niche Pride Taopoon-Interchange",
}
