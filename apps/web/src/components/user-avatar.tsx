import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { resolveAssetUrl } from "@/lib/env";
import { getInitials } from "@/lib/format";

interface UserAvatarProps {
  name: string;
  src?: string | null;
  /** Shows a green dot when true. */
  isOnline?: boolean;
  size?: "sm" | "default" | "lg";
  className?: string;
}

export function UserAvatar({ name, src, isOnline, size = "default", className }: UserAvatarProps) {
  return (
    <Avatar size={size} className={className}>
      <AvatarImage src={resolveAssetUrl(src)} alt={name} />
      <AvatarFallback>{getInitials(name)}</AvatarFallback>
      {isOnline && <AvatarBadge className="bg-emerald-500" />}
    </Avatar>
  );
}
