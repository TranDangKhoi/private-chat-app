import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { assetUrl } from '@/lib/env';
import { initials } from '@/lib/format';

interface UserAvatarProps {
  name: string;
  src?: string | null;
  online?: boolean;
  size?: 'sm' | 'default' | 'lg';
  className?: string;
}

export function UserAvatar({ name, src, online, size = 'default', className }: UserAvatarProps) {
  return (
    <Avatar size={size} className={className}>
      <AvatarImage src={assetUrl(src)} alt={name} />
      <AvatarFallback>{initials(name)}</AvatarFallback>
      {online && <AvatarBadge className="bg-emerald-500" />}
    </Avatar>
  );
}
