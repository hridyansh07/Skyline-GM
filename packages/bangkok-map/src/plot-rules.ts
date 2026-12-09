import { CheckCategory, CheckStatus, GreenAreaBasis, PublicStatus, Sense, ValidationCode, ValidationError, type Evaluation } from "@gm-bangkok/sdk";
import type { EN } from "./context";
import { BuildingType, RowSource, enumValues } from "./enums";
import type { PlotInput } from "./plot";
import type { Design, PlotOverrides } from "./plot-sdk";
import type { ReferenceCase } from "./reference-replay";

type Handoff = NonNullable<PlotInput["sdk"]>;
const format = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
const value = (n: number | string | null | undefined) => (typeof n === "number" ? format.format(n) : (n ?? "—"));
const statusText: Record<CheckStatus, string> = {
  [CheckStatus.Pass]: "Pass",
  [CheckStatus.Fail]: "Fail",
  [CheckStatus.Warning]: "Warning",
  [CheckStatus.NotEvaluated]: "Not evaluated",
};
const fieldLabels: Record<string, string> = {
  buildingSetback: "building setback",
  row: "ROW",
  public: "public status",
  frontage: "frontage",
  connectsToRow: "onward ROW",
  footprint: "building footprint",
  flankingRoads: "flanking roads",
  cornerRoads: "corner roads",
  floorArea: "floor area",
  minBoundarySetback: "minimum boundary setback",
  retentionM3: "retention",
  openSpace: "open space",
};
const categoryText: Record<CheckCategory, string> = {
  [CheckCategory.Capacity]: "Capacity",
  [CheckCategory.MinimumDimension]: "Minimum dimensions",
  [CheckCategory.Permission]: "Permission and use",
  [CheckCategory.Method]: "Measurement methods",
};

const unnamedRoad = /^road-[\d-]+$/;
// Unnamed centrelines carry their segment ID as the name; show it small, after a plain label.
export function roadLabel(name: string) {
  const span = document.createElement("span");
  const trimmed = name.trim();
  if (trimmed && !unnamedRoad.test(trimmed)) span.textContent = trimmed;
  else {
    span.textContent = "Unnamed road ";
    if (trimmed) span.append(text("small", trimmed));
  }
  return span;
}
export const roadText = (name: string) =>
  name.trim() && !unnamedRoad.test(name.trim()) ? name.trim() : `Unnamed road${name.trim() ? ` (${name.trim()})` : ""}`;
const publicText: Record<PublicStatus, string> = {
  [PublicStatus.Public]: "Public",
  [PublicStatus.NotPublic]: "Not public",
  [PublicStatus.Unknown]: "Unknown",
};

function text<K extends keyof HTMLElementTagNameMap>(tag: K, content: string) {
  const element = document.createElement(tag);
  element.textContent = content;
  return element;
}

function number(label: string, name: string, parent: HTMLElement, placeholder = "", required = false) {
  const input = document.createElement("input");
  Object.assign(input, { type: "number", name, step: "any", min: "0", placeholder, required });
  const field = text("label", label);
  field.append(input);
  parent.append(field);
  return input;
}

function select<T extends string>(label: string, parent: HTMLElement, options: [T, string][]) {
  const input = document.createElement("select");
  options.forEach(([id, title]) => input.add(new Option(title, id)));
  const field = text("label", label);
  field.append(input);
  parent.append(field);
  return () => input.options[input.selectedIndex]!.value as T;
}

function disclosure(title: string, parent: HTMLElement) {
  const details = document.createElement("details");
  details.append(text("summary", title));
  parent.append(details);
  return details;
}

