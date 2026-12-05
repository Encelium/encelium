// Samples of the desktop icon's alpha mask. Each terminal cell holds two vertical pixels.
const mark = [
  "   ▄▄██████▄▄",
  " ▄████████████▄",
  "▄█████",
  "█████████████",
  "█████████████",
  "▀█████",
  " ▀████████████▀",
  "   ▀▀██████▀▀",
];
const smallMark = [" ▄▄████▄▄", "▄███▀▀▀▀▀", "████████", "▀███▄▄▄▄▄", " ▀▀████▀▀"];

export function terminalMark(compact: boolean) {
  const rows = compact ? smallMark : mark;
  const labelRow = Math.floor((rows.length - 1) / 2);
  return rows.map((row, index) => index === labelRow ? row.padEnd(compact ? 12 : 18) + "Encelium" : row);
}
