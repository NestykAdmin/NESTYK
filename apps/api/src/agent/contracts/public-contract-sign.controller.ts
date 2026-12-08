import {
  Body, Controller, Get, Header, HttpCode, HttpStatus, Param, Post, Res,
} from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { AgentContractsService } from "./agent-contracts.service";

@Controller("public/contract-sign")
export class PublicContractSignController {
  constructor(private readonly contracts: AgentContractsService) {}

  @Get(":token")
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  preview(@Param("token") token: string) {
    return this.contracts.publicSignPreview(token);
  }

  @Get(":token/documents/:documentId")
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  @Header("X-Content-Type-Options", "nosniff")
  @Header("X-Robots-Tag", "noindex, nofollow")
  async document(
    @Param("token") token: string,
    @Param("documentId") documentId: string,
    @Res() response: ServerResponse,
  ) {
    const file = await this.contracts.publicSignDocument(token, documentId);
    if (file.pdf) {
      response.writeHead(HttpStatus.OK, {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="contract.pdf"',
        "Content-Length": file.pdf.length,
      }).end(file.pdf);
      return;
    }
    response.writeHead(HttpStatus.FOUND, { Location: file.url }).end();
  }

  @Post(":token")
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  @HttpCode(HttpStatus.OK)
  sign(@Param("token") token: string, @Body() body: unknown) {
    return this.contracts.publicSign(token, body);
  }
}
