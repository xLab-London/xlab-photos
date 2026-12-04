import nodemailer from "nodemailer"
export async function sendMail(to: string, subject: string, text: string, locale: "en" | "tr" = "en") {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM) throw new Error("SMTP_URL and MAIL_FROM are required to send invitations")
  await nodemailer.createTransport(process.env.SMTP_URL).sendMail({ from: process.env.MAIL_FROM, to, subject, text, headers: {"Content-Language":locale} })
}
