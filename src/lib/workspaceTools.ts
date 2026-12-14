import { HistoryItem } from '../types';

export type WorkspaceToolId = 'tiktok' | 'trend' | 'product_view';

export interface WorkspaceToolDefinition {
  id: WorkspaceToolId;
  label: string;
  presenceLabel: string;
}

export const WORKSPACE_TOOLS: readonly WorkspaceToolDefinition[] = [
  { id: 'tiktok', label: 'TikTok Downloader', presenceLabel: 'TikTok Downloader' },
  { id: 'trend', label: 'Trend Analyzer', presenceLabel: 'Trend Video Viral' },
  { id: 'product_view', label: 'Produk View', presenceLabel: 'Produk View' },
] as const;

export const VALID_WORKSPACE_TOOL_IDS: readonly WorkspaceToolId[] = WORKSPACE_TOOLS.map((t) => t.id);

export const ACTIVE_HISTORY_CATEGORIES = ['tiktok_download', 'product_view'] as const;
export type ActiveHistoryCategory = (typeof ACTIVE_HISTORY_CATEGORIES)[number];

export function isWorkspaceToolId(value: unknown): value is WorkspaceToolId {
  return typeof value === 'string' && VALID_WORKSPACE_TOOL_IDS.includes(value as WorkspaceToolId);
}

export function getWorkspaceToolLabel(toolId: WorkspaceToolId): string {
  const found = WORKSPACE_TOOLS.find((t) => t.id === toolId);
  return found?.presenceLabel || 'Workspace Tool';
}

export function isActiveHistoryItem(item: Pick<HistoryItem, 'category'>): boolean {
  return ACTIVE_HISTORY_CATEGORIES.includes(item.category as ActiveHistoryCategory);
}

export function filterActiveHistoryItems(items: HistoryItem[]): HistoryItem[] {
  return items.filter((item) => isActiveHistoryItem(item));
}

export function resolveRestoreTabForHistoryItem(item: Pick<HistoryItem, 'category'>): WorkspaceToolId | null {
  if (item.category === 'tiktok_download') return 'tiktok';
  if (item.category === 'product_view') return 'product_view';
  return null;
}
