import { z } from "zod";

export const createMemberSchema = z.object({
  branchId: z.string().uuid("Valid branch is required").optional(),
  firstName: z.string().trim().min(2, "First name is required").max(100),
  lastName: z.string().trim().min(2, "Last name is required").max(100),
  gender: z.enum(["male", "female", "other", "prefer_not_to_say"]).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  phone: z.string().trim().min(7, "Phone number is required").max(40),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")).nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  photoUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
  referralSource: z.string().trim().max(80).optional().nullable(),
  medicalNotes: z.string().trim().max(1500).optional().nullable(),
  safetyNotes: z.string().trim().max(1500).optional().nullable(),
  agreementSigned: z.boolean().default(false),
  termsAccepted: z.boolean().refine((v) => v === true, {
    message: "Terms and conditions acceptance is required",
  }),
  privacyConsent: z.boolean().refine((v) => v === true, {
    message: "Data privacy consent is required under the Data Protection Act",
  }),
  emergencyContact: z
    .object({
      fullName: z.string().trim().min(2).max(140),
      relationship: z.string().trim().min(2).max(64),
      phone: z.string().trim().min(7).max(40),
      email: z.string().trim().email().optional().or(z.literal("")).nullable(),
    })
    .optional(),
});

export const updateMemberSchema = z.object({
  branchId: z.string().uuid().optional(),
  firstName: z.string().trim().min(2).max(100).optional(),
  lastName: z.string().trim().min(2).max(100).optional(),
  gender: z.enum(["male", "female", "other", "prefer_not_to_say"]).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  phone: z.string().trim().min(7).max(40).optional(),
  email: z.string().trim().email().optional().or(z.literal("")).nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  photoUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
  referralSource: z.string().trim().max(80).optional().nullable(),
  medicalNotes: z.string().trim().max(1500).optional().nullable(),
  safetyNotes: z.string().trim().max(1500).optional().nullable(),
  agreementSigned: z.boolean().optional(),
});

export const updateMemberStatusSchema = z.object({
  status: z.enum(["active", "expired", "frozen", "suspended", "cancelled", "pending", "archived"]),
  reason: z.string().trim().min(3, "Mandatory audit reason is required").max(300),
});

export const createEmergencyContactSchema = z.object({
  fullName: z.string().trim().min(2).max(140),
  relationship: z.string().trim().min(2).max(64),
  phone: z.string().trim().min(7).max(40),
  email: z.string().trim().email().optional().or(z.literal("")).nullable(),
  isPrimary: z.boolean().default(true),
});

export const createMemberNoteSchema = z.object({
  category: z.enum(["general", "billing", "training", "safety", "retention"]).default("general"),
  content: z.string().trim().min(2).max(2000),
  isRestricted: z.boolean().default(false),
});

export const createMemberDocumentSchema = z.object({
  documentType: z.enum(["agreement", "id_verification", "medical_clearance", "freeze_proof", "other"]),
  title: z.string().trim().min(2).max(160),
  fileUrl: z.string().trim().url("Valid document URL is required"),
});