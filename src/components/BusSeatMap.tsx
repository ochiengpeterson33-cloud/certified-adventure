import React, { useMemo } from 'react';
import { Lock, Check, Ban, DoorOpen, Clock } from 'lucide-react';
import {
  generateBusGrid,
  normalizeBusLayout,
  type BusLayoutConfig,
  type SeatVisualState,
  type GeneratedSeatCell,
} from '../lib/busLayout';
import type { LiveSeatStatusEntry } from '../hooks/useEventBusBooking';

interface BusSeatMapProps {
  layoutConfig: BusLayoutConfig | Record<string, any>;
  basePrice: number;
  categoryPrices?: Record<string, number>;
  currency?: string;
  seatStates: Record<string, LiveSeatStatusEntry>;
  selectedSeats: string[];
  onToggleSeat: (seat: GeneratedSeatCell, currentState: SeatVisualState) => void;
  disabled?: boolean;
  adminMode?: boolean;
  adminSelectedSeat?: string | null;
  maxSelectableSeats?: number;
}

/** Crisp top-down steering wheel icon matching overhead coach diagram */
const SteeringWheelSvg: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <circle cx="18" cy="18" r="13.5" stroke="currentColor" strokeWidth="3.2" />
    <circle cx="18" cy="18" r="3.6" fill="currentColor" />
    <path d="M5.5 16.5H14.5M21.5 16.5H30.5M18 21.5V31" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

