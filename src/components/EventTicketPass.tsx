import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Ticket, Calendar, MapPin, Bus, Download, CheckCircle2 } from 'lucide-react';
import type { ConfirmedBookingPayload } from '../hooks/useEventBusBooking';

interface EventTicketPassProps {
  confirmation: ConfirmedBookingPayload;
  onClose: () => void;
}

export const EventTicketPass: React.FC<EventTicketPassProps> = ({ confirmation, onClose }) => {
  const [qrImages, setQrImages] = useState<Record<string, string>>({});

  useEffect(() => {
    let mounted = true;
    async function generateAll() {
      const next: Record<string, string> = {};
      for (const t of confirmation.tickets) {
        try {
          const payload = t.qr_payload || JSON.stringify({ ticket_code: t.ticket_code, seat: t.seat_number });
          next[t.ticket_code] = await QRCode.toDataURL(payload, {
            width: 220,
            margin: 1,
            color: { dark: '#08121B', light: '#FFFFFF' },
          });
        } catch {
          // ignore
        }
      }
      if (mounted) setQrImages(next);
    }
    void generateAll();
    return () => {
      mounted = false;
    };
  }, [confirmation]);

  const handleDownloadTicket = (ticketCode: string, seatNumber: string) => {
    const dataUrl = qrImages[ticketCode];
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${confirmation.booking_reference}-Seat-${seatNumber}-${ticketCode}.png`;
    link.click();
  };

  return (
    <div className="space-y-5">
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-500 mx-auto flex items-center justify-center">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h3 className="font-['Poppins'] font-black text-xl sm:text-2xl text-slate-900 dark:text-white">
          Booking Confirmed!
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-[#F4E8D2]/75">
          Booking Reference:{' '}
          <span className="font-mono font-bold text-[#FF6A00]">{confirmation.booking_reference}</span>
        </p>
      </div>

      {/* Trip & Bus Summary Banner */}
      <div className="rounded-2xl bg-slate-100/85 dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="flex items-start gap-2.5">
          <Calendar className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-white/50">Event</div>
            <div className="font-bold text-slate-900 dark:text-white">{confirmation.event?.title}</div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <MapPin className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-white/50">Location</div>
            <div className="font-bold text-slate-900 dark:text-white">{confirmation.event?.location || 'Kenya'}</div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <Bus className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-white/50">Assigned Bus</div>
            <div className="font-bold text-slate-900 dark:text-white">
              {confirmation.bus?.display_name} ({confirmation.bus?.bus_type})
            </div>
          </div>
        </div>
      </div>

      {/* Individual QR Tickets */}
      <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
        {confirmation.tickets.map((ticket) => (
          <div
            key={ticket.ticket_code}
            className="rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0D1E2E] p-4 flex flex-col sm:flex-row items-center gap-4 shadow-sm"
          >
            <div className="w-28 h-28 rounded-xl bg-white p-1.5 border border-slate-200 shrink-0 flex items-center justify-center">
              {qrImages[ticket.ticket_code] ? (
                <img
                  src={qrImages[ticket.ticket_code]}
                  alt={`QR Code for Seat ${ticket.seat_number}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <Ticket className="w-8 h-8 text-slate-400 animate-pulse" />
              )}
            </div>

            <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-[#FF6A00] text-[#08121B] font-black text-xs uppercase">
                  Seat {ticket.seat_number}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white/80 text-[10px] font-bold uppercase">
                  {ticket.seat_category}
                </span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {confirmation.currency} {Number(ticket.unit_price || 0).toLocaleString()}
                </span>
              </div>

              <div className="font-mono text-xs font-bold text-slate-800 dark:text-[#F4E8D2]">
                {ticket.ticket_code}
              </div>
              <div className="text-xs text-slate-500 dark:text-white/60 truncate">
                Passenger: {ticket.passenger_name}
              </div>

              {qrImages[ticket.ticket_code] && (
                <button
                  type="button"
                  onClick={() => handleDownloadTicket(ticket.ticket_code, ticket.seat_number)}
                  className="inline-flex items-center gap-1.5 mt-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white/15 hover:bg-black dark:hover:bg-white/25 text-white text-[11px] font-bold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save QR Pass</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
        <div className="text-xs text-slate-600 dark:text-white/70">
          Total Paid:{' '}
          <strong className="text-slate-900 dark:text-white">
            {confirmation.currency} {Number(confirmation.total_amount || 0).toLocaleString()}
          </strong>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] font-bold text-xs uppercase tracking-wider cursor-pointer transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  );
};
