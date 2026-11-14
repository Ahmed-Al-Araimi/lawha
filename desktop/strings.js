// Text of native menus, dialogs, window titles and the in-window notice, in English and Arabic.
'use strict';

const S = {
  en: {
    appName: 'Lawha',
    menuApp: 'Lawha',
    windowTitle: 'Lawha · لوحة — AI Vision',
    about: 'About Lawha',
    startMode: 'Start mode (Offline / Online)…',
    checkUpdates: 'Check for updates',
    projectPage: 'Project page on GitHub',
    quit: 'Quit',
    menuEdit: 'Edit',
    undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select all',
    menuView: 'View',
    reload: 'Reload',
    fullscreen: 'Full screen',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', zoomReset: 'Actual size',
    devtools: 'Developer tools',
    modeOffline: 'Offline', modeOnline: 'Online',
    aboutDetail: (v, mode, online) => `Version ${v} · ${mode} mode\n\nExcel / CSV to interactive dashboard.\nBy AI Vision. Prepared by Ahmed Al Araimi — AI & Cybersecurity Expert.\n\n` +
      (online ? 'Your data never leaves this computer. Online mode connects only to GitHub, for the app and its updates.'
        : 'Works 100% offline. Your data never leaves this computer.'),
    ok: 'OK',
    changeMode: 'Change start mode',
    upToDate: 'Lawha is up to date',
    upToDateDetail: (v) => `You have the latest version (${v}).`,
    updateFailed: 'Could not check for updates',
    updateFailedDetail: 'GitHub could not be reached. Lawha keeps working normally; try again later.',
    updateUnverified: 'An update was found on GitHub, but it is not signed by AI Vision, so Lawha ignored it. Nothing was downloaded.',
    offlineNoUpdates: 'Update checks are off in Offline mode',
    offlineNoUpdatesDetail: 'Offline mode never connects to the internet. Choose Online as the start mode to check for updates.',
    updateTitle: (v) => `Lawha ${v} is available`,
    updateDetail: (cur, v, notes) => `You have version ${cur}. Version ${v} can be downloaded from GitHub and installed now.` + (notes ? `\n\nWhat's new:\n${notes}` : ''),
    updateNow: 'Update now', later: 'Later', skip: 'Skip this version',
    downloading: (p) => `Downloading the update… ${p}%`,
    verifying: 'Checking the download…',
    restarting: 'Update ready. Lawha will restart now.',
    hashBad: 'The update was refused',
    hashBadDetail: 'The downloaded file does not match the published checksum, so it was deleted and nothing was changed.',
    downloadFailed: 'The update could not be downloaded',
    downloadFailedDetail: 'Nothing was changed. Lawha keeps working normally; try again later.',
    noSpaceDetail: 'There is not enough free disk space next to Lawha for the new version. Nothing was changed.',
    swapFailedDetail: 'The update could not be installed, so nothing was changed. Lawha keeps working normally.',
    rolledBack: (v, cur) => `The update to version ${v} did not start correctly, so Lawha went back to version ${cur}. It will not be offered again automatically.`,
    savedToDownloads: 'The new version was saved to your Downloads folder',
    savedToDownloadsDetail: (f) => `Lawha cannot replace itself in its current folder (no permission to write there). The new version is here:\n${f}\n\nClose Lawha and run the new file.`,
    showFile: 'Show the file',
    devUpdate: 'A newer version is on GitHub',
    devUpdateDetail: 'This copy is not the portable exe, so the release page will open in your browser.',
    openPage: 'Open the release page',
    fallbackOffline: 'No internet connection: showing the version built into Lawha. Update checks will try again next time. Your data stays on this computer.',
    fallbackUnverified: 'The latest web version could not be verified, so the version built into Lawha is shown. Your data stays on this computer.',
    fileNotFound: (n) => `File not found: ${n}. Give its full path, for example C:\\Reports\\${n}.`
  },
  ar: {
    appName: 'لوحة',
    menuApp: 'لوحة',
    windowTitle: 'لوحة · Lawha — AI Vision',
    about: 'حول «لوحة»',
    startMode: 'وضع التشغيل (دون اتصال / متصل)…',
    checkUpdates: 'البحث عن تحديثات',
    projectPage: 'صفحة المشروع على GitHub',
    quit: 'إنهاء',
    menuEdit: 'تحرير',
    undo: 'تراجع', redo: 'إعادة', cut: 'قص', copy: 'نسخ', paste: 'لصق', selectAll: 'تحديد الكل',
    menuView: 'عرض',
    reload: 'إعادة التحميل',
    fullscreen: 'ملء الشاشة',
    zoomIn: 'تكبير', zoomOut: 'تصغير', zoomReset: 'الحجم الفعلي',
    devtools: 'أدوات المطوّر',
    modeOffline: 'دون اتصال', modeOnline: 'متصل',
    aboutDetail: (v, mode, online) => `الإصدار ${v} · وضع ${mode}\n\nتحويل ملفات Excel و CSV إلى لوحات معلومات تفاعلية.\nمن AI Vision. إعداد: أحمد العريمي — خبير الذكاء الاصطناعي والأمن السيبراني.\n\n` +
      (online ? 'بياناتك لا تغادر جهازك أبداً. الوضع المتصل يتصل بـ GitHub فقط لجلب التطبيق وتحديثاته.'
        : 'يعمل دون اتصال بالإنترنت بالكامل. بياناتك لا تغادر جهازك أبداً.'),
    ok: 'حسناً',
    changeMode: 'تغيير وضع التشغيل',
    upToDate: '«لوحة» محدّثة',
    upToDateDetail: (v) => `لديك أحدث إصدار (${v}).`,
    updateFailed: 'تعذّر البحث عن تحديثات',
    updateFailedDetail: 'تعذّر الوصول إلى GitHub. تستمر «لوحة» في العمل بشكل طبيعي، حاول لاحقاً.',
    updateUnverified: 'عُثر على تحديث في GitHub، لكنه غير موقَّع من AI Vision، لذلك تجاهلته «لوحة». لم يُنزَّل أي شيء.',
    offlineNoUpdates: 'البحث عن التحديثات متوقف في وضع «دون اتصال»',
    offlineNoUpdatesDetail: 'وضع «دون اتصال» لا يتصل بالإنترنت إطلاقاً. اختر وضع «متصل» عند التشغيل للبحث عن تحديثات.',
    updateTitle: (v) => `يتوفر إصدار جديد من «لوحة»: ${v}`,
    updateDetail: (cur, v, notes) => `لديك الإصدار ${cur}. يمكن تنزيل الإصدار ${v} من GitHub وتثبيته الآن.` + (notes ? `\n\nالجديد في هذا الإصدار:\n${notes}` : ''),
    updateNow: 'حدّث الآن', later: 'لاحقاً', skip: 'تخطَّ هذا الإصدار',
    downloading: (p) => `جارٍ تنزيل التحديث… ${p}٪`,
    verifying: 'جارٍ التحقق من الملف…',
    restarting: 'التحديث جاهز. سيُعاد تشغيل «لوحة» الآن.',
    hashBad: 'رُفض التحديث',
    hashBadDetail: 'الملف الذي نُزّل لا يطابق البصمة المنشورة، لذلك حُذف ولم يتغيّر شيء.',
    downloadFailed: 'تعذّر تنزيل التحديث',
    downloadFailedDetail: 'لم يتغيّر شيء. تستمر «لوحة» في العمل بشكل طبيعي، حاول لاحقاً.',
    noSpaceDetail: 'لا توجد مساحة كافية على القرص بجوار «لوحة» للإصدار الجديد. لم يتغيّر شيء.',
    swapFailedDetail: 'تعذّر تثبيت التحديث، لذلك لم يتغيّر شيء. تستمر «لوحة» في العمل بشكل طبيعي.',
    rolledBack: (v, cur) => `لم يعمل الإصدار ${v} بشكل صحيح بعد التحديث، لذلك عادت «لوحة» إلى الإصدار ${cur}. لن يُعرض هذا التحديث تلقائياً مرة أخرى.`,
    savedToDownloads: 'حُفظ الإصدار الجديد في مجلد التنزيلات',
    savedToDownloadsDetail: (f) => `لا تستطيع «لوحة» استبدال نفسها في مجلدها الحالي (لا توجد صلاحية للكتابة فيه). الإصدار الجديد هنا:\n${f}\n\nأغلق «لوحة» وشغّل الملف الجديد.`,
    showFile: 'إظهار الملف',
    devUpdate: 'يتوفر إصدار أحدث على GitHub',
    devUpdateDetail: 'هذه النسخة ليست ملف exe المحمول، لذلك ستُفتح صفحة الإصدار في المتصفح.',
    openPage: 'فتح صفحة الإصدار',
    fallbackOffline: 'لا يوجد اتصال بالإنترنت: تُعرض النسخة المدمجة في «لوحة»، وسيُعاد البحث عن التحديثات في المرة القادمة. بياناتك تبقى على جهازك.',
    fallbackUnverified: 'تعذّر التحقق من أحدث نسخة على الويب، لذلك تُعرض النسخة المدمجة في «لوحة». بياناتك تبقى على جهازك.',
    fileNotFound: (n) => `تعذّر العثور على الملف: ${n}. اكتب مساره الكامل، مثل C:\\Reports\\${n}.`
  }
};

function pick(lang) { return S[lang === 'ar' ? 'ar' : 'en']; }
// The same message in both languages, for the in-window notice (shown with the page's language first).
function both(key, ...args) {
  const v = (l) => { const x = S[l][key]; return typeof x === 'function' ? x(...args) : x; };
  return { en: v('en'), ar: v('ar') };
}

module.exports = { pick, both, S };
