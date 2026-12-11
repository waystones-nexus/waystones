import { describe, expect, it } from 'vitest';
import { createEmptyField, createEmptyLayer, createEmptyModel } from './factories';
import { applySampleStyle } from './sampleStyle';
import type { DataModel } from '../types';

/** The model the GeoPackage import makes from the sample: layers named by table, fields by sanitized column. */
function sampleModel(columns: Record<string, string[]>): DataModel {
  return {
    ...createEmptyModel(),
    layers: Object.entries(columns).map(([table, cols]) => ({
      ...createEmptyLayer(table),
      properties: cols.map(name => ({ ...createEmptyField(), name })),
    })),
  };
}

describe('applySampleStyle', () => {
  it("gives the sample's layers the demo's titles, styles and order", () => {
    const model = sampleModel({
      ev_charging: ['id', 'brand', 'name'],
      ferry_routes: ['id', 'motor_vehicle', 'name'],
      protected_areas: ['id', 'name', 'name_no'],
    });
    applySampleStyle(model);

    const byName = Object.fromEntries(model.layers.map(l => [l.name, l]));
    const fieldId = (layer: string, name: string) => byName[layer].properties.find(p => p.name === name)!.id;

    expect(byName.ev_charging.title).toBe('EV charging (OSM)');
    expect(byName.ev_charging.style.propertyId).toBe(fieldId('ev_charging', 'brand'));
    expect(byName.ev_charging.style.categorizedSettings?.['Tesla Supercharger']).toMatchObject({ pointIcon: 'star' });
    expect(byName.ferry_routes.style.propertyId).toBe(fieldId('ferry_routes', 'motor_vehicle'));
    expect(byName.ferry_routes.style.labelSettings).toMatchObject({ enabled: true, propertyId: fieldId('ferry_routes', 'name') });
    expect(byName.protected_areas.style).toMatchObject({ type: 'simple', hatchStyle: 'b_diagonal' });
    expect(model.renderingOrder).toEqual([byName.protected_areas.id, byName.ferry_routes.id, byName.ev_charging.id]);
  });

  it('keeps the inferred style when the classified field is missing', () => {
    const model = sampleModel({ ev_charging: ['id', 'name'] });
    const before = structuredClone(model.layers[0]);
    applySampleStyle(model);
    expect(model.layers[0].style).toEqual(before.style);
    expect(model.layers[0].title).toBe(before.title);
  });
});
