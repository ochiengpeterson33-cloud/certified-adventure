import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bus,
  Plus,
  Save,
  Trash2,
  ShieldAlert,
  Users,
  Lock,
  Unlock,
  Ban,
  CheckCircle2,
  Download,
  History,
  Settings2,
  Calendar,
  AlertTriangle,
  Wifi,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BusSeatMap } from '../components/BusSeatMap';
import {
  BUS_LAYOUT_PRESETS,
  DEFAULT_SEAT_CATEGORIES,
  normalizeBusLayout,
  generateBusGrid,
  type BusLayoutConfig,
  type SeatCategoryKey,
  type GeneratedSeatCell,
} from '../lib/busLayout';
import type { LiveSeatStatusEntry } from '../hooks/useEventBusBooking';

type AdminTab = 'monitor' | 'assignments' | 'fleet' | 'manifest';

export function EventBusesManager() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const initialEventId = searchParams.get('eventId') || '';

  const [activeTab, setActiveTab] = useState<AdminTab>('monitor');
  const [selectedEventId, setSelectedEventId] = useState<string>(initialEventId);
  const [selectedEventBusId, setSelectedEventBusId] = useState<string>('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Fleet / Layout Builder State
  const [editingBusId, setEditingBusId] = useState<string | null>(null);
  const [busName, setBusName] = useState('');
  const [busPlate, setBusPlate] = useState('');
  const [busType, setBusType] = useState('Executive Coach');
  const [busAmenities, setBusAmenities] = useState('AC, WiFi, USB Charging, Reclining Seats');
  const [busLayout, setBusLayout] = useState<BusLayoutConfig>(() =>
    structuredClone(BUS_LAYOUT_PRESETS['2+2_diagram_38'].config)
  );
  const [builderPaintMode, setBuilderPaintMode] = useState<SeatCategoryKey | 'disable'>('vip');

  // Event Bus Assignment Form State
  const [assignBusId, setAssignBusId] = useState('');
  const [assignDisplayName, setAssignDisplayName] = useState('');
  const [assignDeparturePoint, setAssignDeparturePoint] = useState('Nairobi CBD');
  const [assignTicketPrice, setAssignTicketPrice] = useState('2700');
  const [assignHoldMinutes, setAssignHoldMinutes] = useState('10');

  // Admin-only Supplier Record State
  const [supplierBusId, setSupplierBusId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [hireCost, setHireCost] = useState('');
  const [supplierNotes, setSupplierNotes] = useState('');

  // Live Seat Inspector State
  const [inspectedSeat, setInspectedSeat] = useState<string | null>(null);
  const [manualPassengerName, setManualPassengerName] = useState('');
  const [manualPassengerEmail, setManualPassengerEmail] = useState('');
  const [manualPassengerPhone, setManualPassengerPhone] = useState('');
  const [manualReason, setManualReason] = useState('');

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 5000);
  };

  // Load Events
  const { data: events = [] } = useQuery({
    queryKey: ['admin-events-list'],
    queryFn: async () => {
      const { data, error } = await supabase.from('events').select('*').order('event_date', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  useEffect(() => {
    if (!selectedEventId && events.length > 0) {
      setSelectedEventId(events[0].id);
    }
  }, [events, selectedEventId]);

  // Load Fleet Buses
  const { data: buses = [], refetch: refetchBuses, error: busesError } = useQuery({
    queryKey: ['admin-fleet-buses'],
    queryFn: async () => {
      const { data, error } = await supabase.from('buses').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  useEffect(() => {
    if (!assignBusId && buses.length > 0) {
      setAssignBusId(buses[0].id);
      setSupplierBusId(buses[0].id);
    }
  }, [buses, assignBusId]);

  // Load Assigned Event Buses
  const { data: eventBuses = [], refetch: refetchEventBuses } = useQuery({
    queryKey: ['admin-event-buses', selectedEventId],
    enabled: Boolean(selectedEventId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('event_buses')
        .select('*, buses(*)')
        .eq('event_id', selectedEventId)
        .order('display_order', { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  useEffect(() => {
    if (eventBuses.length === 0) {
      setSelectedEventBusId('');
      return;
    }
    if (!selectedEventBusId || !eventBuses.some((eb: any) => eb.id === selectedEventBusId)) {
      setSelectedEventBusId(eventBuses[0].id);
    }
  }, [eventBuses, selectedEventBusId]);

  // Load Confidential Admin-Only Supplier Records
  const { data: supplierRecords = [], refetch: refetchSuppliers } = useQuery({
    queryKey: ['admin-bus-suppliers', selectedEventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('bus_supplier_records')
        .select('*, buses(name)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  // Load Live Seat Reservations (with passenger PII for Admin Monitor)
  const { data: reservations = [], refetch: refetchReservations } = useQuery({
    queryKey: ['admin-seat-reservations', selectedEventBusId],
    enabled: Boolean(selectedEventBusId),
    queryFn: async () => {
      await supabase.rpc('purge_expired_seat_holds', { p_event_bus_id: selectedEventBusId });
      const { data, error } = await supabase
        .from('event_seat_reservations')
        .select('*')
        .eq('event_bus_id', selectedEventBusId);
      if (error) throw error;
      return data || [];
    },
  });

  // Load Event Tickets & Passenger Manifest
  const { data: manifestTickets = [], refetch: refetchTickets } = useQuery({
    queryKey: ['admin-event-tickets', selectedEventId, selectedEventBusId],
    enabled: Boolean(selectedEventId),
    queryFn: async () => {
      let query = supabase
        .from('event_tickets')
        .select('*, bookings(booking_reference, payment_status, status)')
        .eq('event_id', selectedEventId)
        .order('seat_number', { ascending: true });
      if (selectedEventBusId) {
        query = query.eq('event_bus_id', selectedEventBusId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
  });

  // Load Seat Audit Logs
  const { data: auditLogs = [], refetch: refetchAuditLogs } = useQuery({
    queryKey: ['admin-seat-audit-logs', selectedEventBusId],
    enabled: Boolean(selectedEventBusId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('seat_audit_logs')
        .select('*')
        .eq('event_bus_id', selectedEventBusId)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw error;
      return data || [];
    },
  });

  // Realtime sync on monitor view
  useEffect(() => {
    if (!selectedEventBusId) return;
    const channel = supabase
      .channel(`admin-monitor-${selectedEventBusId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_seat_status_public', filter: `event_bus_id=eq.${selectedEventBusId}` },
        () => {
          void refetchReservations();
          void refetchTickets();
          void refetchAuditLogs();
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [selectedEventBusId, refetchReservations, refetchTickets, refetchAuditLogs]);

  const activeEventBus = useMemo(
    () => eventBuses.find((eb: any) => eb.id === selectedEventBusId) || null,
    [eventBuses, selectedEventBusId]
  );

  const seatStateMap = useMemo(() => {
    const map: Record<string, LiveSeatStatusEntry> = {};
    for (const r of reservations as any[]) {
      map[String(r.seat_number).toUpperCase()] = {
        event_bus_id: r.event_bus_id,
        seat_number: String(r.seat_number).toUpperCase(),
        state: r.state,
        seat_category: r.seat_category || 'standard',
        expires_at: r.expires_at,
        is_mine: false,
      };
    }
    return map;
  }, [reservations]);

  const inspectedReservation = useMemo(() => {
    if (!inspectedSeat) return null;
    return (
      (reservations as any[]).find((r) => String(r.seat_number).toUpperCase() === inspectedSeat.toUpperCase()) || null
    );
  }, [reservations, inspectedSeat]);

  const builderGrid = useMemo(() => generateBusGrid(busLayout, 0), [busLayout]);

  const handleApplyPreset = (presetKey: keyof typeof BUS_LAYOUT_PRESETS) => {
    setBusLayout(structuredClone(BUS_LAYOUT_PRESETS[presetKey].config));
  };

  const handleBuilderSeatClick = (cell: GeneratedSeatCell) => {
    if (!cell.seatNumber) return;
    const seatKey = cell.seatNumber.toUpperCase();
    setBusLayout((prev) => {
      const next = structuredClone(prev);
      if (builderPaintMode === 'disable') {
        const set = new Set(next.disabledSeats);
        if (set.has(seatKey)) set.delete(seatKey);
        else set.add(seatKey);
        next.disabledSeats = Array.from(set);
      } else {
        next.disabledSeats = next.disabledSeats.filter((s) => s !== seatKey);
        next.seatCategories[seatKey] = builderPaintMode;
      }
      return next;
    });
  };

  const handleSaveBus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!busName.trim()) return;
    try {
      const grid = generateBusGrid(busLayout, 0);
      const payload = {
        name: busName.trim(),
        registration_plate: busPlate.trim() || null,
        bus_type: busType.trim() || 'Executive Coach',
        total_seats: grid.bookableSeatCount,
        layout_config: busLayout,
        amenities: busAmenities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        is_active: true,
      };
      if (editingBusId) {
        const { error } = await supabase.from('buses').update(payload).eq('id', editingBusId);
        if (error) throw error;
        showToast('success', 'Bus layout updated.');
      } else {
        const { error } = await supabase.from('buses').insert(payload);
        if (error) throw error;
        showToast('success', 'New fleet bus created.');
      }
      setEditingBusId(null);
      setBusName('');
      setBusPlate('');
      await refetchBuses();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save bus.');
    }
  };

  const handleAssignBusToEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId || !assignBusId) return;
    try {
      const busObj = buses.find((b: any) => b.id === assignBusId);
      const { error } = await supabase.from('event_buses').insert({
        event_id: selectedEventId,
        bus_id: assignBusId,
        display_name: assignDisplayName.trim() || busObj?.name || 'Assigned Coach',
        departure_point: assignDeparturePoint.trim() || 'Nairobi CBD',
        ticket_price: Math.max(0, Number(assignTicketPrice || 0)),
        hold_minutes: Math.min(60, Math.max(1, Number(assignHoldMinutes || 10))),
        is_active: true,
      });
      if (error) throw error;
      setAssignDisplayName('');
      showToast('success', 'Bus assigned to live event.');
      await refetchEventBuses();
      queryClient.invalidateQueries({ queryKey: ['events'] });
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to assign bus to event.');
    }
  };

  const handleSaveSupplierRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierBusId || !supplierName.trim()) return;
    try {
      const { error } = await supabase.from('bus_supplier_records').insert({
        bus_id: supplierBusId,
        event_id: selectedEventId || null,
        supplier_name: supplierName.trim(),
        supplier_phone: supplierPhone.trim() || null,
        driver_name: driverName.trim() || null,
        driver_phone: driverPhone.trim() || null,
        hire_cost: hireCost ? Number(hireCost) : null,
        internal_notes: supplierNotes.trim() || null,
      });
      if (error) throw error;
      setSupplierName('');
      setSupplierPhone('');
      setDriverName('');
      setDriverPhone('');
      setHireCost('');
      setSupplierNotes('');
      showToast('success', 'Confidential supplier record saved (Admin-only).');
      await refetchSuppliers();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save supplier record.');
    }
  };

  const handleAdminSeatAction = async (action: 'reserve' | 'block' | 'release') => {
    if (!selectedEventId || !selectedEventBusId || !inspectedSeat) return;
    try {
      const { data, error } = await supabase.rpc('admin_manage_event_seat', {
        p_event_id: selectedEventId,
        p_event_bus_id: selectedEventBusId,
        p_seat_number: inspectedSeat,
        p_action: action,
        p_reason: manualReason.trim() || null,
        p_passenger:
          action === 'reserve'
            ? {
                full_name: manualPassengerName.trim(),
                email: manualPassengerEmail.trim(),
                phone: manualPassengerPhone.trim(),
              }
            : null,
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Action failed');
      showToast('success', `Seat ${inspectedSeat} updated (${data.new_state}).`);
      setManualReason('');
      await Promise.all([refetchReservations(), refetchTickets(), refetchAuditLogs()]);
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to update seat.');
    }
  };

  const handleExportManifestCsv = () => {
    const headers = ['Seat', 'Category', 'Ticket Code', 'Booking Ref', 'Passenger Name', 'Email', 'Phone', 'Price', 'Status'];
    const rows = (manifestTickets as any[]).map((t) => [
      t.seat_number,
      t.seat_category,
      t.ticket_code,
      t.bookings?.booking_reference || '',
      t.passenger_name,
      t.passenger_email,
      t.passenger_phone || '',
      t.unit_price,
      t.status,
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `passenger-manifest-${selectedEventBusId || selectedEventId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const migrationError =
    (busesError as any)?.code === '42P01' || String((busesError as any)?.message || '').includes('does not exist');

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto font-['Poppins'] space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight flex items-center gap-2.5">
            <Bus className="w-7 h-7 text-[#E67A3A]" />
            <span>Event Buses & Seat Maps</span>
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            Configure custom bus seating layouts, assign fleet buses to Live Events, monitor live seat holds, and export passenger manifests.
          </p>
        </div>

        {/* Event Selector */}
        <div className="w-full sm:w-72">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
            Active Live Event
          </label>
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="w-full px-3 py-2.5 bg-white border border-gray-300 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-black"
          >
            {events.map((evt: any) => (
              <option key={evt.id} value={evt.id}>
                {evt.title} ({new Date(evt.event_date).toLocaleDateString()})
              </option>
            ))}
          </select>
        </div>
      </div>

      {notice && (
        <div
          className={`p-4 rounded-xl border flex items-center gap-2.5 text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          <span>{notice.text}</span>
        </div>
      )}

      {migrationError && (
        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Database Migration Required:</strong> Run{' '}
            <code className="px-1.5 py-0.5 bg-amber-100 rounded font-mono text-xs">
              supabase/live_event_bus_booking.sql
            </code>{' '}
            in your Supabase SQL Editor to activate live bus seating tables and atomic RPCs.
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {[
          { id: 'monitor', label: 'Live Seat Monitor', icon: Wifi },
          { id: 'assignments', label: 'Event Buses & Suppliers', icon: Calendar },
          { id: 'fleet', label: 'Bus Fleet & Layout Builder', icon: Settings2 },
          { id: 'manifest', label: 'Passenger Manifest & Audit', icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-black text-white shadow-sm'
                  : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: LIVE SEAT MONITOR & MANUAL ADMIN SEAT CONTROL
         ===================================================================== */}
      {activeTab === 'monitor' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-gray-900">Real-Time Seating Inspector</h2>
                <p className="text-xs text-gray-500">Click any seat to inspect reservation details, block, reserve, or release.</p>
              </div>
              <select
                value={selectedEventBusId}
                onChange={(e) => {
                  setSelectedEventBusId(e.target.value);
                  setInspectedSeat(null);
                }}
                className="px-3 py-2 border border-gray-300 rounded-xl text-sm font-semibold bg-white"
              >
                {eventBuses.length === 0 ? (
                  <option value="">No buses assigned to this event yet</option>
                ) : (
                  eventBuses.map((eb: any) => (
                    <option key={eb.id} value={eb.id}>
                      {eb.display_name} — KES {Number(eb.ticket_price || 0).toLocaleString()}
                    </option>
                  ))
                )}
              </select>
            </div>

            {activeEventBus ? (
              <BusSeatMap
                layoutConfig={activeEventBus.layout_override || activeEventBus.buses?.layout_config}
                basePrice={Number(activeEventBus.ticket_price || 0)}
                categoryPrices={activeEventBus.category_prices}
                seatStates={seatStateMap}
                selectedSeats={[]}
                adminMode={true}
                adminSelectedSeat={inspectedSeat}
                onToggleSeat={(cell) => setInspectedSeat(cell.seatNumber || null)}
              />
            ) : (
              <div className="py-16 text-center text-gray-500 border-2 border-dashed border-gray-200 rounded-2xl">
                Assign a bus to this event under <strong>Event Buses & Suppliers</strong> to monitor live seats.
              </div>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm space-y-4 h-fit">
            <h3 className="font-bold text-base text-gray-900 border-b border-gray-100 pb-3">
              {inspectedSeat ? `Seat ${inspectedSeat} Control` : 'Select a Seat to Inspect'}
            </h3>

            {inspectedSeat ? (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
                  <div>
                    <strong>Current State:</strong>{' '}
                    <span className="font-bold uppercase text-[#E67A3A]">
                      {inspectedReservation?.state || 'AVAILABLE'}
                    </span>
                  </div>
                  {inspectedReservation?.passenger_name && (
                    <div>
                      <strong>Passenger:</strong> {inspectedReservation.passenger_name}
                    </div>
                  )}
                  {inspectedReservation?.passenger_email && (
                    <div>
                      <strong>Email:</strong> {inspectedReservation.passenger_email}
                    </div>
                  )}
                  {inspectedReservation?.passenger_phone && (
                    <div>
                      <strong>Phone:</strong> {inspectedReservation.passenger_phone}
                    </div>
                  )}
                  {inspectedReservation?.expires_at && (
                    <div>
                      <strong>Hold Expires:</strong> {new Date(inspectedReservation.expires_at).toLocaleTimeString()}
                    </div>
                  )}
                  {inspectedReservation?.admin_note && (
                    <div>
                      <strong>Admin Note:</strong> {inspectedReservation.admin_note}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                    placeholder="Audit reason (optional)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                  <input
                    type="text"
                    value={manualPassengerName}
                    onChange={(e) => setManualPassengerName(e.target.value)}
                    placeholder="Passenger Name (for manual reserve)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="email"
                      value={manualPassengerEmail}
                      onChange={(e) => setManualPassengerEmail(e.target.value)}
                      placeholder="Email"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                    <input
                      type="tel"
                      value={manualPassengerPhone}
                      onChange={(e) => setManualPassengerPhone(e.target.value)}
                      placeholder="Phone"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleAdminSeatAction('reserve')}
                    className="w-full py-2.5 px-3 rounded-xl bg-black hover:bg-neutral-800 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Manually Reserve (Booked)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAdminSeatAction('block')}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Block Seat (Unavailable)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAdminSeatAction('release')}
                    className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Release to Available</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-500 py-8 text-center">
                Tap any seat inside the live bus grid on the left to inspect passenger details or override status.
              </p>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: EVENT BUS ASSIGNMENTS & ADMIN-ONLY SUPPLIER RECORDS
         ===================================================================== */}
      {activeTab === 'assignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Assign Bus to Selected Event */}
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-5">
            <h2 className="font-bold text-lg text-gray-900">Assign Fleet Bus to Event</h2>
            <form onSubmit={handleAssignBusToEvent} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Fleet Bus</label>
                <select
                  value={assignBusId}
                  onChange={(e) => setAssignBusId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                >
                  {buses.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.total_seats} seats · {b.bus_type})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Public Display Label</label>
                <input
                  type="text"
                  value={assignDisplayName}
                  onChange={(e) => setAssignDisplayName(e.target.value)}
                  placeholder="e.g. Bus A — Westlands Express Coach"
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Pickup Point</label>
                  <input
                    type="text"
                    value={assignDeparturePoint}
                    onChange={(e) => setAssignDeparturePoint(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Ticket Price (KES)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={assignTicketPrice}
                    onChange={(e) => setAssignTicketPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Hold TTL (Min)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={assignHoldMinutes}
                    onChange={(e) => setAssignHoldMinutes(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={buses.length === 0 || !selectedEventId}
                className="w-full py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Assign Bus to Event</span>
              </button>
            </form>

            <div className="pt-4 border-t border-gray-100 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">Assigned Buses</h3>
              {eventBuses.map((eb: any) => (
                <div
                  key={eb.id}
                  className="p-3 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-gray-900">{eb.display_name}</div>
                    <div className="text-gray-500">
                      {eb.buses?.bus_type} · {eb.buses?.total_seats} seats · KES {Number(eb.ticket_price).toLocaleString()} ·{' '}
                      {eb.hold_minutes}m hold
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await supabase.from('event_buses').delete().eq('id', eb.id);
                      await refetchEventBuses();
                      showToast('success', 'Bus assignment removed.');
                    }}
                    className="p-2 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
                    title="Remove assignment"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Strictly Admin-Only Confidential Supplier Details */}
          <div className="bg-white p-6 rounded-2xl border border-red-200/80 shadow-sm space-y-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-red-600" />
                  <span>Confidential Bus Suppliers (Admin-Only)</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Protected by Admin-only RLS policies. Never exposed to customers on public APIs or modals.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveSupplierRecord} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Fleet Bus</label>
                  <select
                    value={supplierBusId}
                    onChange={(e) => setSupplierBusId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs"
                  >
                    {buses.map((b: any) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Hire Cost (KES)</label>
                  <input
                    type="number"
                    min={0}
                    value={hireCost}
                    onChange={(e) => setHireCost(e.target.value)}
                    placeholder="45000"
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Supplier / Sacco Name"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
                <input
                  type="tel"
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(e.target.value)}
                  placeholder="Supplier Phone"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="Driver Name"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
                <input
                  type="tel"
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  placeholder="Driver Phone"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
              </div>

              <input
                type="text"
                value={supplierNotes}
                onChange={(e) => setSupplierNotes(e.target.value)}
                placeholder="Internal payment terms / deposit notes..."
                className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs"
              />

              <button
                type="submit"
                disabled={buses.length === 0}
                className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Save Confidential Supplier Record
              </button>
            </form>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {supplierRecords.map((sr: any) => (
                <div key={sr.id} className="p-3 rounded-xl bg-red-50/50 border border-red-100 text-xs flex justify-between">
                  <div>
                    <div className="font-bold text-gray-900">
                      {sr.supplier_name} · <span className="text-gray-600">{sr.buses?.name}</span>
                    </div>
                    <div className="text-gray-600">
                      Cost: {sr.hire_cost ? `KES ${Number(sr.hire_cost).toLocaleString()}` : 'N/A'} | Driver:{' '}
                      {sr.driver_name || 'TBD'} ({sr.driver_phone || '—'})
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: BUS FLEET & INTERACTIVE CUSTOM SEAT LAYOUT BUILDER
         ===================================================================== */}
      {activeTab === 'fleet' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <h2 className="font-bold text-lg text-gray-900">
              {editingBusId ? 'Edit Fleet Bus & Seat Map' : 'Create New Fleet Bus'}
            </h2>

            <form onSubmit={handleSaveBus} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={busName}
                  onChange={(e) => setBusName(e.target.value)}
                  placeholder="Bus Name (e.g. Executive Nganya #1)"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
                <input
                  type="text"
                  value={busType}
                  onChange={(e) => setBusType(e.target.value)}
                  placeholder="Bus Type (e.g. VIP Coach)"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={busPlate}
                  onChange={(e) => setBusPlate(e.target.value)}
                  placeholder="Registration Plate (optional)"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
                <input
                  type="text"
                  value={busAmenities}
                  onChange={(e) => setBusAmenities(e.target.value)}
                  placeholder="Amenities (comma-separated)"
                  className="px-3 py-2 border border-gray-300 rounded-xl text-xs"
                />
              </div>

              {/* Preset Templates */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">Layout Preset</label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(BUS_LAYOUT_PRESETS) as Array<keyof typeof BUS_LAYOUT_PRESETS>).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleApplyPreset(key)}
                      className="p-2 rounded-xl border border-gray-200 hover:border-black text-left text-xs cursor-pointer"
                    >
                      <div className="font-bold text-gray-900">{BUS_LAYOUT_PRESETS[key].label}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Dimensions & Door Controls */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs">
                <div>
                  <label className="font-bold block mb-1">Rows</label>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={busLayout.rows}
                    onChange={(e) =>
                      setBusLayout((p) => normalizeBusLayout({ ...p, template: 'custom', rows: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Left Cols</label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={busLayout.leftCols}
                    onChange={(e) =>
                      setBusLayout((p) =>
                        normalizeBusLayout({ ...p, template: 'custom', leftCols: Number(e.target.value) })
                      )
                    }
                    className="w-full px-2.5 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Right Cols</label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={busLayout.rightCols}
                    onChange={(e) =>
                      setBusLayout((p) =>
                        normalizeBusLayout({ ...p, template: 'custom', rightCols: Number(e.target.value) })
                      )
                    }
                    className="w-full px-2.5 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Driver Side</label>
                  <select
                    value={busLayout.driverSide}
                    onChange={(e) =>
                      setBusLayout((p) => ({ ...p, driverSide: e.target.value as 'left' | 'right' }))
                    }
                    className="w-full px-2 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="right">Right (KE)</option>
                    <option value="left">Left</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Back Row</label>
                  <select
                    value={busLayout.hasBackRow ? String(busLayout.backRowSeats) : '0'}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setBusLayout((p) => ({
                        ...p,
                        hasBackRow: val > 0,
                        backRowSeats: val > 0 ? val : p.backRowSeats,
                      }));
                    }}
                    className="w-full px-2 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="0">None</option>
                    <option value="4">4 Seats</option>
                    <option value="5">5 Seats</option>
                    <option value="6">6 Seats</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Front VIP</label>
                  <select
                    value={String(busLayout.frontRowSeats || 0)}
                    onChange={(e) =>
                      setBusLayout((p) =>
                        normalizeBusLayout({ ...p, template: 'custom', frontRowSeats: Number(e.target.value) })
                      )
                    }
                    className="w-full px-2 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="0">0 Seats</option>
                    <option value="1">1 Seat</option>
                    <option value="2">2 Seats</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={busLayout.frontDoor}
                    onChange={(e) => setBusLayout((p) => ({ ...p, frontDoor: e.target.checked }))}
                  />
                  Front Entrance Door
                </label>
                <label className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={busLayout.rearDoor}
                    onChange={(e) =>
                      setBusLayout((p) => ({
                        ...p,
                        rearDoor: e.target.checked,
                        rearDoorAfterRow: e.target.checked ? Math.ceil(p.rows / 2) : null,
                      }))
                    }
                  />
                  Mid Exit Door
                </label>
                <span className="ml-auto font-bold text-[#E67A3A]">
                  Bookable Capacity: {builderGrid.bookableSeatCount} Seats
                </span>
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-black hover:bg-neutral-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{editingBusId ? 'Update Fleet Bus' : 'Save New Fleet Bus'}</span>
              </button>
            </form>

            {/* Saved Fleet List */}
            <div className="pt-4 border-t border-gray-100 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">Fleet Buses ({buses.length})</h3>
              {buses.map((b: any) => (
                <div
                  key={b.id}
                  onClick={() => {
                    setEditingBusId(b.id);
                    setBusName(b.name);
                    setBusPlate(b.registration_plate || '');
                    setBusType(b.bus_type);
                    setBusAmenities(Array.isArray(b.amenities) ? b.amenities.join(', ') : '');
                    setBusLayout(normalizeBusLayout(b.layout_config));
                  }}
                  className="p-3 rounded-xl border border-gray-200 hover:border-black cursor-pointer flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-gray-900">{b.name}</div>
                    <div className="text-gray-500">
                      {b.bus_type} · {b.total_seats} seats
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#E67A3A]">Edit Layout</span>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Seat Category Painter */}
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <div>
              <h3 className="font-bold text-base text-gray-900">Visual Seat Category & Block Painter</h3>
              <p className="text-xs text-gray-500">Pick a brush below and click seats in the live preview to customize classes or disable seats.</p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              {(Object.keys(DEFAULT_SEAT_CATEGORIES) as SeatCategoryKey[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setBuilderPaintMode(cat)}
                  className={`px-3 py-1.5 rounded-lg border font-bold cursor-pointer ${
                    builderPaintMode === cat ? 'bg-black text-white border-black' : 'bg-white border-gray-300'
                  }`}
                >
                  {DEFAULT_SEAT_CATEGORIES[cat].label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setBuilderPaintMode('disable')}
                className={`px-3 py-1.5 rounded-lg border font-bold cursor-pointer ${
                  builderPaintMode === 'disable' ? 'bg-red-600 text-white border-red-600' : 'bg-white border-gray-300'
                }`}
              >
                Disable / Remove Seat
              </button>
            </div>

            <BusSeatMap
              layoutConfig={busLayout}
              basePrice={Number(assignTicketPrice || 0)}
              seatStates={{}}
              selectedSeats={[]}
              adminMode={true}
              onToggleSeat={handleBuilderSeatClick}
            />
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: PASSENGER MANIFEST & IMMUTABLE AUDIT LOGS
         ===================================================================== */}
      {activeTab === 'manifest' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-gray-900">Passenger Manifest ({manifestTickets.length} Tickets)</h2>
                <p className="text-xs text-gray-500">Confirmed boarding list and QR ticket references for this event.</p>
              </div>
              <button
                type="button"
                onClick={handleExportManifestCsv}
                disabled={manifestTickets.length === 0}
                className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-600">
                <thead className="bg-gray-50 uppercase text-gray-700 border-b border-gray-200">
                  <tr>
                    <th className="p-3">Seat</th>
                    <th className="p-3">Ticket Code</th>
                    <th className="p-3">Passenger</th>
                    <th className="p-3">Contact</th>
                    <th className="p-3">Booking Ref</th>
                    <th className="p-3">Fare</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {manifestTickets.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-gray-400">
                        No confirmed tickets yet for this event selection.
                      </td>
                    </tr>
                  ) : (
                    manifestTickets.map((t: any) => (
                      <tr key={t.id} className="border-b border-gray-100">
                        <td className="p-3 font-black text-gray-900">{t.seat_number}</td>
                        <td className="p-3 font-mono font-semibold">{t.ticket_code}</td>
                        <td className="p-3 font-semibold text-gray-900">{t.passenger_name}</td>
                        <td className="p-3">
                          <div>{t.passenger_email}</div>
                          <div className="text-gray-400">{t.passenger_phone}</div>
                        </td>
                        <td className="p-3 font-mono">{t.bookings?.booking_reference || '—'}</td>
                        <td className="p-3 font-bold">KES {Number(t.unit_price || 0).toLocaleString()}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold uppercase text-[10px]">
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-3">
            <h3 className="font-bold text-base text-gray-900 flex items-center gap-2">
              <History className="w-4 h-4 text-[#E67A3A]" />
              <span>Seat Activity Audit Trail</span>
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
              {auditLogs.map((log: any) => (
                <div key={log.id} className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex flex-wrap justify-between gap-2">
                  <div>
                    <strong className="text-gray-900">Seat {log.seat_number}</strong> ·{' '}
                    <span className="uppercase font-bold text-[#E67A3A]">{log.action}</span> ({log.previous_state || '—'} →{' '}
                    {log.new_state})
                    {log.reason && <span className="text-gray-500"> — {log.reason}</span>}
                  </div>
                  <div className="text-gray-400">
                    {log.actor_role} · {new Date(log.created_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
