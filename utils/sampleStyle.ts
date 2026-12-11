import type { DataModel, LayerStyle } from "../types";
import { sanitizeTechnicalName } from "./nameSanitizer";

/**
 * The sample ("Try the sample" on the landing page, public/samples/norway-sample.gpkg):
 * EV charging, ferry routes and national parks in Norway from OpenStreetMap, the
 * same data as the Waystones Cloud demo. The import infers the model from the
 * GeoPackage; this gives it the demo's titles and styles, so the sample opens
 * styled instead of in plain colours.
 *
 * Styles name their field by column (`field`, `labelField`); applySampleStyle
 * finds the inferred field by its (sanitized) name. A layer or field that isn't in
 * the file keeps the inferred default, so a changed sample file degrades to plain
 * colours.
 *
 * Twin: Waystones Cloud's lib/model/sampleStyle.ts styles the same sample there
 * ("Try the sample" on New project). Change both together. The only differences:
 * imports, Cloud matching fields by raw column name, and Cloud's point outline.
 */

export const SAMPLE_NAME = "Norway: EV charging, ferries and national parks";
export const SAMPLE_DESCRIPTION =
  "Sample dataset: EV charging stations, ferry routes and national parks in Norway, from OpenStreetMap. © OpenStreetMap contributors, available under the Open Database License (ODbL) — openstreetmap.org/copyright.";
export const SAMPLE_LICENSE = "ODbL-1.0";
/** Becomes the tile attribution "© OpenStreetMap contributors · ODbL-1.0", which OSM requires on maps. */
export const SAMPLE_ORGANIZATION = "OpenStreetMap contributors";
export const SAMPLE_KEYWORDS = ["sample", "openstreetmap", "norway"];

type SampleStyle = Omit<LayerStyle, "propertyId" | "labelSettings"> & {
  field?: string;
  labelField?: string;
  labels?: Omit<NonNullable<LayerStyle["labelSettings"]>, "enabled" | "propertyId">;
};

interface SampleLayer {
  table: string;
  title: string;
  description: string;
  style: SampleStyle;
}

const LABEL_BASE = { fontFamily: "Noto Sans", haloEnabled: true, haloSize: 1.5, haloColor: "#ffffff" };

/** Bottom to top, as renderingOrder draws them. */
export const SAMPLE_LAYERS: SampleLayer[] = [
  {
    table: "protected_areas",
    title: "National parks (OSM)",
    description: "The national parks of Norway, with their names.",
    style: {
      type: "simple",
      simpleColor: "#65A30D",
      fillOpacity: 0.6,
      hatchStyle: "b_diagonal",
      hatchSpacing: 6,
      hatchThickness: 1,
      showOutline: true,
      lineWidth: 1.5,
      lineDash: "solid",
      labelField: "name",
      labels: { ...LABEL_BASE, fontSize: 12, color: "#3F6212" },
    },
  },
  {
    table: "ferry_routes",
    title: "Ferry routes (OSM)",
    description: "Ferry routes along the Norwegian coast and abroad: car ferries and passenger-only routes.",
    style: {
      type: "categorized",
      simpleColor: "#94A3B8",
      field: "motor_vehicle",
      categorizedValues: ["yes", "no"],
      categorizedColors: {},
      categorizedSettings: {
        yes: { color: "#1A4B8C", lineWidth: 3 },
        no: { color: "#0891B2", lineWidth: 1.5, lineOpacity: 0.7 },
      },
      lineWidth: 1,
      lineOpacity: 1,
      lineDash: "solid",
      labelField: "name",
      labels: { ...LABEL_BASE, fontSize: 11, color: "#1A4B8C", placement: "curved" },
    },
  },
  {
    table: "ev_charging",
    title: "EV charging (OSM)",
    description: "Charging stations for electric vehicles in Norway, by brand.",
    style: {
      type: "categorized",
      simpleColor: "#94A3B8",
      field: "brand",
      categorizedValues: ["Recharge", "Mer", "Eviny", "Kople", "Circle K", "Tesla Supercharger"],
      categorizedColors: {},
      categorizedSettings: {
        Recharge: { color: "#0891B2", pointIcon: "circle" },
        Mer: { color: "#1A4B8C", pointIcon: "square" },
        Eviny: { color: "#DB2777", pointIcon: "triangle" },
        Kople: { color: "#D97706", pointIcon: "circle" },
        "Circle K": { color: "#DC2626", pointIcon: "square" },
        "Tesla Supercharger": { color: "#475569", pointIcon: "star", pointSize: 7 },
      },
      pointIcon: "circle",
      pointSize: 4,
      pointOpacity: 0.9,
      // Cloud's twin sets outlineColor #ffffff and outlineWidth 1: a Cloud-only option,
      // and what styleTranslator draws without it.
      // 2,784 points are a blob further out.
      minZoom: 5,
    },
  },
];

/** Gives an inferred sample model the demo's titles, styles and drawing order. */
export function applySampleStyle(model: DataModel): DataModel {
  const order: string[] = [];
  for (const sample of SAMPLE_LAYERS) {
    const layer = model.layers.find((l) => l.name === sample.table);
    if (!layer) continue;
    order.push(layer.id);

    const fieldId = (column?: string) => (column ? layer.properties.find((p) => p.name === sanitizeTechnicalName(column))?.id : undefined);
    const { field, labelField, labels, ...rest } = sample.style;
    const propertyId = fieldId(field);
    const labelPropertyId = fieldId(labelField);
    if (field && !propertyId) continue;

    layer.title = sample.title;
    layer.description = sample.description;
    layer.style = {
      ...rest,
      ...(propertyId ? { propertyId } : {}),
      ...(labels && labelPropertyId ? { labelSettings: { ...labels, enabled: true, propertyId: labelPropertyId } } : {}),
    };
  }
  if (order.length > 0) {
    model.renderingOrder = [...order, ...model.layers.map((l) => l.id).filter((id) => !order.includes(id))];
  }
  return model;
}
