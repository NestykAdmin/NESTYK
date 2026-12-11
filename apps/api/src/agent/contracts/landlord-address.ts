import { BadRequestException } from "@nestjs/common";

export function assertLandlordAddressPresent(value: unknown): void {
  if (value == null || (typeof value === "string" && !value.trim())) {
    throw new BadRequestException({
      code: "LANDLORD_ADDRESS_REQUIRED",
      message: "กรุณากรอกที่อยู่ผู้ให้เช่า",
      field: "landlordAddress",
    });
  }
}
