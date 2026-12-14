import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSPACE_TOOLS,
  VALID_WORKSPACE_TOOL_IDS,
  isWorkspaceToolId,
  getWorkspaceToolLabel,
  filterActiveHistoryItems,
  resolveRestoreTabForHistoryItem,
} from './workspaceTools';
import type { HistoryItem } from '../types';

test('workspace tools only contain TikTok Downloader, Trend Analyzer, and Produk View', () => {
  assert.deepEqual(VALID_WORKSPACE_TOOL_IDS, ['tiktok', 'trend', 'product_view']);
  assert.equal(WORKSPACE_TOOLS.length, 3);
  assert.equal(isWorkspaceToolId('tiktok'), true);
  assert.equal(isWorkspaceToolId('trend'), true);
  assert.equal(isWorkspaceToolId('product_view'), true);
});

test('removed tools are rejected by isWorkspaceToolId', () => {
  const removed = ['shop_ideas', 'ideas', 'prompt', 'photo', 'extractor'];
  for (const id of removed) {
    assert.equal(isWorkspaceToolId(id), false);
  }
});

test('getWorkspaceToolLabel returns expected labels', () => {
  assert.equal(getWorkspaceToolLabel('tiktok'), 'TikTok Downloader');
  assert.equal(getWorkspaceToolLabel('trend'), 'Trend Video Viral');
  assert.equal(getWorkspaceToolLabel('product_view'), 'Produk View');
});

test('filterActiveHistoryItems excludes items from removed tools', () => {
  const sampleItems: HistoryItem[] = [
    { id: '1', category: 'tiktok_download', title: 'TT', timestamp: 1, data: {} },
    { id: '2', category: 'product_view', title: 'PV', timestamp: 2, data: {} },
    { id: '3', category: 'tiktok_shop_ideas', title: 'Produk to Video', timestamp: 3, data: {} },
    { id: '4', category: 'content_ideas', title: 'Replika', timestamp: 4, data: {} },
    { id: '5', category: 'video_prompt', title: 'VP', timestamp: 5, data: {} },
    { id: '6', category: 'photo_prompt', title: 'PP', timestamp: 6, data: {} },
    { id: '7', category: 'frame_extraction', title: 'FE', timestamp: 7, data: {} },
  ];

  const active = filterActiveHistoryItems(sampleItems);
  assert.deepEqual(
    active.map((i) => i.id),
    ['1', '2']
  );
});

test('resolveRestoreTabForHistoryItem maps active history categories and returns null for removed ones', () => {
  assert.equal(resolveRestoreTabForHistoryItem({ category: 'tiktok_download' }), 'tiktok');
  assert.equal(resolveRestoreTabForHistoryItem({ category: 'product_view' }), 'product_view');
  assert.equal(resolveRestoreTabForHistoryItem({ category: 'tiktok_shop_ideas' }), null);
  assert.equal(resolveRestoreTabForHistoryItem({ category: 'content_ideas' }), null);
  assert.equal(resolveRestoreTabForHistoryItem({ category: 'video_prompt' }), null);
  assert.equal(resolveRestoreTabForHistoryItem({ category: 'photo_prompt' }), null);
  assert.equal(resolveRestoreTabForHistoryItem({ category: 'frame_extraction' }), null);
});
