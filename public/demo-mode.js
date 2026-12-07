// Demo site only (the page sets <html data-demo="1">). The real app never turns this on.
// The demo has no payment and no import: the student picks a college and major, and gets that
// major's most offered courses (picked ahead, in the build) from example data whose days and
// times were changed on purpose.
export const IS_DEMO = typeof document !== 'undefined' && document.documentElement.dataset.demo === '1';

export const DEMO_STR = {
  ar: {
    demoBadge: 'تجريبي',
    demoTitle: 'اختر تخصصك',
    demoNote: 'نسخة تجريبية: أسماء المقررات ورموزها حقيقية، لكن الأيام والأوقات وأرقام الشعب مغيّرة عمداً، فلا تطابق جدول الجامعة.',
    demoCollege: 'الكلية', demoMajor: 'التخصص', demoChoose: 'اختر…',
    demoCourses: 'مقررات التجربة', demoCoursesHint: 'اخترنا لك أكثر مقررات تخصصك شعباً. في الرغبات تحدد الإجباري والاختياري وعدد الساعات.',
    demoPicked: (n, h) => `${n} مقررات · ${h} ساعة`,
    demoGo: 'التالي: الرغبات',
    demoLoading: 'جارٍ التحميل…',
    demoNoTime: 'بلا وقت محدد',
    demoChange: 'تغيير التخصص أو المقررات',
    sideImported: (n) => `${n} مقررات مختارة`, sideNotYet: 'لم تختر بعد',
    heroText: 'اختر كليتك وتخصصك، اكتب رغباتك، وشاهد أفضل الجداول مرتبة حسب ما يهمك. هذه نسخة تجريبية.',
    start: 'جرّب الآن', continue: 'أكمل التجربة', navImport: 'التخصص',
    landCtaTitle: 'جرّب جدول الآن',
    priceLine: () => 'نسخة تجريبية.',
    priceNote: () => 'الأيام والأوقات في التجربة مغيّرة عمداً. للجدول الحقيقي استخدم موقع جدول الأساسي.',
    landPrivacy: 'التجربة لا تطلب أي بيانات منك: لا اسم ولا رقم جامعي ولا ملفات. كل شيء يعمل في جهازك.',
    faq: [
      ['هل هذا جدولي الحقيقي؟', 'لا. أسماء المقررات ورموزها حقيقية، لكن الأيام والأوقات وأرقام الشعب مغيّرة عمداً.'],
      ['هل جدول تابع للجامعة؟', 'لا. جدول أداة مستقلة لتخطيط الجدول، وليست تابعة للجامعة.'],
      ['هل يسجّل الشعب نيابة عني؟', 'لا. جدول يخطط فقط. أنت تسجل الشعب بنفسك في البوابة.'],
    ],
  },
  en: {
    demoBadge: 'Demo',
    demoTitle: 'Pick your major',
    demoNote: 'Demo copy: course names and codes are real, but days, times and section numbers are changed on purpose, so they do not match the university timetable.',
    demoCollege: 'College', demoMajor: 'Major', demoChoose: 'Choose…',
    demoCourses: 'Demo courses', demoCoursesHint: 'We picked the courses of your major with the most sections. In Wishes you set required, optional and the hours.',
    demoPicked: (n, h) => `${n} courses · ${h} hours`,
    demoGo: 'Next: wishes',
    demoLoading: 'Loading…',
    demoNoTime: 'no set time',
    demoChange: 'Change major or courses',
    sideImported: (n) => `${n} courses picked`, sideNotYet: 'Not picked yet',
    heroText: 'Pick your college and major, set your wishes, and see the best schedules ranked by what matters to you. This is a demo.',
    start: 'Try it now', continue: 'Continue the demo', navImport: 'Major',
    landCtaTitle: 'Try Jadwal now',
    priceLine: () => 'A demo.',
    priceNote: () => 'Days and times in the demo are changed on purpose. For your real schedule, use the main Jadwal site.',
    landPrivacy: 'The demo asks for nothing: no name, no student number, no files. Everything runs on your device.',
    faq: [
      ['Is this my real timetable?', 'No. Course names and codes are real, but days, times and section numbers are changed on purpose.'],
      ['Is Jadwal part of the university?', 'No. Jadwal is an independent planning tool, not run by the university.'],
      ['Does it register sections for me?', 'No. Jadwal only plans. You register the sections yourself in the portal.'],
    ],
  },
};

// Example data: an index of majors, then one file per major (loaded when picked).
let indexP = null;
const majorCache = new Map();
export const loadIndex = () => (indexP ||= fetch('/demo-data/index.json').then((r) => r.json()));
export function loadMajor(id) {
  if (!majorCache.has(id)) majorCache.set(id, fetch(`/demo-data/m-${id}.json`).then((r) => r.json()));
  return majorCache.get(id);
}

// The import shape the app uses, made from the courses the student picked.
export function toImport(courses) {
  const clean = courses.map((c) => ({
    code: c.code, name: c.name, hours: c.hours,
    sections: c.sections.map(({ hours, ...s }) => s),
  }));
  const sections = clean.flatMap((c) => c.sections);
  return {
    ok: true, empty: clean.length === 0, courses: clean, warnings: [],
    counts: { courses: clean.length, sections: sections.length, unknownTime: sections.filter((s) => s.unknownTime).length, closed: 0 },
  };
}


// ---------- The sample-data demo on the main site (/demo) ----------
// The real app, at /demo: the same pages, filled with a real student's course list (12 courses,
// 144 sections; no name, no student number), kept apart from the visitor's own data.
// The service worker gives every page load the same index.html, so the address decides it.
// A "demo." host (a custom domain added later) turns it on too.
export const SAMPLE_PATH = '/demo';
export const IS_SAMPLE = !IS_DEMO && typeof location !== 'undefined'
  && (location.pathname === SAMPLE_PATH || location.pathname.startsWith(SAMPLE_PATH + '/') || location.hostname.startsWith('demo.'));
// Where "try with your real data" goes: the import page of the real site.
export const REAL_IMPORT = '/#/import';
export const SAMPLE_HOME = SAMPLE_PATH + '/#/plan';
let sampleP = null;
export const loadSample = () => (sampleP ||= fetch('/demo/sample.json').then((r) => { if (!r.ok) throw new Error('sample'); return r.json(); }));