function renderEvaluation(output: HTMLElement, { evaluation, provenance }: Awaited<ReturnType<Handoff["evaluate"]>>) {
  const { checklist, governing, binding, capacityBinding, result } = evaluation;
  const overview = document.createElement("div");
  overview.className = "rule-overview";
  overview.append(text("h2", "SDK rule results"));
  const statuses = enumValues(CheckStatus).map((status) => `${checklist.filter((item) => item.status === status).length} ${statusText[status].toLowerCase()}`);
  const fails = checklist.filter((item) => item.status === CheckStatus.Fail).length;
  if (fails) {
    const alert = text("p", `${fails} ${fails === 1 ? "check fails" : "checks fail"}. Failed groups are expanded below.`);
    alert.className = "rule-fails";
    overview.append(alert);
  }
  overview.append(text("p", statuses.join(" · ")));
  overview.append(text("p", `Base floor area ${value(result.limits.baseFloorArea)} m² · Green area minimum ${value(result.limits.minGreenArea)} m²`));
  overview.append(text("h3", "Governing road"));
  for (const plane of governing) {
    const row = document.createElement("p");
    row.append(roadLabel(plane.road), ` · ${value(plane.row)} m ROW`);
    row.append(text("small", `${plane.rule} · ${plane.reason}${plane.case ? ` · ${plane.case}` : ""}`));
    overview.append(row);
  }
  if (!governing.length) overview.append(text("p", "No public road sets a height plane for these inputs."));
  else if (result.limits.heightLimitAt.length) {
    const limits = [...new Set(result.limits.heightLimitAt.map((point) => `${value(point.limit)} m`))];
    overview.append(text("p", `Height at checked distance: ${limits.join(" / ")}`));
  }
  const bindingText = (item: Evaluation["binding"]) =>
    item ? `${item.ruleId} · ${Number.isFinite(item.utilisation) ? `${value(item.utilisation * 100)}%` : "n/a"}` : "—";
  overview.append(text("h3", "Binding checks"), text("p", `Overall: ${bindingText(binding)}`), text("p", `Capacity: ${bindingText(capacityBinding)}`));
  const roads = disclosure("Road measurements used", overview);
  for (const road of provenance.roads) {
    const measuredRow = document.createElement("p");
    measuredRow.append(
      roadLabel(road.name.value),
      `: ${value(road.row.value)} m (${road.road_row_source === RowSource.SurveyGeometry ? "survey estimate" : "entered ROW"})`,
    );
    roads.append(
      measuredRow,
      text(
        "p",
        `BMA attribute ${road.bma_width_m.map((width) => value(width.value)).join(", ") || "—"} m · ${publicText[road.public.value as PublicStatus] ?? road.public.value} · ${value(road.frontage.value)} m frontage`,
      ),
      text("p", `Building setback ${value(road.buildingSetback.value)} m · Onward ROW ${value(road.connectsToRow.value)} m`),
    );
    if (
      road.road_row_source === RowSource.SurveyGeometry &&
      road.bma_width_m.some(
        ({ value: bma }) => bma !== null && bma !== road.row.value && Math.min(bma, road.row.value!) <= 20 && Math.max(bma, road.row.value!) >= 10,
      )
    )
      roads.append(text("p", "Confirm ROW: the survey and BMA widths may give different cl.50 road setbacks."));
  }
  overview.append(text("h3", "Rule checklist"));
  for (const category of enumValues(CheckCategory)) {
    const items = checklist.filter((item) => item.category === category);
    if (!items.length) continue;
    const group = disclosure(`${categoryText[category]} · ${items.length}`, overview);
    const failed = items.filter((item) => item.status === CheckStatus.Fail).length;
    group.open = failed > 0 || category === CheckCategory.Capacity || category === CheckCategory.Permission;
    if (failed) group.firstElementChild!.textContent += ` · ${failed} fail`;
    for (const item of items) {
      const detail = disclosure(`${statusText[item.status]} · ${item.ruleId} · ${item.title}`, group);
      detail.dataset.status = item.status;
      detail.append(text("p", item.requirement));
      if (item.required !== undefined && item.actual !== undefined && item.sense)
        detail.append(text("p", `Actual ${value(item.actual)} · Required ${item.sense === Sense.Max ? "≤" : "≥"} ${value(item.required)}`));
      if (item.detail) detail.append(text("p", item.detail));
      detail.append(text("p", `${item.citation.instrument}, ${item.citation.clause}`));
      const thai = text("p", item.citation.thai.join("\n"));
      thai.lang = "th";
      detail.append(thai, text("p", `English summary (not authoritative): ${item.citation.glossEn}`));
    }
  }
  overview.append(text("small", `Rules ${evaluation.bundle.id}@${evaluation.bundle.version}`));
  output.replaceChildren(overview);
}

