import { Router } from "express";
import { analyticsRoutes } from "./modules/analytics/analytics.routes";
import { applicationRoutes } from "./modules/applications/application.routes";
import { documentRoutes } from "./modules/documents/document.routes";
import { expenseRoutes, financeRoutes, invoiceRoutes, paymentRoutes } from "./modules/finance/finance.routes";
import { leaseRoutes } from "./modules/leases/lease.routes";
import { maintenanceRoutes, vendorRoutes, workOrderRoutes } from "./modules/maintenance/maintenance.routes";
import { organizationRoutes } from "./modules/organizations/organization.routes";
import { portalRoutes } from "./modules/portal/portal.routes";
import { propertyRoutes } from "./modules/properties/property.routes";
import { auditRoutes, notificationRoutes } from "./modules/system/system.routes";
import { tenantRoutes } from "./modules/tenants/tenant.routes";
import { unitRoutes } from "./modules/units/unit.routes";

/** Organization-scoped API (mounted behind authenticate + requireOrganization). */
export const apiRoutes = Router();

apiRoutes.use("/organizations", organizationRoutes);
apiRoutes.use("/properties", propertyRoutes);
apiRoutes.use("/units", unitRoutes);
apiRoutes.use("/tenants", tenantRoutes);
apiRoutes.use("/applications", applicationRoutes);
apiRoutes.use("/leases", leaseRoutes);
apiRoutes.use("/financials", financeRoutes);
apiRoutes.use("/invoices", invoiceRoutes);
apiRoutes.use("/payments", paymentRoutes);
apiRoutes.use("/expenses", expenseRoutes);
apiRoutes.use("/maintenance", maintenanceRoutes);
apiRoutes.use("/work-orders", workOrderRoutes);
apiRoutes.use("/vendors", vendorRoutes);
apiRoutes.use("/documents", documentRoutes);
apiRoutes.use("/analytics", analyticsRoutes);
apiRoutes.use("/notifications", notificationRoutes);
apiRoutes.use("/audit-logs", auditRoutes);
apiRoutes.use("/portal", portalRoutes);
