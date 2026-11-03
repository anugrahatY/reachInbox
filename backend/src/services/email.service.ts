import nodemailer, { type Transporter } from "nodemailer";
import type { Sender } from "../db/schema/senders.js";
import { decryptSmtpPassword } from "./smtp-crypto.service.js";

const transports = new Map<string, Transporter>();

function getTransport(sender: Sender): Transporter {
  const cached = transports.get(sender.id);
  if (cached) return cached;

  const transport = nodemailer.createTransport({
    host: sender.smtpHost,
    port: sender.smtpPort,
    secure: sender.smtpPort === 465,
    auth: {
      user: sender.smtpUsername,
      pass: decryptSmtpPassword(sender.smtpPasswordEncrypted),
    },
  });
  transports.set(sender.id, transport);
  return transport;
}

export async function sendEmail(
  sender: Sender,
  recipient: string,
  subject: string,
  body: string
) {
  const info = await getTransport(sender).sendMail({
    from: sender.name
      ? `"${sender.name.replace(/[\r\n"\\]/g, "")}" <${sender.email}>`
      : sender.email,
    to: recipient,
    subject,
    text: body,
  });

  console.log("Email accepted by SMTP:", info.messageId);
  return {
    messageId: info.messageId,
    previewUrl: nodemailer.getTestMessageUrl(info),
  };
}

export async function verifySMTPConnection(sender: Sender) {
  await getTransport(sender).verify();
  console.log(`SMTP connection verified for sender ${sender.id}`);
}
