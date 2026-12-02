/**
 * ข้อความภาษาอังกฤษของหน้าเว็บ self-owner ที่เทสใช้ (tests/web-ui/self-owner.spec.ts, tests/web-ui-write/self-owner-sign.write.spec.ts)
 *   ที่มา: packages/i18n/src/locales/en.ts ที่ pre/dev/review c90340b (เลขบรรทัดในวงเล็บ) ค่าที่เพิ่ม 1 ธ.ค. 2026 มาจาก feature/self-owner 614e7fa
 *   ชุดนี้รันเฉพาะภาษาอังกฤษ (ไฟล์เทสข้ามเมื่อ UI_LOCALE เป็น th) จึงไม่มีฉบับภาษาไทย
 */
export const SO = {
  /** selfOwnerWeb (615-631) */
  nav: {
    listings: 'Rooms and listings',
    myRooms: 'My rooms',
    addRoom: 'Add room',
    comingSoon: ['Interested people', 'Viewings', 'Tenants', 'Repairs'],
    documents: 'Documents',
    income: 'Income Report',
  },
  /** selfOwnerDashboard.demoNote (636) */
  demoNote: 'Sample data, not your rooms yet',
  /** selfOwnerDashboard.noRooms (646) */
  noRooms: 'No rooms yet. List your first room to get started.',
  /** agent.dashboard.webStates (2494-2501) */
  states: { errorTitle: 'Could not load this', retry: 'Try again', filteredTitle: 'No matches' },
  /** selfOwnerContracts (663-741) */
  contracts: {
    empty: 'No contracts yet',
    status: {
      awaiting_signature: 'Awaiting signature',
      processing: 'Signed by all, NESTYK is processing',
      ending_soon: 'Ending soon',
      active: 'Active',
      ended: 'Ended',
    },
    advanceRent: 'Advance rent',
    /** selfOwnerContracts.deposit (en.ts:695 ที่ 614e7fa) */
    deposit: 'Deposit',
    signFailed: 'Could not sign. Please try again.',
    signEmpty: 'Draw your signature before confirming.',
    readToEnd: 'Scroll to the end of the document before you can tick.',
    readDone: 'You have read to the end.',
    documentFailed: 'Could not open the document.',
    /** selfOwnerContracts.readNeedsDocument (en.ts:749 ที่ 614e7fa) แทน readToEnd เมื่อเปิดไฟล์ไม่ได้ */
    readNeedsDocument: 'Open the document first to read and sign it. Use Try again above.',
    /** กล่องถามก่อนออกจากการลงนาม (en.ts:750-753 ที่ 614e7fa) */
    leave: { title: 'Leave signing?', body: 'Your tick and the signature you drew will be lost.', confirm: 'Leave signing', stay: 'Keep signing' },
    signedTitle: 'Signed',
    signedAll: 'All parties have signed. The contract is in force.',
    waitingOthers: 'You have signed. Waiting for the other party.',
  },
  /** selfOwnerIncome (en.ts:756-777 ที่ 614e7fa และ 5dfe967) */
  income: {
    /** ป้ายของช่องเลือกเดือน (en.ts:773) */
    month: 'Month',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    // สถานะของแถว (en.ts:766-770 ที่ 614e7fa)
    paid: 'Paid',
    due: 'Not due yet',
    /** '{n} days overdue' */
    overdue: /\d+ days overdue/,
    awaitingReview: 'Awaiting confirmation',
    empty: 'No rent to collect this month',
  },
  /** ป้ายของตัวกรองสถานะ: selfOwnerRooms.filterLabel (en.ts:781 ที่ 614e7fa) และ selfOwnerContracts.filterLabel :665 (ทั้ง 2 หน้าและหน้ารายรับใช้ของหน้าห้อง) */
  filterLabel: 'Status',
} as const;

/** ค่าของตัวกรองสถานะในหน้าสัญญา (SelfOwnerContractsPage.web.tsx:39) */
export const SO_CONTRACT_FILTERS = ['awaiting_signature', 'processing', 'ending_soon', 'active', 'ended'] as const;
