import React from "react";

interface WaveformVisualizerProps {
  isRecording: boolean;
  isPaused: boolean;
  liveBars: number[];
}

export const WaveformVisualizer: React.FC<WaveformVisualizerProps> = ({
  isRecording,
  isPaused,
  liveBars,
}) => {
  const hasLive = isRecording && !isPaused && liveBars.length > 0;
  const barCount = 56;

  if (!hasLive) {
    return (
      <div
        className="relative flex items-center justify-center w-full h-[64px] select-none px-1"
        aria-label={isPaused ? "Recording paused" : "Ready to record audio"}
      >
        <div className="flex items-center justify-between w-full gap-1.5">
          {Array.from({ length: 46 }).map((_, idx) => (
            <span
              key={idx}
              className="w-[3px] h-[3px] rounded-full bg-[#D2CEF5] shrink-0"
            />
          ))}
        </div>
        {isPaused && (
          <div className="absolute right-[24%] h-[42px] w-[2px] bg-[#D99B1C] rounded-full" />
        )}
      </div>
    );
  }

  const normalizedBars =
    liveBars.length >= barCount
      ? liveBars.slice(-barCount)
      : [...Array(barCount - liveBars.length).fill(0.06), ...liveBars];

  const historyBars = normalizedBars.slice(0, 40);
  const activeBars = normalizedBars.slice(40);

  return (
    <div
      className="relative flex items-center justify-between w-full h-[64px] select-none overflow-hidden px-0.5"
      aria-label="Live microphone audio waveform"
    >
      <div className="flex items-center gap-[3.5px] flex-1 justify-end pr-[3.5px] h-full">
        {historyBars.map((val, idx) => (
          <span
            key={`h-${idx}`}
            className="w-[2.5px] rounded-full bg-[#C8C4F5] transition-[height] duration-75 shrink-0"
            style={{
              height: `${Math.max(4, Math.round(val * 46))}px`,
              opacity: idx < 4 ? 0.45 + idx * 0.14 : 0.9,
            }}
          />
        ))}
      </div>

      <div className="flex items-center gap-[3.5px] h-full shrink-0 pr-[2px]">
        {activeBars.map((val, idx) => (
          <span
            key={`a-${idx}`}
            className="w-[2.6px] rounded-full bg-gradient-to-b from-[#8B82F2] to-[#685CE5] transition-[height] duration-75 shrink-0"
            style={{ height: `${Math.max(6, Math.round(val * 54))}px` }}
          />
        ))}
      </div>

      <div className="relative h-[52px] w-[1.8px] bg-[#DC4C42] rounded-full shrink-0 mx-[2px]" />

      <div className="flex items-center gap-[5px] pl-[4px] shrink-0">
        {Array.from({ length: 12 }).map((_, idx) => (
          <span
            key={`d-${idx}`}
            className="w-[2.6px] h-[2.6px] rounded-full bg-[#D8D4F7] shrink-0"
            style={{ opacity: Math.max(0.3, 1 - idx * 0.05) }}
          />
        ))}
      </div>
    </div>
  );
};
