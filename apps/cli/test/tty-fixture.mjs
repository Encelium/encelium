// Give a subprocess a deterministic terminal size while the test drives its keyboard.
for (const stream of [process.stdin, process.stdout, process.stderr]) {
  Object.defineProperty(stream, "isTTY", { value: true });
}
Object.assign(process.stderr, { columns: 110, rows: 26 });
process.stdin.setRawMode = () => process.stdin;
