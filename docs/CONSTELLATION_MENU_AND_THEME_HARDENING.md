# Constellation Menu and Theme Engine Hardening

## Intent

Add a generic grouped-navigation primitive named `ConstellationMenu` and make Floks element-level theme overrides safe to apply. The component models groups and destinations; its visual arrangement remains theme/CSS-driven so consumers can choose circular, orbital, grid, or other constellation layouts without changing navigation data.

## Component contract

- A constellation has a stable `id`, label, optional description, and ordered stars.
- A star has a stable `id`, label, optional description/icon/metadata, and disabled state.
- Selecting a star reports both the star and its containing constellation.
- Selecting a constellation is a separate optional callback.
- The selected star is controlled by `selectedStarId`.
- Native buttons provide keyboard activation and focus semantics.
- Custom star rendering is supported without changing selection behavior.
- Empty state, disabled state, selected state, and accessible names are part of the public contract.

Public entry points:
- `@floks/ui`
- `@floks/ui/constellation`
- `@ultrst-armada/floks` (root package re-exports the UI package)

## Theme architecture rules

1. Semantic tokens define app-wide values and are applied to the theme root.
2. Component contracts define the visual slots, states, parameters, and assets expected by canonical components.
3. Components consume semantic CSS variables and component-specific variables; they do not own a second palette.
4. Element overrides are scoped to the target element. They must never be folded into document-wide variables.
5. Theme resolution remains deterministic: base pack + mode, then an explicit element override, then declared element fallback.
6. Status/coverage reporting must expose missing contract coverage rather than silently claiming a fully themed component.

The engine's `computeAllCssVariables()` returns only base theme variables. `computeElementCssVariables(elementId)` resolves an element's CSS variables independently. `applyToDOM()` applies global tokens to the root and applies element styles, effects, and assets only to elements marked with `data-skipo-theme-element="<registered-element-id>"`; it also removes properties left by a prior application on that same element. Consumers should place the marker on the actual element root that owns the override.

## Constellation styling

The component uses the `--skipo-*` semantic and component tokens. Its default CSS intentionally provides a neutral grouped layout rather than enforcing a space illustration. Theme packs can supply:
- group background, border, radius, shadow, padding, and spacing;
- star background, text, border, radius, size, gap, and shadow;
- hover, selected, disabled, focus, and reduced-motion behavior.

A future space/meteor treatment belongs in a theme pack or optional visual layer, not in the menu's data model.

## NPM release

Floks already has a main-only, manually dispatched npm release workflow at `.github/workflows/npm-release.yml`. It:
- checks out the exact main commit;
- uses npm OIDC Trusted Publishing and provenance, not a long-lived npm token;
- performs frozen install, build, typecheck, tests, and consumer checks;
- checks that the immutable package version is not already published;
- packs and independently verifies the registry tarball and SHA-512 integrity.

This PR must not publish from its feature branch. This PR sets the publishable root package to `@ultrst-armada/floks@2.0.44` and the UI workspace package to `@floks/ui@1.2.4`. After merge, dispatch the existing release workflow from `main` with `publish=true` for the exact merged commit. Verify the exact version and tarball on npm before calling the release complete. If the npm Trusted Publisher is not configured for the repository/workflow identity, the workflow should fail closed; do not add a token fallback.

## Verification acceptance

- Typecheck passes for UI and contracts packages.
- ConstellationMenu tests cover star selection, group selection, disabled state, controlled selection, and empty state.
- Build emits the root and `./constellation` entry points and declarations.
- Theme tests prove element overrides do not leak into global CSS variables and that reapplying an element theme clears stale properties.
- Contract registry validation includes `floks.constellation-menu`.
- Full CI and packed consumer tests pass.
- npm release is run only from the merged, versioned main commit and independently verified in the public registry.
