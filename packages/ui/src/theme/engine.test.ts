import { describe, expect, it } from 'vitest';
import { ThemeEngine } from './engine.js';
import type { AppThemeSocket, ModularThemePack } from './types.js';

const socket: AppThemeSocket = {
  appId: 'test-app',
  appName: 'Test App',
  version: '1',
  elementIds: ['menu.star', 'button', 'buttonPrimary', 'field', 'inputField'],
  defaultThemePackId: 'base',
};

const basePack = {
  metadata: { id: 'base', name: 'Base', version: '1', mode: 'dark' },
  variants: {
    dark: { mode: 'dark', elementStyles: {} },
    light: { mode: 'light', elementStyles: {} },
  },
  elementStyles: {},
} as unknown as ModularThemePack;

const overridePack = {
  metadata: { id: 'override', name: 'Override', version: '1', mode: 'dark' },
  variants: {
    dark: {
      mode: 'dark',
      elementStyles: {
        'menu.star': {
          cssVars: { '--element-accent': 'purple' },
          styles: { backgroundColor: 'red' },
          effects: { glow: '0 0 4px red' },
          assets: { texture: 'url(https://example.test/texture.png)' },
        },
      },
    },
    light: { mode: 'light', elementStyles: {} },
  },
  elementStyles: {},
} as unknown as ModularThemePack;

describe('ThemeEngine element override scoping', () => {
  it('does not merge element override variables into global theme variables', () => {
    const engine = new ThemeEngine(socket, [basePack, overridePack]);
    engine.setElementOverride('menu.star', 'override');
    expect(engine.computeAllCssVariables()).not.toHaveProperty('--element-accent');
  });

  it('inherits theme values from a canonical component family parent', () => {
    const familyPack = {
      metadata: { id: 'family', name: 'Family', version: '1', mode: 'dark' },
      variants: {
        dark: { mode: 'dark', elementStyles: { button: { cssVars: { '--button-family-color': 'gold' } } } },
        light: { mode: 'light', elementStyles: {} },
      },
      elementStyles: {},
    } as unknown as ModularThemePack;
    const engine = new ThemeEngine(socket, [basePack, familyPack]);
    engine.setBaseThemePack('family');
    expect(engine.resolveElementTheme('buttonPrimary').value.cssVars?.['--button-family-color']).toBe('gold');
  });

  it('applies a family-level override to all registered child variants', () => {
    const familyOverride = {
      metadata: { id: 'family-override', name: 'Family override', version: '1', mode: 'dark' },
      variants: {
        dark: { mode: 'dark', elementStyles: { field: { cssVars: { '--field-family-accent': 'teal' } } } },
        light: { mode: 'light', elementStyles: {} },
      },
      elementStyles: {},
    } as unknown as ModularThemePack;
    const engine = new ThemeEngine(socket, [basePack, familyOverride]);
    engine.setElementOverride('field', 'family-override');
    const resolved = engine.resolveElementTheme('inputField');
    expect(resolved.value.cssVars?.['--field-family-accent']).toBe('teal');
    expect(resolved.isOverridden).toBe(true);
  });

  it('applies all element theme channels to the target and removes stale values on reapply', () => {
    const engine = new ThemeEngine(socket, [basePack, overridePack]);
    const target = document.createElement('div');
    engine.setElementOverride('menu.star', 'override');
    target.setAttribute('data-skipo-theme-element', 'menu.star');
    document.body.append(target);
    engine.applyToDOM(target);

    expect(target.style.getPropertyValue('--element-accent')).toBe('purple');
    expect(target.style.getPropertyValue('background-color')).toBe('red');
    expect(target.style.getPropertyValue('--skipo-element-glow')).toBe('0 0 4px red');
    expect(target.style.getPropertyValue('--skipo-element-texture')).toBe('url(https://example.test/texture.png)');

    engine.clearElementOverride('menu.star');
    target.setAttribute('data-skipo-theme-element', 'menu.star');
    engine.applyToDOM(target);
    expect(target.style.getPropertyValue('--element-accent')).toBe('');
    expect(target.style.getPropertyValue('background-color')).toBe('');
    expect(target.style.getPropertyValue('--skipo-element-glow')).toBe('');
    expect(target.style.getPropertyValue('--skipo-element-texture')).toBe('');
  });
});
