import { Camera, Check, Frame, Wand2 } from 'lucide-react';

interface StudioProgressBarProps {
  activeStep: 1 | 2 | 3;
  hasFrame: boolean;
  filledCount: number;
  totalSlots: number;
  onJumpToStep: (step: 1 | 2 | 3) => void;
}

export function StudioProgressBar({
  activeStep,
  hasFrame,
  filledCount,
  totalSlots,
  onJumpToStep,
}: StudioProgressBarProps) {
  const steps: {
    id: 1 | 2 | 3;
    label: string;
    mobileLabel: string;
    done: boolean;
    icon: typeof Frame;
    extra?: string;
  }[] = [
    {
      id: 1,
      label: '1. Select Frame',
      mobileLabel: '1. Frame',
      done: hasFrame,
      icon: Frame,
    },
    {
      id: 2,
      label: '2. Upload Photos',
      mobileLabel: '2. Photos',
      done: filledCount > 0,
      icon: Camera,
      extra: hasFrame ? `${filledCount}/${totalSlots}` : undefined,
    },
    {
      id: 3,
      label: '3. Filter & MIDSnap-it!',
      mobileLabel: '3. Snap!',
      done: false,
      icon: Wand2,
    },
  ];

  const progressPct = activeStep === 1 ? '33.33%' : activeStep === 2 ? '66.66%' : '100%';

  return (
    <div
      className="sticky top-14 sm:top-16 z-30 border-b-2 border-[#0f2942] bg-[#0369a1]/95 text-white backdrop-blur-sm shadow-[0_4px_12px_rgba(15,41,66,0.28)]"
      aria-label="Studio step progress"
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 pt-2 pb-1.5">
        <div className="grid grid-cols-3 gap-2">
          {steps.map((st) => {
            const Icon = st.icon;
            const isCurrent = activeStep === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onJumpToStep(st.id)}
                className={`group flex items-center justify-center gap-1.5 rounded-xl px-2 py-1 text-xs font-bold transition-all duration-200 active:scale-95 cursor-pointer ${
                  isCurrent
                    ? 'bg-[#facc15] text-[#0f2942] border-2 border-[#0f2942] shadow-[0_2px_0_#0f2942]'
                    : st.done
                    ? 'bg-[#0284c7] text-[#fef08a] border border-white/25 hover:bg-[#0ea5e9]'
                    : 'bg-white/10 text-[#e0f2fe] border border-white/15 hover:bg-white/20'
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                    st.done
                      ? isCurrent
                        ? 'bg-[#0f2942] text-[#facc15]'
                        : 'bg-[#facc15] text-[#0f2942]'
                      : isCurrent
                      ? 'text-[#0369a1]'
                      : 'text-[#bae6fd]'
                  }`}
                >
                  {st.done ? (
                    <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                <span className="hidden sm:inline truncate whitespace-nowrap">{st.label}</span>
                <span className="sm:hidden truncate whitespace-nowrap">{st.mobileLabel}</span>
                {st.extra && (
                  <span
                    className={`font-mono-num text-[11px] font-extrabold ${
                      isCurrent ? 'text-[#0369a1]' : 'text-[#fde047]'
                    }`}
                  >
                    {st.extra}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Continuous Progress Fill Bar */}
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0f2942]/45">
          <div
            className="h-full rounded-full bg-[#facc15] transition-[width] duration-300 ease-out"
            style={{ width: progressPct }}
          />
        </div>
      </div>
    </div>
  );
}
