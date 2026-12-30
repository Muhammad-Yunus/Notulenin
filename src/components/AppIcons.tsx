import React from "react";

export function NotuleninMark({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <div
      className={`${className} rounded-[10px] bg-gradient-to-br from-[#8D84F4] to-[#685CE5] flex items-center justify-center shadow-[0_4px_14px_rgba(104,92,229,0.34)] shrink-0`}
      aria-hidden="true"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <rect x="2" y="6.5" width="1.8" height="3" rx="0.9" fill="#FFFFFF" />
        <rect x="5" y="4" width="1.8" height="8" rx="0.9" fill="#FFFFFF" />
        <rect x="8" y="2.5" width="1.8" height="11" rx="0.9" fill="#FFFFFF" />
        <rect x="11" y="5" width="1.8" height="6" rx="0.9" fill="#FFFFFF" />
        <rect x="14" y="6.8" width="1.3" height="2.4" rx="0.65" fill="#FFFFFF" opacity="0.85" />
      </svg>
    </div>
  );
}

export function BriefcaseIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="bc-body" x1="16" y1="10" x2="16" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8C593A" />
          <stop offset="100%" stopColor="#56321D" />
        </linearGradient>
        <linearGradient id="bc-flap" x1="16" y1="10" x2="16" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A66D49" />
          <stop offset="100%" stopColor="#6D4127" />
        </linearGradient>
      </defs>
      <path d="M12 10V8.2C12 7.09543 12.8954 6.2 14 6.2H18C19.1046 6.2 20 7.09543 20 8.2V10" stroke="#5E3720" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="4" y="10" width="24" height="16.5" rx="4.2" fill="url(#bc-body)" />
      <path d="M4 14.2C4 11.8804 5.8804 10 8.2 10H23.8C26.1196 10 28 11.8804 28 14.2V15.5C28 17.1569 26.6569 18.5 25 18.5H7C5.34315 18.5 4 17.1569 4 15.5V14.2Z" fill="url(#bc-flap)" />
      <rect x="13.8" y="16.3" width="4.4" height="3.6" rx="1" fill="#E8C27A" />
      <rect x="14.6" y="17.1" width="2.8" height="2" rx="0.5" fill="#B68436" />
      <path d="M5.5 11.6H26.5" stroke="white" strokeOpacity="0.22" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

export function NotepadIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="np-paper" x1="16" y1="5" x2="16" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF7C8" />
          <stop offset="100%" stopColor="#F5D969" />
        </linearGradient>
      </defs>
      <rect x="7" y="5" width="18" height="22" rx="3.2" fill="url(#np-paper)" />
      <rect x="7" y="5" width="18" height="4.8" rx="2.4" fill="#E2B93C" opacity="0.55" />
      <g stroke="#B89B48" strokeWidth="1.2" strokeLinecap="round" opacity="0.55">
        <line x1="11" y1="13" x2="21.5" y2="13" />
        <line x1="11" y1="16.6" x2="21.5" y2="16.6" />
        <line x1="11" y1="20.2" x2="18.5" y2="20.2" />
      </g>
      <g fill="#5C5F66">
        <rect x="9.8" y="3.2" width="1.8" height="3.8" rx="0.9" />
        <rect x="13.4" y="3.2" width="1.8" height="3.8" rx="0.9" />
        <rect x="17" y="3.2" width="1.8" height="3.8" rx="0.9" />
        <rect x="20.6" y="3.2" width="1.8" height="3.8" rx="0.9" />
      </g>
      <path d="M23.5 14.5L26 17L19 24L16 24.5L16.5 21.5L23.5 14.5Z" fill="#E0A52B" stroke="#FFFFFF" strokeWidth="0.6" />
      <path d="M16 24.5L16.5 21.5L19 24L16 24.5Z" fill="#4A4035" />
    </svg>
  );
}

export function SparklesIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="sp-gold" x1="14" y1="4" x2="18" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE173" />
          <stop offset="55%" stopColor="#F8B82B" />
          <stop offset="100%" stopColor="#E19214" />
        </linearGradient>
      </defs>
      <path d="M14.5 5C14.8 11 16.5 13.7 22.5 14.5C16.5 15.3 14.8 18 14.5 24C14.2 18 12.5 15.3 6.5 14.5C12.5 13.7 14.2 11 14.5 5Z" fill="url(#sp-gold)" />
      <path d="M23.5 18C23.7 20.6 24.4 21.6 27 22C24.4 22.4 23.7 23.4 23.5 26C23.3 23.4 22.6 22.4 20 22C22.6 21.6 23.3 20.6 23.5 18Z" fill="url(#sp-gold)" />
      <path d="M23 5.5C23.15 7 23.6 7.6 25.1 7.8C23.6 8 23.15 8.6 23 10.1C22.85 8.6 22.4 8 20.9 7.8C22.4 7.6 22.85 7 23 5.5Z" fill="#FFD452" />
    </svg>
  );
}

