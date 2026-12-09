import {
  BarChart3, Bot, Calendar, CheckSquare, CreditCard, FileText, KanbanSquare, LayoutDashboard, Megaphone,
  MessagesSquare, Settings, Users, UserRoundSearch, Workflow, type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Phase in which the section becomes functional; undefined = available now */
  phase?: number;
}

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Sell',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/leads', label: 'Leads', icon: UserRoundSearch },
      { to: '/pipeline', label: 'Sales Pipeline', icon: KanbanSquare },
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/conversations', label: 'Conversations', icon: MessagesSquare, phase: 4 },
      { to: '/tasks', label: 'Tasks', icon: CheckSquare },
      { to: '/calendar', label: 'Calendar', icon: Calendar, phase: 4 },
    ],
  },
  {
    group: 'Revenue',
    items: [
      { to: '/proposals', label: 'Proposals', icon: FileText, phase: 2 },
      { to: '/payments', label: 'Payments', icon: CreditCard, phase: 2 },
    ],
  },
  {
    group: 'Grow',
    items: [
      { to: '/marketing', label: 'Marketing', icon: Megaphone, phase: 3 },
      { to: '/automations', label: 'Automations', icon: Workflow, phase: 4 },
      { to: '/reports', label: 'Reports', icon: BarChart3, phase: 5 },
      { to: '/assistant', label: 'AI Assistant', icon: Bot, phase: 5 },
    ],
  },
  { group: 'System', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
];
