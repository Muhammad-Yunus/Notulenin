import React from "react";
import { Check } from "lucide-react";
import type { OutlineHighlight, OutputMode } from "../types";
import {
  BriefcaseIcon,
  InterviewQaIcon,
  MailIcon,
  NotepadIcon,
  PhoneCallIcon,
  PodcastRadioIcon,
  SparklesIcon,
  TranscriptWaveIcon,
} from "./AppIcons";

interface RightPanelProps {
  outputMode: OutputMode;
  onChangeOutputMode: (mode: OutputMode) => void;
  outlineItems: OutlineHighlight[];
  isRecording: boolean;
  isOutlineLoading: boolean;
}

const MODE_OPTIONS: {
  id: OutputMode;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
}[] = [
  {
    id: "meeting_notes",
    title: "Meeting notes",
    subtitle: "Summary, decisions, owners",
    icon: <BriefcaseIcon size={26} />,
  },
  {
    id: "todo_list",
    title: "To-do list",
    subtitle: "One task per action",
    icon: <NotepadIcon size={26} />,
  },
  {
    id: "email",
    title: "Email",
    subtitle: "Ready to send, your tone",
    icon: <MailIcon size={26} />,
  },
  {
    id: "phone_call",
    title: "Phone call",
    subtitle: "Agreements & callbacks",
    icon: <PhoneCallIcon size={26} />,
  },
  {
    id: "podcast_radio",
    title: "Podcast / Radio",
    subtitle: "Chapters, quotes, takeaways",
    icon: <PodcastRadioIcon size={26} />,
  },
  {
    id: "interview_qa",
    title: "Interview / Q&A",
    subtitle: "Questions & key answers",
    icon: <InterviewQaIcon size={26} />,
  },
  {
    id: "clean_transcript",
    title: "Just the words",
    subtitle: "Clean transcript only",
    icon: <TranscriptWaveIcon size={26} />,
  },
];

function badgeStyle(tag: OutlineHighlight["tag"]): string {
  if (tag === "Deadline") return "bg-[#FDECEE] text-[#C42B3E]";
  if (tag === "Owner") return "bg-[#DFECFF] text-[#2F5ECA]";
  return "bg-[#E4E2FC] text-[#4F46BA]";
}

export const RightPanel: React.FC<RightPanelProps> = ({
  outputMode,
  onChangeOutputMode,
  outlineItems,
  isRecording,
  isOutlineLoading,
}) => {
  return (
    <div className="w-full xl:w-[310px] shrink-0 flex flex-col gap-4 min-h-0">
      {/* When I stop, turn it into */}
      <section className="soft-card rounded-[22px] p-4 flex flex-col">
        <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#242424] mb-3 px-0.5">
          When I stop, turn it into
        </h2>
        <div className="flex flex-col gap-2 max-h-[388px] overflow-y-auto pr-0.5">
          {MODE_OPTIONS.map((opt) => {
            const selected = outputMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeOutputMode(opt.id)}
                className={`w-full rounded-[15px] px-3 py-2.5 flex items-center justify-between gap-2.5 text-left transition-all duration-150 cursor-pointer ${
                  selected
                    ? "bg-white border-[1.5px] border-[#7E74EE] shadow-[0_4px_14px_rgba(126,116,238,0.16)]"
                    : "bg-[#F4F3FC] border-[1.5px] border-transparent hover:bg-[#EAE8FD]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 flex items-center justify-center shrink-0">
                    {opt.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#242424] leading-tight">
                      {opt.title}
                    </div>
                    <div className="text-[11px] text-[#7F7C94] leading-tight mt-0.5 truncate">
                      {opt.subtitle}
                    </div>
                  </div>
                </div>
                {selected ? (
                  <span className="w-[20px] h-[20px] rounded-full bg-[#7E74EE] text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(126,116,238,0.35)]">
                    <Check className="w-2.5 h-2.5" strokeWidth={2.8} />
                  </span>
                ) : (
                  <span className="w-[20px] h-[20px] rounded-full border-[1.5px] border-[#C9C5EF] bg-white/70 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Outline so far */}
      <section className="soft-card rounded-[22px] p-4 flex-1 flex flex-col min-h-[160px]">
        <div className="flex items-center gap-2 mb-3 px-0.5">
          <SparklesIcon size={16} />
          <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#242424]">
            Outline so far
          </h2>
        </div>

        <div className="flex flex-col gap-2 flex-1">
          {outlineItems.length === 0 ? (
            <div className="rounded-[13px] bg-[#F4F3FC] px-3.5 py-4 text-[12px] text-[#7F7C94] leading-relaxed">
              Decisions, deadlines, and owners appear here automatically as you speak.
            </div>
          ) : (
            outlineItems.map((item, idx) => (
              <div
                key={`${item.text}-${idx}`}
                className="rounded-[13px] bg-[#F4F3FC] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <span className="text-[12px] font-medium text-[#353349] leading-[1.35]">
                  {item.text}
                </span>
                <span
                  className={`text-[10.5px] font-semibold px-2 py-[2px] rounded-full whitespace-nowrap shrink-0 ${badgeStyle(
                    item.tag,
                  )}`}
                >
                  {item.badgeLabel}
                </span>
              </div>
            ))
          )}
        </div>

        {(isRecording || isOutlineLoading) && (
          <div className="flex items-center gap-2 mt-3 px-1 text-[11.5px] text-[#7F7C94]">
            <span className="flex items-center gap-1" aria-hidden="true">
              <span className="w-[5px] h-[5px] rounded-full bg-[#7E74EE] animate-pulse" />
              <span className="w-[5px] h-[5px] rounded-full bg-[#9D95F3] animate-pulse [animation-delay:150ms]" />
              <span className="w-[5px] h-[5px] rounded-full bg-[#C4BFF8] animate-pulse [animation-delay:300ms]" />
            </span>
            <span>{isOutlineLoading ? "Updating outline..." : "Listening for more"}</span>
          </div>
        )}
      </section>
    </div>
  );
};
