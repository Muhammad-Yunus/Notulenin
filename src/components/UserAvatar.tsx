import React from "react";

interface UserAvatarProps {
  displayName: string;
  username: string;
  avatarUrl?: string | null;
  sizeClass?: string;
  textClass?: string;
  shadowClass?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  displayName,
  username,
  avatarUrl,
  sizeClass = "w-9 h-9",
  textClass = "text-[12px]",
  shadowClass = "shadow-[0_4px_12px_rgba(94,84,214,0.28)]",
}) => {
  const initials =
    displayName
      .split(/\s+/)
      .map((p) => p[0] || "")
      .join("")
      .slice(0, 2)
      .toUpperCase() || username.slice(0, 2).toUpperCase();

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-[#7E74EE]/20 ${shadowClass}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-gradient-to-br from-[#8B82F2] to-[#5E54D6] text-white ${textClass} font-semibold flex items-center justify-center shrink-0 ${shadowClass}`}
    >
      {initials}
    </div>
  );
};
