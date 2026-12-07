export const ASSET_TYPES = ['BIST_STOCK', 'US_STOCK', 'FUND', 'CURRENCY', 'GOLD'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];
