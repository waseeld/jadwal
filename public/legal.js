// Terms, privacy and donations pages. DRAFT: the owner must review before launch.
// Updated 24 Nov 2026: Jadwal is free for everyone; voluntary donations by STC Pay or bank transfer;
// 25 Nov 2026: no server at all; the page is read and the search runs in the student's browser.
// 13 Dec 2026: the offered sections (not the student) are kept in Jadwal's list of the term's sections.
// Each page: a title, one line under it, a short summary, then numbered sections.
export const LEGAL = {
  ar: {
    updated: 'آخر تحديث: 13 ديسمبر 2026',
    summaryTitle: 'باختصار',
    contactTitle: 'سؤال أو طلب؟',
    contactText: 'تواصل معنا على واتساب، ونرد عليك بأسرع وقت.',
    contactBtn: 'راسلنا على واتساب',
    back: 'العودة إلى جدول',
    tabs: { terms: 'الشروط', privacy: 'الخصوصية', refund: 'التبرعات' },
    terms: {
      title: 'شروط الاستخدام',
      lead: 'ما تحتاج معرفته قبل استخدام جدول.',
      summary: [
        'جدول أداة مستقلة للتخطيط، ليست تابعة للجامعة ولا تسجّل الشعب نيابة عنك.',
        'جدول مجاني بالكامل لكل الطلاب، بكل مزاياه، بلا اشتراك ولا دفع.',
        'الدعم المالي تطوعي تماماً ولا يغيّر شيئاً في الخدمة.',
      ],
      sections: [
        { h: 'ما هو جدول', p: [
          'جدول أداة مستقلة تساعدك على ترتيب جدولك الدراسي من الشعب المطروحة لك في بوابة الجامعة الإسلامية، بلا تعارض.',
          'جدول ليس تابعاً للجامعة، ولا يسجّل الشعب نيابة عنك. أنت تسجّل بنفسك في البوابة.',
        ] },
        { h: 'مجاني للجميع', p: [
          'استخدام جدول مجاني بالكامل: الاستيراد، والرغبات، وأفضل الجداول، والحفظ كصورة أو في التقويم. لا رموز ولا اشتراك ولا حدود على الأجهزة.',
        ] },
        { h: 'التبرعات', p: [
          'يمكنك، إن أردت، دعم جدول بأي مبلغ عبر STC Pay أو التحويل البنكي. التبرع تطوعي، ولا يمنحك مزايا إضافية، وعدم التبرع لا ينقص من الخدمة شيئاً.',
          'التبرع ليس شراءً لخدمة، ولا نتحقق من التحويلات.',
        ] },
        { h: 'الاستيراد ودقة النتائج', p: [
          'تستورد مقرراتك بزر الاستيراد (المفضلة) من صفحة «المقررات المطروحة وفق الخطة» المفتوحة في البوابة، أو بملف محفوظ للصفحة.',
          'النتائج مبنية على البيانات التي في البوابة وقت الاستيراد. الشعب تمتلئ وتتغير، فتحقق دائماً من جدولك في البوابة قبل التسجيل.',
        ] },
        { h: 'الاستخدام المقبول', p: [
          'يُمنع استخدام الخدمة لأي غرض ضار.',
        ] },
        { h: 'تحديث الشروط', p: [
          'قد نحدّث هذه الشروط عند تغيّر الخدمة. تاريخ آخر تحديث مكتوب أعلى الصفحة.',
        ] },
      ],
    },
    privacy: {
      title: 'الخصوصية',
      lead: 'ما نأخذه منك، ولماذا، وأين يبقى.',
      summary: [
        'لا نطلب كلمة مرور البوابة أبداً.',
        'بياناتك لا تصل إلينا: لا اسمك، ولا رقمك الجامعي، ولا رغباتك، ولا جدولك.',
        'نحفظ الشعب المطروحة فقط (أوقاتها وقاعاتها ومحاضريها) لنجمع شعب الفصل، بلا أي شيء يدل عليك.',
        'مقرراتك ورغباتك ونتائجك تبقى في متصفحك فقط.',
      ],
      sections: [
        { h: 'كلمة المرور', p: [
          'لا نطلب كلمة مرور البوابة، ولا نسجّل الدخول نيابة عنك. أنت تفتح صفحة المقررات بنفسك.',
        ] },
        { h: 'ما نأخذه من صفحة البوابة', p: [
          'زر الاستيراد ينسخ جدول المقررات فقط من الصفحة المفتوحة: رموز المقررات وأسماؤها، الشعب، أوقاتها، أسماء المحاضرين، وحالتها (مفتوحة أو مغلقة).',
          'يقرأ متصفحك هذا الجدول على جهازك. في أعلى الصفحة اسمك ورقمك الجامعي، ولا يُنسخان ولا يُقرآن.',
        ] },
        { h: 'قائمة شعب الفصل', p: [
          'بعد الاستيراد يرسل متصفحك الشعب المطروحة فقط إلى قائمة جدول لشعب الفصل: رمز المقرر واسمه، رقم الشعبة ونوعها، الساعات، الحالة، المحاضر، الأيام والأوقات والقاعات.',
          'لا يُرسل معها اسمك ولا رقمك الجامعي ولا رغباتك ولا جدولك، ولا نحفظ عنوان IP ولا جهازك ولا وقت الاستيراد. كل شعبة تُحفظ مرة واحدة مهما استوردها طلاب، فلا يمكن معرفة من استوردها.',
          'نستخدم هذه القائمة لتحسين جدول، مثل معرفة الشعب المطروحة في الفصل.',
        ] },
        { h: 'لا نحفظ شيئاً عنك', p: [
          'لا نحفظ مقرراتك المختارة ولا رغباتك ولا جداولك ولا أي معرّف لك أو لجهازك.',
          'البحث عن أفضل الجداول يجري في متصفحك على جهازك، فلا تُرسل مقرراتك ولا رغباتك إلى أي مكان.',
        ] },
        { h: 'ما يبقى على جهازك', p: [
          'يحفظ متصفحك مقرراتك ورغباتك ونتائجك لتكمل لاحقاً، واختيارك إن طلبت ألا نعرض لك طلب الدعم مرة أخرى.',
          'زر «حذف بياناتي من هذا الجهاز» أسفل الصفحة يحذفها كلها من هذا المتصفح.',
        ] },
        { h: 'التبرعات', p: [
          'التبرع يتم مباشرة بين حسابك وحسابنا عبر STC Pay أو البنك. جدول لا يرى ولا يحفظ أي بيانات دفع.',
        ] },
        { h: 'من يرى بياناتك', p: [
          'لا نشارك بياناتك مع أحد ولا نبيعها، فهي لا تصل إلينا أصلاً. وقائمة الشعب لا نبيعها.',
          'الموقع وقائمة الشعب على Cloudflare، ولا يحملان أي بيانات عنك.',
        ] },
      ],
    },
    refund: {
      title: 'التبرعات والاسترجاع',
      lead: 'كيف يعمل الدعم، ومتى يُعاد المبلغ.',
      summary: [
        'جدول مجاني، والتبرع تطوعي تماماً.',
        'التبرعات لا تُسترجع عادةً، لأنها ليست ثمناً لخدمة.',
        'إن حوّلت بالخطأ، راسلنا وننظر في طلبك.',
      ],
      sections: [
        { h: 'التبرع تطوعي', p: [
          'كل مزايا جدول مجانية. التبرع لا يفتح شيئاً ولا يغيّر الخدمة، وهو بالمبلغ الذي تختاره أنت، بلا حد أدنى أو أعلى.',
          'لا نتحقق من التحويلات ولا نطلب إيصالاً.',
        ] },
        { h: 'إعادة المبلغ', p: [
          'التبرعات لا تُسترجع عادةً. إن حوّلت مبلغاً بالخطأ (مثل رقم زائد)، راسلنا على واتساب مع وقت التحويل والمبلغ والحساب الذي حوّلت منه.',
          'إعادة أي مبلغ تكون وفق تقدير جدول، وإن تمّت فإلى الحساب نفسه الذي حوّلت منه.',
        ] },
      ],
    },
  },
  en: {
    updated: 'Last updated: 13 December 2026',
    summaryTitle: 'In short',
    contactTitle: 'A question or a request?',
    contactText: 'Reach us on WhatsApp and we will reply as soon as we can.',
    contactBtn: 'Message us on WhatsApp',
    back: 'Back to Jadwal',
    tabs: { terms: 'Terms', privacy: 'Privacy', refund: 'Donations' },
    terms: {
      title: 'Terms of use',
      lead: 'What to know before using Jadwal.',
      summary: [
        'Jadwal is an independent planning tool. It is not part of the university and does not register for you.',
        'Jadwal is completely free for every student, with every feature. No subscription, no payment.',
        'Donations are fully voluntary and change nothing in the service.',
      ],
      sections: [
        { h: 'What Jadwal is', p: [
          'Jadwal is an independent tool that helps you build a clash-free schedule from the sections offered to you in the Islamic University portal.',
          'It is not part of the university and does not register sections for you. You register yourself in the portal.',
        ] },
        { h: 'Free for everyone', p: [
          'Using Jadwal is completely free: importing, wishes, the best schedules, and saving them as an image or to your calendar. No codes, no subscription, no device limits.',
        ] },
        { h: 'Donations', p: [
          'If you want, you can support Jadwal with any amount by STC Pay or bank transfer. A donation is voluntary, gives no extra features, and not donating takes nothing away.',
          'A donation is not a purchase of a service, and we do not check transfers.',
        ] },
        { h: 'Importing and accuracy', p: [
          'You import with the import bookmark on the open "offered courses" page in the portal, or with a saved file of that page.',
          'Results are based on what the portal showed at import time. Sections fill and change, so always check your schedule in the portal before registering.',
        ] },
        { h: 'Acceptable use', p: [
          'Do not use the service for anything harmful.',
        ] },
        { h: 'Changes', p: [
          'We may update these terms when the service changes. The date of the last update is at the top of this page.',
        ] },
      ],
    },
    privacy: {
      title: 'Privacy',
      lead: 'What we take, why, and where it stays.',
      summary: [
        'We never ask for your portal password.',
        'Your data never reaches us: not your name, not your student number, not your wishes or schedule.',
        'We keep only the offered sections (times, rooms, instructors) to build the term\'s section list, with nothing that points to you.',
        'Your courses, wishes and results stay in your browser only.',
      ],
      sections: [
        { h: 'Your password', p: [
          'We never ask for your portal password or sign in for you. You open the courses page yourself.',
        ] },
        { h: 'What we take from the portal page', p: [
          'The import bookmark copies only the course table from the open page: course codes and names, sections, times, instructor names and status (open or closed).',
          'Your browser reads that table on your device. Your name and student number at the top of the page are never copied or read.',
        ] },
        { h: 'The term\'s section list', p: [
          'After an import, your browser sends only the offered sections to Jadwal\'s list of the term\'s sections: course code and name, section number and type, hours, status, instructor, days, times and rooms.',
          'Your name, student number, wishes and schedule are never sent with them, and we keep no IP address, device or import time. Each section is kept once however many students import it, so no one can tell who imported it.',
          'We use this list to improve Jadwal, for example to know which sections are offered in the term.',
        ] },
        { h: 'Nothing kept about you', p: [
          'We do not keep your chosen courses, wishes, schedules, or any id for you or your device.',
          'The search for the best schedules runs in your browser, on your device, so your courses and wishes are never sent anywhere.',
        ] },
        { h: 'What stays on your device', p: [
          'Your browser keeps your courses, wishes and results so you can continue later, and your choice if you asked us not to show the support request again.',
          'The "Delete my data from this device" button at the bottom of the page clears all of it from this browser.',
        ] },
        { h: 'Donations', p: [
          'A donation goes directly from your account to ours by STC Pay or bank. Jadwal never sees or keeps any payment details.',
        ] },
        { h: 'Who sees your data', p: [
          'We never share or sell your data; it never reaches us at all. We do not sell the section list either.',
          'The site and the section list are on Cloudflare and carry no data about you.',
        ] },
      ],
    },
    refund: {
      title: 'Donations and refunds',
      lead: 'How support works, and when money goes back.',
      summary: [
        'Jadwal is free; donating is fully voluntary.',
        'Donations are normally not refunded, as they are not payment for a service.',
        'If you sent money by mistake, message us and we will look at it.',
      ],
      sections: [
        { h: 'Donations are voluntary', p: [
          'Every Jadwal feature is free. A donation unlocks nothing and changes nothing; you choose the amount, with no minimum or maximum.',
          'We do not check transfers or ask for a receipt.',
        ] },
        { h: 'Getting money back', p: [
          'Donations are normally not refunded. If you transferred by mistake (for example an extra digit), message us on WhatsApp with the time, the amount and the account you sent from.',
          'Any refund is at Jadwal\'s discretion and, if made, goes back to the account you sent from.',
        ] },
      ],
    },
  },
};
