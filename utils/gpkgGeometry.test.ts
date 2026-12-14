import { describe, expect, it } from "vitest";
import { isGenericGeometryType, sampleGeometryType, wkbBaseType } from "./gpkgGeometry";

/**
 * A GeoPackage geometry blob: "GP", version 0, flags, srs_id, optional XY
 * envelope, then WKB with the given type and a dummy coordinate body.
 */
function gpkgBlob(wkbType: number, opts: { envelope?: boolean; bigEndian?: boolean; empty?: boolean } = {}): Uint8Array {
  const envelope = opts.envelope ? 32 : 0;
  const bytes = new Uint8Array(8 + envelope + 5 + 16);
  const view = new DataView(bytes.buffer);
  bytes.set([0x47, 0x50, 0x00]);
  bytes[3] = (opts.envelope ? 0x02 : 0) | (opts.empty ? 0x10 : 0) | 0x01;
  view.setInt32(4, 25833, true);
  const at = 8 + envelope;
  bytes[at] = opts.bigEndian ? 0 : 1;
  view.setUint32(at + 1, wkbType, !opts.bigEndian);
  return bytes;
}

/**
 * Stands in for sql.js (loaded from the CDN in the app, not installed): answers
 * the sampling query for table "Museums" with the given blobs plus a NULL row.
 */
function tableWith(blobs: Uint8Array[]) {
  return {
    exec(sql: string) {
      if (!sql.includes('FROM "Museums"')) throw new Error("no such table");
      return [{ columns: ["g"], values: [...blobs.map((b) => [b]), [null]] }];
    },
  };
}

describe("isGenericGeometryType", () => {
  it("treats GEOMETRY and unknown names as generic", () => {
    expect(isGenericGeometryType("GEOMETRY")).toBe(true);
    expect(isGenericGeometryType("geometry")).toBe(true);
    expect(isGenericGeometryType("")).toBe(true);
    expect(isGenericGeometryType("POINT")).toBe(false);
    expect(isGenericGeometryType("MULTIPOLYGON")).toBe(false);
    expect(isGenericGeometryType("GEOMETRYCOLLECTION")).toBe(false);
  });
});

describe("wkbBaseType", () => {
  it("reads the type with and without an envelope, in both byte orders", () => {
    expect(wkbBaseType(gpkgBlob(1))).toBe(1);
    expect(wkbBaseType(gpkgBlob(6, { envelope: true }))).toBe(6);
    expect(wkbBaseType(gpkgBlob(2, { bigEndian: true }))).toBe(2);
  });

  it("strips ISO Z/M and EWKB flags", () => {
    expect(wkbBaseType(gpkgBlob(1001))).toBe(1);
    expect(wkbBaseType(gpkgBlob(3006))).toBe(6);
    expect(wkbBaseType(gpkgBlob(0x80000003))).toBe(3);
  });

  it("returns undefined for empty or foreign blobs", () => {
    expect(wkbBaseType(gpkgBlob(1, { empty: true }))).toBeUndefined();
    expect(wkbBaseType(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))).toBeUndefined();
  });
});

describe("sampleGeometryType", () => {
  it("finds points in a GEOMETRY column", () => {
    expect(sampleGeometryType(tableWith([gpkgBlob(1), gpkgBlob(1)]), "Museums", "geom")).toBe("Point");
  });

  it("gives the multi type when single and multi are mixed", () => {
    expect(sampleGeometryType(tableWith([gpkgBlob(3), gpkgBlob(6, { envelope: true })]), "Museums", "geom")).toBe("MultiPolygon");
  });

  it("takes the most common family across families", () => {
    expect(sampleGeometryType(tableWith([gpkgBlob(2), gpkgBlob(2), gpkgBlob(1)]), "Museums", "geom")).toBe("LineString");
  });

  it("returns undefined when no row has a readable geometry", () => {
    expect(sampleGeometryType(tableWith([]), "Museums", "geom")).toBeUndefined();
    expect(sampleGeometryType(tableWith([]), "NoSuchTable", "geom")).toBeUndefined();
  });
});
