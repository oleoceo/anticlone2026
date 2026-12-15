import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
export type LoginCheck = (input: unknown) => Promise<boolean>;

export async function configureLogin(
  env: NodeJS.ProcessEnv,
  profile: "admin" | "preview" = "admin",
): Promise<LoginCheck | undefined> {
  const synthetic = profile === "preview";
  const user = synthetic ? env.PREVIEW_USERNAME : env.ADMIN_USERNAME;
  const password = synthetic ? env.PREVIEW_PASSWORD : env.ADMIN_PASSWORD;
  if (user === undefined && password === undefined) return;
  if (
    !user ||
    !/^[a-zA-Z0-9._-]{1,64}$/.test(user) ||
    !password?.trim() ||
    (!synthetic && (password.trim().length < 16 || password === user)) ||
    Buffer.byteLength(password) > 256
  )
    throw Error("Credenciais inválidas");
  const salt = randomBytes(32);
  const hash = async (name: string, secret: string) =>
    (await derive(JSON.stringify([name, secret]), salt, 64)) as Buffer;
  const digest = await hash(user, password);
  return async (input) => {
    if (
      !input ||
      typeof input !== "object" ||
      Object.keys(input).length !== 2 ||
      !("username" in input) ||
      !("password" in input) ||
      typeof input.username !== "string" ||
      typeof input.password !== "string"
    )
      return false;
    return timingSafeEqual(digest, await hash(input.username, input.password));
  };
}
