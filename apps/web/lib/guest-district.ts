// Bangkok Metropolitan Administration's Thai and romanized district names.
// https://policy.bangkok.go.th/genseal/site/indexmap?KID=5462
const districts = [
  ['พระนคร', 'Phra Nakhon'], ['ดุสิต', 'Dusit'], ['หนองจอก', 'Nong Chok'],
  ['บางรัก', 'Bang Rak'], ['บางเขน', 'Bang Khen'], ['บางกะปิ', 'Bang Kapi'],
  ['ปทุมวัน', 'Pathum Wan'], ['ป้อมปราบศัตรูพ่าย', 'Pom Prap Sattru Phai'],
  ['พระโขนง', 'Phra Khanong'], ['มีนบุรี', 'Min Buri'], ['ลาดกระบัง', 'Lat Krabang'],
  ['ยานนาวา', 'Yan Nawa'], ['สัมพันธวงศ์', 'Samphanthawong'], ['พญาไท', 'Phaya Thai'],
  ['ธนบุรี', 'Thon Buri'], ['บางกอกใหญ่', 'Bangkok Yai'], ['ห้วยขวาง', 'Huai Khwang'],
  ['คลองสาน', 'Khlong San'], ['ตลิ่งชัน', 'Taling Chan'], ['บางกอกน้อย', 'Bangkok Noi'],
  ['บางขุนเทียน', 'Bang Khun Thian'], ['ภาษีเจริญ', 'Phasi Charoen'], ['หนองแขม', 'Nong Khaem'],
  ['ราษฎร์บูรณะ', 'Rat Burana'], ['บางพลัด', 'Bang Phlat'], ['ดินแดง', 'Din Daeng'],
  ['บึงกุ่ม', 'Bueng Kum'], ['สาทร', 'Sathon'], ['บางซื่อ', 'Bang Sue'], ['จตุจักร', 'Chatuchak'],
  ['บางคอแหลม', 'Bang Kho Laem'], ['ประเวศ', 'Prawet'], ['คลองเตย', 'Khlong Toei'],
  ['สวนหลวง', 'Suan Luang'], ['จอมทอง', 'Chom Thong'], ['ดอนเมือง', 'Don Mueang'],
  ['ราชเทวี', 'Ratchathewi'], ['ลาดพร้าว', 'Lat Phrao'], ['วัฒนา', 'Watthana'], ['บางแค', 'Bang Khae'],
  ['หลักสี่', 'Lak Si'], ['สายไหม', 'Sai Mai'], ['คันนายาว', 'Khan Na Yao'],
  ['สะพานสูง', 'Saphan Sung'], ['วังทองหลาง', 'Wang Thonglang'], ['คลองสามวา', 'Khlong Sam Wa'],
  ['บางนา', 'Bang Na'], ['ทวีวัฒนา', 'Thawi Watthana'], ['ทุ่งครุ', 'Thung Khru'], ['บางบอน', 'Bang Bon'],
  // Districts with Thai and English labels already accepted by the marketplace's province zones.
  ['เมืองสมุทรปราการ', 'Mueang Samut Prakan'], ['บางพลี', 'Bang Phli'], ['ธัญบุรี', 'Thanyaburi'],
  ['คลองหลวง', 'Khlong Luang'], ['เมืองนนทบุรี', 'Mueang Nonthaburi'], ['ปากเกร็ด', 'Pak Kret'],
  ['ศรีราชา', 'Si Racha'], ['เมืองชลบุรี', 'Mueang Chon Buri'], ['บางละมุง', 'Bang Lamung'],
  ['พานทอง', 'Phan Thong'], ['เมืองเชียงใหม่', 'Mueang Chiang Mai'], ['หางดง', 'Hang Dong'],
  ['สันทราย', 'San Sai'], ['เมืองภูเก็ต', 'Mueang Phuket'], ['กะทู้', 'Kathu'], ['ถลาง', 'Thalang'],
  ['ปลวกแดง', 'Pluak Daeng'], ['เมืองระยอง', 'Mueang Rayong'], ['บ้านฉาง', 'Ban Chang'],
  ['เมืองขอนแก่น', 'Mueang Khon Kaen'], ['เมืองนครราชสีมา', 'Mueang Nakhon Ratchasima'],
  ['สูงเนิน', 'Sung Noen'], ['ปากช่อง', 'Pak Chong'], ['พระนครศรีอยุธยา', 'Phra Nakhon Si Ayutthaya'],
  ['อุทัย', 'Uthai'], ['บางปะอิน', 'Bang Pa-in'], ['วังน้อย', 'Wang Noi'], ['หาดใหญ่', 'Hat Yai'],
  ['หัวหิน', 'Hua Hin'], ['ปราณบุรี', 'Pran Buri'], ['เมืองอุดรธานี', 'Mueang Udon Thani'],
] as const;

function districtKey(name: string): string {
  return name.normalize('NFC').trim().toLowerCase().replace(/^(?:เขต|อำเภอ|อ\.)\s*|^(?:khet|amphoe)\s+|\s+district$/g, '').replace(/[\s-]/g, '');
}

const districtNames = new Map<string, readonly [string, string]>();
for (const names of districts) {
  for (const name of names) districtNames.set(districtKey(name), names);
}
// Alternate spellings already accepted by the marketplace's Bangkok areas.
for (const [alias, canonical] of [
  ['Sathorn', 'Sathon'], ['Wattana', 'Watthana'], ['Rajthevee', 'Ratchathewi'],
  ['Don Muang', 'Don Mueang'], ['Ladprao', 'Lat Phrao'], ['Klong Toey', 'Khlong Toei'],
  ['Huay Kwang', 'Huai Khwang'], ['Huai Kwang', 'Huai Khwang'],
]) {
  const names = districtNames.get(districtKey(canonical));
  if (names) districtNames.set(districtKey(alias), names);
}

export function guestDistrictName(district: string | null, locale: string): string | null {
  if (!district?.trim()) return null;
  const names = districtNames.get(districtKey(district));
  return names ? names[locale === 'th' ? 0 : 1] : district.trim();
}
