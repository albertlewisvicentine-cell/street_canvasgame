import React, { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import { soundFX } from '../game/audio';
import { VirtualAction, VirtualInputState } from '../game/types';

interface TouchControllerProps {
  inputRef: React.MutableRefObject<VirtualInputState>;
  disabled?: boolean;
}

export const TouchController: React.FC<TouchControllerProps> = ({
  inputRef,
  disabled = false,
}) => {
  const [pressedMap, setPressedMap] = useState<Record<string, boolean>>({});

  const setHeld = (key: 'left' | 'right' | 'grind', active: boolean) => {
    inputRef.current.held[key] = active;
    setPressedMap((prev) => ({ ...prev, [key]: active }));
  };

  const triggerAction = (action: VirtualAction) => {
    if (disabled) return;
    soundFX.unlock();
    inputRef.current.queuedPresses.add(action);
    if (action === 'grind') {
      setHeld('grind', true);
    } else {
      setPressedMap((prev) => ({ ...prev, [action]: true }));
    }
  };

  const releaseAction = (action: VirtualAction) => {
    if (action === 'grind') {
      setHeld('grind', false);
    } else {
      setPressedMap((prev) => ({ ...prev, [action]: false }));
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-25 pointer-events-none flex items-end justify-between px-4 pb-12 sm:pb-14 select-none">
      {/* Left: Directional Carve Pad */}
      <div className="pointer-events-auto flex items-center gap-2 touch-none">
        <button
          type="button"
          aria-label="Skate Left"
          onPointerDown={(e) => {
            e.preventDefault();
            soundFX.unlock();
            setHeld('left', true);
          }}
          onPointerUp={() => setHeld('left', false)}
          onPointerLeave={() => setHeld('left', false)}
          onPointerCancel={() => setHeld('left', false)}
          className={`w-14 h-13 rounded-xl border flex items-center justify-center transition-transform cursor-pointer touch-none ${
            pressedMap.left
              ? 'bg-[#F97316] border-[#FACC15] text-[#111317] scale-95'
              : 'bg-[#12151B]/85 border-[#2C3340] text-[#F5EFE6] hover:bg-[#1E242E]'
          }`}
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <button
          type="button"
          aria-label="Skate Right"
          onPointerDown={(e) => {
            e.preventDefault();
            soundFX.unlock();
            setHeld('right', true);
          }}
          onPointerUp={() => setHeld('right', false)}
          onPointerLeave={() => setHeld('right', false)}
          onPointerCancel={() => setHeld('right', false)}
          className={`w-14 h-13 rounded-xl border flex items-center justify-center transition-transform cursor-pointer touch-none ${
            pressedMap.right
              ? 'bg-[#F97316] border-[#FACC15] text-[#111317] scale-95'
              : 'bg-[#12151B]/85 border-[#2C3340] text-[#F5EFE6] hover:bg-[#1E242E]'
          }`}
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>

      {/* Right: 4 Action Buttons (Jump, Flip 2x, Grind, Spin) */}
      <div className="pointer-events-auto grid grid-cols-2 gap-2 touch-none">
        {/* Flip (Double Jump) */}
        <button
          type="button"
          aria-label="Flip Double Jump"
          onPointerDown={(e) => {
            e.preventDefault();
            triggerAction('flip');
          }}
          onPointerUp={() => releaseAction('flip')}
          onPointerLeave={() => releaseAction('flip')}
          onPointerCancel={() => releaseAction('flip')}
          className={`min-w-[78px] h-13 px-3 rounded-xl border flex items-center justify-center gap-1.5 transition-transform cursor-pointer touch-none ${
            pressedMap.flip
              ? 'bg-[#84CC16] border-white text-[#091214] scale-95'
              : 'bg-[#12151B]/90 border-[#84CC16]/60 text-[#BEF264] hover:bg-[#1B2418]'
          }`}
        >
          <RefreshCw className="w-4 h-4 shrink-0" />
          <div className="text-left leading-tight">
            <div className="text-xs font-extrabold tracking-tight">FLIP</div>
            <div className="text-[9px] font-mono-num opacity-80">2× Jump</div>
          </div>
        </button>

        {/* Spin (360° Trick) */}
        <button
          type="button"
          aria-label="Spin Trick"
          onPointerDown={(e) => {
            e.preventDefault();
            triggerAction('spin');
          }}
          onPointerUp={() => releaseAction('spin')}
          onPointerLeave={() => releaseAction('spin')}
          onPointerCancel={() => releaseAction('spin')}
          className={`min-w-[78px] h-13 px-3 rounded-xl border flex items-center justify-center gap-1.5 transition-transform cursor-pointer touch-none ${
            pressedMap.spin
              ? 'bg-[#14B8A6] border-white text-[#091214] scale-95'
              : 'bg-[#12151B]/90 border-[#14B8A6]/60 text-[#5EEAD4] hover:bg-[#132626]'
          }`}
        >
          <RotateCw className="w-4 h-4 shrink-0" />
          <div className="text-left leading-tight">
            <div className="text-xs font-extrabold tracking-tight">SPIN</div>
            <div className="text-[9px] font-mono-num opacity-80">360°</div>
          </div>
        </button>

        {/* Grind (Rail Snap / Tuck) */}
        <button
          type="button"
          aria-label="Grind Rail"
          onPointerDown={(e) => {
            e.preventDefault();
            triggerAction('grind');
          }}
          onPointerUp={() => releaseAction('grind')}
          onPointerLeave={() => releaseAction('grind')}
          onPointerCancel={() => releaseAction('grind')}
          className={`min-w-[78px] h-13 px-3 rounded-xl border flex items-center justify-center gap-1.5 transition-transform cursor-pointer touch-none ${
            pressedMap.grind
              ? 'bg-[#F97316] border-white text-[#111317] scale-95'
              : 'bg-[#12151B]/90 border-[#F97316]/60 text-[#FDBA74] hover:bg-[#291B12]'
          }`}
        >
          <ArrowDownToLine className="w-4 h-4 shrink-0" />
          <div className="text-left leading-tight">
            <div className="text-xs font-extrabold tracking-tight">GRIND</div>
            <div className="text-[9px] font-mono-num opacity-80">Snap</div>
          </div>
        </button>

        {/* Jump (Ollie) */}
        <button
          type="button"
          aria-label="Jump Ollie"
          onPointerDown={(e) => {
            e.preventDefault();
            triggerAction('jump');
          }}
          onPointerUp={() => releaseAction('jump')}
          onPointerLeave={() => releaseAction('jump')}
          onPointerCancel={() => releaseAction('jump')}
          className={`min-w-[78px] h-13 px-3 rounded-xl border flex items-center justify-center gap-1.5 transition-transform cursor-pointer touch-none ${
            pressedMap.jump
              ? 'bg-[#FACC15] border-white text-[#111317] scale-95'
              : 'bg-[#F97316]/95 border-[#FACC15] text-[#111317] hover:bg-[#FB923C]'
          }`}
        >
          <ArrowUp className="w-4 h-4 shrink-0 stroke-[2.75]" />
          <div className="text-left leading-tight">
            <div className="text-xs font-extrabold tracking-tight">JUMP</div>
            <div className="text-[9px] font-mono-num opacity-85">Ollie</div>
          </div>
        </button>
      </div>
    </div>
  );
};
