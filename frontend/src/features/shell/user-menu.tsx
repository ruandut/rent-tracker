import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronsUpDown, LogOut, ShieldCheck } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useMe } from "@/features/realms/api";
import { logout } from "@/stores/auth";
import { useRealm } from "@/stores/realm";

import { useCloseOnMobile } from "./use-close-on-mobile";

export function UserMenu() {
  const me = useMe();
  const navigate = useNavigate();
  const closeOnMobile = useCloseOnMobile();
  const queryClient = useQueryClient();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg">
              <div className="flex size-8 items-center justify-center rounded-md bg-muted font-medium uppercase">
                {me.data?.username.slice(0, 2) ?? "··"}
              </div>
              <span className="truncate font-medium">{me.data?.username ?? "…"}</span>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuItem
              onClick={() => {
                closeOnMobile();
                void navigate({ to: "/security" });
              }}
            >
              <ShieldCheck /> Security
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                await logout();
                useRealm.getState().setRealmId(null);
                queryClient.clear();
                void navigate({ to: "/login" });
              }}
            >
              <LogOut /> Sign out
            </DropdownMenuItem>
            {me.data && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Rent Tracker {me.data.app.version}
                  {me.data.app.commit && ` · ${me.data.app.commit}`}
                </DropdownMenuLabel>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
