import type { PublicUser } from "@yourscope/auth-core";

/** The content of an email. */
export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

/** Override any of these to use your own wording or branding. */
export interface PasswordEmails {
  verifyEmail(data: { user: PublicUser; url: string; token: string }): EmailContent;
  resetPassword(data: { user: PublicUser; url: string; token: string }): EmailContent;
  /** Sent when somebody signs up with an address that already has an account. */
  alreadyRegistered(data: { user: PublicUser }): EmailContent;
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function linkEmail(subject: string, intro: string, url: string, outro: string): EmailContent {
  const href = escapeHtml(url);
  return {
    subject,
    text: `${intro}\n\n${url}\n\n${outro}`,
    html: `<p>${intro}</p><p><a href="${href}">${href}</a></p><p>${outro}</p>`,
  };
}

export const defaultEmails: PasswordEmails = {
  verifyEmail: ({ url }) =>
    linkEmail(
      "Verify your email address",
      "Open this link to verify your email address:",
      url,
      "If you did not just create an account, do not open the link. You can ignore this email.",
    ),
  resetPassword: ({ url }) =>
    linkEmail(
      "Reset your password",
      "Open this link to choose a new password:",
      url,
      "If you did not ask for this, you can ignore this email. Your password has not changed.",
    ),
  alreadyRegistered: () => {
    const text =
      "Somebody tried to create an account with this email address, but you already have one. " +
      "If it was you, sign in or reset your password. Otherwise, you can ignore this email.";
    return { subject: "You already have an account", text, html: `<p>${text}</p>` };
  },
};
