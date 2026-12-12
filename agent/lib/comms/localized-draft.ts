export type SupportLanguage = "en" | "hinglish";

export function formatLocalizedSupportDraft(params: {
  language: SupportLanguage;
  issueSummary: string;
  eta?: string;
}): string {
  const banner = "DRAFT — HUMAN REVIEW REQUIRED";
  if (params.language === "hinglish") {
    return [
      banner,
      "",
      `Namaste! ${params.issueSummary} Humari team is par kaam kar rahi hai.${params.eta ? ` Expected update: ${params.eta}.` : ""} Agar payment kat gaya hai aur order nahi bana, toh kripya thoda intezaar karein—reconciliation check chal raha hai.`,
    ].join("\n");
  }

  return [
    banner,
    "",
    `We are currently investigating an issue: ${params.issueSummary}.${params.eta ? ` Next update expected by ${params.eta}.` : ""} No action is needed from your side while our team verifies affected orders.`,
  ].join("\n");
}
