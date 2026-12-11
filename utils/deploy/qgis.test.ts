import { describe, it, expect } from 'vitest';
import { buildSpatialRefSys, generateQgisProject, zoomToScale, CRS_DEFINITIONS } from './qgis';
import type { DataModel, Layer } from '../../types';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

let _id = 0;
const uid = () => `qg-${++_id}`;

const makeLayer = (name: string, overrides: Partial<Layer> = {}): Layer => ({
  id: uid(),
  name,
  description: '',
  properties: [],
  geometryType: 'Polygon',
  geometryColumnName: 'geom',
  style: { type: 'simple', simpleColor: '#3b82f6', fillOpacity: 0.5 } as any,
  ...overrides,
});

const makeModel = (overrides: Partial<DataModel> = {}): DataModel => ({
  id: uid(),
  name: 'Test Model',
  namespace: 'test',
  description: '',
  version: '1.0.0',
  layers: [makeLayer('Roads')],
  sharedTypes: [],
  sharedEnums: [],
  crs: 'EPSG:4326',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

// ---------------------------------------------------------------------------
// buildSpatialRefSys
// ---------------------------------------------------------------------------

describe('buildSpatialRefSys', () => {
  it('known CRS EPSG:25833 includes correct srid', () => {
    const xml = buildSpatialRefSys('EPSG:25833');
    expect(xml).toContain('<srid>25833</srid>');
  });

  it('known CRS EPSG:25833 includes proj4 string', () => {
    const xml = buildSpatialRefSys('EPSG:25833');
    expect(xml).toContain('+proj=utm +zone=33');
  });

  it('known CRS EPSG:25833 has geographicflag false (projected)', () => {
    const xml = buildSpatialRefSys('EPSG:25833');
    expect(xml).toContain('<geographicflag>false</geographicflag>');
  });

  it('known geographic CRS EPSG:4326 has geographicflag true', () => {
    const xml = buildSpatialRefSys('EPSG:4326');
    expect(xml).toContain('<geographicflag>true</geographicflag>');
  });

  it('all known CRS definitions produce valid XML blocks', () => {
    for (const crs of Object.keys(CRS_DEFINITIONS)) {
      const xml = buildSpatialRefSys(crs);
      expect(xml).toContain('<authid>');
      expect(xml).toContain('<srid>');
    }
  });

  it('unknown CRS falls back to srid extracted from authid', () => {
    const xml = buildSpatialRefSys('EPSG:99999');
    expect(xml).toContain('<authid>EPSG:99999</authid>');
    expect(xml).toContain('<srid>99999</srid>');
  });

  it('unknown CRS without colon uses 0 as srid', () => {
    const xml = buildSpatialRefSys('CUSTOM');
    expect(xml).toContain('<srid>0</srid>');
  });
});

// ---------------------------------------------------------------------------
// generateQgisProject
// ---------------------------------------------------------------------------

describe('generateQgisProject', () => {
  it('returns a string containing a QGIS root element', () => {
    const xml = generateQgisProject(makeModel());
    expect(xml).toContain('<qgis');
  });

  it('contains one maplayer per non-None geometry layer', () => {
    const model = makeModel({
      layers: [makeLayer('Roads'), makeLayer('Buildings')],
    });
    const xml = generateQgisProject(model);
    const count = (xml.match(/<maplayer/g) || []).length;
    expect(count).toBe(2);
  });

  it('excludes layers with geometryType None', () => {
    const model = makeModel({
      layers: [makeLayer('Roads'), makeLayer('Meta', { geometryType: 'None' })],
    });
    const xml = generateQgisProject(model);
    const count = (xml.match(/<maplayer/g) || []).length;
    expect(count).toBe(1);
  });

  it('datasource path uses toTableName(layer.name) + .fgb', () => {
    const model = makeModel({ layers: [makeLayer('My Roads Layer')] });
    const xml = generateQgisProject(model);
    // After the fix: toTableName("My Roads Layer") === "my_roads_layer"
    expect(xml).toContain('/data/my_roads_layer.fgb');
  });

  it('WMS CRS list contains model CRS', () => {
    const model = makeModel({ crs: 'EPSG:25833' });
    const xml = generateQgisProject(model);
    expect(xml).toContain('<value>EPSG:25833</value>');
  });

  it('WMS CRS list always contains EPSG:4326', () => {
    const xml = generateQgisProject(makeModel());
    expect(xml).toContain('<value>EPSG:4326</value>');
  });

  it('WMS CRS list always contains CRS:84', () => {
    const xml = generateQgisProject(makeModel());
    expect(xml).toContain('<value>CRS:84</value>');
  });

  it('layer name with double spaces uses squeezed toTableName (bug fix verification)', () => {
    const model = makeModel({ layers: [makeLayer('A  B')] });
    const xml = generateQgisProject(model);
    // After fix: toTableName("A  B") === "a_b", NOT "a__b"
    expect(xml).toContain('/data/a_b.fgb');
    expect(xml).not.toContain('/data/a__b.fgb');
  });
});

// ---------------------------------------------------------------------------
// Zoom ranges and graduated styles (shared with Waystones Cloud's generator)
// ---------------------------------------------------------------------------

describe('generateQgisProject: zoom ranges', () => {
  it('converts zoom to scale the way QGIS converts scale to zoom', () => {
    // QgsVectorTileUtils::scaleToZoom(s) = log2(559082264.0287178 / s) - 1
    for (const z of [0, 5, 12.5]) expect(Math.log2(559082264.0287178 / zoomToScale(z)) - 1).toBeCloseTo(z, 9);
  });

  it('writes no scale range when the style has none', () => {
    expect(generateQgisProject(makeModel())).toContain('hasScaleBasedVisibilityFlag="0" minScale="0" maxScale="0"');
  });

  it('writes the layer zoom range as minScale/maxScale', () => {
    const xml = generateQgisProject(makeModel({
      layers: [makeLayer('Rivers', { style: { type: 'simple', simpleColor: '#00f', minZoom: 8, maxZoom: 16 } as any })],
    }));
    expect(xml).toContain(`hasScaleBasedVisibilityFlag="1" minScale="${zoomToScale(8)}" maxScale="${zoomToScale(16)}"`);
  });

  it('keeps the label zoom range inside the layer range (scaleMin = zoomed-in limit)', () => {
    const xml = generateQgisProject(makeModel({
      layers: [makeLayer('Rivers', {
        properties: [{ id: 'p', name: 'name' } as any],
        style: {
          type: 'simple', simpleColor: '#00f', minZoom: 8, maxZoom: 16,
          labelSettings: { enabled: true, propertyId: 'p', fontSize: 10, color: '#000', fontFamily: 'Arial', haloEnabled: false, haloSize: 1, haloColor: '#fff', minZoom: 12 },
        } as any,
      })],
    }));
    expect(xml).toContain('scaleVisibility="1"');
    expect(xml).toContain(`scaleMin="${zoomToScale(16)}"`);
    expect(xml).toContain(`scaleMax="${zoomToScale(12)}"`);
  });
});

describe('generateQgisProject: graduated styles', () => {
  it('writes a graduatedSymbol renderer with ranges in ascending order and a symbol each', () => {
    const xml = generateQgisProject(makeModel({
      layers: [makeLayer('Population', {
        properties: [{ id: 'p-pop', name: 'population' } as any],
        style: {
          type: 'graduated', simpleColor: '#eee', propertyId: 'p-pop',
          graduatedClasses: [
            { lower: 1000, upper: 100000, color: '#b91c1c', label: 'Large & busy' },
            { lower: 0, upper: 1000, color: '#fca5a5' },
          ],
        } as any,
      })],
    }));
    expect(xml).toContain('<renderer-v2 attr="population" type="graduatedSymbol"');
    const ranges = [...xml.matchAll(/<range render="true" symbol="(\d)" lower="([^"]+)" upper="([^"]+)" label="([^"]+)"\/>/g)].map(m => m.slice(1));
    expect(ranges).toEqual([['0', '0', '1000', '0 – 1000'], ['1', '1000', '100000', 'Large &amp; busy']]);
    expect(xml).toContain('<symbol alpha="1" type="fill" name="1">');
  });

  it('falls back to a single symbol when a graduated style has no classes', () => {
    const xml = generateQgisProject(makeModel({
      layers: [makeLayer('P', { style: { type: 'graduated', simpleColor: '#eee', propertyId: 'x' } as any })],
    }));
    expect(xml).toContain('type="singleSymbol"');
  });
});

describe('generateQgisProject: opacity', () => {
  const alpha = (xml: string, type: string, name: string) =>
    xml.match(new RegExp(`<symbol alpha="([^"]+)" type="${type}" name="${name}">`))![1];

  it('draws points and lines with their own opacity, not the fill opacity', () => {
    const xml = generateQgisProject(makeModel({
      layers: [
        makeLayer('Sites', { geometryType: 'Point', style: { type: 'simple', simpleColor: '#00f', fillOpacity: 0.5, pointOpacity: 0.7 } as any }),
        makeLayer('Roads', { geometryType: 'LineString', style: { type: 'simple', simpleColor: '#00f', fillOpacity: 0.5, lineOpacity: 0.3 } as any }),
      ],
    }));
    expect(alpha(xml, 'marker', '0')).toBe('0.7');
    expect(alpha(xml, 'line', '0')).toBe('0.3');
  });

  it("gives a category without its own opacity the layer's", () => {
    const xml = generateQgisProject(makeModel({
      layers: [makeLayer('Sites', {
        geometryType: 'Point',
        // This generator draws categories from an inline code list.
        properties: [{ id: 'kind', name: 'kind', fieldType: { kind: 'codelist', mode: 'inline', values: [{ code: 'a', label: 'a' }, { code: 'b', label: 'b' }] } } as any],
        style: {
          type: 'categorized', simpleColor: '#00f', propertyId: 'kind', pointOpacity: 0.4,
          categorizedValues: ['a', 'b'],
          categorizedSettings: { a: { color: '#f00', pointOpacity: 0.9 }, b: { color: '#0f0' } },
        } as any,
      })],
    }));
    expect(alpha(xml, 'marker', '0')).toBe('0.9');
    expect(alpha(xml, 'marker', '1')).toBe('0.4');
  });
});

// Same case as waystones-cloud/lib/config-generators/qgis.test.ts.
describe('generateQgisProject: names and values from the data', () => {
  it('draws categories of a plain field and escapes column names and values in the XML', () => {
    const xml = generateQgisProject(makeModel({
      layers: [makeLayer('Places', {
        properties: [{ id: 'kind', name: 'Kind "A&B"', fieldType: { kind: 'primitive', baseType: 'string' } } as any],
        style: {
          type: 'categorized', simpleColor: '#00f', propertyId: 'kind',
          categorizedValues: ['Bed & Breakfast', '<none>'],
          categorizedSettings: { 'Bed & Breakfast': { color: '#f00' }, '<none>': { color: '#0f0' } },
          labelSettings: { enabled: true, propertyId: 'kind', fontSize: 10, color: '#000', fontFamily: 'Arial', haloEnabled: false, haloSize: 1, haloColor: '#fff' },
        } as any,
      })],
    }));
    expect(xml).toContain('attr="Kind &quot;A&amp;B&quot;"');
    expect(xml).toContain('value="Bed &amp; Breakfast" label="Bed &amp; Breakfast"');
    expect(xml).toContain('value="&lt;none&gt;"');
    expect(xml).toContain('fieldName="Kind &quot;A&amp;B&quot;"');
  });
});

describe('generateQgisProject: metadata for GetCapabilities', () => {
  it('writes the layer title, abstract and keywords, escaped', () => {
    const xml = generateQgisProject(makeModel({
      layers: [makeLayer('roads', { title: 'Roads & paths', description: 'All <public> roads', keywords: ['transport', 'A&B'] })],
    }));
    expect(xml).toContain('<title>Roads &amp; paths</title>');
    expect(xml).toContain('<abstract>All &lt;public&gt; roads</abstract>');
    expect(xml).toContain('<keywordList><value>transport</value><value>A&amp;B</value></keywordList>');
  });

  it('falls back to the layer name and leaves out empty metadata', () => {
    const xml = generateQgisProject(makeModel());
    expect(xml).toContain('<title>Roads</title>');
    expect(xml).not.toContain('<abstract>');
    expect(xml).not.toContain('<keywordList>');
    expect(xml).not.toContain('WMSServiceAbstract');
    expect(xml).not.toContain('WMSContactMail');
  });

  it('writes the service abstract, keywords and contact', () => {
    const xml = generateQgisProject(makeModel({
      name: 'Roads & rivers',
      description: 'City data',
      metadata: { keywords: ['roads', ' '], contactName: 'Kari', contactOrganization: 'Kommune', contactEmail: 'gis@example.org' } as any,
    }));
    expect(xml).toContain('<WMSServiceTitle type="QString">Roads &amp; rivers</WMSServiceTitle>');
    expect(xml).toContain('projectname="Roads &amp; rivers"');
    expect(xml).toContain('<WMSServiceAbstract type="QString">City data</WMSServiceAbstract>');
    expect(xml).toMatch(/<WMSKeywordList type="QStringList">\s*<value>roads<\/value>\s*<\/WMSKeywordList>/);
    expect(xml).toContain('<WMSContactPerson type="QString">Kari</WMSContactPerson>');
    expect(xml).toContain('<WMSContactOrganization type="QString">Kommune</WMSContactOrganization>');
    expect(xml).toContain('<WMSContactMail type="QString">gis@example.org</WMSContactMail>');
  });
});
