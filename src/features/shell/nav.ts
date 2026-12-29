import type { Screen } from '../../app/router';

/** Main navigation: shared by the sidebar, shortcuts help and the command palette. */
export const NAV: { screen: Screen; label: string; key: string; section?: string; keywords?: string }[] = [
  { screen: 'terminal', label: 'Terminal', key: 'T', section: 'Trading', keywords: 'home chart watchlist' },
  { screen: 'markets', label: 'Markets', key: 'M', keywords: 'stocks instruments screener list' },
  { screen: 'portfolio', label: 'Portfolio', key: 'P', keywords: 'positions holdings performance allocation rebalance' },
  { screen: 'orders', label: 'Orders & trades', key: 'O', keywords: 'fills executions history cancel' },
  { screen: 'news', label: 'News', key: 'N', keywords: 'headlines articles' },
  { screen: 'research', label: 'Research', key: 'R', keywords: 'fundamentals macro calendar earnings screener' },
  { screen: 'risk', label: 'Risk', key: 'K', keywords: 'limits exposure margin breaches' },
  { screen: 'clients', label: 'Clients', key: 'C', section: 'Firm', keywords: 'investors prospects redemptions flows' },
  { screen: 'rivals', label: 'Rivals', key: 'V', keywords: 'competitors league table funds' },
  { screen: 'team', label: 'Team', key: 'E', keywords: 'staff hire employees analysts' },
  { screen: 'business', label: 'Business', key: 'B', keywords: 'company costs office automation decisions credit' },
  { screen: 'report', label: 'Daily report', key: 'D', keywords: 'end of day summary' },
  { screen: 'achievements', label: 'Achievements', key: 'A', section: 'Game', keywords: 'trophies' },
  { screen: 'saves', label: 'Save / load', key: 'L', keywords: 'export import slots' },
  { screen: 'settings', label: 'Settings', key: 'S', keywords: 'options preferences sound theme' },
  { screen: 'help', label: 'How to play', key: '?', keywords: 'rules guide tutorial' },
];
