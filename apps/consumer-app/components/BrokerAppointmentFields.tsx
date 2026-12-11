import React from "react";
import { Text, View } from "react-native";
import { MobileInput, useMobileTheme } from "@nestyk/ui/native";
import type { BrokerAppointmentInput } from "@nestyk/types";
import { useLocale, type ContractCopy } from "@nestyk/i18n";
import { landlordIdError } from "../lib/identity-number";
import { DesktopFieldGrid, DesktopGridField } from "./DesktopFieldGrid";

type TextField = Exclude<
  keyof BrokerAppointmentInput,
  "landlordSignaturePng" | "brokerSignaturePng"
>;

export function completeBrokerNames(
  input: Partial<BrokerAppointmentInput>,
): BrokerAppointmentInput {
  const form = { ...emptyBrokerAppointmentForm(), ...input };
  if (!form.landlordFirstName.trim() && !form.landlordLastName.trim()) {
    const parts = form.landlordName.trim().split(/\s+/).filter(Boolean);
    form.landlordFirstName = parts[0] ?? "";
    form.landlordLastName = parts.slice(1).join(" ");
  }
  return form;
}

export function emptyBrokerAppointmentForm(): BrokerAppointmentInput {
  return {
    documentNo: "",
    issueDate: "",
    landlordName: "",
    landlordFirstName: "",
    landlordLastName: "",
    landlordNationality: "",
    landlordId: "",
    landlordAddress: "",
    landlordPhone: "",
    brokerCompany: "",
    brokerContact: "",
    brokerNationality: "",
    brokerId: "",
    brokerPhone: "",
    brokerAddress: "",
    propertyLine: "",
    monthlyRent: "",
    leaseMonths: "",
    commissionFee: "",
    commissionMonths: "",
    landlordSignName: "",
    brokerSignName: "",
    landlordSignaturePng: "",
    brokerSignaturePng: "",
  };
}

export const BROKER_APPOINTMENT_REQUIRED: TextField[] = [
  "issueDate",
  "landlordFirstName",
  "landlordAddress",
  "brokerCompany",
  "brokerContact",
  "propertyLine",
];

/** A positive amount or month count ("20,000", "1", "1.5"), as the API checks it. */
function positiveNumber(value: string): boolean {
  if (!/^\d[\d,]*(\.\d+)?$/.test(value)) return false;
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0;
}

/**
 * QA item 8: `requireCommission` (a self owner room) needs the commission as an amount or months of rent, exactly
 * one of them and above 0. Agent appointments may still leave both blank.
 */
export function brokerAppointmentFieldErrors(
  value: BrokerAppointmentInput,
  messages: ContractCopy["validation"],
  options: { requireCommission?: boolean } = {},
): Partial<Record<TextField, string>> {
  const errors: Partial<Record<TextField, string>> = {};
  for (const key of BROKER_APPOINTMENT_REQUIRED) {
    if (!String(value[key] ?? "").trim()) errors[key] = messages.required;
  }
  if (value.issueDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(value.issueDate.trim()))
    errors.issueDate = messages.dateFormat;
  // QA 14 item 10 (8 Dec 2026): the landlord's number is required; a Thai landlord uses the Thai ID only.
  const landlordProblem = landlordIdError(value, messages);
  if (landlordProblem) errors.landlordId = landlordProblem;
  // A8 (Mos, QA SIT 8 Dec 2026): the landlord's nationality is required (the broker's defaults to ไทย).
  if (!value.landlordNationality.trim()) errors.landlordNationality = messages.nationalityMissing;
  const fee = value.commissionFee.trim();
  const months = value.commissionMonths.trim();
  if (fee && months) errors.commissionFee = messages.commissionEither;
  else if (options.requireCommission) {
    if (!fee && !months) errors.commissionFee = messages.commissionEither;
    else if (fee && !positiveNumber(fee)) errors.commissionFee = messages.commissionPositive;
    else if (months && !positiveNumber(months)) errors.commissionMonths = messages.commissionPositive;
  }
  return errors;
}

const FIELDS: Array<{
  key: keyof ContractCopy["broker"]["fields"];
  required?: boolean;
  multiline?: boolean;
  placeholder?: string;
}> = [
  {
    key: "issueDate",
    required: true,
    placeholder: "2026-10-01",
  },
  { key: "landlordFirstName", required: true },
  { key: "landlordLastName" },
  { key: "landlordNationality", required: true },
  { key: "landlordId", required: true },
  { key: "landlordAddress", required: true, multiline: true },
  { key: "landlordPhone" },
  { key: "brokerCompany", required: true },
  { key: "brokerContact", required: true },
  { key: "brokerNationality" },
  { key: "brokerId" },
  { key: "brokerPhone" },
  { key: "brokerAddress", multiline: true },
  {
    key: "propertyLine",
    required: true,
    multiline: true,
  },
  { key: "monthlyRent" },
  { key: "leaseMonths" },
  {
    key: "commissionFee",
  },
  {
    key: "commissionMonths",
  },
];

export function BrokerAppointmentFields({
  value,
  onChange,
  disabled,
  errors,
}: {
  value: BrokerAppointmentInput;
  onChange: (next: BrokerAppointmentInput) => void;
  disabled?: boolean;
  errors?: Partial<Record<TextField, string>>;
}) {
  const { theme } = useMobileTheme();
  const { t } = useLocale();
  const { broker: bc, reservation } = t.contracts;
  return (
    <View
      style={{
        gap: 10,
        padding: 14,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.surface,
      }}
    >
      <Text
        style={{
          fontSize: 16,
          lineHeight: 24,
          fontWeight: "600",
          color: theme.textHeading,
        }}
      >
        {bc.details}
      </Text>
      <MobileInput label={bc.fields.documentNo} value={value.documentNo || reservation.documentNoAuto} editable={false} />
      <DesktopFieldGrid>
        {FIELDS.map((field) => (
          <DesktopGridField
            key={field.key}
            full={field.multiline}
            startRow={field.key === "landlordFirstName" || field.key === "brokerCompany"}
          >
            <MobileInput
              label={bc.fields[field.key]}
              required={field.required}
              error={errors?.[field.key]}
              value={value[field.key]}
              onChangeText={(text) => {
                const next = { ...value, [field.key]: text };
                if (field.key === "landlordFirstName" || field.key === "landlordLastName") {
                  const full = [next.landlordFirstName, next.landlordLastName]
                    .map((part) => part.trim())
                    .filter(Boolean)
                    .join(" ");
                  next.landlordName = full;
                  next.landlordSignName = full;
                }
                if (field.key === "brokerContact" && !value.brokerSignName.trim())
                  next.brokerSignName = text;
                onChange(next);
              }}
              placeholder={field.placeholder}
              editable={!disabled}
              multiline={field.multiline}
            />
          </DesktopGridField>
        ))}
      </DesktopFieldGrid>
    </View>
  );
}
