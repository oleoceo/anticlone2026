import nodemailer from "nodemailer";

export const recipient = "owner@example.test";

export function sendLocal(
  port: number,
  message: { messageId: string; subject: string; text: string },
) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new RangeError("Invalid SMTP port");
  return nodemailer
    .createTransport({
      host: "127.0.0.1",
      port,
      secure: false,
      ignoreTLS: true,
      name: "worker.example.test",
      ...(message.messageId.startsWith("<probe-")
        ? {
            connectionTimeout: 3000,
            greetingTimeout: 3000,
            socketTimeout: 5000,
          }
        : {}),
    })
    .sendMail({
      ...message,
      from: "worker@example.test",
      to: recipient,
      textEncoding: "base64",
    });
}

export function localReceipt(raw: string) {
  const headers = raw.split(/\r?\n\r?\n/, 1)[0];
  const match = headers.match(
    /^Message-ID: <(probe-)?([a-f0-9-]{36})@example\.test>\r?$/im,
  );
  if (!match) return null;
  return { test: !!match[1], id: match[2] };
}