export const BusSeatMap: React.FC<BusSeatMapProps> = ({
  layoutConfig,
  basePrice,
  categoryPrices,
  currency = 'KES',
  seatStates,
  selectedSeats,
  onToggleSeat,
  disabled = false,
  adminMode = false,
  adminSelectedSeat = null,
  maxSelectableSeats,
}) => {
  const layout = useMemo(() => normalizeBusLayout(layoutConfig), [layoutConfig]);
  const grid = useMemo(
    () => generateBusGrid(layout, basePrice, categoryPrices),
    [layout, basePrice, categoryPrices]
  );

  const safeSeatStates = useMemo(
    () => (seatStates && typeof seatStates === 'object' ? seatStates : {}),
    [seatStates]
  );

  const selectedSet = useMemo(
    () =>
      new Set(
        (Array.isArray(selectedSeats) ? selectedSeats : [])
          .filter((s) => s !== null && s !== undefined && String(s).trim() !== '')
          .map((s) => String(s).trim().toUpperCase())
      ),
    [selectedSeats]
  );

  const resolveState = (cell: GeneratedSeatCell): SeatVisualState => {
    if (cell.isDisabled || !cell.seatNumber) return 'UNAVAILABLE';
    const key = String(cell.seatNumber).toUpperCase();
    const remote = safeSeatStates[key];
    if (remote?.state === 'BOOKED') return 'BOOKED';
    if (remote?.state === 'UNAVAILABLE') return 'UNAVAILABLE';
    if (selectedSet.has(key) || remote?.state === 'SELECTED' || (remote?.state === 'HELD' && remote.is_mine)) {
      return 'SELECTED';
    }
    if (remote?.state === 'HELD') return 'HELD';
    return 'AVAILABLE';
  };

  const renderSeatButton = (cell: GeneratedSeatCell, idxKey: string) => {
    if (cell.kind === 'aisle') {
      return (
        <div
          key={idxKey}
          className="w-4 sm:w-8 self-stretch flex items-center justify-center bg-[#08121B]/[0.05] dark:bg-[#F4E8D2]/[0.04] select-none shrink-0"
          aria-hidden="true"
        >
          {cell.rowIndex === 0 && (
            <span className="text-[6px] sm:text-[8px] font-extrabold tracking-[0.14em] sm:tracking-[0.18em] text-[#08121B]/45 dark:text-[#F4E8D2]/35 uppercase">
              Aisle
            </span>
          )}
        </div>
      );
    }

    if (cell.kind === 'door') {
      return (
        <div
          key={idxKey}
          className="min-w-[40px] w-[clamp(40px,10.5vw,48px)] h-[clamp(42px,11vw,46px)] rounded-xl border border-dashed border-[#29492F]/55 bg-[#29492F]/15 flex flex-col items-center justify-center text-[9px] font-bold text-[#29492F] dark:text-[#98CFA2] select-none shrink-0"
        >
          <DoorOpen className="w-3.5 h-3.5 mb-0.5" />
          <span>{cell.doorLabel || 'EXIT'}</span>
        </div>
      );
    }

    const state = resolveState(cell);
    const isAdminFocused =
      adminMode &&
      Boolean(adminSelectedSeat) &&
      String(adminSelectedSeat).toUpperCase() === String(cell.seatNumber || '').toUpperCase();
    const isClickable = adminMode
      ? Boolean(cell.seatNumber)
      : !disabled && (state === 'AVAILABLE' || state === 'SELECTED');

    let cushionClass = '';
    let backrestColor = '#142617';
    if (state === 'SELECTED') {
      cushionClass =
        'bg-gradient-to-b from-[#FF7B1C] to-[#E66318] text-white shadow-[0_6px_16px_rgba(230,122,58,0.45)] ring-2 ring-[#FF6A00]/80';
      backrestColor = '#7C2D12';
    } else if (state === 'BOOKED') {
      cushionClass = 'bg-[#E2DCD2] dark:bg-[#19232E] text-[#7D776F] dark:text-white/35';
      backrestColor = '#2C3540';
    } else if (state === 'HELD') {
      cushionClass =
        'bg-[#E67A3A]/18 dark:bg-[#E67A3A]/20 text-[#9A4212] dark:text-[#F4C4A0] border border-dashed border-[#E67A3A]/75';
      backrestColor = '#9A4212';
    } else if (state === 'UNAVAILABLE') {
      cushionClass = 'bg-[#DFD9CE]/60 dark:bg-[#0D141C]/80 text-[#7D776F] dark:text-white/25 opacity-50';
      backrestColor = '#1F2933';
    } else if (cell.isFrontRow) {
      cushionClass =
        'bg-[#F4E8D2] hover:bg-[#EBDCBE] dark:bg-[#E8D5B5] dark:hover:bg-[#F4E8D2] text-[#08121B] shadow-sm hover:shadow-md';
      backrestColor = '#8C5226';
    } else {
      cushionClass =
        'bg-[#29492F] hover:bg-[#35603D] text-[#F4E8D2] shadow-sm hover:shadow-md';
      backrestColor = '#142617';
    }

    const isAtSelectionCap =
      !adminMode &&
      maxSelectableSeats !== undefined &&
      state === 'AVAILABLE' &&
      selectedSet.size >= maxSelectableSeats;

    const statusLabel =
      state === 'BOOKED'
        ? 'Already Booked'
        : state === 'HELD'
        ? 'Held by another traveler'
        : state === 'UNAVAILABLE'
        ? 'Unavailable'
        : isAtSelectionCap
        ? `Maximum ${maxSelectableSeats} seats selected — tap a selected seat to change`
        : state;

    const categoryStr = typeof cell.category === 'string' ? cell.category : 'standard';
    const categoryLabel = typeof cell.categoryLabel === 'string' ? cell.categoryLabel : 'Standard';
    const safePrice = Number.isFinite(Number(cell.unitPrice)) ? Number(cell.unitPrice) : 0;

    return (
      <button
        key={idxKey}
        type="button"
        disabled={!isClickable}
        aria-disabled={!isClickable}
        aria-pressed={isClickable ? state === 'SELECTED' : undefined}
        onClick={() => isClickable && onToggleSeat(cell, state)}
        title={`${cell.seatNumber} • ${categoryLabel} (${currency} ${safePrice.toLocaleString()}) — ${statusLabel}`}
        aria-label={`Seat ${cell.seatNumber}, ${categoryLabel}, ${statusLabel}`}
        className={`group relative min-w-[40px] min-h-[42px] w-[clamp(40px,10.5vw,48px)] h-[clamp(42px,11vw,46px)] rounded-t-xl rounded-b-lg transition-colors duration-150 flex flex-col items-center justify-center select-none overflow-hidden shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6A00] ${cushionClass} ${
          isAtSelectionCap ? 'opacity-65' : ''
        } ${
          isClickable ? 'cursor-pointer' : 'cursor-not-allowed'
        } ${isAdminFocused ? 'ring-2 ring-[#FF6A00]' : ''}`}
        style={{
          boxShadow:
            state === 'SELECTED'
              ? undefined
              : `inset 0 -6px 0 0 ${backrestColor}, inset 2px 0 0 0 ${backrestColor}, inset -2px 0 0 0 ${backrestColor}`,
        }}
      >
        <span className="font-['Poppins'] font-extrabold text-[11px] sm:text-xs leading-none tracking-tight tabular-nums -mt-1">
          {cell.seatNumber}
        </span>

        <span className="h-3 flex items-center justify-center -mt-0.5 mb-0.5">
          {state === 'SELECTED' && <Check className="w-3 h-3 stroke-[3]" />}
          {state === 'BOOKED' && <Lock className="w-2.5 h-2.5 opacity-80" />}
          {state === 'HELD' && <Clock className="w-2.5 h-2.5 text-[#E67A3A]" />}
          {state === 'UNAVAILABLE' && <Ban className="w-2.5 h-2.5 opacity-60" />}
          {state === 'AVAILABLE' && categoryStr !== 'standard' && (
            <span
              className="text-[7px] font-black uppercase px-1 rounded leading-tight"
              style={{
                backgroundColor: cell.isFrontRow ? 'rgba(8,18,27,0.14)' : 'rgba(244,232,210,0.18)',
              }}
            >
              {cell.isFrontRow ? 'VIP' : categoryStr.slice(0, 3)}
            </span>
          )}
        </span>
      </button>
    );
  };

  const frontLeftCount = layout.leftCols;
  const frontRightCount = layout.rightCols;

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Seat Availability Legend */}
      <div
        role="region"
        aria-label="Seat availability legend"
        className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3.5 sm:gap-x-4 gap-y-2 text-xs text-slate-700 dark:text-[#F4E8D2]/85"
      >
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded-t bg-[#29492F] border-b-[3px] border-[#142617] inline-block shrink-0" />
          Available
        </span>
        {grid.frontRow.length > 0 && (
          <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
            <span className="w-3.5 h-3.5 rounded-t bg-[#F4E8D2] border border-[#8C5226]/40 border-b-[3px] border-b-[#8C5226] inline-block shrink-0" />
            Front VIP
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded-t bg-[#FF6A00] border-b-[3px] border-[#7C2D12] inline-block shrink-0" />
          Selected
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded bg-[#E67A3A]/20 border border-dashed border-[#E67A3A]/80 inline-block shrink-0" />
          Held
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded bg-[#E2DCD2] dark:bg-[#19232E] border-b-[3px] border-[#2C3540] inline-block shrink-0" />
          Booked
        </span>
      </div>

      {/* Cardless, Borderless Interactive Bus Seating Arrangement Viewport */}
      <div className="w-full min-w-0 overflow-x-auto overscroll-x-contain touch-pan-x pt-1 pb-2">
        <div className="mx-auto w-fit pt-3 pb-2 px-2 sm:px-5">
            {/* Coach Outer Wrapper (holds protruding side mirrors & exterior wheel arches) */}
            <div className="relative mx-auto w-fit">
              {/* Protruding Left & Right Wing Mirrors */}
              <div
                aria-hidden="true"
                className="hidden sm:flex absolute -left-5 -top-3 w-5 h-7 pointer-events-none flex-col items-start"
              >
                <div className="w-4 h-2 bg-[#08121B] dark:bg-[#F4E8D2]/85 rounded-l-full" />
                <div className="w-1.5 h-4 bg-[#08121B] dark:bg-[#F4E8D2]/85 ml-2.5 rotate-[-22deg] origin-top rounded-b" />
              </div>
              <div
                aria-hidden="true"
                className="hidden sm:flex absolute -right-5 -top-3 w-5 h-7 pointer-events-none flex-col items-end"
              >
                <div className="w-4 h-2 bg-[#08121B] dark:bg-[#F4E8D2]/85 rounded-r-full" />
                <div className="w-1.5 h-4 bg-[#08121B] dark:bg-[#F4E8D2]/85 mr-2.5 rotate-[22deg] origin-top rounded-b" />
              </div>

              {/* 4 Exterior Wheel Arches */}
              <div
                aria-hidden="true"
                className="hidden sm:block absolute -left-1.5 top-[18%] w-1.5 h-12 rounded-l-full bg-[#08121B]/75 dark:bg-[#F4E8D2]/50"
              />
              <div
                aria-hidden="true"
                className="hidden sm:block absolute -right-1.5 top-[18%] w-1.5 h-12 rounded-r-full bg-[#08121B]/75 dark:bg-[#F4E8D2]/50"
              />
              <div
                aria-hidden="true"
                className="hidden sm:block absolute -left-1.5 bottom-[16%] w-1.5 h-14 rounded-l-full bg-[#08121B]/75 dark:bg-[#F4E8D2]/50"
              />
              <div
                aria-hidden="true"
                className="hidden sm:block absolute -right-1.5 bottom-[16%] w-1.5 h-14 rounded-r-full bg-[#08121B]/75 dark:bg-[#F4E8D2]/50"
              />

              {/* Physical Bus Chassis Shell */}
              <div className="relative rounded-t-[24px] sm:rounded-t-[26px] rounded-b-[16px] sm:rounded-b-[18px] border-[3px] sm:border-[5px] border-[#08121B]/25 dark:border-[#F4E8D2]/22 bg-[#F5F2EC] dark:bg-[#0B141E] shadow-2xl overflow-hidden">
                {/* Angled Windshield & Curved Front Visor */}
                <div className="relative bg-gradient-to-b from-[#08121B] to-[#132333] px-3 sm:px-4 pt-2 pb-2.5 border-b border-[#E67A3A]/35">
                  <div className="h-1.5 w-3/4 mx-auto rounded-full bg-[#F4E8D2]/25 mb-1" />
                  <div className="flex items-center justify-between gap-2 text-[9px] font-black uppercase tracking-[0.16em] sm:tracking-[0.22em] text-[#F4E8D2]/80">
                    <span>{layout.frontDoor ? 'Entrance' : ''}</span>
                    <span>Front Windshield</span>
                    <span>{layout.driverSide === 'right' ? 'Driver' : ''}</span>
                  </div>
                </div>

                {/* Front Cabin Row: Driver + Steering Wheel & Optional VIP Front Co-Driver Seats */}
                <div className="px-2 sm:px-4 pt-2.5 sm:pt-3 pb-2.5 border-b-2 border-[#08121B]/12 dark:border-[#F4E8D2]/12 bg-[#EAE4D9]/70 dark:bg-white/[0.03]">
                  <div
                    className={`flex items-end justify-center gap-1 sm:gap-2 ${
                      layout.driverSide === 'left' ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    {/* Passenger-side front bay */}
                    <div
                      className="flex items-end justify-center gap-1 sm:gap-2"
                      style={{ minWidth: `${frontLeftCount * 40}px` }}
                    >
                      {grid.frontRow.length > 0 ? (
                        grid.frontRow.map((fCell, fIdx) => renderSeatButton(fCell, `front-${fIdx}`))
                      ) : layout.frontDoor ? (
                        <div className="w-full h-[42px] rounded-xl border border-dashed border-[#29492F]/50 bg-[#29492F]/15 flex items-center justify-center gap-1 text-[10px] font-bold text-[#29492F] dark:text-[#98CFA2] px-2">
                          <DoorOpen className="w-3.5 h-3.5" />
                          <span>DOOR</span>
                        </div>
                      ) : (
                        <div className="h-[42px]" />
                      )}
                    </div>

                    {/* Center Cabin Divider / Corridor Start */}
                    <div
                      className="w-4 sm:w-8 h-[44px] sm:h-[48px] bg-[#08121B]/[0.05] dark:bg-[#F4E8D2]/[0.04] shrink-0"
                      aria-hidden="true"
                    />

                    {/* Driver Seat + Steering Wheel */}
                    <div
                      className="flex items-end justify-end gap-1 sm:gap-2"
                      style={{ minWidth: `${frontRightCount * 40}px` }}
                    >
                      <div
                        className="relative flex flex-col items-center select-none"
                        title="Driver Cockpit"
                        aria-label="Driver seat and steering wheel"
                      >
                        <SteeringWheelSvg className="w-5 h-5 sm:w-6 sm:h-6 text-[#08121B] dark:text-[#F4E8D2] -mb-1.5 z-10" />
                        <div
                          className="w-[40px] sm:w-[46px] h-[36px] sm:h-[38px] rounded-t-xl rounded-b-lg bg-[#08121B] dark:bg-[#172636] flex items-center justify-center text-[9px] font-black text-[#F4E8D2] uppercase tracking-tight"
                          style={{
                            boxShadow: 'inset 0 -6px 0 0 #E67A3A, inset 2px 0 0 0 #08121B, inset -2px 0 0 0 #08121B',
                          }}
                        >
                          DRV
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Passenger Seat Deck with Continuous Central Corridor */}
                <div className="px-2 sm:px-4 py-2.5 sm:py-3 space-y-1.5 sm:space-y-2">
                  {grid.rows.map((rowCells, rIdx) => (
                    <div key={`row-${rIdx}`} className="flex items-stretch gap-1 sm:gap-2 justify-center">
                      {rowCells.map((cell, cIdx) => renderSeatButton(cell, `r${rIdx}-c${cIdx}`))}
                    </div>
                  ))}

                  {/* Optional Rear Lounge Bench */}
                  {grid.backRow.length > 0 && (
                    <div className="pt-2.5 mt-2 border-t border-dashed border-[#08121B]/15 dark:border-[#F4E8D2]/15 flex items-center gap-1 sm:gap-2 justify-center">
                      {grid.backRow.map((cell, bIdx) => renderSeatButton(cell, `back-${bIdx}`))}
                    </div>
                  )}
                </div>

                {/* Rear Coach Tail Trim */}
                <div className="px-4 py-2 bg-[#EAE4D9]/80 dark:bg-[#08121B]/85 border-t border-[#08121B]/12 dark:border-[#F4E8D2]/12 text-center text-[9px] font-extrabold uppercase tracking-[0.24em] text-[#08121B]/55 dark:text-[#F4E8D2]/45">
                  Rear of Bus
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
  );
};
