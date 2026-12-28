// Refuse misspelled checks before an entry point can start serving or sending.
export function checkConfigOnly(): boolean {
  const args = process.argv.slice(2);
  if (args.length === 0) return false;
  if (args.length === 1 && args[0] === "--check-config") return true;
  throw Error("Argumento inválido.");
}
