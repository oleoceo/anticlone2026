import config from "./protection-config.js";

function canonicalHttpsOrigin(value) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  return url?.protocol === "https:" && url.origin === value && url.port === "";
}

async function loadSource(name, destination) {
  const script = new URL(`/assets/${name}/v1.2.0.js`, destination);
  const source = await import(script.href);
  await source[name](config.installationId);
}

if (
  config &&
  typeof config.installationId === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    config.installationId,
  ) &&
  config.version === "1.2.0" &&
  Array.isArray(config.allowedOrigins) &&
  config.allowedOrigins.length === 2 &&
  new Set(config.allowedOrigins).size === 2 &&
  config.allowedOrigins.every(canonicalHttpsOrigin) &&
  config.allowedOrigins.includes(location.origin) &&
  canonicalHttpsOrigin(config.bootstrapOrigin) &&
  canonicalHttpsOrigin(config.legacyOrigin) &&
  config.bootstrapOrigin !== config.legacyOrigin &&
  !config.allowedOrigins.includes(config.bootstrapOrigin) &&
  !config.allowedOrigins.includes(config.legacyOrigin)
) {
  // Uma fonte indisponível não interfere com a outra nem com os CTAs.
  void Promise.allSettled([
    loadSource("bootstrap", config.bootstrapOrigin),
    loadSource("legacy", config.legacyOrigin),
  ]);
}
