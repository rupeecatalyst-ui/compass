"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { workspaces } from "@/config/navigation";
import { STORAGE_KEYS } from "@/constants/animations";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { RupeeCatalystLogo } from "@/components/branding/rupee-catalyst-logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function WorkspaceSwitcher() {
  const [activeWorkspace, setActiveWorkspace] = useLocalStorage(STORAGE_KEYS.WORKSPACE, workspaces[0].id);
  const current = workspaces.find((w) => w.id === activeWorkspace) ?? workspaces[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-9 max-w-[240px] gap-2 px-2 lg:px-3">
          {current.id === "rc" ? (
            <span className="flex h-6 max-w-[5.5rem] shrink-0 items-center rounded-sm bg-white px-0.5">
              <RupeeCatalystLogo size={20} />
            </span>
          ) : (
            <div className="flex h-5 w-5 items-center justify-center rounded bg-primary text-[10px] font-bold text-primary-foreground">
              {current.name.charAt(0)}
            </div>
          )}
          <span className="hidden truncate text-sm lg:inline">{current.name}</span>
          <ChevronsUpDown className="hidden h-3 w-3 shrink-0 opacity-50 lg:inline" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {workspaces.map((workspace) => (
          <DropdownMenuItem
            key={workspace.id}
            onClick={() => setActiveWorkspace(workspace.id)}
            className="gap-2"
          >
            {workspace.id === "rc" ? (
              <span className="flex h-6 max-w-[5.5rem] shrink-0 items-center rounded-sm bg-white px-0.5">
                <RupeeCatalystLogo size={18} />
              </span>
            ) : (
              <div className="flex h-6 w-6 items-center justify-center rounded bg-primary/10 text-xs font-bold text-primary">
                {workspace.name.charAt(0)}
              </div>
            )}
            <span className="flex-1">{workspace.name}</span>
            {workspace.id === activeWorkspace && <Check className="h-4 w-4 text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
