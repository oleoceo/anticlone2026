import { expect, test } from "vitest";
import { localReceipt } from "../../apps/lab/smtp.js";
test("Identifica recibos SMTP apenas pelos cabeçalhos", () => {
  const id = crypto.randomUUID();
  const alert = "Message-ID: <" + id + "@example.test>";
  const probe = "Message-ID: <probe-" + id + "@example.test>";
  expect(localReceipt(alert + "\r\n\r\n" + probe)).toEqual({ test: false, id });
  expect(localReceipt(probe + "\n\n" + alert)).toEqual({ test: true, id });
  expect(localReceipt("Subject: Test\r\n\r\n" + alert)).toBeNull();
});
