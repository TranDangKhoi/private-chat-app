import { ImageUp, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useRef } from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/user-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuthStore } from "@/stores/auth";
import { useLogout, useUploadAvatar } from "./auth-mutations";

const ACCEPTED_AVATAR_TYPES = "image/png,image/jpeg,image/webp,image/gif,image/avif";

export function UserMenu() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const logoutMutation = useLogout();
  const uploadAvatarMutation = useUploadAvatar();
  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const { setTheme } = useTheme();

  if (!currentUser) return null;

  return (
    <>
      <input
        ref={avatarFileInputRef}
        type="file"
        accept={ACCEPTED_AVATAR_TYPES}
        hidden
        onChange={(event) => {
          const selectedFile = event.target.files?.[0];
          event.target.value = ""; // allow picking the same file again later
          if (selectedFile) {
            uploadAvatarMutation.mutate(selectedFile, {
              onSuccess: () => toast.success("Avatar updated"),
            });
          }
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex min-w-0 items-center gap-2 rounded-lg p-1 text-left hover:bg-muted"
          aria-label="Account menu"
        >
          <UserAvatar name={currentUser.displayName} src={currentUser.avatarUrl} />
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{currentUser.displayName}</div>
            <div className="truncate text-xs text-muted-foreground">@{currentUser.username}</div>
          </div>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{currentUser.email}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => avatarFileInputRef.current?.click()}
            disabled={uploadAvatarMutation.isPending}
          >
            <ImageUp /> Change avatar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setTheme("light")}>
            <Sun /> Light
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setTheme("dark")}>
            <Moon /> Dark
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setTheme("system")}>
            <Monitor /> System
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => logoutMutation.mutate()}>
            <LogOut /> Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
