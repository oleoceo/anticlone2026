export function normalizeLabOrigin(input: string): string {
  const match = /^(?:http:\/\/)?127\.0\.0\.1:([1-9][0-9]{0,4})\/?$/.exec(
    input.trim(),
  );
  if (!match || match[1] === "80" || Number(match[1]) > 65535) {
    throw new TypeError("Origem de laboratório inválida");
  }
  return `http://127.0.0.1:${match[1]}`;
}
