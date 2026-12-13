import { runtime } from "../runtime/index.js";

export function bootstrap(
  installationId: string,
  endpoint: string,
  allowedOrigins: readonly string[],
): void {
  runtime(installationId, endpoint, allowedOrigins);
}
