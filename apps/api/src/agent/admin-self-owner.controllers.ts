import { Controller, Get, Optional, Param, Post, UseGuards } from "@nestjs/common";
import { AuthRequestUser, CurrentUser } from "../auth/decorators/current-user.decorator";
import { DatabaseIdPipe } from "../common/database-id.pipe";
import { AuthGuard } from "../auth/guards/auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { nestykActor } from "./deal-scope";
import { AgentContractsController } from "./contracts/agent-contracts.controller";
import { AgentContractsService } from "./contracts/agent-contracts.service";
import { HandoverService } from "./contracts/handover.service";
import { DepositSettlementService } from "./contracts/deposit-settlement";
import { DealOffersController } from "./contracts/deal-offers.controller";
import { DealOffersService } from "./contracts/deal-offers.service";
import { AgreementAttachmentsController } from "./contracts/agreement-attachments.controller";
import { AgreementAttachmentsService } from "./contracts/agreement-attachments.service";
import { AgentLeadsController } from "./leads/agent-leads.controller";
import { AgentLeadsService } from "./leads/agent-leads.service";
import { LeadViewingsController } from "./leads/lead-viewings.controller";
import { LeadViewingsService } from "./leads/lead-viewings.service";
import { SelfOwnerDealOverviewService } from "./leads/self-owner-deal-overview";
import { AgentTenantsController } from "./tenants/agent-tenants.controller";
import { AgentTenantsService } from "./tenants/agent-tenants.service";

/**
 * C2.3 (Project plans/2026-11-30-self-owner-admin-deals-c2.md): NESTYK's admins work the deals of self owner rooms
 * through the agent routes, under /admin/self-owner, with the admin role. Each controller is the agent's one (same
 * routes, validation and answers) given services that see the caller as NESTYK: the agent controllers pass the
 * caller's id first (`user.id`), and nestykServices turns that number into nestykActor(id), so deal-scope.ts gives
 * the self owner rooms' work, whichever admin made it, and never an agent's.
 */
export function nestykServices<T extends object>(service: T): T;
export function nestykServices<T extends object>(service: T | undefined): T | undefined;
export function nestykServices<T extends object>(service: T | undefined): T | undefined {
  if (!service) return service;
  return new Proxy(service, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) =>
        value.apply(target, typeof args[0] === "number" ? [nestykActor(args[0]), ...args.slice(1)] : args);
    },
  });
}

@Controller("admin/self-owner/contracts")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminSelfOwnerContractsController extends AgentContractsController {
  constructor(contracts: AgentContractsService, @Optional() handover?: HandoverService, @Optional() settlements?: DepositSettlementService) {
    super(nestykServices(contracts), nestykServices(handover), nestykServices(settlements));
  }
}

@Controller("admin/self-owner")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminSelfOwnerDealOffersController extends DealOffersController {
  constructor(offers: DealOffersService) {
    super(nestykServices(offers));
  }
}

@Controller("admin/self-owner/contracts/:id/attachments")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminSelfOwnerAttachmentsController extends AgreementAttachmentsController {
  constructor(attachments: AgreementAttachmentsService) {
    super(nestykServices(attachments));
  }
}

@Controller("admin/self-owner/leads")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminSelfOwnerLeadsController extends AgentLeadsController {
  private readonly nestykLeads: AgentLeadsService;
  constructor(leads: AgentLeadsService, @Optional() private readonly dealOverview?: SelfOwnerDealOverviewService) {
    const nestyk = nestykServices(leads);
    super(nestyk);
    this.nestykLeads = nestyk;
  }

  /** The admin's deal page (C2, Jom 1 Dec 2026): room, people, documents and which flow step is next. */
  @Get(":id/overview")
  overview(@Param("id", DatabaseIdPipe) id: number) {
    if (!this.dealOverview) throw new Error("SelfOwnerDealOverviewService is not provided");
    return this.dealOverview.overview(id);
  }

  /** The "สร้างดีล" button of a viewing request the admins took (C2.3). Declared before `:id` routes of the parent. */
  @Post("from-viewing-request/:requestId")
  fromViewingRequest(@CurrentUser() user: AuthRequestUser, @Param("requestId", DatabaseIdPipe) requestId: number) {
    return this.nestykLeads.createFromViewingRequest(user.id, requestId);
  }
}

@Controller("admin/self-owner")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminSelfOwnerViewingsController extends LeadViewingsController {
  constructor(viewings: LeadViewingsService) {
    super(nestykServices(viewings));
  }
}

@Controller("admin/self-owner/tenants")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminSelfOwnerTenantsController extends AgentTenantsController {
  constructor(tenants: AgentTenantsService) {
    super(nestykServices(tenants));
  }
}

export const ADMIN_SELF_OWNER_CONTROLLERS = [
  AdminSelfOwnerContractsController, AdminSelfOwnerDealOffersController, AdminSelfOwnerAttachmentsController,
  AdminSelfOwnerLeadsController, AdminSelfOwnerViewingsController, AdminSelfOwnerTenantsController,
];
