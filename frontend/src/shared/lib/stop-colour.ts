/** A colour of the theme for a stop of a gradient. Tailwind has classes for the fill and the stroke of a shape only. */
export const stopColour = (token: string) => ({ stopColor: `hsl(var(--${token}))` });
