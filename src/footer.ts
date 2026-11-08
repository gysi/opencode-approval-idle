import type { Context } from "@opencode/plugin/tui/context";
import { RGBA } from "@opentui/core";
import { jsx } from "@opentui/solid/jsx-runtime";

/** Passive themed badge; it is not an approval button. */
export function footerHint(theme: Context["theme"]) {
  const warning = theme.text.feedback.warning.base;
  const base = theme.background.base;
  const badge = RGBA.fromValues(
    base.r + (warning.r - base.r) * 0.12,
    base.g + (warning.g - base.g) * 0.12,
    base.b + (warning.b - base.b) * 0.12,
    1,
  );

  return jsx("box", {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 2,
    flexShrink: 1,
    minWidth: 0,
    children: [
      jsx("text", {
        fg: warning,
        bg: badge,
        wrapMode: "none",
        flexShrink: 0,
        children: " △ Approval waiting ",
      }),
      jsx("text", {
        fg: theme.text.muted,
        wrapMode: "none",
        truncate: true,
        flexShrink: 1,
        minWidth: 0,
        children: "send or clear your draft",
      }),
    ],
  });
}
