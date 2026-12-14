import type { GeometryType } from "../types";

/**
 * Reads the geometry type from GeoPackage geometry blobs, for tables whose
 * gpkg_geometry_columns row says only "GEOMETRY" (common in exports). Without
 * this the model guessed Polygon, and a points layer got fill and outline
 * layers in the style, which draw nothing for points.
 *
 * Twin: waystones-cloud lib/model/gpkgGeometry.ts. Change both.
 */

/** Minimal slice of the sql.js Database API used here. */
interface SqlDb {
  exec(sql: string): { columns: string[]; values: unknown[][] }[];
}

/** Declared types that name a concrete geometry; anything else is sampled. */
const CONCRETE = /point|linestring|polygon|collection|^none$/i;

export function isGenericGeometryType(declared: string): boolean {
  return !CONCRETE.test(declared.trim());
}

/** GeoPackage binary header envelope sizes, by the flags' envelope indicator. */
const ENVELOPE_BYTES = [0, 32, 48, 48, 64];

/**
 * The WKB base type (1 Point … 7 GeometryCollection) of one GeoPackage geometry
 * blob, or undefined for an empty, unreadable or non-GeoPackage blob.
 * Only the header and the WKB type are read, so a prefix of the blob is enough.
 */
export function wkbBaseType(blob: Uint8Array): number | undefined {
  if (blob.length < 8 || blob[0] !== 0x47 || blob[1] !== 0x50) return undefined;
  const flags = blob[3];
  if (flags & 0x10) return undefined; // empty geometry
  const envelope = ENVELOPE_BYTES[(flags >> 1) & 0x07];
  if (envelope === undefined) return undefined;
  const at = 8 + envelope;
  if (blob.length < at + 5) return undefined;
  const view = new DataView(blob.buffer, blob.byteOffset + at + 1, 4);
  const raw = view.getUint32(0, blob[at] === 1);
  // ISO WKB adds 1000/2000/3000 for Z/M/ZM; EWKB sets high flag bits instead.
  const base = (raw & 0x0fffffff) % 1000;
  return base >= 1 && base <= 7 ? base : undefined;
}

const SINGLE: Record<number, GeometryType> = { 1: "Point", 2: "LineString", 3: "Polygon" };
const MULTI: Record<number, GeometryType> = { 1: "MultiPoint", 2: "MultiLineString", 3: "MultiPolygon" };

/** How many rows to look at: enough to see a mix, cheap on large files. */
const SAMPLE_ROWS = 1000;

/**
 * The geometry type of a table, from a sample of its rows. Within one family
 * (point, line, polygon) a mix of single and multi gives the multi type. Across
 * families the most common family wins, since a style draws one kind per layer.
 * Undefined when no row has a readable geometry.
 */
export function sampleGeometryType(db: SqlDb, table: string, column: string): GeometryType | undefined {
  const col = `"${column.replace(/"/g, '""')}"`;
  const tbl = `"${table.replace(/"/g, '""')}"`;
  let res;
  try {
    // substr keeps big polygons out of memory: header (≤ 72 bytes) + WKB type.
    res = db.exec(`SELECT substr(${col}, 1, 80) FROM ${tbl} WHERE ${col} IS NOT NULL LIMIT ${SAMPLE_ROWS}`);
  } catch {
    return undefined;
  }
  const values = res[0]?.values ?? [];

  const family = new Map<number, { count: number; multi: boolean }>();
  let collections = 0;
  for (const [v] of values) {
    if (!(v instanceof Uint8Array)) continue;
    const t = wkbBaseType(v);
    if (t === undefined) continue;
    if (t === 7) { collections++; continue; }
    const f = t > 3 ? t - 3 : t;
    const entry = family.get(f) ?? { count: 0, multi: false };
    entry.count++;
    entry.multi ||= t > 3;
    family.set(f, entry);
  }

  let best: [number, { count: number; multi: boolean }] | undefined;
  for (const e of family) if (!best || e[1].count > best[1].count) best = e;
  if (best) return (best[1].multi ? MULTI : SINGLE)[best[0]];
  return collections > 0 ? "GeometryCollection" : undefined;
}
