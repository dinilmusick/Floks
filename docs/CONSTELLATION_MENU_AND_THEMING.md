# ConstellationMenu and canonical component theming

## ConstellationMenu

`ConstellationMenu` is a grouped navigation component. A constellation is a named group and each star is a selectable destination. The data model is independent of the visual treatment, so applications can later add spatial, orbital, or decorative presentation without changing navigation data.

```tsx
import { ConstellationMenu } from '@ultrst-armada/floks/ui/constellation';

const constellations = [
  {
    id: 'workspace',
    label: 'Workspace',
    description: 'Application areas',
    stars: [
      { id: 'hydra', label: 'Hydra', description: 'Storage and backups' },
      { id: 'terra', label: 'Terra', description: 'Compute and environments' },
    ],
  },
];

<ConstellationMenu
  title="Explore ATAX"
  constellations={constellations}
  selectedStarId="hydra"
  onSelect={(star, constellation) => openDestination(star.id, constellation.id)}
/>;
```

The component supports disabled destinations, selected state, custom star rendering, empty state, and optional constellation-level actions. It intentionally does not prescribe a space background, meteor animation, or starfield layout; those are visual treatments to be layered on after the interaction and theme contracts are stable.

## Canonical component families

Floks exposes one canonical theme family for each shared primitive category:

- `button`: one BaseButton implementation with visual variants as props.
- `field`: shared field tokens for input, textarea, and select primitives.
- `surface`: shared surface tokens for cards, panels, dialogs, and drawers.
- `badge` and `toggle`: their own canonical primitive families.

Legacy theme element IDs remain in the registry as variant contracts and inherit their parent family when the theme pack does not provide a more specific style. This preserves existing theme packs while allowing new consumers to theme the shared family once.

## Theme application

Global semantic tokens are applied at the theme root. Element-specific CSS variables, styles, effects, and assets are applied only to elements marked with `data-skipo-theme-element`. An element override therefore does not leak CSS variables into unrelated component instances.

Theme packs may define optional `tokens.components` groups for button, field, surface, badge, toggle, and constellation-specific styling. Existing packs remain valid because the component token group is optional; the default dark and light packs provide initial values.

## Package exports

- `@ultrst-armada/floks/ui/constellation`
- `@floks/ui/constellation`
- `@ultrst-armada/floks/ui` (also exports ConstellationMenu)

The package build includes the component entry and its stylesheet.
