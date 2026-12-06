import {
  BarChart3,
  Crown,
  CreditCard,
  Receipt,
  FileBarChart,
  FileHeart,
  FileSpreadsheet,
  FileText,
  FileUser,
  HeartHandshake,
  History,
  Layers,
  LayoutDashboard,
  Settings,
  TrendingUp,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';

/**
 * The sidebar, and the list of admin pages. The router builds one route per
 * item, and the page title and breadcrumbs come from here, so the three
 * never disagree.
 *
 * Deliberately absent: medicines, prescriptions, schedules, dose activity
 * and OCR monitoring. Admins never see patients' medical information.
 *
 * The audit log (every important admin action) is for super administrators
 * only: the sidebar hides it from others and the backend refuses them.
 */

export interface NavItem {
  path: string;
  label: string;
  /** Page title, when different from the sidebar label. */
  title?: string;
  description: string;
  icon: LucideIcon;
  /** The roadmap module that builds this page (shown until it exists). */
  module: number;
  /** Shown only to super administrators (the backend checks this too). */
  superAdminOnly?: boolean;
  /** Only meaningful while plans are on: hidden when a super administrator turns plans off. */
  planRelated?: boolean;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export const NAVIGATION: NavSection[] = [
  {
    label: 'Main',
    items: [
      { path: '/', label: 'Dashboard', description: 'Platform overview: accounts, subscriptions, caregivers and growth.', icon: LayoutDashboard, module: 5 },
      { path: '/analytics', label: 'Analytics', description: 'Registration, plan and connection trends over time.', icon: BarChart3, module: 12 },
    ],
  },
  {
    label: 'User management',
    items: [
      { path: '/users', label: 'All users', description: 'Every Carevia account: search, filter and manage.', icon: Users, module: 6 },
      { path: '/users/basic', label: 'Basic users', description: 'Accounts on the free Basic plan.', icon: User, module: 6, planRelated: true },
      { path: '/users/premium', label: 'Premium users', description: 'Accounts with a Premium subscription.', icon: Crown, module: 6, planRelated: true },
      { path: '/caregivers', label: 'Caregivers', description: 'Caregiver accounts and their connections to patients.', icon: HeartHandshake, module: 11 },
    ],
  },
  {
    label: 'Subscription management',
    items: [
      { path: '/plans', label: 'Plans', description: 'What the Basic and Premium plans include.', icon: Layers, module: 8 },
      { path: '/payment-requests', label: 'Payment requests', description: 'Payments sent from the app: check the transaction ID and screenshot, then approve or reject.', icon: Receipt, module: 16, planRelated: true },
      { path: '/subscriptions', label: 'Subscriptions', description: 'Who is subscribed to which plan, and since when.', icon: CreditCard, module: 9, planRelated: true },
      { path: '/sales', label: 'Sales and revenue', description: 'Premium sales and verified revenue.', icon: TrendingUp, module: 10, planRelated: true },
    ],
  },
  {
    label: 'Reports',
    items: [
      { path: '/reports/users', label: 'User reports', description: 'Registrations, plans and account status for a date range.', icon: FileUser, module: 12 },
      { path: '/reports/subscriptions', label: 'Subscription reports', description: 'Subscriptions started, active and expired.', icon: FileText, module: 12, planRelated: true },
      { path: '/reports/sales', label: 'Sales reports', description: 'Premium sales and verified revenue for a date range.', icon: FileSpreadsheet, module: 12, planRelated: true },
      { path: '/reports/caregivers', label: 'Caregiver reports', description: 'Caregiver accounts and connections.', icon: FileHeart, module: 12 },
      { path: '/reports/platform', label: 'Platform reports', description: 'Overall platform usage, without any medical data.', icon: FileBarChart, module: 12 },
    ],
  },
  {
    label: 'System',
    items: [
      {
        path: '/audit-log',
        label: 'Audit log',
        description: 'Every important action taken by an administrator: who, what, when and from where.',
        icon: History,
        module: 17,
        superAdminOnly: true,
      },
      { path: '/settings', label: 'Settings', description: 'Your profile, preferences and system information.', icon: Settings, module: 14 },
    ],
  },
];

/** Plan pages that are hidden while plans are off. */
export const isPlanPage = (pathname: string) => NAV_ITEMS.some((i) => i.planRelated && i.path === pathname);

export const NAV_ITEMS: (NavItem & { section: string })[] = NAVIGATION.flatMap((s) => s.items.map((i) => ({ ...i, section: s.label })));

/** Attached to each route as `handle`; the layout reads it for the title and breadcrumbs. */
export interface RouteHandle {
  title: string;
  description?: string;
  /** Breadcrumb trail above the title, not including the page itself. */
  crumbs: { label: string; to?: string }[];
}

export function handleFor(item: NavItem & { section: string }): RouteHandle {
  const crumbs = item.path === '/' ? [] : [{ label: 'Home', to: '/' }, { label: item.section }];
  return { title: item.title ?? item.label, description: item.description, crumbs };
}
