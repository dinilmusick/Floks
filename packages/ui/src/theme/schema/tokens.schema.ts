import { z } from 'zod';

const ComponentTokenGroup = {
  button: z.object({
    ghostHoverBg: z.string().optional(),
    hoverTransform: z.string().optional(),
    activeTransform: z.string().optional(),
    focusRingColor: z.string().optional(),
    focusRingWidth: z.string().optional(),
    focusRingOffset: z.string().optional(),
    disabledOpacity: z.string().optional(),
    transitionDuration: z.string().optional()
  }).optional(),
  field: z.object({
    focusBorderColor: z.string().optional(),
    focusRingColor: z.string().optional()
  }).optional(),
  surface: z.object({
    subtleBg: z.string().optional(),
    transitionDuration: z.string().optional()
  }).optional(),
  badge: z.object({ radius: z.string().optional() }).optional(),
  toggle: z.object({
    width: z.string().optional(),
    height: z.string().optional(),
    radius: z.string().optional(),
    thumbSize: z.string().optional(),
    thumbOffset: z.string().optional(),
    thumbCheckedOffset: z.string().optional(),
    transitionDuration: z.string().optional()
  }).optional(),
  constellation: z.object({
    groupGap: z.string().optional(),
    groupPadding: z.string().optional(),
    groupBg: z.string().optional(),
    groupBorder: z.string().optional(),
    groupRadius: z.string().optional(),
    groupShadow: z.string().optional(),
    starGap: z.string().optional(),
    starContentGap: z.string().optional(),
    starMinWidth: z.string().optional(),
    starMinHeight: z.string().optional(),
    starPadding: z.string().optional(),
    starText: z.string().optional(),
    starBg: z.string().optional(),
    starBorder: z.string().optional(),
    starRadius: z.string().optional(),
    starShadow: z.string().optional(),
    starHoverBg: z.string().optional(),
    starHoverBorder: z.string().optional(),
    starHoverOffset: z.string().optional(),
    starSelectedBorder: z.string().optional(),
    starSelectedShadow: z.string().optional(),
    starIconSize: z.string().optional(),
    starLabelWeight: z.string().optional(),
    starMetaSize: z.string().optional()
  }).optional()
};

export const SkipoSemanticTokensSchema = z.object({
  bg: z.object({
    canvas: z.string(),
    surface: z.string(),
    surfaceHover: z.string(),
    blur: z.string()
  }),
  text: z.object({
    primary: z.string(),
    muted: z.string(),
    inverse: z.string()
  }),
  accent: z.object({
    primary: z.string(),
    fg: z.string(),
    glow: z.string(),
    hover: z.string().optional()
  }),
  border: z.object({
    color: z.string(),
    input: z.string(),
    style: z.string()
  }),
  radius: z.object({
    base: z.string(),
    sm: z.string(),
    lg: z.string().optional()
  }),
  shadow: z.object({
    card: z.string(),
    cardHover: z.string(),
    btn: z.string(),
    btnHover: z.string(),
    btnActive: z.string()
  }),
  font: z.object({
    sans: z.string(),
    mono: z.string()
  }),
  status: z.object({
    success: z.string(),
    successFg: z.string(),
    warning: z.string(),
    warningFg: z.string(),
    danger: z.string(),
    dangerFg: z.string(),
    info: z.string(),
    infoFg: z.string()
  }),
  shell: z.object({
    topToolbarHeight: z.string(),
    topToolbarBg: z.string(),
    bottomStripHeight: z.string(),
    bottomStripBg: z.string(),
    inspectionTextTranslucent: z.string()
  }),
  components: z.object(ComponentTokenGroup).optional()
});

export type SkipoSemanticTokens = z.infer<typeof SkipoSemanticTokensSchema>;
