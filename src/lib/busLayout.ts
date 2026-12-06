export const MAX_SEATS_PER_PERSON = 2;

export type SeatCategoryKey = 'standard' | 'vip' | 'window' | 'recliner';

export type SeatVisualState = 'AVAILABLE' | 'SELECTED' | 'HELD' | 'BOOKED' | 'UNAVAILABLE';

export interface SeatCategoryConfig {
  label: string;
  color: string; // hex accent for category badge/border
  priceDelta?: number; // added on top of bus ticket_price
  priceOverride?: number | null; // explicit price if set
}

export interface BusLayoutConfig {
  template: '2+2_diagram_38' | '2+2_coach' | '2+1_vip' | '3+2_shuttle' | 'coaster_28' | 'custom';
  rows: number;
  leftCols: number;
  rightCols: number;
  frontRowSeats: number; // 0, 1, or 2 yellow front co-driver seats beside the driver cabin
  driverSide: 'right' | 'left';
  frontDoor: boolean;
  rearDoor: boolean;
  rearDoorAfterRow?: number | null;
  hasBackRow: boolean;
  backRowSeats: number;
  seatNumberingMode: 'alphanumeric' | 'sequential';
  disabledSeats: string[];
  seatCategories: Record<string, SeatCategoryKey>;
  seatLabelOverrides: Record<string, string>;
  categories: Record<SeatCategoryKey, SeatCategoryConfig>;
}

export interface GeneratedSeatCell {
  kind: 'seat' | 'aisle' | 'door';
  rowIndex: number;
  colIndex: number;
  seatNumber?: string;
  rawCode?: string;
  isFrontRow?: boolean;
  category: SeatCategoryKey;
  categoryLabel: string;
  categoryColor: string;
  unitPrice: number;
  isDisabled: boolean;
  doorLabel?: string;
}

export interface GeneratedBusGrid {
  frontRow: GeneratedSeatCell[];
  rows: GeneratedSeatCell[][];
  backRow: GeneratedSeatCell[];
  totalGridCols: number;
  bookableSeatCount: number;
  seatMapByNumber: Record<string, GeneratedSeatCell>;
}

export const DEFAULT_SEAT_CATEGORIES: Record<SeatCategoryKey, SeatCategoryConfig> = {
  standard: { label: 'Standard', color: '#29492F', priceDelta: 0, priceOverride: null },
  vip: { label: 'VIP Front', color: '#E67A3A', priceDelta: 500, priceOverride: null },
  window: { label: 'Window', color: '#8B5A2B', priceDelta: 0, priceOverride: null },
  recliner: { label: 'Executive', color: '#C87D32', priceDelta: 300, priceOverride: null },
};

export const BUS_LAYOUT_PRESETS: Record<
  Exclude<BusLayoutConfig['template'], 'custom'>,
  { label: string; description: string; config: BusLayoutConfig }
