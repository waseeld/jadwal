// English names for imported course titles (English interface only).
// The portal gives Arabic titles only. We translate a title only when every word is known;
// otherwise the Arabic title is kept, so a guess is never shown as a fact.

// Whole titles first (longest match wins), then single words.
const PHRASES = {
  'القرآن الكريم': 'The Noble Quran',
  'أصول الفقه': 'Usul al-Fiqh',
  'علوم القرآن': "Qur'anic Sciences",
  'علوم الحديث': 'Hadith Sciences',
  'مصطلح الحديث': 'Hadith Terminology',
  'الثقافة الإسلامية': 'Islamic Culture',
  'السيرة النبوية': 'Prophetic Biography',
  'القواعد الفقهية': 'Legal Maxims',
  'مقاصد الشريعة': 'Objectives of Sharia',
  'الفقه المقارن': 'Comparative Fiqh',
  'اللغة العربية': 'Arabic Language',
  'اللغة الإنجليزية': 'English Language',
  'مهارات الكتابة': 'Writing Skills',
  'مهارات الاتصال': 'Communication Skills',
  'مهارات القراءة': 'Reading Skills',
  'مقدمة في البرمجة': 'Introduction to Programming',
  'هياكل البيانات': 'Data Structures',
  'قواعد البيانات': 'Databases',
  'التفاضل والتكامل': 'Calculus',
  'مبادئ الإحصاء': 'Principles of Statistics',
  'الدعوة والاحتساب': "Da'wah and Hisbah",
  'تاريخ التشريع': 'History of Legislation',
  'آيات الأحكام': 'Verses of Rulings',
  'أحاديث الأحكام': 'Hadiths of Rulings',
};
const WORDS = {
  'فقه': 'Fiqh', 'الفقه': 'Fiqh', 'تفسير': 'Tafsir', 'التفسير': 'Tafsir', 'حديث': 'Hadith', 'الحديث': 'Hadith',
  'عقيدة': 'Aqidah', 'العقيدة': 'Aqidah', 'توحيد': 'Tawhid', 'التوحيد': 'Tawhid', 'نحو': 'Nahw (Grammar)', 'النحو': 'Nahw (Grammar)',
  'صرف': 'Sarf (Morphology)', 'الصرف': 'Sarf (Morphology)', 'بلاغة': 'Balagha (Rhetoric)', 'البلاغة': 'Balagha (Rhetoric)',
  'أدب': 'Literature', 'الأدب': 'Literature', 'تجويد': 'Tajwid', 'التجويد': 'Tajwid', 'قراءات': "Qira'at", 'القراءات': "Qira'at",
  'فرائض': 'Inheritance', 'الفرائض': 'Inheritance', 'دعوة': "Da'wah", 'الدعوة': "Da'wah", 'تاريخ': 'History', 'التاريخ': 'History',
  'سيرة': 'Sirah', 'السيرة': 'Sirah', 'منطق': 'Logic', 'المنطق': 'Logic', 'عروض': "'Arud (Prosody)", 'العروض': "'Arud (Prosody)",
  'إملاء': 'Dictation', 'الإملاء': 'Dictation', 'خط': 'Calligraphy', 'الخط': 'Calligraphy', 'تخريج': 'Takhrij', 'التخريج': 'Takhrij',
  'إحصاء': 'Statistics', 'برمجة': 'Programming', 'رياضيات': 'Mathematics', 'فيزياء': 'Physics',
  'مقدمة': 'Introduction', 'مبادئ': 'Principles', 'مدخل': 'Introduction', 'نظري': 'Theory', 'عملي': 'Practical',
  'و': 'and', 'في': 'in', 'إلى': 'to',
};
const DIGITS = '٠١٢٣٤٥٦٧٨٩';
const norm = (s) => String(s || '')
  .replace(/[ً-ْٰ]/g, '') // harakat
  .replace(/[٠-٩]/g, (d) => DIGITS.indexOf(d))
  .replace(/\s+/g, ' ').trim();

export function translateCourse(name) {
  let rest = norm(name);
  if (!rest) return null;
  const out = [];
  const phrases = Object.keys(PHRASES).sort((a, b) => b.length - a.length);
  while (rest) {
    const hit = phrases.find((p) => rest === p || rest.startsWith(p + ' ') || rest.startsWith(p + '('));
    if (hit) { out.push(PHRASES[hit]); rest = rest.slice(hit.length).trim(); continue; }
    const m = /^(\(?\d+\)?|[A-Za-z0-9-]+)(\s|$)/.exec(rest); // numbers like 3 or (4)
    if (m) { out.push(m[1]); rest = rest.slice(m[0].length).trim(); continue; }
    const word = rest.split(' ')[0];
    if (!(word in WORDS)) return null;
    out.push(WORDS[word]); rest = rest.slice(word.length).trim();
  }
  return out.join(' ');
}
