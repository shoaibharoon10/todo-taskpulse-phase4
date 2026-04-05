import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "../db";

export const auth = betterAuth({
  // BETTER_AUTH_URL is injected at runtime via Kubernetes ConfigMap.
  // It must match the URL the browser uses to reach the frontend
  // (e.g. http://192.168.58.2:30300 in Minikube).
  // Without this, Better Auth infers its baseURL incorrectly inside the
  // container (it sees localhost:3000) and auth requests are rejected.
  baseURL: process.env.BETTER_AUTH_URL,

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

    // Fixed: Added proper TypeScript types to avoid build error
    sendEmail: async ({ user, url }: { 
      user: { email: string }; 
      url: string 
    }) => {
      console.log("----------------------------------------");
      console.log(`[DEV EMAIL] To: ${user.email}`);
      console.log(`[DEV EMAIL] Subject: Verify your email address`);
      console.log(`[DEV EMAIL] Link: ${url}`);
      console.log("----------------------------------------");
    },
  },
});