function designForm(form: HTMLFormElement, { roads, greenAreaBasis }: Handoff["preview"]) {
  const type = select<BuildingType>("Building use", form, [
    [BuildingType.Condo, "Condominium"],
    [BuildingType.Office, "Commercial / Office"],
    [BuildingType.Hotel, "Hotel"],
  ]);
  const dimensions = document.createElement("div");
  dimensions.className = "rule-fields";
  form.append(dimensions);
  const floorArea = number("Floor area (m²)", "floorArea", dimensions, "", true);
  const height = number("Height (m)", "height", dimensions, "", true);
  const floors = number("Storeys", "floors", dimensions, "", true);
  floors.step = "1";
  const coverage = number("Footprint area (m²)", "footprint", dimensions, "", true);
  const openSpace = number("Open space (m²)", "openSpace", dimensions, "", true);
  const retention = number("Retention (m³)", "retentionM3", dimensions, "", true);
  const greenArea = number("Green area (m²)", "greenArea", dimensions);
  const basis = select("Green area basis", form, [
    [GreenAreaBasis.ActualFloorArea, "Actual floor area"],
    [GreenAreaBasis.BaseFloorArea, "Base floor area"],
  ]);
  const note = text("p", "Consultants use both bases. Life and Niche Pride use base floor area.");
  note.className = "small";
  form.append(note);

  const geometry = disclosure("Footprint coordinates and other measurements", form);
  const footprintField = text("label", "Building footprint (optional UTM 47N easting, northing pairs, one per line)");
  const coordinates = document.createElement("textarea");
  coordinates.rows = 3;
  // Coordinates supply the plan area, so a typed area is needed only without them.
  coordinates.oninput = () => (coverage.required = coordinates.value.trim() === "");
  footprintField.append(coordinates);
  geometry.append(footprintField);
  const boundary = number("Minimum boundary setback (m)", "minBoundarySetback", geometry);
  const fire = number("Fire access width (m)", "fireAccessWidth", geometry);
  const frontWidth = number("Front open space width (m)", "frontWidth", geometry);
  const frontLength = number("Front open space length (m)", "frontLength", geometry);
  const perimeter = number("Building perimeter (m)", "perimeter", geometry);
  const station = number("Confirmed station platform distance (m)", "station", geometry, "Use mapped station point");

  const adjacent = disclosure(`Adjacent roads · ${roads.length}`, form);
  adjacent.open = roads.length > 0;
  if (!roads.length) adjacent.append(text("p", "No mapped road contact. The SDK cannot set a governing road without one."));
  const roadFields = roads.map((road) => {
    const group = disclosure("", adjacent);
    group.firstElementChild!.append(roadLabel(road.name.value));
    const included = document.createElement("input");
    Object.assign(included, { type: "checkbox", checked: true });
    const label = text("label", " Include as an adjacent road");
    label.prepend(included);
    group.append(label);
    const inputs = document.createElement("div");
    inputs.className = "rule-fields";
    group.append(inputs);
    const row = number("ROW override (m)", `${road.id}-row`, inputs, road.row.value === undefined ? "Survey needed" : String(road.row.value));
    Object.assign(row, { min: "1", max: "100", required: road.row.value === undefined });
    included.onchange = () => {
      row.required = included.checked && road.row.value === undefined;
    };
    const publicStatus = select("Public status", inputs, [
      [PublicStatus.Unknown, "Unknown"],
      [PublicStatus.Public, "Public"],
      [PublicStatus.NotPublic, "Not public"],
    ]);
    const setback = number("Building setback (m)", `${road.id}-setback`, inputs, "Or use footprint");
    const frontage = number("Frontage override (m)", `${road.id}-frontage`, inputs, value(road.frontage.value));
    const onward = number(
      "Confirmed onward ROW (m)",
      `${road.id}-onward`,
      inputs,
      road.onwardSuggestion.value === null ? "None known" : `Mapped junction: ${value(road.onwardSuggestion.value)}`,
    );
    const roof = number("Roof point distance (m)", `${road.id}-roof`, inputs, "From near road edge");
    const widths = road.bma_width_m.map(({ value: width }) => value(width)).join(", ");
    group.append(
      text(
        "small",
        `Survey estimate: ${value(road.row.value)} m · BMA width attribute: ${widths} m. Enter onward ROW only if continuous public access is confirmed.`,
      ),
    );
    group.open = road.row.value === undefined;
    return { road, included, row, publicStatus, setback, frontage, onward, roof };
  });

  const pairs = roads.length > 1 ? disclosure("Corner and flanking roads (cl.46 / cl.45)", form) : undefined;
  function pairFields(title: string, spanLabel: string) {
    if (!pairs) return () => undefined;
    const group = disclosure(title, pairs);
    const mode = select("Pair", group, [
      ["auto", "Derive from building footprint"],
      ["measured", "Enter confirmed dimensions"],
      ["none", "No applicable pair"],
    ]);
    const names: [string, string][] = [["", "Choose a road"], ...roads.map((r): [string, string] => [r.name.value, roadText(r.name.value)])];
    const narrower = select("Narrower road", group, names);
    const wider = select("Wider road", group, names);
    const span = number(spanLabel, "span", group);
    const spacing = title.startsWith("Flanking") ? number("Spacing between near road edges (m)", "spacing", group) : undefined;
    return () =>
      mode() === "auto"
        ? undefined
        : mode() === "none"
          ? null
          : { narrower: narrower(), wider: wider(), span: span.valueAsNumber, spacing: spacing?.valueAsNumber };
  }
  const corner = pairFields("Corner roads", "Building span along narrower road (m)");
  const flank = pairFields("Flanking roads", "Building span along wider road (m)");
  const submit = text("button", "Evaluate design");
  form.append(submit);
  const optional = (input: HTMLInputElement) => (input.value === "" ? undefined : input.valueAsNumber);
  // The SDK numbers plot.roads in preview order, without the roads the user excluded.
  let evaluated = roads;
  const roadName = (road: (typeof roads)[number]) => roadText(road.name.value);
  function describe({ path, message }: { path: string; message: string }) {
    const indexed = /^plot\.roads\[(\d+)\]\.?(.*)$/.exec(path);
    const byId = /^overrides\.roads\[([^\]]+)\]\.?(.*)$/.exec(path);
    const road = indexed ? evaluated[Number(indexed[1])] : byId ? roads.find((r) => byId[1]!.split(",").some((id) => r.ids.includes(id))) : undefined;
    const field = (indexed?.[2] ?? byId?.[2] ?? path.split(".").pop() ?? path) || "road";
    const label = fieldLabels[field] ?? field.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    const where = indexed || byId ? `${road ? roadName(road) : "Road"} · ${label}` : label.charAt(0).toUpperCase() + label.slice(1);
    return `${where}: ${message}`;
  }
  const read = () => {
    evaluated = roadFields.filter(({ included }) => included.checked).map(({ road }) => road);
    const roadOverrides: Record<string, NonNullable<PlotOverrides["roads"]>[string]> = Object.create(null);
    const overrides: PlotOverrides = { stationDistanceM: optional(station), roads: roadOverrides };
    if (basis() !== greenAreaBasis.value) overrides.greenAreaBasis = basis();
    const distances: Record<string, number> = Object.create(null);
    for (const { road, included, row, publicStatus, setback, frontage, onward, roof } of roadFields) {
      if (!included.checked) {
        for (const id of road.ids) roadOverrides[id] = { include: false };
        continue;
      }
      const pub = publicStatus();
      const roadOverride = {
        row: optional(row),
        public: pub === road.public.value ? undefined : pub,
        buildingSetback: optional(setback),
        frontage: optional(frontage),
        connectsToRow: optional(onward),
      };
      if (Object.keys(roadOverride).some((key) => roadOverride[key as keyof typeof roadOverride] !== undefined)) roadOverrides[road.id] = roadOverride;
      if (roof.value !== "") distances[road.name.value] = roof.valueAsNumber;
    }
    const c = corner(),
      f = flank();
    if (c !== undefined) overrides.cornerRoads = c && { narrower: c.narrower, wider: c.wider, buildingLengthAlongNarrower: c.span };
    if (f !== undefined) overrides.flankingRoads = f && { narrower: f.narrower, wider: f.wider, buildingWidthAlongWider: f.span, spacing: f.spacing! };
    const building: Design["building"] = {
      floorArea: floorArea.valueAsNumber,
      height: height.valueAsNumber,
      floors: floors.valueAsNumber,
      footprint: optional(coverage),
      openSpace: openSpace.valueAsNumber,
      retentionM3: retention.valueAsNumber,
      greenArea: optional(greenArea),
      minBoundarySetback: optional(boundary),
      fireAccessWidth: optional(fire),
      frontOpenSpace: [frontWidth, frontLength, perimeter].some((input) => input.value)
        ? { width: frontWidth.valueAsNumber, length: frontLength.valueAsNumber, perimeter: perimeter.valueAsNumber }
        : undefined,
      heightPoints: Object.keys(distances).length ? [{ height: height.valueAsNumber, distances }] : undefined,
    };
    const ring = coordinates.value.trim();
    const footprint = ring
      ? ring.split(/\n+/).map((line): EN => {
          const [e, n, ...extra] = line.trim().split(/[\s,]+/);
          if (!e || !n || extra.length || !Number.isFinite(Number(e)) || !Number.isFinite(Number(n)))
            throw new ValidationError({
              issues: [{ path: "building.footprint", code: ValidationCode.WrongType, message: "enter one numeric easting and northing pair per line" }],
            });
          return [Number(e), Number(n)];
        })
      : undefined;
    if (footprint && !footprint[0]?.every((v, i) => v === footprint[footprint.length - 1]?.[i])) footprint.push(footprint[0]!);
    return { buildingType: type(), design: { building, footprint }, overrides };
  };
  return { read, describe };
}

