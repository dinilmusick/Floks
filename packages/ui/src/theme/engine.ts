import type {
  AppThemeSocket,
  ModularThemePack,
  ThemeApplicationState,
  UIElementThemeValue
} from './types.js';
import { mapSemanticTokensToCssVars } from './tokenMapper.js';
import { resolveTypographyCascade } from './schema/cascade.js';
import { centralLedger } from './elements.js';
import { validateModularThemePack } from './schema/themePack.schema.js';

const appliedElementProperties = new WeakMap<HTMLElement, Set<string>>();
const appliedRootProperties = new WeakMap<HTMLElement, Set<string>>();

function toCssPropertyName(property: string): string {
  return property.startsWith('--') ? property : property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function elementValueToCssVariables(value: UIElementThemeValue): Record<string, string> {
  const vars: Record<string, string> = { ...(value.cssVars ?? {}) };
  const effects = value.effects;
  if (effects) {
    if (effects.animation) vars['--skipo-element-animation'] = effects.animation;
    if (effects.transition) vars['--skipo-element-transition'] = effects.transition;
    if (effects.glow) vars['--skipo-element-glow'] = effects.glow;
    if (effects.filter) vars['--skipo-element-filter'] = effects.filter;
    if (effects.transformHover) vars['--skipo-element-transform-hover'] = effects.transformHover;
  }
  const assets = value.assets;
  if (assets) {
    if (assets.wallpaper) vars['--skipo-element-wallpaper'] = assets.wallpaper;
    if (assets.overlayImage) vars['--skipo-element-overlay-image'] = assets.overlayImage;
    if (assets.texture) vars['--skipo-element-texture'] = assets.texture;
    if (assets.iconGlyph) vars['--skipo-element-icon-glyph'] = assets.iconGlyph;
    if (assets.mediaUrl) vars['--skipo-element-media-url'] = assets.mediaUrl;
  }
  return vars;
}

function applyScopedValue(target: HTMLElement, value: UIElementThemeValue): void {
  const previous = appliedElementProperties.get(target) ?? new Set<string>();
  const next = new Set<string>();
  const variables = elementValueToCssVariables(value);
  for (const [name, raw] of Object.entries(variables)) {
    target.style.setProperty(name, raw);
    next.add(name);
  }
  for (const [name, raw] of Object.entries(value.styles ?? {})) {
    const property = toCssPropertyName(name);
    target.style.setProperty(property, String(raw));
    next.add(property);
  }
  for (const name of previous) {
    if (!next.has(name)) target.style.removeProperty(name);
  }
  appliedElementProperties.set(target, next);
}

export class ThemeEngine {
  private socket: AppThemeSocket;
  private packs = new Map<string, ModularThemePack>();
  private activeBasePackId: string;
  private activeMode: 'dark' | 'light' = 'dark';
  private elementOverrides = new Map<string, string>();
  private listeners = new Set<(state: ThemeApplicationState) => void>();

  constructor(
    socket: AppThemeSocket,
    initialPacks: ModularThemePack[] = [],
    initialMode: 'dark' | 'light' = 'dark'
  ) {
    this.socket = socket;
    for (const pack of initialPacks) this.registerThemePack(pack);
    this.activeBasePackId = socket.defaultThemePackId || initialPacks[0]?.metadata.id || '';
    this.activeMode = initialMode;
    if (this.activeBasePackId && !this.packs.has(this.activeBasePackId)) {
      throw new Error(`Default theme pack "${this.activeBasePackId}" is not registered.`);
    }
  }

  public registerThemePack(pack: ModularThemePack): void {
    const validated = validateModularThemePack(pack);
    this.packs.set(validated.metadata.id, validated);
  }
  public getThemePack(packId: string): ModularThemePack | undefined { return this.packs.get(packId); }
  public getAllThemePacks(): ModularThemePack[] { return Array.from(this.packs.values()); }
  public getSocket(): AppThemeSocket { return this.socket; }
  public getActiveBasePackId(): string { return this.activeBasePackId; }
  public getMode(): 'dark' | 'light' { return this.activeMode; }

  public setBaseThemePack(packId: string): void {
    if (!this.packs.has(packId)) throw new Error(`Theme pack "${packId}" is not registered.`);
    this.activeBasePackId = packId;
    this.notify();
    this.applyToDOM();
  }

  public setMode(mode: 'dark' | 'light'): void {
    if (this.activeMode === mode) return;
    this.activeMode = mode;
    this.notify();
    this.applyToDOM();
  }

  public toggleMode(): 'dark' | 'light' {
    this.activeMode = this.activeMode === 'dark' ? 'light' : 'dark';
    this.notify();
    this.applyToDOM();
    return this.activeMode;
  }

  public setElementOverride(elementId: string, packId: string): void {
    if (!this.socket.elementIds.includes(elementId)) {
      throw new Error(`Element "${elementId}" is not part of app socket "${this.socket.appId}".`);
    }
    if (!this.packs.has(packId)) throw new Error(`Theme pack "${packId}" is not registered.`);
    this.elementOverrides.set(elementId, packId);
    this.notify();
    this.applyToDOM();
  }

  public clearElementOverride(elementId: string): void {
    this.elementOverrides.delete(elementId);
    this.notify();
    this.applyToDOM();
  }

  public clearAllOverrides(): void {
    this.elementOverrides.clear();
    this.notify();
    this.applyToDOM();
  }

  public batchSetElementOverrides(overrides: Record<string, string>): void {
    for (const [elementId, packId] of Object.entries(overrides)) {
      if (!this.socket.elementIds.includes(elementId)) {
        throw new Error(`Element "${elementId}" is not part of app socket "${this.socket.appId}".`);
      }
      if (!this.packs.has(packId)) throw new Error(`Theme pack "${packId}" is not registered.`);
    }
    for (const [elementId, packId] of Object.entries(overrides)) {
      this.elementOverrides.set(elementId, packId);
    }
    this.notify();
    this.applyToDOM();
  }

  public getElementOverrides(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [elementId, packId] of this.elementOverrides.entries()) result[elementId] = packId;
    return result;
  }

  public resolveElementTheme(elementId: string): {
    appliedPackId: string;
    appliedVariant: 'dark' | 'light';
    isOverridden: boolean;
    isFallback: boolean;
    value: UIElementThemeValue;
  } {
    const parentId = centralLedger.get(elementId)?.parentId;
    const elementOverridePackId = this.elementOverrides.get(elementId);
    const familyOverridePackId = parentId ? this.elementOverrides.get(parentId) : undefined;
    const targetPackId = elementOverridePackId || familyOverridePackId || this.activeBasePackId;
    const isOverridden = Boolean(elementOverridePackId || familyOverridePackId);

    const mergeValues = (parent?: UIElementThemeValue, own?: UIElementThemeValue): UIElementThemeValue => ({
      cssVars: { ...(parent?.cssVars ?? {}), ...(own?.cssVars ?? {}) },
      styles: { ...(parent?.styles ?? {}), ...(own?.styles ?? {}) },
      effects: { ...(parent?.effects ?? {}), ...(own?.effects ?? {}) },
      assets: { ...(parent?.assets ?? {}), ...(own?.assets ?? {}) },
    });
    const resolveFromPack = (packId: string): UIElementThemeValue | undefined => {
      const pack = this.packs.get(packId);
      if (!pack) return undefined;
      const variantStyles = pack.variants?.[this.activeMode]?.elementStyles ?? {};
      const own = variantStyles[elementId] ?? pack.elementStyles?.[elementId];
      const parent = parentId
        ? (variantStyles[parentId] ?? pack.elementStyles?.[parentId])
        : undefined;
      if (!own && !parent) return undefined;
      return mergeValues(parent, own);
    };

    const candidatePackIds = [
      elementOverridePackId,
      familyOverridePackId,
      this.activeBasePackId,
    ].filter((id, index, all): id is string => Boolean(id) && all.indexOf(id) === index);

    for (const packId of candidatePackIds) {
      const value = resolveFromPack(packId);
      if (value) {
        return {
          appliedPackId: packId,
          appliedVariant: this.activeMode,
          isOverridden: packId === elementOverridePackId || packId === familyOverridePackId,
          isFallback: false,
          value,
        };
      }
    }

    const fallback = this.socket.elementDefaults?.[elementId] || {};
    return {
      appliedPackId: targetPackId,
      appliedVariant: this.activeMode,
      isOverridden,
      isFallback: true,
      value: fallback as UIElementThemeValue,
    };
  }

  /** Global semantic variables only. Element overrides are intentionally excluded. */
  public computeAllCssVariables(): Record<string, string> {
    const basePack = this.packs.get(this.activeBasePackId);
    const cssVars: Record<string, string> = {};
    const tokens = basePack?.variants?.[this.activeMode]?.tokens || basePack?.tokens;
    if (tokens) Object.assign(cssVars, mapSemanticTokensToCssVars(tokens));
    const typography = basePack?.variants?.[this.activeMode]?.typography || basePack?.typography;
    if (typography) {
      const resolvedTypography = resolveTypographyCascade(typography, tokens?.accent.primary);
      Object.assign(cssVars, resolvedTypography.cssVars);
    }
    return cssVars;
  }

  public computeElementCssVariables(elementId: string): Record<string, string> {
    return elementValueToCssVariables(this.resolveElementTheme(elementId).value);
  }

  /** Apply global tokens to the root and element styles only to matching scoped targets. */
  public applyToDOM(target?: HTMLElement): void {
    if (typeof document === 'undefined') return;
    const root = target || document.documentElement;
    const vars = this.computeAllCssVariables();
    const previousRoot = appliedRootProperties.get(root) ?? new Set<string>();
    const nextRoot = new Set<string>();
    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
      nextRoot.add(key);
    }
    for (const key of previousRoot) {
      if (!nextRoot.has(key)) root.style.removeProperty(key);
    }
    appliedRootProperties.set(root, nextRoot);

    root.setAttribute('data-skipo-theme-id', this.activeBasePackId);
    root.setAttribute('data-skipo-theme-mode', this.activeMode);
    root.setAttribute('data-theme', this.activeMode);
    root.setAttribute('data-skipo-overrides-count', String(this.elementOverrides.size));
    if (this.activeMode === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');

    const scopedTargets = Array.from(root.querySelectorAll<HTMLElement>('[data-skipo-theme-element]'));
    if (root.hasAttribute('data-skipo-theme-element')) scopedTargets.unshift(root);
    const seen = new Set<HTMLElement>();
    for (const element of scopedTargets) {
      const elementId = element.getAttribute('data-skipo-theme-element');
      if (!elementId || seen.has(element) || !this.socket.elementIds.includes(elementId)) continue;
      seen.add(element);
      applyScopedValue(element, this.resolveElementTheme(elementId).value);
    }
  }

  public subscribe(fn: (state: ThemeApplicationState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    const state: ThemeApplicationState = {
      activeBasePackId: this.activeBasePackId,
      activeMode: this.activeMode,
      elementOverrides: this.getElementOverrides()
    };
    for (const fn of this.listeners) fn(state);
  }
}
