import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

// Loads <repo root>/.env locally. On Vercel the dashboard variables are used instead.
if (!process.env.VERCEL) { 
  dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
}

const blankToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;
const optional = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess(blankToUndefined, s.optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(4000),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: optional(z.string()),
  JWT_SECRET: optional(z.string().min(32, "JWT_SECRET must be at least 32 characters")),
  RESEND_API_KEY: optional(z.string().min(1)),
  RESEND_FROM_EMAIL: optional(z.string().email()),
  PAYSTACK_SECRET_KEY: optional(z.string().min(1)),
  STRIPE_SECRET_KEY: optional(z.string().min(1)),
  STRIPE_WEBHOOK_SECRET: optional(z.string().min(1)),
  CLOUDINARY_CLOUD_NAME: optional(z.string().min(1)),
  CLOUDINARY_API_KEY: optional(z.string().min(1)),
  CLOUDINARY_API_SECRET: optional(z.string().min(1)),
  ADMIN_EMAIL: optional(z.string().email()),
  ADMIN_PASSWORD: optional(z.string()),
  ADMIN_NAME: optional(z.string()),
});

export const env = schema.superRefine((values, context) => {
  if (values.RESEND_API_KEY && !values.RESEND_FROM_EMAIL) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["RESEND_FROM_EMAIL"],
      message: "RESEND_FROM_EMAIL is required when RESEND_API_KEY is set.",
    });
  }
  const cloudinaryConfiguration = [
    values.CLOUDINARY_CLOUD_NAME,
    values.CLOUDINARY_API_KEY,
    values.CLOUDINARY_API_SECRET,
  ];
  if (cloudinaryConfiguration.some(Boolean) && !cloudinaryConfiguration.every(Boolean)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["CLOUDINARY_CLOUD_NAME"],
      message: "All Cloudinary variables are required when course-file storage is configured.",
    });
  }
}).parse(process.env);