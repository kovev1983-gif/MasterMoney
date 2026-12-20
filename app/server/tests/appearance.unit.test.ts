import { describe, expect, it } from 'vitest';
import { COLOR_THEME_IDS } from '@msave/shared';
import presets from '../../client/src/shared/appearance/presets.json';

function luminance(hex: string) {
  const rgb = hex.slice(1).match(/../g)!.map(v => parseInt(v, 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return rgb[0]! * .2126 + rgb[1]! * .7152 + rgb[2]! * .0722;
}
function contrast(a: string, b: string) {
  const x = luminance(a) + .05, y = luminance(b) + .05;
  return Math.max(x, y) / Math.min(x, y);
}

describe('appearance palettes', () => {
  it('includes every selectable profile theme', () => {
    expect(presets.map(p => p.id)).toEqual([...COLOR_THEME_IDS]);
  });
  for (const preset of presets) for (const mode of ['light','dark'] as const) {
    it(preset.id + ' ' + mode + ' keeps text and primary controls readable', () => {
      const p = preset[mode];
      expect(contrast(p['--text'], p['--surface'])).toBeGreaterThanOrEqual(7);
      expect(contrast(p['--on-brand'], p['--brand-ink'])).toBeGreaterThanOrEqual(4.5);
      for (const background of p['--mm-blue'].match(/#[a-f0-9]{6}/gi) ?? []) {
        expect(contrast(p['--mm-hero-ink'], background)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
