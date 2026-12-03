import { Controller, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../auth/guards/auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { nestykServices } from "../agent/admin-self-owner.controllers";
import { AgentBillsController } from "./agent-bills.controller";
import { TenantBillingService } from "./tenant-billing.service";

/** C2.3: the agent's bill review (`bills/agent...`) for NESTYK's admins, on self owner leases: /admin/self-owner/bills/agent... */
@Controller("admin/self-owner/bills")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminSelfOwnerBillsController extends AgentBillsController {
  constructor(billing: TenantBillingService) {
    super(nestykServices(billing));
  }
}
