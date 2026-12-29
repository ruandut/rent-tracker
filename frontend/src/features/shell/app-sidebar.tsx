import {
  ArrowLeftRight,
  Building,
  Building2,
  CreditCard,
  Droplets,
  FileSpreadsheet,
  FileText,
  Gauge,
  Landmark,
  LayoutDashboard,
  LayoutTemplate,
  ReceiptText,
  Send,
  Tags,
  Users,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";

import { NavGroup, type NavItem } from "./nav-group";
import { RealmSwitcher } from "./realm-switcher";
import { UserMenu } from "./user-menu";

const MONEY: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { to: "/transactions", label: "Expense tracking", icon: ArrowLeftRight },
];

const PROPERTY: NavItem[] = [
  { to: "/bills", label: "Municipal bills", icon: ReceiptText },
  { to: "/invoices", label: "Invoices", icon: FileText },
  { to: "/utilities", label: "Water & electricity", icon: Droplets },
  { to: "/charges", label: "Rates & taxes", icon: Landmark },
  { to: "/units", label: "Rental units", icon: Building2 },
  { to: "/meters", label: "Meters", icon: Gauge },
];

const SETUP: NavItem[] = [
  { to: "/templates", label: "Municipal templates", icon: LayoutTemplate },
  { to: "/invoice-templates", label: "Invoice templates", icon: FileText },
  { to: "/statement-templates", label: "Statement templates", icon: FileSpreadsheet },
  { to: "/payment-methods", label: "Payment methods", icon: CreditCard },
  { to: "/beneficiaries", label: "Beneficiaries", icon: Users },
  { to: "/tags", label: "Tags", icon: Tags },
  { to: "/summaries", label: "Summaries", icon: Send },
  { to: "/realms", label: "Realms", icon: Building },
];

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <RealmSwitcher />
      </SidebarHeader>
      <SidebarContent>
        <NavGroup label="Money" items={MONEY} />
        <NavGroup label="Property" items={PROPERTY} />
        <NavGroup label="Setup" items={SETUP} />
      </SidebarContent>
      <SidebarFooter>
        <UserMenu />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
