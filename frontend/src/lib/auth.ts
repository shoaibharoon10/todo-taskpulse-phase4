import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "../db";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendEmail: async ({ user, url }) => {
      console.log("----------------------------------------");
      console.log(`[DEV EMAIL] To: ${user.email}`);
      console.log(`[DEV EMAIL] Subject: Verify your email address`);
      console.log(`[DEV EMAIL] Link: ${url}`);
      console.log("----------------------------------------");
    },
  },
});