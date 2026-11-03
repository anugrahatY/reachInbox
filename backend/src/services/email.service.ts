import dotenv from "dotenv";
import nodemailer from "nodemailer";

dotenv.config({
  path: process.env.ENV_FILE ?? "../.env",
});

const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT ?? 587);
const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;

if (!host || !user || !pass) {
  throw new Error("SMTP configuration is incomplete");
}

export const transporter = nodemailer.createTransport({
  host,
  port,
  secure: port === 465,

  auth: {
    user,
    pass,
  },
});

export async function verifySMTPConnection() {
  await transporter.verify();

  console.log("SMTP connection verified");
}

export async function sendEmail(
  recipient: string,
  subject: string,
  body: string
) {
  const info = await transporter.sendMail({
    from: `"ReachInbox Test" <${user}>`,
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