import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/lib/db";
import * as authSchema from "@/lib/db/schema/auth-schema";
import { sendEmail } from "@/lib/email";

const hasEmailProvider = Boolean(process.env.RESEND_API_KEY);

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: authSchema,
  }),
  baseURL: {
    allowedHosts: ["*"],
    fallback: process.env.BETTER_AUTH_URL,
  },
  advanced: {
    defaultCookieAttributes: {
      sameSite: "none",
      secure: true,
      partitioned: true,
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: hasEmailProvider,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your password",
        html: `<h1>Reset your password</h1><p>Click the button below to choose a new password.</p><p><a href="${url}">Reset password</a></p>`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Verify your email",
        html: `<h1>Verify your email</h1><p>Confirm your address to start uploading videos.</p><p><a href="${url}">Verify email</a></p>`,
      });
    },
  },
});

export type Session = typeof auth.$Infer.Session;
