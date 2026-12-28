export function parseHttpsDestination(value: unknown): URL | null {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    !/^https:\/\/[a-z0-9.-]+(?::443)?(?:\/[a-z0-9._~/-]*)?$/i.test(value)
  )
    return null;
  // URL removes dot segments. Reject them before the operator's path changes.
  if (value.split("/").some((part) => part === "." || part === ".."))
    return null;
  const url = URL.parse(value);
  if (
    !url ||
    /^(?:[0-9]+\.){3}[0-9]+$/.test(url.hostname) ||
    url.hostname.length > 253 ||
    url.hostname.endsWith(".localhost") ||
    !url.hostname.includes(".") ||
    url.hostname
      .split(".")
      .some((p) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) ||
    url.href.length > 512
  )
    return null;
  return url;
}
