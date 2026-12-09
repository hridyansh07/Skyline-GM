import Feature from "ol/Feature.js";
import LineString from "ol/geom/LineString.js";
import MultiPoint from "ol/geom/MultiPoint.js";
import Point from "ol/geom/Point.js";
import Polygon from "ol/geom/Polygon.js";
import ImageLayer from "ol/layer/Image.js";
import VectorLayer from "ol/layer/Vector.js";
import ImageCanvasSource from "ol/source/ImageCanvas.js";
import VectorSource from "ol/source/Vector.js";
import { Circle, Fill, Stroke, Style } from "ol/style.js";
import { projection, type EN } from "./context";
import { MapMode } from "./enums";
import { isValid } from "./plot";
import type { PlotBarriers } from "./plot-barriers";
import { ValidationCode, ValidationError } from "./validate";

export const gridPrecisionM = 0.001;
const dotsApartPx = 20;
export const gridMinResolution = gridPrecisionM / dotsApartPx;
const closeRadiusPx = 8;

// Show a readable subset of a fixed, UTM-aligned millimetre lattice.
// Step is an integer in millimetres so every displayed node is on that lattice.
export function gridStep({ resolution }: { resolution: number }) {
  const target = (resolution * dotsApartPx) / gridPrecisionM;
  let step = 1;
  while (target > 5 * step) step *= 10;
  return (target <= step ? step : target <= 2 * step ? 2 * step : 5 * step) / 1000;
}

const dot = (radius: number, color: string) =>
  new Style({ image: new Circle({ radius, fill: new Fill({ color }), stroke: new Stroke({ color: "white", width: 1.5 }) }) });
const vertexStyle = dot(4, "#07615c");
const firstStyle = dot(6, "#07615c");
const cursorStyle = dot(4, "#cf663e");
const lineStyle = new Style({ stroke: new Stroke({ color: "#07615c", width: 2, lineDash: [6, 4] }) });

export class PlotGrid {
  private readonly barriers: PlotBarriers;
  private readonly vertices: EN[] = [];
  private readonly points = new Feature(new MultiPoint([]));
  private readonly first = new Feature<Point>();
  private readonly cursor = new Feature<Point>();
  private readonly line = new Feature(new LineString([]));

  readonly dots = new ImageLayer({
    visible: false,
    source: new ImageCanvasSource({
      projection: projection(),
      canvasFunction([minX, minY, maxX, maxY], resolution, ratio, [width, height]) {
        const canvas = document.createElement("canvas");
        canvas.width = width!;
        canvas.height = height!;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#25534d80";
        const step = gridStep({ resolution });
        const scale = ratio / resolution;
        for (let e = Math.ceil(minX! / step); e * step <= maxX!; e++)
          for (let n = Math.ceil(minY! / step); n * step <= maxY!; n++) {
            const x = (e * step - minX!) * scale;
            const y = (maxY! - n * step) * scale;
            ctx.beginPath();
            ctx.arc(x, y, 1.35 * ratio, 0, 2 * Math.PI);
            ctx.fill();
          }
        return canvas;
      },
    }),
  });
  readonly sketch = new VectorLayer({
    visible: false,
    source: new VectorSource({ features: [this.line, this.points, this.cursor, this.first], wrapX: false }),
  });

  constructor({ barriers }: { barriers: PlotBarriers }) {
    this.barriers = barriers;
    this.line.setStyle(lineStyle);
    this.points.setStyle(vertexStyle);
    this.cursor.setStyle(cursorStyle);
    this.first.setStyle(firstStyle);
  }

  get size() {
    return this.vertices.length;
  }

  private nearest({ coordinate, resolution }: { coordinate: EN; resolution: number }): EN {
    const first = this.vertices[0];
    if (first && Math.hypot(coordinate[0] - first[0], coordinate[1] - first[1]) <= closeRadiusPx * resolution) return first;
    const millimetres = Math.round(gridStep({ resolution }) * 1000);
    const snap = (c: number) => (Math.round((c * 1000) / millimetres) * millimetres) / 1000;
    return [snap(coordinate[0]), snap(coordinate[1])];
  }

  private render({ cursor }: { cursor?: EN } = {}) {
    const first = this.vertices[0];
    this.first.setGeometry(first ? new Point(first) : undefined);
    this.cursor.setGeometry(cursor && cursor !== first ? new Point(cursor) : undefined);
    this.points.getGeometry()!.setCoordinates(this.vertices);
    this.line.getGeometry()!.setCoordinates(cursor && first ? [...this.vertices, cursor] : this.vertices);
  }

  preview({ coordinate, resolution }: { coordinate: EN; resolution: number }) {
    this.render({ cursor: this.nearest({ coordinate, resolution }) });
  }

  clearPreview() {
    this.render();
  }

  add({ coordinate, resolution }: { coordinate: EN; resolution: number }) {
    const p = this.nearest({ coordinate, resolution });
    const last = this.vertices[this.vertices.length - 1];
    const index = this.vertices.findIndex(([e, n]) => e === p[0] && n === p[1]);
    if (index < 0) {
      this.barriers.validate({ geometry: last ? new LineString([last, p]) : new Point(p), mode: MapMode.Grid });
      this.vertices.push(p);
      this.render();
      return;
    }
    const reject = (message: string): never => {
      throw new ValidationError({ issues: [{ path: "plot.grid", code: ValidationCode.BadGeometry, message }] });
    };
    if (index !== 0) reject("That dot is already a vertex. Choose another dot or undo the last one.");
    if (this.size < 3) reject("Add at least three different dots before closing the plot.");
    const ring = [...this.vertices, p];
    // Validate in integer lattice units near the origin to keep millimetre plots
    // precise and not impose the legacy free-draw tool's area threshold in m².
    const localRing = ring.map(([e, n]) => [Math.round((e - p[0]) * 1000), Math.round((n - p[1]) * 1000)]);
    if (!isValid(new Polygon([localRing]))) reject("The outline crosses itself or has no area. Undo a vertex and try again.");
    const polygon = new Polygon([ring]);
    this.barriers.validate({ geometry: new LineString([last!, p]), mode: MapMode.Grid });
    this.barriers.validate({ geometry: polygon, mode: MapMode.Grid });
    this.reset();
    return polygon;
  }

  undo() {
    this.vertices.pop();
    this.render();
  }

  reset() {
    this.vertices.length = 0;
    this.render();
  }
}
