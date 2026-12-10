import { describe, it, expect } from 'vitest';
import { colorRamp, equalIntervalClasses } from './graduated';

describe('equalIntervalClasses', () => {
  it('splits min..max into touching classes that end exactly at max', () => {
    const classes = equalIntervalClasses(0, 10, 3, '#000000', '#ffffff');
    expect(classes.map(c => [c.lower, c.upper])).toEqual([[0, 3.33333], [3.33333, 6.66667], [6.66667, 10]]);
  });

  it('colours the classes along the ramp, both ends included', () => {
    expect(colorRamp('#000000', '#ffffff', 3)).toEqual(['#000000', '#808080', '#ffffff']);
    expect(colorRamp('#123456', '#ffffff', 1)).toEqual(['#123456']);
  });
});