export function mountPlotRules({ map, panel }: { map: HTMLElement; panel: HTMLElement }) {
  const fixtures = panel.querySelector<HTMLSelectElement>("#rule-reference")!;
  const design = panel.querySelector<HTMLDetailsElement>("#rule-design")!;
  const form = panel.querySelector<HTMLFormElement>("form")!;
  const status = panel.querySelector<HTMLElement>("[role=status]")!;
  const output = panel.querySelector<HTMLElement>("#rule-output")!;
  let plotKey: string | undefined;
  let request = 0;
  function clearResult() {
    request++;
    status.textContent = "";
    output.replaceChildren();
  }
  const rawIssue = ({ path, message }: { path: string; message: string }) => `${path}: ${message}`;
  let describe = rawIssue;
  async function run(evaluate: () => Promise<Awaited<ReturnType<Handoff["evaluate"]>>>, reference?: ReferenceCase) {
    const pending = ++request;
    output.replaceChildren();
    status.textContent = "Evaluating with the pinned Bangkok rules…";
    try {
      const result = await evaluate();
      if (pending !== request) return;
      design.open = false;
      renderEvaluation(output, result);
      status.textContent = reference?.note ?? "Design check complete. These estimates are not a permit determination.";
      if (reference) {
        const rows = reference.compare(result.evaluation.result);
        const compare = disclosure(`${reference.label} · ${rows.filter((row) => row.result === "PASS").length}/${rows.length} expectations matched`, output);
        compare.id = "rule-comparison";
        rows.forEach((row) => compare.append(text("p", `${row.quantity}: ${value(row.expected)} expected / ${value(row.actual)} actual · ${row.result}`)));
        output.prepend(compare);
      }
    } catch (error) {
      if (pending !== request) return;
      status.textContent = "The SDK could not evaluate this design.";
      const list = document.createElement("ul");
      const messages = error instanceof ValidationError ? error.issues.map(describe) : [error instanceof Error ? error.message : String(error)];
      list.append(...messages.map((message) => text("li", message)));
      output.replaceChildren(list);
    }
  }

  map.addEventListener("plot-input", (event) => {
    const detail = (event as CustomEvent<PlotInput | null>).detail;
    const key = detail ? JSON.stringify([detail.plot_utm, detail.definition]) : undefined;
    if (key === plotKey) return;
    plotKey = key;
    fixtures.value = "";
    clearResult();
    panel.hidden = !detail?.definition && fixtures.options.length === 1;
    design.hidden = !detail?.definition || !detail.sdk;
    design.open = !design.hidden;
    form.replaceChildren();
    if (detail?.definition && detail.sdk) {
      const sdk = detail.sdk;
      const fields = designForm(form, sdk.preview);
      describe = fields.describe;
      form.onsubmit = (event) => {
        event.preventDefault();
        void run(() => sdk.evaluate(fields.read()));
      };
    } else if (detail?.definition) status.textContent = "The entire plot must be inside enacted พ.3-27 to evaluate a design.";
  });
  form.oninput = clearResult;

  return {
    unlockReferences({ cases, prepare }: { cases: ReferenceCase[]; prepare: (fixture: ReferenceCase) => Handoff | null | undefined }) {
      fixtures.parentElement!.hidden = false;
      panel.hidden = false;
      for (const { id, label } of cases) fixtures.add(new Option(label, id));
      fixtures.onchange = () => {
        const fixture = cases.find(({ id }) => id === fixtures.value);
        if (!fixture) {
          clearResult();
          return;
        }
        const sdk = prepare(fixture);
        describe = rawIssue;
        fixtures.value = fixture.id;
        if (!sdk) {
          status.textContent = "The reference plot could not be loaded.";
          return;
        }
        void run(() => sdk.evaluate(fixture), fixture);
      };
    },
  };
}
