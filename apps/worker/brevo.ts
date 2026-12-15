import nodemailer from "nodemailer";

export function brevoTransport(env: NodeJS.ProcessEnv) {
  const {
    SMTP_USER: user,
    SMTP_PASSWORD: pass,
    SMTP_FROM: from,
    SMTP_TO: to,
  } = env;
  const mailbox = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  if (
    env.SMTP_HOST !== "smtp-relay.brevo.com" ||
    env.SMTP_PORT !== "587" ||
    env.SMTP_REQUIRE_TLS !== "true" ||
    !user ||
    !pass?.trim() ||
    !from ||
    !to ||
    !mailbox.test(from) ||
    !mailbox.test(to)
  )
    throw Error("Configuração SMTP inválida");
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: 587,
    secure: false,
    requireTLS: true,
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    to,
    domain: from.split("@")[1],
    send: (message: { messageId: string; subject: string; text: string }) =>
      transport.sendMail({ ...message, from, to }),
  };
}
export type BrevoTransport = ReturnType<typeof brevoTransport>;