export function MailIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ml-body" x1="16" y1="8" x2="16" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B9CFF" />
          <stop offset="100%" stopColor="#1D6EE8" />
        </linearGradient>
        <linearGradient id="ml-flap" x1="16" y1="8" x2="16" y2="18.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#72BAFF" />
          <stop offset="100%" stopColor="#2A81F2" />
        </linearGradient>
      </defs>
      <rect x="4" y="8" width="24" height="17" rx="4" fill="url(#ml-body)" />
      <path d="M5.2 9.4L14.55 16.5C15.4 17.15 16.6 17.15 17.45 16.5L26.8 9.4" fill="url(#ml-flap)" />
      <path d="M5.6 9.5L14.6 16.3C15.43 16.93 16.57 16.93 17.4 16.3L26.4 9.5" stroke="white" strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TranscriptWaveIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="tw-bg" x1="8" y1="5" x2="24" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A968F5" />
          <stop offset="100%" stopColor="#6E33CC" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="15.5" r="10.8" fill="url(#tw-bg)" />
      <path d="M8.5 22L7.2 26.5L12 24.8Z" fill="#7738D4" />
      <circle cx="13" cy="15.5" r="1.4" fill="white" />
      <path d="M16.2 12.2C17.6 14 17.6 17 16.2 18.8" stroke="white" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M19.2 9.6C21.8 12.9 21.8 18.1 19.2 21.4" stroke="white" strokeWidth="1.9" strokeLinecap="round" opacity="0.88" />
    </svg>
  );
}

export function PhoneCallIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ph-bg" x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="24" height="24" rx="7" fill="url(#ph-bg)" />
      <path
        d="M11.6 9.5C12.2 9.5 12.7 9.9 12.9 10.4L13.8 13C14 13.6 13.8 14.3 13.3 14.7L12.1 15.6C12.9 17.3 14.3 18.7 16 19.5L16.9 18.3C17.3 17.8 18 17.6 18.6 17.8L21.2 18.7C21.7 18.9 22.1 19.4 22.1 20V21.5C22.1 22.3 21.4 23 20.6 23C14.2 22.7 9 17.5 8.7 11.1C8.7 10.2 9.4 9.5 10.2 9.5H11.6Z"
        fill="white"
      />
    </svg>
  );
}

export function PodcastRadioIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="pd-bg" x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="100%" stopColor="#E11D48" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="24" height="24" rx="7" fill="url(#pd-bg)" />
      <circle cx="16" cy="14" r="3.2" fill="white" />
      <path d="M11 19.2C10 17.9 9.5 16.1 9.5 14C9.5 10.4 12.4 7.5 16 7.5C19.6 7.5 22.5 10.4 22.5 14C22.5 16.1 22 17.9 21 19.2" stroke="white" strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
      <path d="M14.5 17L16 24.5L17.5 17" fill="white" />
    </svg>
  );
}

export function InterviewQaIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="qa-bg" x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9B93F6" />
          <stop offset="100%" stopColor="#685CE5" />
        </linearGradient>
      </defs>
      <rect x="5" y="7" width="16" height="12" rx="4" fill="url(#qa-bg)" />
      <path d="M8.5 18L7.5 22L12 18.8Z" fill="#685CE5" />
      <rect x="11" y="13.5" width="16" height="11.5" rx="4" fill="#4F46BA" />
      <path d="M23.5 24.2L24.5 27.8L20 24.8Z" fill="#4F46BA" />
      <circle cx="16" cy="19.3" r="1.2" fill="white" />
      <circle cx="19" cy="19.3" r="1.2" fill="white" />
      <circle cx="22" cy="19.3" r="1.2" fill="white" />
    </svg>
  );
}

export function DailyGoalRing({
  current,
  target,
  size = 44,
}: {
  current: number;
  target: number;
  size?: number;
}) {
  const stroke = 4.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(1, target > 0 ? current / target : 0));
  const offset = circumference * (1 - pct);

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90" aria-hidden="true">
      <defs>
        <linearGradient id="goal-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F9C14C" />
          <stop offset="100%" stopColor="#E1921D" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#E6E4DF" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="url(#goal-grad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="transition-[stroke-dashoffset] duration-500 ease-out"
      />
    </svg>
  );
}

export function FolderGlyph({
  icon,
  size = 20,
}: {
  icon: "briefcase" | "phone" | "radio" | "notepad" | "mail" | "folder" | "sparkles";
  size?: number;
}) {
  if (icon === "briefcase") return <BriefcaseIcon size={size} />;
  if (icon === "phone") return <PhoneCallIcon size={size} />;
  if (icon === "radio") return <PodcastRadioIcon size={size} />;
  if (icon === "notepad") return <NotepadIcon size={size} />;
  if (icon === "mail") return <MailIcon size={size} />;
  if (icon === "sparkles") return <SparklesIcon size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M4 10C4 8.34 5.34 7 7 7H12.5L15 9.8H25C26.66 9.8 28 11.14 28 12.8V23C28 24.66 26.66 26 25 26H7C5.34 26 4 24.66 4 23V10Z" fill="#7CA8F5" />
      <rect x="4" y="11" width="24" height="15" rx="3" fill="#4E87EB" />
    </svg>
  );
}
