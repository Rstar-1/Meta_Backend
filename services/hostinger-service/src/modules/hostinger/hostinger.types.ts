export const VPS_POWER_ACTIONS = ["start", "stop", "restart"] as const;
export type VpsPowerAction = (typeof VPS_POWER_ACTIONS)[number];

export interface HostingerWebsitesQuery {
  page?: string | number;
  per_page?: string | number;
  domain?: string;
  username?: string;
  is_enabled?: string | boolean;
}

export interface HostingerMetricsQuery {
  date_from?: string;
  date_to?: string;
}

export interface HostingerDnsUpdateBody {
  overwrite?: boolean;
  zone?: unknown[];
}

export interface HostingerSectionResult<T = unknown> {
  ok: boolean;
  data: T;
  error?: string;
}
