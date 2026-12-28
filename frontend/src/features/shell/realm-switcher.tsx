import { useNavigate } from "@tanstack/react-router";
import { Building, Check, ChevronsUpDown, Home, Plus } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useMe, useSwitchRealm } from "@/features/realms/api";
import { ROLES } from "@/features/realms/types";

import { useCloseOnMobile } from "./use-close-on-mobile";

/** The current realm, and a menu to switch to another, manage them or start a new one. */
export function RealmSwitcher() {
  const me = useMe();
  const switchRealm = useSwitchRealm();
  const closeOnMobile = useCloseOnMobile();
  const navigate = useNavigate();
  const realm = me.data?.realm;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" tooltip={realm?.name ?? "Realms"}>
              <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
                <Home className="size-4" />
              </div>
              <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">{realm?.name ?? "Rent Tracker"}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {realm ? ROLES[realm.role] : "No realm yet"}
                </span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="bottom" align="start" className="w-64">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Realms</DropdownMenuLabel>
            {me.data?.realms.map((option) => (
              <DropdownMenuItem
                key={option.id}
                disabled={switchRealm.isPending}
                onClick={() => {
                  closeOnMobile();
                  if (option.id !== realm?.id) switchRealm.mutate(option);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{option.name}</span>
                {option.id === realm?.id && <Check className="size-4" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                closeOnMobile();
                void navigate({ to: "/realms", search: { create: true } });
              }}
            >
              <Plus /> New realm
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                closeOnMobile();
                void navigate({ to: "/realms" });
              }}
            >
              <Building /> Manage realms
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