> = {
  '2+2_diagram_38': {
    label: '38-Seater Tour Coach (2+2)',
    description: '9 rows of 2+2 cabin seats plus 2 front co-driver VIP seats alongside the driver.',
    config: {
      template: '2+2_diagram_38',
      rows: 9,
      leftCols: 2,
      rightCols: 2,
      frontRowSeats: 2,
      driverSide: 'right',
      frontDoor: true,
      rearDoor: false,
      rearDoorAfterRow: null,
      hasBackRow: false,
      backRowSeats: 5,
      seatNumberingMode: 'alphanumeric',
      disabledSeats: [],
      seatCategories: {
        F1: 'vip',
        F2: 'vip',
        '1A': 'vip',
        '1B': 'vip',
        '1C': 'vip',
        '1D': 'vip',
      },
      seatLabelOverrides: {},
      categories: { ...DEFAULT_SEAT_CATEGORIES },
    },
  },
  '2+2_coach': {
    label: '45-Seater Luxury Coach (2+2)',
    description: '10 rows of 2+2 plus 5-seat back row with front & mid exit doors.',
    config: {
      template: '2+2_coach',
      rows: 10,
      leftCols: 2,
      rightCols: 2,
      frontRowSeats: 0,
      driverSide: 'right',
      frontDoor: true,
      rearDoor: true,
      rearDoorAfterRow: 5,
      hasBackRow: true,
      backRowSeats: 5,
      seatNumberingMode: 'alphanumeric',
      disabledSeats: [],
      seatCategories: {
        '1A': 'vip',
        '1B': 'vip',
        '1C': 'vip',
        '1D': 'vip',
      },
      seatLabelOverrides: {},
      categories: { ...DEFAULT_SEAT_CATEGORIES },
    },
  },
  '2+1_vip': {
    label: '32-Seater VIP Executive (2+1)',
    description: 'Extra-wide 2+1 recliner layout with 1 front VIP co-driver seat and 4-seat rear lounge row (32 seats).',
    config: {
      template: '2+1_vip',
      rows: 9,
      leftCols: 2,
      rightCols: 1,
      frontRowSeats: 1,
      driverSide: 'right',
      frontDoor: true,
      rearDoor: false,
      rearDoorAfterRow: null,
      hasBackRow: true,
      backRowSeats: 4,
      seatNumberingMode: 'alphanumeric',
      disabledSeats: [],
      seatCategories: {
        F1: 'vip',
        '1A': 'vip',
        '1B': 'vip',
        '1C': 'vip',
        '2A': 'recliner',
        '2B': 'recliner',
        '2C': 'recliner',
      },
      seatLabelOverrides: {},
      categories: { ...DEFAULT_SEAT_CATEGORIES },
    },
  },
  coaster_28: {
    label: '29-Seater Coaster Bus',
    description: 'Compact 2+2 safari coaster (6 rows + 5-seat back row).',
    config: {
      template: 'coaster_28',
      rows: 6,
      leftCols: 2,
      rightCols: 2,
      frontRowSeats: 0,
      driverSide: 'right',
      frontDoor: true,
      rearDoor: false,
      rearDoorAfterRow: null,
      hasBackRow: true,
      backRowSeats: 5,
      seatNumberingMode: 'alphanumeric',
      disabledSeats: [],
      seatCategories: {
        '1A': 'vip',
        '1B': 'vip',
        '1C': 'vip',
        '1D': 'vip',
      },
      seatLabelOverrides: {},
      categories: { ...DEFAULT_SEAT_CATEGORIES },
    },
  },
  '3+2_shuttle': {
    label: '60-Seater High-Capacity (3+2)',
    description: '11 rows of 3+2 plus 5-seat back row for festival shuttles.',
    config: {
      template: '3+2_shuttle',
      rows: 11,
      leftCols: 3,
      rightCols: 2,
      frontRowSeats: 0,
      driverSide: 'right',
      frontDoor: true,
      rearDoor: true,
      rearDoorAfterRow: 6,
      hasBackRow: true,
      backRowSeats: 5,
      seatNumberingMode: 'alphanumeric',
      disabledSeats: [],
      seatCategories: {
        '1A': 'vip',
        '1B': 'vip',
        '1C': 'vip',
        '1D': 'vip',
        '1E': 'vip',
      },
      seatLabelOverrides: {},
      categories: { ...DEFAULT_SEAT_CATEGORIES },
    },
  },
};

const VALID_CATEGORY_KEYS: SeatCategoryKey[] = ['standard', 'vip', 'window', 'recliner'];

function sanitizeCategoryKey(val: unknown, fallback: SeatCategoryKey = 'standard'): SeatCategoryKey {
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase() as SeatCategoryKey;
    if (VALID_CATEGORY_KEYS.includes(clean)) return clean;
  }
  return fallback;
}

function sanitizeSeatCategoryConfig(
  rawCat: any,
  fallback: SeatCategoryConfig
): SeatCategoryConfig {
  if (!rawCat || typeof rawCat !== 'object') {
    return { ...fallback };
  }
  const label =
    typeof rawCat.label === 'string' && rawCat.label.trim() ? rawCat.label.trim() : fallback.label;
  const color =
    typeof rawCat.color === 'string' && rawCat.color.trim() ? rawCat.color.trim() : fallback.color;
  const priceDelta =
    rawCat.priceDelta !== undefined && rawCat.priceDelta !== null && Number.isFinite(Number(rawCat.priceDelta))
      ? Number(rawCat.priceDelta)
      : fallback.priceDelta;
  const priceOverride =
    rawCat.priceOverride !== undefined &&
    rawCat.priceOverride !== null &&
    rawCat.priceOverride !== '' &&
    Number.isFinite(Number(rawCat.priceOverride))
      ? Number(rawCat.priceOverride)
      : null;
  return { label, color, priceDelta, priceOverride };
}

