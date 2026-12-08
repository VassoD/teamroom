/** Yellow for overlap, violet for agents, green for working, blue for you. */
export const COLORS = {
  accent: "#F2B544",
  agent: "#A99CF2",
  overlap: "#F2B544",
  active: "#5CC49F",
  me: "#8DC2F0",
  error: "#F07178",
} as const;

export const SYMBOLS = {
  active: "●",
  idle: "○",
  agent: "◆",
  selected: "›",
  collapsed: "▸",
  shared: "!",
  calm: "✓",
} as const;

/** Narrower terminals drop the branch column and shorten agent names. */
export const NARROW_COLUMNS = 96;
