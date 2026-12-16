// AAJneeti brand palette: the one place the colours are written down (Batch 2
// item 3, Dec 2026). Three things read it:
//   - tailwind.config.js imports BRAND and STATUS, so `bg-brand-crimson`,
//     `text-status-amber` and friends are classes;
//   - src/index.css restates the same values as `--brand-*` / `--status-*`
//     custom properties for inline styles and plain CSS (scripts/verify-colours.mjs
//     fails the build if the two drift apart);
//   - charts and canvases (ApexCharts, Chart.js, confetti) import the hex directly,
//     since they cannot read a class.
//
// There is no orange. The old crimson-to-orange gradient and its
// one-offs are gone; a gradient, where one is still wanted, runs crimson→dark crimson.
// Status colours (green / amber / red) are kept apart from the brand because they
// carry meaning: amber is "warning", never decoration.

export const BRAND = {
  crimson: "#990010", // primary: buttons, active nav, links, the logo's colour
  "crimson-dark": "#7E1522", // hover, pressed, the far end of any gradient
  "crimson-light": "#E4566A", // crimson TEXT on dark surfaces (5:1 on #121729)
  "crimson-pale": "#F3CBD1", // light-mode hairline round a crimson chip; dark-mode gradient end
  "crimson-tint": "#fbe9ea", // light-mode chip and callout background
  navy: "#0f1424", // sidebar rail, login ink, deepest dark surface
  navy2: "#161c33", // navy lifted one step (login button, dark panels)
  ink: "#141826", // headings and body text in light mode
  mute: "#5d6478", // secondary text (5.9:1 on white)
  grey: "#8f96ad", // eyebrows, placeholders, hairline icons (not for body text)
  line: "#e3e5ee", // borders and dividers in light mode
};

export const STATUS = {
  green: "#15966A",
  amber: "#B07A14", // amber text and borders in light mode
  "amber-light": "#E9AE5C", // amber text in dark mode
  "amber-bar": "#C4802B", // amber fills: bars, gauges, segments
  red: "#990010",
};

// Dark-mode surfaces, so a chart or inline style can match the Tailwind greys
// tailwind.config.js overrides (gray-800 = card, gray-900 = page).
export const DARK = {
  page: "#0a0d18",
  card: "#121729",
  line: "#232a42",
  text: "#f9fafb",
  mute: "#9ca3af",
  navyText: "#A9C1E0", // navy-family text on dark (the navy badge's dark text)
};
