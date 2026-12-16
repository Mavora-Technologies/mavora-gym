import { z } from "zod";

export const createTicketSchema = z.object({
  branchId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional().nullable(),
  memberName: z.string().trim().min(2).max(140),
  memberContact: z.string().trim().max(140).optional().nullable(),
  ticketType: z.enum(["feedback", "complaint", "enquiry", "follow_up"]).default("feedback"),
  subject: z.string().trim().min(2).max(160),
  details: z.string().trim().min(3).max(1000),
  rating: z.coerce.number().int().min(1).max(5).optional().nullable(),
});

export const updateTicketStatusSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]),
});

export const createReferralSchema = z.object({
  branchId: z.string().uuid().optional(),
  referrerMemberName: z.string().trim().min(2).max(140),
  referredName: z.string().trim().min(2).max(140),
  referredPhone: z.string().trim().max(60).optional().nullable(),
  rewardNote: z.string().trim().max(200).optional().nullable(),
});

export const sendNotificationSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  recipientName: z.string().trim().min(2).max(140),
  recipientDestination: z.string().trim().min(2).max(160),
  channel: z.enum(["in_app", "sms", "email", "whatsapp"]).default("in_app"),
  eventKey: z.string().trim().min(2).max(80).default("manual_engagement"),
  title: z.string().trim().min(2).max(160),
  message: z.string().trim().min(2).max(1000),
});

export const createRetentionTaskSchema = z.object({
  branchId: z.string().uuid().optional(),
  memberRef: z.string().trim().min(2).max(140),
  riskReason: z.string().trim().min(2).max(120),
  actionPlan: z.string().trim().min(3).max(600),
});

export const resolveRetentionTaskSchema = z.object({
  status: z.enum(["pending", "contacted", "retained", "churned"]),
});