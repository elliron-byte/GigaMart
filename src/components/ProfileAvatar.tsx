import {
  Bot,
  Camera,
  Car,
  Cat,
  Coffee,
  Compass,
  Crown,
  Dog,
  Flame,
  Gamepad2,
  Gem,
  Ghost,
  Headphones,
  Rocket,
  Zap,
} from 'lucide-react';

export interface ProfileAvatarOption {
  id: string;
  label: string;
  gradient: string;
  icon: typeof Rocket;
}

export const PROFILE_AVATAR_OPTIONS: ProfileAvatarOption[] = [
  {
    id: 'initials',
    label: 'Initials',
    gradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    icon: Crown,
  },
  {
    id: 'rocket',
    label: 'Rocket',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #4338ca 100%)',
    icon: Rocket,
  },
  {
    id: 'cat',
    label: 'Cool Cat',
    gradient: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
    icon: Cat,
  },
  {
    id: 'dog',
    label: 'Puppy',
    gradient: 'linear-gradient(135deg, #ec4899 0%, #be185d 100%)',
    icon: Dog,
  },
  {
    id: 'bot',
    label: 'Cyber Bot',
    gradient: 'linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)',
    icon: Bot,
  },
  {
    id: 'gamepad',
    label: 'Gamer',
    gradient: 'linear-gradient(135deg, #10b981 0%, #047857 100%)',
    icon: Gamepad2,
  },
  {
    id: 'headphones',
    label: 'Beats',
    gradient: 'linear-gradient(135deg, #a855f7 0%, #7e22ce 100%)',
    icon: Headphones,
  },
  {
    id: 'coffee',
    label: 'Coffee',
    gradient: 'linear-gradient(135deg, #92400e 0%, #451a03 100%)',
    icon: Coffee,
  },
  {
    id: 'flame',
    label: 'Blaze',
    gradient: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)',
    icon: Flame,
  },
  {
    id: 'gem',
    label: 'Diamond',
    gradient: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
    icon: Gem,
  },
  {
    id: 'ghost',
    label: 'Phantom',
    gradient: 'linear-gradient(135deg, #475569 0%, #1e293b 100%)',
    icon: Ghost,
  },
  {
    id: 'bolt',
    label: 'Lightning',
    gradient: 'linear-gradient(135deg, #eab308 0%, #ca8a04 100%)',
    icon: Zap,
  },
  {
    id: 'compass',
    label: 'Explorer',
    gradient: 'linear-gradient(135deg, #14b8a6 0%, #0f766e 100%)',
    icon: Compass,
  },
  {
    id: 'car',
    label: 'Turbo',
    gradient: 'linear-gradient(135deg, #f43f5e 0%, #9f1239 100%)',
    icon: Car,
  },
  {
    id: 'camera',
    label: 'Snap',
    gradient: 'linear-gradient(135deg, #8b5cf6 0%, #4c1d95 100%)',
    icon: Camera,
  },
];

export function resolveAvatarOption(avatarId?: string): ProfileAvatarOption {
  return (
    PROFILE_AVATAR_OPTIONS.find((item) => item.id === avatarId) ??
    PROFILE_AVATAR_OPTIONS[0]
  );
}

interface ProfileAvatarProps {
  avatarId?: string;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showRing?: boolean;
}

export function ProfileAvatar({
  avatarId,
  name,
  size = 'md',
  showRing = false,
}: ProfileAvatarProps) {
  const option = resolveAvatarOption(avatarId);
  const Icon = option.icon;
  const initial = (name || 'C').trim().charAt(0).toUpperCase() || 'C';

  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg text-xs'
      : size === 'md'
      ? 'w-10 h-10 rounded-xl text-sm'
      : size === 'lg'
      ? 'w-12 h-12 rounded-2xl text-base'
      : 'w-14 h-14 rounded-2xl text-lg';

  const iconClass =
    size === 'sm'
      ? 'w-4 h-4'
      : size === 'md'
      ? 'w-5 h-5'
      : size === 'lg'
      ? 'w-6 h-6'
      : 'w-7 h-7';

  return (
    <span
      className={`dm-keep-dark inline-flex items-center justify-center shrink-0 text-white font-extrabold shadow-md select-none border border-white/20 ${sizeClass} ${
        showRing ? 'ring-2 ring-[#ffc107] ring-offset-2 ring-offset-[#141d2e]' : ''
      }`}
      style={{ backgroundImage: option.gradient }}
      aria-hidden="true"
    >
      {option.id === 'initials' ? (
        <span>{initial}</span>
      ) : (
        <Icon className={iconClass} strokeWidth={2.2} />
      )}
    </span>
  );
}

interface VipBadgeProps {
  variant?: 'compact' | 'profile';
}

export function VipBadge({ variant = 'compact' }: VipBadgeProps) {
  if (variant === 'profile') {
    return (
      <span
        className="dm-keep-dark inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#ffd54f] via-[#ffc107] to-[#f59e0b] text-[#1c1300] text-xs font-extrabold tracking-wide shadow-sm border border-[#ffe082] whitespace-nowrap shrink-0"
        title="VIP Wholesale Member"
      >
        <Crown className="w-3.5 h-3.5 fill-[#1c1300]/15 text-[#1c1300] shrink-0" strokeWidth={2.4} />
        <span>VIP</span>
      </span>
    );
  }

  return (
    <span
      className="dm-keep-dark inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#ffd54f] via-[#ffc107] to-[#f59e0b] text-[#1c1300] text-[10.5px] font-extrabold tracking-wide shadow-xs border border-[#ffe082] whitespace-nowrap shrink-0"
      title="VIP Wholesale Member"
    >
      <Crown className="w-3 h-3 fill-[#1c1300]/15 text-[#1c1300] shrink-0" strokeWidth={2.5} />
      <span>VIP</span>
    </span>
  );
}
