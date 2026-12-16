import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  branches,
  members,
  attendanceRecords,
  sales,
  operationalExpenses,
  posRefunds,
  products,
  gymEquipment,
} from "../../db/schema";
import { AuthContext } from "../../middleware/auth.middleware";
import { BadRequestError, ForbiddenError } from "../../utils/errors";
import { recordAuditLog } from "../../services/audit.service";
import { ReportType } from "./reports.validation";

function parseDate(raw?: string): Date | undefined {
  if (!raw) return undefined;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestError(`Invalid date parameter: ${raw}`);
  }
  return d;
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export class ReportsService {
  private async resolveBranch(auth: AuthContext, branchId?: string): Promise<string | undefined> {
    if (!branchId) return undefined;
    const tenantId = auth.tenantId!;
    const isAdmin =
      auth.roleSlugs.includes("gym_owner") || auth.roleSlugs.includes("gym_administrator");

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)))
      .limit(1);

    if (!branch) throw new ForbiddenError("Branch does not belong to your organization");
    if (!isAdmin && !auth.allowedBranchIds.includes(branch.id)) {
      throw new ForbiddenError("You are not authorized for this branch");
    }
    return branch.id;
  }

  async generateReport(
    auth: AuthContext,
    params: { type: ReportType; branchId?: string; startDate?: string; endDate?: string },
    ipAddress?: string
  ) {
    const tenantId = auth.tenantId!;
    const branchId = await this.resolveBranch(auth, params.branchId);
    const startDt = parseDate(params.startDate);
    const endDt = parseDate(params.endDate);

    let columns: Array<{ key: string; label: string }> = [];
    let rows: Array<Record<string, unknown>> = [];
    let summary: Record<string, unknown> = {};

    if (params.type === "memberships") {
      const conds = [eq(members.tenantId, tenantId)];
      if (branchId) conds.push(eq(members.branchId, branchId));
      if (startDt) conds.push(gte(members.createdAt, startDt));
      if (endDt) conds.push(lte(members.createdAt, endDt));

      const data = await db
        .select({
          id: members.id,
          firstName: members.firstName,
          lastName: members.lastName,
          status: members.status,
          createdAt: members.createdAt,
          branchName: branches.name,
        })
        .from(members)
        .innerJoin(branches, and(eq(members.branchId, branches.id), eq(branches.tenantId, tenantId)))
        .where(and(...conds))
        .orderBy(desc(members.createdAt))
        .limit(500);

      columns = [
        { key: "memberId", label: "Member ID" },
        { key: "memberName", label: "Member" },
        { key: "branchName", label: "Branch" },
        { key: "status", label: "Status" },
        { key: "registeredAt", label: "Registered" },
      ];

      rows = data.map((r) => ({
        memberId: r.id.slice(0, 8),
        memberName: `${r.firstName} ${r.lastName}`.trim(),
        branchName: r.branchName,
        status: r.status ?? "active",
        registeredAt: r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 10) : "",
      }));

      summary = {
        totalMembers: rows.length,
        activeMembers: rows.filter((r) => String(r.status).toLowerCase() === "active").length,
      };
    } else if (params.type === "attendance") {
      const conds = [eq(attendanceRecords.tenantId, tenantId)];
      if (branchId) conds.push(eq(attendanceRecords.branchId, branchId));

      const rawRows = await db
        .select()
        .from(attendanceRecords)
        .where(and(...conds))
        .limit(500);

      const filtered = rawRows
        .filter((r: any) => {
          const tsRaw = r.checkedInAt || r.createdAt;
          if (!tsRaw) return true;
          const ts = new Date(tsRaw).getTime();
          if (startDt && ts < startDt.getTime()) return false;
          if (endDt && ts > endDt.getTime()) return false;
          return true;
        })
        .sort((a: any, b: any) => {
          const ta = new Date(a.checkedInAt || a.createdAt || 0).getTime();
          const tb = new Date(b.checkedInAt || b.createdAt || 0).getTime();
          return tb - ta;
        });

      columns = [
        { key: "recordId", label: "Record ID" },
        { key: "memberId", label: "Member ID" },
        { key: "status", label: "Status" },
        { key: "timestamp", label: "Timestamp" },
      ];

      rows = filtered.map((r: any) => ({
        recordId: String(r.id).slice(0, 8),
        memberId: r.memberId ? String(r.memberId).slice(0, 8) : "—",
        status: r.status ?? "recorded",
        timestamp: r.checkedInAt
          ? new Date(r.checkedInAt).toISOString()
          : r.createdAt
          ? new Date(r.createdAt).toISOString()
          : "",
      }));

      summary = {
        totalRecords: rows.length,
        currentlyInside: rows.filter((r) => String(r.status).toLowerCase() === "checked_in").length,
      };
    } else if (params.type === "sales") {
      const conds = [eq(sales.tenantId, tenantId)];
      if (branchId) conds.push(eq(sales.branchId, branchId));
      if (startDt) conds.push(gte(sales.soldAt, startDt));
      if (endDt) conds.push(lte(sales.soldAt, endDt));

      const data = await db
        .select({
          receiptNumber: sales.receiptNumber,
          revenueCategory: sales.revenueCategory,
          subtotalCents: sales.subtotalCents,
          discountCents: sales.discountCents,
          totalCents: sales.totalCents,
          paidCents: sales.paidCents,
          balanceDueCents: sales.balanceDueCents,
          status: sales.status,
          soldAt: sales.soldAt,
          branchName: branches.name,
        })
        .from(sales)
        .innerJoin(branches, and(eq(sales.branchId, branches.id), eq(branches.tenantId, tenantId)))
        .where(and(...conds))
        .orderBy(desc(sales.soldAt))
        .limit(500);

      columns = [
        { key: "receiptNumber", label: "Receipt" },
        { key: "branchName", label: "Branch" },
        { key: "revenueCategory", label: "Category" },
        { key: "subtotal", label: "Gross" },
        { key: "discount", label: "Discount" },
        { key: "total", label: "Total" },
        { key: "paid", label: "Paid" },
        { key: "balanceDue", label: "Balance" },
        { key: "status", label: "Status" },
        { key: "soldAt", label: "Date" },
      ];

      rows = data.map((r) => ({
        receiptNumber: r.receiptNumber,
        branchName: r.branchName,
        revenueCategory: r.revenueCategory,
        subtotal: (r.subtotalCents ?? 0) / 100,
        discount: (r.discountCents ?? 0) / 100,
        total: (r.totalCents ?? 0) / 100,
        paid: (r.paidCents ?? 0) / 100,
        balanceDue: (r.balanceDueCents ?? 0) / 100,
        status: r.status,
        soldAt: r.soldAt ? new Date(r.soldAt).toISOString() : "",
      }));

      summary = {
        transactionCount: rows.length,
        totalRevenue: rows.reduce((s, r) => s + Number(r.total || 0), 0),
        cashCollected: rows.reduce((s, r) => s + Number(r.paid || 0), 0),
      };
    } else if (params.type === "finance") {
      const expConds = [eq(operationalExpenses.tenantId, tenantId)];
      if (branchId) expConds.push(eq(operationalExpenses.branchId, branchId));
      if (startDt) expConds.push(gte(operationalExpenses.expenseDate, startDt));
      if (endDt) expConds.push(lte(operationalExpenses.expenseDate, endDt));

      const expRows = await db
        .select({
          id: operationalExpenses.id,
          category: operationalExpenses.category,
          description: operationalExpenses.description,
          amountCents: operationalExpenses.amountCents,
          status: operationalExpenses.status,
          expenseDate: operationalExpenses.expenseDate,
          branchName: branches.name,
        })
        .from(operationalExpenses)
        .innerJoin(
          branches,
          and(eq(operationalExpenses.branchId, branches.id), eq(branches.tenantId, tenantId))
        )
        .where(and(...expConds))
        .orderBy(desc(operationalExpenses.expenseDate))
        .limit(500);

      columns = [
        { key: "expenseId", label: "Expense ID" },
        { key: "branchName", label: "Branch" },
        { key: "category", label: "Category" },
        { key: "description", label: "Description" },
        { key: "amount", label: "Amount" },
        { key: "status", label: "Status" },
        { key: "expenseDate", label: "Date" },
      ];

      rows = expRows.map((e) => ({
        expenseId: e.id.slice(0, 8),
        branchName: e.branchName,
        category: e.category,
        description: e.description,
        amount: (e.amountCents ?? 0) / 100,
        status: e.status,
        expenseDate: e.expenseDate ? new Date(e.expenseDate).toISOString().slice(0, 10) : "",
      }));

      const [refSum] = await db
        .select({ total: sql<number>`COALESCE(SUM(${posRefunds.amountCents}), 0)::int` })
        .from(posRefunds)
        .where(and(eq(posRefunds.tenantId, tenantId), eq(posRefunds.status, "processed")));

      summary = {
        expenseCount: rows.length,
        paidExpenses: rows
          .filter((r) => r.status === "paid")
          .reduce((s, r) => s + Number(r.amount || 0), 0),
        processedRefunds: (refSum?.total ?? 0) / 100,
      };
    } else if (params.type === "inventory") {
      const prodRows = await db
        .select()
        .from(products)
        .where(eq(products.tenantId, tenantId))
        .limit(500);

      columns = [
        { key: "sku", label: "SKU" },
        { key: "name", label: "Product" },
        { key: "category", label: "Category" },
        { key: "currentStock", label: "Stock On Hand" },
        { key: "reorderLevel", label: "Reorder Level" },
        { key: "unitPrice", label: "Unit Price" },
      ];

      rows = prodRows.map((p: any) => {
        const stock = Number(p.currentStock ?? p.stockOnHand ?? p.quantity ?? 0);
        const reorder = Number(p.reorderLevel ?? p.minStockLevel ?? 5);
        const price = Number(p.sellingPrice ?? p.unitPrice ?? p.price ?? 0);
        return {
          sku: p.sku ?? p.id?.slice(0, 8) ?? "—",
          name: p.name,
          category: p.category ?? "General",
          currentStock: stock,
          reorderLevel: reorder,
          unitPrice: price,
        };
      });

      summary = {
        totalProducts: rows.length,
        lowStockCount: rows.filter((r) => Number(r.currentStock) <= Number(r.reorderLevel)).length,
        stockValue: rows.reduce(
          (s, r) => s + Number(r.currentStock) * Number(r.unitPrice),
          0
        ),
      };
    } else {
      const conds = [eq(gymEquipment.tenantId, tenantId)];
      if (branchId) conds.push(eq(gymEquipment.branchId, branchId));

      const eqRows = await db
        .select({
          assetTag: gymEquipment.assetTag,
          name: gymEquipment.name,
          category: gymEquipment.category,
          status: gymEquipment.status,
          purchaseCostCents: gymEquipment.purchaseCostCents,
          branchName: branches.name,
        })
        .from(gymEquipment)
        .innerJoin(
          branches,
          and(eq(gymEquipment.branchId, branches.id), eq(branches.tenantId, tenantId))
        )
        .where(and(...conds))
        .orderBy(gymEquipment.name)
        .limit(500);

      columns = [
        { key: "assetTag", label: "Asset Tag" },
        { key: "name", label: "Equipment" },
        { key: "branchName", label: "Branch" },
        { key: "category", label: "Category" },
        { key: "status", label: "Status" },
        { key: "purchaseCost", label: "Purchase Cost" },
      ];

      rows = eqRows.map((e) => ({
        assetTag: e.assetTag,
        name: e.name,
        branchName: e.branchName,
        category: e.category,
        status: e.status,
        purchaseCost: (e.purchaseCostCents ?? 0) / 100,
      }));

      summary = {
        totalAssets: rows.length,
        operationalCount: rows.filter((r) => r.status === "operational").length,
      };
    }

    await recordAuditLog({
      tenantId,
      branchId,
      userId: auth.userId,
      action: "reports.generated",
      resourceType: "report",
      resourceId: params.type,
      ipAddress,
      afterValues: { reportType: params.type, rowCount: rows.length },
    });

    return { reportType: params.type, columns, rows, summary };
  }

  toCsv(columns: Array<{ key: string; label: string }>, rows: Array<Record<string, unknown>>): string {
    const header = columns.map((c) => escapeCsvCell(c.label)).join(",");
    const lines = rows.map((row) =>
      columns.map((c) => escapeCsvCell(row[c.key])).join(",")
    );
    return [header, ...lines].join("\r\n");
  }
}

export const reportsService = new ReportsService();