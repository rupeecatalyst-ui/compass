export type LeadAcquisitionDatePresetId = "date" | "week" | "month" | "custom";

export type LeadAcquisitionKind = "digital" | "offline";

export type LeadAcquisitionDateRange = {
  preset: LeadAcquisitionDatePresetId;
  from: string;
  to: string;
  label: string;
};

export type LeadAcquisitionRecord = {
  id: string;
  acquisition: LeadAcquisitionKind;
  customerName: string;
  productLabel: string;
  loanAmount: number | null;
  acquisitionSource: string;
  acquiredAt: string;
  statusLabel: string;
  assignedLabel: string;
  openHref: string;
  openLabel: string;
};

export type LeadAcquisitionBucket = {
  count: number;
  items: LeadAcquisitionRecord[];
};

export type LeadAcquisitionDashboardResponse = {
  range: LeadAcquisitionDateRange;
  digital: LeadAcquisitionBucket | null;
  offline: LeadAcquisitionBucket;
  permissions: {
    digital: boolean;
    offline: boolean;
  };
};
