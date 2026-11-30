import { RUSSIAN_CITIES } from "./cities";

const GENERIC_USER_NAMES = new Set([
  "",
  "менеджер",
  "сотрудник",
  "пользователь",
  "manager",
  "user",
  "employee",
  "unknown"
]);

export function isGenericUserName(name?: string | null): boolean {
  const normalized = String(name || "").trim().toLowerCase();
  return !normalized || GENERIC_USER_NAMES.has(normalized);
}

function extractNameFromUserObj(obj: any): string {
  if (!obj || typeof obj !== "object") return "";
  const full = String(obj.fullName || obj.fio || "").trim();
  if (!isGenericUserName(full)) return full;

  const combined = [obj.firstName || obj.NAME, obj.lastName || obj.LAST_NAME]
    .filter(Boolean)
    .map((v) => String(v).trim())
    .join(" ")
    .trim();
  if (!isGenericUserName(combined)) return combined;

  const direct = String(obj.displayName || obj.name || "").trim();
  if (!isGenericUserName(direct)) return direct;

  const email = String(obj.email || obj.EMAIL || "").trim();
  if (email && email.includes("@")) {
    const local = email.split("@")[0].replace(/[._-]+/g, " ").trim();
    if (local.length >= 2) {
      return local
        .split(/\s+/)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
    }
  }
  return "";
}

export function resolveChatUserName(
  explicitName?: string | null,
  b24UserName?: string | null,
  userObj?: any
): string {
  if (!isGenericUserName(explicitName)) return String(explicitName).trim();
  if (!isGenericUserName(b24UserName)) return String(b24UserName).trim();

  const fromObj = extractNameFromUserObj(userObj);
  if (fromObj) return fromObj;

  if (typeof window !== "undefined") {
    for (const key of ["auth_user", "currentUser"]) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const found = extractNameFromUserObj(parsed);
        if (found) return found;
      } catch (_) {}
    }
  }

  return "Сотрудник";
}

export function extractCompanyCity(company: any): string {
  if (!company || typeof company !== "object") return "";
  const directCandidates = [
    company.city,
    company.companyInfo?.city,
    company.data?.city,
    company.data?.companyInfo?.city,
    company.settings?.production?.city,
    company.ownProductionConfig?.city,
    company.address?.city,
    company.data?.address?.city
  ];

  for (const cand of directCandidates) {
    if (typeof cand === "string" && cand.trim()) {
      return cand.trim();
    }
  }

  // Fallback: extract city from address string if present
  const addressText = [
    typeof company.address === "string" ? company.address : "",
    typeof company.ownProductionConfig?.address === "string" ? company.ownProductionConfig.address : "",
    typeof company.settings?.production?.address === "string" ? company.settings.production.address : "",
    typeof company.companyInfo?.address === "string" ? company.companyInfo.address : "",
    typeof company.data?.address === "string" ? company.data.address : ""
  ]
    .filter(Boolean)
    .join(" ");

  if (addressText) {
    const lowerAddr = addressText.toLowerCase();
    for (const knownCity of RUSSIAN_CITIES) {
      if (lowerAddr.includes(knownCity.toLowerCase())) {
        return knownCity;
      }
    }
    const match = addressText.match(/(?:г\.|город)\s*([А-ЯЁа-яё\-]{3,})/i);
    if (match?.[1]) {
      const c = match[1].trim();
      return c.charAt(0).toUpperCase() + c.slice(1);
    }
  }

  return "";
}

export function extractCompanyLogo(company: any): string {
  if (!company || typeof company !== "object") return "";
  const candidates = [
    company.logoUrl,
    company.companyLogo,
    company.logo,
    company.specificationConfig?.companyLogo,
    company.companyInfo?.logo,
    company.companyInfo?.logoUrl,
    company.landingPage?.logoUrl,
    company.landingPage?.logo,
    company.settings?.logoUrl,
    company.settings?.companyLogo,
    company.data?.logoUrl,
    company.data?.companyLogo,
    company.data?.specificationConfig?.companyLogo
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      return c.trim();
    }
  }
  return "";
}

export function buildGeneralChatOrderId(companyIdA: string, companyIdB: string): string {
  const pair = [String(companyIdA).trim(), String(companyIdB).trim()].sort();
  return `general__${pair[0]}__${pair[1]}`;
}
