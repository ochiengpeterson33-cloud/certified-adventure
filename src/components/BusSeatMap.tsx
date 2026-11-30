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
          className="w-6 sm:w-8 self-stretch flex items-center justify-center bg-slate-300/40 dark:bg-white/[0.04] select-none shrink-0"
          aria-hidden="true"
        >
          {cell.rowIndex === 0 && (
            <span className="text-[7px] sm:text-[8px] font-extrabold tracking-[0.18em] text-slate-500/75 dark:text-white/30 uppercase">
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
          className="min-w-[44px] h-[44px] sm:w-[48px] sm:h-[46px] rounded-xl border border-dashed border-amber-500/50 bg-amber-500/15 flex flex-col items-center justify-center text-[9px] font-bold text-amber-700 dark:text-amber-300 select-none shrink-0"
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
    let backrestColor = '#111827';
    if (state === 'SELECTED') {
      cushionClass =
        'bg-[#FF6A00] text-[#08121B] shadow-[0_6px_16px_rgba(255,106,0,0.45)] ring-2 ring-[#FF6A00]/70';
      backrestColor = '#7C2D12';
    } else if (state === 'BOOKED') {
      cushionClass = 'bg-slate-300 dark:bg-slate-700/80 text-slate-500 dark:text-slate-400';
      backrestColor = '#475569';
    } else if (state === 'HELD') {
      cushionClass =
        'bg-amber-400/30 dark:bg-amber-500/25 text-amber-900 dark:text-amber-200 border border-dashed border-amber-500';
      backrestColor = '#D97706';
    } else if (state === 'UNAVAILABLE') {
      cushionClass = 'bg-slate-400/45 dark:bg-slate-900/75 text-slate-500 dark:text-white/25 opacity-50';
      backrestColor = '#1E293B';
    } else if (cell.isFrontRow) {
      cushionClass = 'bg-[#FACC15] hover:bg-[#EAB308] text-slate-950 shadow-sm hover:shadow-md';
      backrestColor = '#111827';
    } else {
      cushionClass = 'bg-[#0284C7] hover:bg-[#0369A1] text-white shadow-sm hover:shadow-md';
      backrestColor = '#0F172A';
    }

    const statusLabel =
      state === 'BOOKED'
        ? 'Already Booked'
        : state === 'HELD'
        ? 'Held by another traveler'
        : state === 'UNAVAILABLE'
        ? 'Unavailable'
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
        className={`group relative min-w-[44px] min-h-[44px] w-[44px] h-[44px] sm:w-[48px] sm:h-[46px] rounded-t-xl rounded-b-lg transition-colors duration-150 flex flex-col items-center justify-center select-none overflow-hidden shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6A00] ${cushionClass} ${
          isClickable ? 'cursor-pointer' : 'cursor-not-allowed'
        } ${isAdminFocused ? 'ring-2 ring-sky-300' : ''}`}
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
          {state === 'HELD' && <Clock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-300" />}
          {state === 'UNAVAILABLE' && <Ban className="w-2.5 h-2.5 opacity-60" />}
          {state === 'AVAILABLE' && categoryStr !== 'standard' && (
            <span
              className="text-[7px] font-black uppercase px-1 rounded leading-tight"
              style={{
                backgroundColor: cell.isFrontRow ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.2)',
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
        className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-700 dark:text-white/85"
      >
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded-t bg-[#0284C7] border-b-[3px] border-slate-900 inline-block shrink-0" />
          Available
        </span>
        {grid.frontRow.length > 0 && (
          <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
            <span className="w-3.5 h-3.5 rounded-t bg-[#FACC15] border-b-[3px] border-slate-900 inline-block shrink-0" />
            Front VIP
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded-t bg-[#FF6A00] border-b-[3px] border-[#7C2D12] inline-block shrink-0" />
          Selected
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded bg-amber-400/35 border border-dashed border-amber-500 inline-block shrink-0" />
          Held
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded bg-slate-300 dark:bg-slate-700 inline-block shrink-0" />
          Booked
        </span>
      </div>

      {/* Cardless, Borderless Interactive Bus Seating Arrangement Viewport */}
      <div className="w-full min-w-0 overflow-x-auto overscroll-x-contain touch-pan-x pt-1 pb-2">
        <div className="mx-auto w-fit pt-4 pb-2 px-3 sm:px-5">
            {/* Coach Outer Wrapper (holds protruding side mirrors & exterior wheel arches) */}
            <div className="relative mx-auto w-fit">
              {/* Protruding Left & Right Wing Mirrors */}
              <div
                aria-hidden="true"
                className="absolute -left-3.5 sm:-left-5 -top-3 w-3.5 sm:w-5 h-7 pointer-events-none flex flex-col items-start"
              >
                <div className="w-3 sm:w-4 h-2 bg-slate-900 dark:bg-slate-200 rounded-l-full" />
                <div className="w-1.5 h-4 bg-slate-900 dark:bg-slate-200 ml-1.5 sm:ml-2.5 rotate-[-22deg] origin-top rounded-b" />
              </div>
              <div
                aria-hidden="true"
                className="absolute -right-3.5 sm:-right-5 -top-3 w-3.5 sm:w-5 h-7 pointer-events-none flex flex-col items-end"
              >
                <div className="w-3 sm:w-4 h-2 bg-slate-900 dark:bg-slate-200 rounded-r-full" />
                <div className="w-1.5 h-4 bg-slate-900 dark:bg-slate-200 mr-1.5 sm:mr-2.5 rotate-[22deg] origin-top rounded-b" />
              </div>

              {/* 4 Exterior Wheel Arches */}
              <div
                aria-hidden="true"
                className="absolute -left-1.5 top-[18%] w-1.5 h-12 rounded-l-full bg-slate-900 dark:bg-slate-400"
              />
              <div
                aria-hidden="true"
                className="absolute -right-1.5 top-[18%] w-1.5 h-12 rounded-r-full bg-slate-900 dark:bg-slate-400"
              />
              <div
                aria-hidden="true"
                className="absolute -left-1.5 bottom-[16%] w-1.5 h-14 rounded-l-full bg-slate-900 dark:bg-slate-400"
              />
              <div
                aria-hidden="true"
                className="absolute -right-1.5 bottom-[16%] w-1.5 h-14 rounded-r-full bg-slate-900 dark:bg-slate-400"
              />

              {/* Physical Bus Chassis Shell */}
              <div className="relative rounded-t-[26px] rounded-b-[18px] border-[4px] sm:border-[5px] border-slate-500/85 dark:border-slate-500/70 bg-[#EEF2F6] dark:bg-[#0D1B2A] shadow-2xl overflow-hidden">
                {/* Angled Windshield & Curved Front Visor */}
                <div className="relative bg-gradient-to-b from-slate-600 via-slate-400/70 to-slate-200/80 dark:from-slate-700 dark:via-slate-800/80 dark:to-[#0D1B2A] px-3 sm:px-4 pt-2 pb-2.5 border-b border-slate-400/50 dark:border-white/10">
                  <div className="h-1.5 w-3/4 mx-auto rounded-full bg-slate-900/40 dark:bg-white/20 mb-1" />
                  <div className="flex items-center justify-between gap-2 text-[9px] font-black uppercase tracking-[0.18em] sm:tracking-[0.22em] text-slate-800/75 dark:text-white/55">
                    <span>{layout.frontDoor ? 'Entrance' : ''}</span>
                    <span>Front Windshield</span>
                    <span>{layout.driverSide === 'right' ? 'Driver' : ''}</span>
                  </div>
                </div>

                {/* Front Cabin Row: Driver + Steering Wheel & Optional Yellow Front Co-Driver Seats */}
                <div className="px-2.5 sm:px-4 pt-3 pb-2.5 border-b-2 border-slate-300/80 dark:border-white/15 bg-slate-200/55 dark:bg-white/[0.03]">
                  <div
                    className={`flex items-end justify-center gap-1.5 sm:gap-2 ${
                      layout.driverSide === 'left' ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    {/* Passenger-side front bay */}
                    <div
                      className="flex items-end justify-center gap-1.5 sm:gap-2"
                      style={{ minWidth: `${frontLeftCount * 44}px` }}
                    >
                      {grid.frontRow.length > 0 ? (
                        grid.frontRow.map((fCell, fIdx) => renderSeatButton(fCell, `front-${fIdx}`))
                      ) : layout.frontDoor ? (
                        <div className="w-full h-[44px] rounded-xl border border-dashed border-emerald-600/45 bg-emerald-500/15 flex items-center justify-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 px-2">
                          <DoorOpen className="w-3.5 h-3.5" />
                          <span>DOOR</span>
                        </div>
                      ) : (
                        <div className="h-[44px]" />
                      )}
                    </div>

                    {/* Center Cabin Divider / Corridor Start */}
                    <div
                      className="w-6 sm:w-8 h-[48px] bg-slate-300/40 dark:bg-white/[0.04] shrink-0"
                      aria-hidden="true"
                    />

                    {/* Driver Seat + Steering Wheel */}
                    <div
                      className="flex items-end justify-end gap-1.5 sm:gap-2"
                      style={{ minWidth: `${frontRightCount * 44}px` }}
                    >
                      <div
                        className="relative flex flex-col items-center select-none"
                        title="Driver Cockpit"
                        aria-label="Driver seat and steering wheel"
                      >
                        <SteeringWheelSvg className="w-6 h-6 text-slate-800 dark:text-slate-200 -mb-1.5 z-10" />
                        <div
                          className="w-[44px] sm:w-[46px] h-[38px] rounded-t-xl rounded-b-lg bg-[#FACC15] flex items-center justify-center text-[9px] font-black text-slate-950 uppercase tracking-tight"
                          style={{
                            boxShadow: 'inset 0 -6px 0 0 #111827, inset 2px 0 0 0 #111827, inset -2px 0 0 0 #111827',
                          }}
                        >
                          DRV
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Passenger Seat Deck with Continuous Central Corridor */}
                <div className="px-2.5 sm:px-4 py-3 space-y-2">
                  {grid.rows.map((rowCells, rIdx) => (
                    <div key={`row-${rIdx}`} className="flex items-stretch gap-1.5 sm:gap-2 justify-center">
                      {rowCells.map((cell, cIdx) => renderSeatButton(cell, `r${rIdx}-c${cIdx}`))}
                    </div>
                  ))}

                  {/* Optional Rear Lounge Bench */}
                  {grid.backRow.length > 0 && (
                    <div className="pt-2.5 mt-2 border-t border-dashed border-slate-300 dark:border-white/15 flex items-center gap-1.5 sm:gap-2 justify-center">
                      {grid.backRow.map((cell, bIdx) => renderSeatButton(cell, `back-${bIdx}`))}
                    </div>
                  )}
                </div>

                {/* Rear Coach Tail Trim */}
                <div className="px-4 py-2 bg-slate-300/70 dark:bg-slate-900/70 border-t border-slate-400/40 dark:border-white/10 text-center text-[9px] font-extrabold uppercase tracking-[0.24em] text-slate-600 dark:text-white/40">
                  Rear of Bus
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
  );
};