export function normalizeBusLayout(rawInput: any): BusLayoutConfig {
  const base = BUS_LAYOUT_PRESETS['2+2_diagram_38'].config;
  let raw = rawInput;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  if (!raw || typeof raw !== 'object') {
    return structuredClone(base);
  }

  const rows = clampInt(raw.rows, BUS_LAYOUT_PRESETS['2+2_coach'].config.rows, 2, 24);
  const leftCols = clampInt(raw.leftCols, base.leftCols, 1, 4);
  const rightCols = clampInt(raw.rightCols, base.rightCols, 1, 4);
  const frontRowSeats = clampInt(raw.frontRowSeats, 0, 0, 2);
  const hasBackRow =
    typeof raw.hasBackRow === 'boolean'
      ? raw.hasBackRow
      : raw.template === '2+2_diagram_38'
      ? false
      : true;
  const maxBack = leftCols + rightCols + 1;
  const backRowSeats = clampInt(raw.backRowSeats, maxBack, 2, Math.max(maxBack, 7));

  const mergedCategories: Record<SeatCategoryKey, SeatCategoryConfig> = {
    standard: sanitizeSeatCategoryConfig(raw.categories?.standard, DEFAULT_SEAT_CATEGORIES.standard),
    vip: sanitizeSeatCategoryConfig(raw.categories?.vip, DEFAULT_SEAT_CATEGORIES.vip),
    window: sanitizeSeatCategoryConfig(raw.categories?.window, DEFAULT_SEAT_CATEGORIES.window),
    recliner: sanitizeSeatCategoryConfig(raw.categories?.recliner, DEFAULT_SEAT_CATEGORIES.recliner),
  };

  const normalizedSeatCategories: Record<string, SeatCategoryKey> = {};
  if (raw.seatCategories && typeof raw.seatCategories === 'object' && !Array.isArray(raw.seatCategories)) {
    for (const [k, v] of Object.entries(raw.seatCategories)) {
      const seatKey = String(k || '').trim().toUpperCase();
      if (!seatKey) continue;
      normalizedSeatCategories[seatKey] = sanitizeCategoryKey(v, 'standard');
    }
  }

  const normalizedOverrides: Record<string, string> = {};
  if (
    raw.seatLabelOverrides &&
    typeof raw.seatLabelOverrides === 'object' &&
    !Array.isArray(raw.seatLabelOverrides)
  ) {
    for (const [k, v] of Object.entries(raw.seatLabelOverrides)) {
      const seatKey = String(k || '').trim().toUpperCase();
      if (!seatKey || v === null || v === undefined) continue;
      const overrideVal = typeof v === 'string' || typeof v === 'number' ? String(v).trim().toUpperCase() : '';
      if (overrideVal) {
        normalizedOverrides[seatKey] = overrideVal;
      }
    }
  }

  return {
    template: ['2+2_diagram_38', '2+2_coach', '2+1_vip', '3+2_shuttle', 'coaster_28', 'custom'].includes(
      raw.template
    )
      ? raw.template
      : 'custom',
    rows,
    leftCols,
    rightCols,
    frontRowSeats,
    driverSide: raw.driverSide === 'left' ? 'left' : 'right',
    frontDoor: raw.frontDoor !== false,
    rearDoor: Boolean(raw.rearDoor),
    rearDoorAfterRow:
      raw.rearDoor && Number.isFinite(Number(raw.rearDoorAfterRow))
        ? clampInt(raw.rearDoorAfterRow, Math.ceil(rows / 2), 1, rows - 1)
        : raw.rearDoor
        ? Math.ceil(rows / 2)
        : null,
    hasBackRow,
    backRowSeats,
    seatNumberingMode: raw.seatNumberingMode === 'sequential' ? 'sequential' : 'alphanumeric',
    disabledSeats: Array.isArray(raw.disabledSeats)
      ? raw.disabledSeats
          .filter((s: unknown) => s !== null && s !== undefined)
          .map((s: unknown) => String(s).trim().toUpperCase())
          .filter(Boolean)
      : [],
    seatCategories: normalizedSeatCategories,
    seatLabelOverrides: normalizedOverrides,
    categories: mergedCategories,
  };
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function resolveSeatUnitPrice(
  category: SeatCategoryKey,
  layout: BusLayoutConfig,
  basePrice: number,
  categoryPrices?: Record<string, number> | null
): number {
  if (categoryPrices && categoryPrices[category] !== undefined && categoryPrices[category] !== null) {
    const num = Number(categoryPrices[category]);
    if (Number.isFinite(num) && num >= 0) return num;
  }

  const catCfg = layout.categories?.[category] || DEFAULT_SEAT_CATEGORIES[category];
  if (catCfg?.priceOverride !== null && catCfg?.priceOverride !== undefined) {
    const ov = Number(catCfg.priceOverride);
    if (Number.isFinite(ov) && ov >= 0) return ov;
  }

  const delta = Number(catCfg?.priceDelta || 0);
  return Math.max(0, Number(basePrice || 0) + (Number.isFinite(delta) ? delta : 0));
}

export function generateBusGrid(
  rawLayout: any,
  basePrice: number = 0,
  categoryPrices?: Record<string, number> | null
): GeneratedBusGrid {
  const layout = normalizeBusLayout(rawLayout);
  const disabledSet = new Set(layout.disabledSeats.map((s) => s.toUpperCase()));
  const totalGridCols = layout.leftCols + 1 + layout.rightCols; // +1 central aisle
  const colLetters = 'ABCDEFGH'.split('');
  const frontRow: GeneratedSeatCell[] = [];
  const rows: GeneratedSeatCell[][] = [];
  const seatMapByNumber: Record<string, GeneratedSeatCell> = {};
  let seqCounter = 1;
  let bookableSeatCount = 0;

  // Front cabin co-driver seats (e.g. F1, F2 yellow seats beside the driver)
  for (let fc = 0; fc < layout.frontRowSeats; fc++) {
    const defaultCode = `F${fc + 1}`;
    const seatNumber = (layout.seatLabelOverrides[defaultCode] || defaultCode).toUpperCase();
    const isDisabled = disabledSet.has(seatNumber) || disabledSet.has(defaultCode);
    const category = (layout.seatCategories[seatNumber] ||
      layout.seatCategories[defaultCode] ||
      'vip') as SeatCategoryKey;
    const catCfg = layout.categories[category] || DEFAULT_SEAT_CATEGORIES.vip;
    const unitPrice = resolveSeatUnitPrice(category, layout, basePrice, categoryPrices);

    const cell: GeneratedSeatCell = {
      kind: 'seat',
      rowIndex: -1,
      colIndex: fc,
      seatNumber,
      rawCode: defaultCode,
      isFrontRow: true,
      category,
      categoryLabel: catCfg.label,
      categoryColor: catCfg.color,
      unitPrice,
      isDisabled,
    };
    frontRow.push(cell);
    seatMapByNumber[seatNumber] = cell;
    if (!isDisabled) bookableSeatCount += 1;
  }

  for (let r = 0; r < layout.rows; r++) {
    const rowCells: GeneratedSeatCell[] = [];
    const rowNum = r + 1;

    // Optional mid/rear exit door row marker integrated cleanly without breaking seat numbering
    let colPos = 0;
    for (let lc = 0; lc < layout.leftCols; lc++) {
      const defaultCode = `${rowNum}${colLetters[colPos]}`;
      const seatNumber = (
        layout.seatLabelOverrides[defaultCode] ||
        (layout.seatNumberingMode === 'sequential' ? String(seqCounter) : defaultCode)
      ).toUpperCase();
      seqCounter += 1;
      colPos += 1;

      const isDisabled = disabledSet.has(seatNumber) || disabledSet.has(defaultCode);
      const isRearDoorCutout =
        layout.rearDoor &&
        layout.rearDoorAfterRow === rowNum &&
        layout.driverSide === 'right' &&
        lc === 0;

      if (isRearDoorCutout) {
        rowCells.push({
          kind: 'door',
          rowIndex: r,
          colIndex: lc,
          category: 'standard',
          categoryLabel: 'Exit Door',
          categoryColor: '#64748B',
          unitPrice: 0,
          isDisabled: true,
          doorLabel: 'EXIT',
        });
        continue;
      }

      const category = (layout.seatCategories[seatNumber] ||
        layout.seatCategories[defaultCode] ||
        'standard') as SeatCategoryKey;
      const catCfg = layout.categories[category] || DEFAULT_SEAT_CATEGORIES.standard;
      const unitPrice = resolveSeatUnitPrice(category, layout, basePrice, categoryPrices);

      const cell: GeneratedSeatCell = {
        kind: 'seat',
        rowIndex: r,
        colIndex: lc,
        seatNumber,
        rawCode: defaultCode,
        category,
        categoryLabel: catCfg.label,
        categoryColor: catCfg.color,
        unitPrice,
        isDisabled,
      };
      rowCells.push(cell);
      seatMapByNumber[seatNumber] = cell;
      if (!isDisabled) bookableSeatCount += 1;
    }

    // Central aisle cell
    rowCells.push({
      kind: 'aisle',
      rowIndex: r,
      colIndex: layout.leftCols,
      category: 'standard',
      categoryLabel: 'Aisle',
      categoryColor: '#475569',
      unitPrice: 0,
      isDisabled: true,
    });

    for (let rc = 0; rc < layout.rightCols; rc++) {
      const defaultCode = `${rowNum}${colLetters[colPos]}`;
      const seatNumber = (
        layout.seatLabelOverrides[defaultCode] ||
        (layout.seatNumberingMode === 'sequential' ? String(seqCounter) : defaultCode)
      ).toUpperCase();
      seqCounter += 1;
      colPos += 1;

      const isDisabled = disabledSet.has(seatNumber) || disabledSet.has(defaultCode);
      const isRearDoorCutout =
        layout.rearDoor &&
        layout.rearDoorAfterRow === rowNum &&
        layout.driverSide === 'left' &&
        rc === layout.rightCols - 1;

      if (isRearDoorCutout) {
        rowCells.push({
          kind: 'door',
          rowIndex: r,
          colIndex: layout.leftCols + 1 + rc,
          category: 'standard',
          categoryLabel: 'Exit Door',
          categoryColor: '#64748B',
          unitPrice: 0,
          isDisabled: true,
          doorLabel: 'EXIT',
        });
        continue;
      }

      const category = (layout.seatCategories[seatNumber] ||
        layout.seatCategories[defaultCode] ||
        'standard') as SeatCategoryKey;
      const catCfg = layout.categories[category] || DEFAULT_SEAT_CATEGORIES.standard;
      const unitPrice = resolveSeatUnitPrice(category, layout, basePrice, categoryPrices);

      const cell: GeneratedSeatCell = {
        kind: 'seat',
        rowIndex: r,
        colIndex: layout.leftCols + 1 + rc,
        seatNumber,
        rawCode: defaultCode,
        category,
        categoryLabel: catCfg.label,
        categoryColor: catCfg.color,
        unitPrice,
        isDisabled,
      };
      rowCells.push(cell);
      seatMapByNumber[seatNumber] = cell;
      if (!isDisabled) bookableSeatCount += 1;
    }

    rows.push(rowCells);
  }

  const backRow: GeneratedSeatCell[] = [];
  if (layout.hasBackRow) {
    const backRowNum = layout.rows + 1;
    for (let bc = 0; bc < layout.backRowSeats; bc++) {
      const defaultCode = `${backRowNum}${colLetters[bc] || String(bc + 1)}`;
      const seatNumber = (
        layout.seatLabelOverrides[defaultCode] ||
        (layout.seatNumberingMode === 'sequential' ? String(seqCounter) : defaultCode)
      ).toUpperCase();
      seqCounter += 1;

      const isDisabled = disabledSet.has(seatNumber) || disabledSet.has(defaultCode);
      const category = (layout.seatCategories[seatNumber] ||
        layout.seatCategories[defaultCode] ||
        'standard') as SeatCategoryKey;
      const catCfg = layout.categories[category] || DEFAULT_SEAT_CATEGORIES.standard;
      const unitPrice = resolveSeatUnitPrice(category, layout, basePrice, categoryPrices);

      const cell: GeneratedSeatCell = {
        kind: 'seat',
        rowIndex: layout.rows,
        colIndex: bc,
        seatNumber,
        rawCode: defaultCode,
        category,
        categoryLabel: catCfg.label,
        categoryColor: catCfg.color,
        unitPrice,
        isDisabled,
      };
      backRow.push(cell);
      seatMapByNumber[seatNumber] = cell;
      if (!isDisabled) bookableSeatCount += 1;
    }
  }

  return {
    frontRow,
    rows,
    backRow,
    totalGridCols,
    bookableSeatCount,
    seatMapByNumber,
  };
}
