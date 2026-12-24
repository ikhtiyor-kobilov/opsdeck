/**
 * The audit log and the incident timeline are stored once, in English, so the
 * record reads the same for everybody and in every export. On screen the text
 * the system wrote is shown in the reader's language. Whatever a person typed,
 * and anything without a translation, is shown exactly as it was written.
 */
type Lookup = (key: string) => string;

// {a} is copied. {a:status.} is a stored value, shown through that dictionary prefix.
const TEXTS: Record<string, [uz: string, ru: string]> = {
  // access
  "signed in to the console": ["tizimga kirdi", "входит в систему"],
  "signed in with a 2FA recovery code": ["zaxira kod bilan tizimga kirdi", "входит по резервному коду"],
  "changed their own password": ["parolini almashtirdi", "меняет свой пароль"],
  "signed out their other devices": ["boshqa qurilmalaridan chiqdi", "завершает сеансы на других устройствах"],
  "updated their profile": ["profilini yangiladi", "обновляет свой профиль"],
  "turned on two-factor authentication": ["ikki bosqichli kirishni yoqdi", "включает двухфакторный вход"],
  "turned off two-factor authentication": ["ikki bosqichli kirishni o'chirdi", "отключает двухфакторный вход"],
  "regenerated their 2FA recovery codes": ["zaxira kodlarini yangiladi", "обновляет резервные коды"],
  "reset two-factor authentication for {a}": ["{a} uchun ikki bosqichli kirishni bekor qildi", "сбрасывает двухфакторный вход: {a}"],
  "updated access for {a}": ["{a} hisobini o'zgartirdi", "меняет учётную запись: {a}"],
  "removed {a} from the workspace": ["{a} hisobini o'chirdi", "удаляет учётную запись: {a}"],
  "added {a} as {b:role.}": ["{a} hisobini qo'shdi, roli: {b}", "добавляет сотрудника {a}, роль: {b}"],
  "granted {a:perm.} for {b:role.}": ["{b} roliga huquq berdi: {a}", "выдаёт роли «{b}» право: {a}"],
  "revoked {a:perm.} for {b:role.}": ["{b} rolidan huquqni oldi: {a}", "отзывает у роли «{b}» право: {a}"],
  "created API token “{a}”": ["“{a}” API tokenini yaratdi", "создаёт API-токен «{a}»"],
  "revoked API token “{a}”": ["“{a}” API tokenini bekor qildi", "отзывает API-токен «{a}»"],

  // alerts and incidents
  "raised alert “{a}”": ["“{a}” alertini ko'tardi", "поднимает алерт «{a}»"],
  "acknowledged alert “{a}”": ["“{a}” alertini qabul qildi", "подтверждает алерт «{a}»"],
  "resolved alert “{a}”": ["“{a}” alertini yopdi", "закрывает алерт «{a}»"],
  "escalated alert “{a}”": ["“{a}” alertini eskalatsiya qildi", "эскалирует алерт «{a}»"],
  "declared {a} ({b}): {c}": ["{a} insidentini ochdi ({b}): {c}", "объявляет {a} ({b}): {c}"],
  "moved {a} to {b:status.}": ["{a} holatini o'zgartirdi: {b}", "меняет статус {a}: {b}"],
  "updated details of {a}": ["{a} ma'lumotlarini yangiladi", "обновляет данные {a}"],
  "posted an update on {a}": ["{a} bo'yicha yangilik yozdi", "пишет обновление по {a}"],
  "escalated {a}, open for more than {b} minutes": ["{a} insidentini eskalatsiya qildi, {b} daqiqadan beri ochiq", "эскалирует {a}: открыт дольше {b} мин"],
  // Written by versions before 2.0; the rows are still in the log.
  "escalated {a} — open past the {b}m SEV1 threshold": ["{a} insidentini eskalatsiya qildi, {b} daqiqadan beri ochiq", "эскалирует {a}: открыт дольше {b} мин"],

  // changes and tasks
  "drafted {a}: {b}": ["{a} qoralamasini yaratdi: {b}", "готовит черновик {a}: {b}"],
  "edited {a}": ["{a} o'zgarishini tahrirladi", "редактирует {a}"],
  "deleted draft {a}: {b}": ["{a} qoralamasini o'chirdi: {b}", "удаляет черновик {a}: {b}"],
  "submitted {a}: {b}": ["{a} o'zgarishini tasdiqqa yubordi: {b}", "отправляет на согласование {a}: {b}"],
  "approved {a}: {b}": ["{a} o'zgarishini tasdiqladi: {b}", "согласует {a}: {b}"],
  "rejected {a}: {b}": ["{a} o'zgarishini rad etdi: {b}", "отклоняет {a}: {b}"],
  "started {a}: {b}": ["{a} ishini boshladi: {b}", "начинает {a}: {b}"],
  "completed {a}: {b}": ["{a} ishini yakunladi: {b}", "завершает {a}: {b}"],
  "failed {a}: {b}": ["{a} ishini muvaffaqiyatsiz deb yopdi: {b}", "закрывает как неудачное {a}: {b}"],
  "cancelled {a}: {b}": ["{a} o'zgarishini bekor qildi: {b}", "отменяет {a}: {b}"],
  "reopened {a}: {b}": ["{a} o'zgarishini qoralamaga qaytardi: {b}", "возвращает в черновики {a}: {b}"],
  "created {a}: {b}": ["{a} vazifasini yaratdi: {b}", "создаёт задачу {a}: {b}"],
  "deleted {a}: {b}": ["{a} vazifasini o'chirdi: {b}", "удаляет задачу {a}: {b}"],
  "moved task {a} to {b:tk.status.}": ["{a} vazifasi holatini o'zgartirdi: {b}", "меняет статус задачи {a}: {b}"],

  // runbooks and services
  "created runbook “{a}”": ["“{a}” runbookini yaratdi", "создаёт ранбук «{a}»"],
  "updated runbook “{a}” (v{b})": ["“{a}” runbookini yangiladi ({b}-nashr)", "обновляет ранбук «{a}» (версия {b})"],
  "updated runbook “{a}”": ["“{a}” runbooki sozlamalarini o'zgartirdi", "меняет параметры ранбука «{a}»"],
  "deleted runbook “{a}”": ["“{a}” runbookini o'chirdi", "удаляет ранбук «{a}»"],
  "started executing “{a}”": ["“{a}” runbookini bajarishni boshladi", "начинает выполнять ранбук «{a}»"],
  "completed a runbook execution ({a}/{b} steps done)": ["runbookni bajarib bo'ldi, qadamlar: {a} / {b}", "завершает выполнение ранбука, шагов: {a} из {b}"],
  "aborted a runbook execution ({a}/{b} steps done)": ["runbookni bajarishni to'xtatdi, qadamlar: {a} / {b}", "прерывает выполнение ранбука, шагов: {a} из {b}"],
  "registered service {a} ({b:tier.})": ["{a} servisini qo'shdi ({b})", "добавляет сервис {a} ({b})"],
  "set {a} health to {b:svc.}": ["{a} servisi holatini o'zgartirdi: {b}", "меняет состояние сервиса {a}: {b}"],
  "updated service {a}": ["{a} servisini tahrirladi", "редактирует сервис {a}"],
  "removed service {a}": ["{a} servisini o'chirdi", "удаляет сервис {a}"],

  // integrations
  "added alert source “{a}”": ["“{a}” alert manbasini uladi", "подключает источник алертов «{a}»"],
  "updated alert source “{a}”": ["“{a}” alert manbasini o'zgartirdi", "меняет источник алертов «{a}»"],
  "removed alert source “{a}”": ["“{a}” alert manbasini o'chirdi", "удаляет источник алертов «{a}»"],
  "created escalation policy “{a}”": ["“{a}” eskalatsiya tartibini yaratdi", "создаёт порядок эскалации «{a}»"],
  "updated escalation policy “{a}”": ["“{a}” eskalatsiya tartibini o'zgartirdi", "меняет порядок эскалации «{a}»"],
  "removed escalation policy “{a}”": ["“{a}” eskalatsiya tartibini o'chirdi", "удаляет порядок эскалации «{a}»"],
  "registered webhook “{a}” ({b})": ["“{a}” webhookini qo'shdi ({b})", "добавляет вебхук «{a}» ({b})"],
  "updated webhook “{a}”": ["“{a}” webhookini o'zgartirdi", "меняет вебхук «{a}»"],
  "removed webhook “{a}”": ["“{a}” webhookini o'chirdi", "удаляет вебхук «{a}»"],
  "sent a test delivery to “{a}”": ["“{a}” webhookiga sinov xabari yubordi", "отправляет тест на вебхук «{a}»"],
  "webhook “{a}” failed for {b}: {c}": ["“{a}” webhookiga yetkazib bo'lmadi ({b}): {c}", "вебхук «{a}» не доставлен ({b}): {c}"],
  "updated the Telegram alerting credentials": ["Telegram bot tokenini o'zgartirdi", "меняет токен Telegram-бота"],
  "updated alerting settings": ["Telegram xabarlari sozlamasini o'zgartirdi", "меняет настройки уведомлений Telegram"],
  "registered the Telegram webhook": ["Telegram webhookini uladi", "подключает вебхук Telegram"],
  "sent a Telegram test message": ["Telegram'ga sinov xabari yubordi", "отправляет тест в Telegram"],
  "Telegram test failed: {a}": ["Telegram sinovi o'tmadi: {a}", "тест Telegram не прошёл: {a}"],
  "updated workspace settings": ["tizim sozlamasini o'zgartirdi", "меняет настройки рабочего пространства"],
  "changed which sections are open": ["bo'limlar ochiqligini o'zgartirdi", "меняет набор открытых разделов"],

  // notes, documents, tables, files
  "created note “{a}”": ["“{a}” qaydini yozdi", "пишет заметку «{a}»"],
  "deleted note “{a}”": ["“{a}” qaydini o'chirdi", "удаляет заметку «{a}»"],
  "created document “{a}”": ["“{a}” hujjatini yaratdi", "создаёт документ «{a}»"],
  "updated document “{a}”": ["“{a}” hujjatini yangiladi", "обновляет документ «{a}»"],
  "deleted document “{a}”": ["“{a}” hujjatini o'chirdi", "удаляет документ «{a}»"],
  "created table “{a}”": ["“{a}” jadvalini yaratdi", "создаёт таблицу «{a}»"],
  "deleted table “{a}”": ["“{a}” jadvalini o'chirdi", "удаляет таблицу «{a}»"],
  "uploaded file “{a}”": ["“{a}” faylini yukladi", "загружает файл «{a}»"],
  "deleted file “{a}”": ["“{a}” faylini o'chirdi", "удаляет файл «{a}»"],
  "deleted “{a}” in the control panel": ["boshqaruv panelida “{a}” yozuvini o'chirdi", "удаляет «{a}» в панели управления"],
  "deleted a private record of {a} in the control panel": ["boshqaruv panelida {a} shaxsiy yozuvini o'chirdi", "удаляет личную запись ({a}) в панели управления"],
  "handed “{a}” over to {b}": ["“{a}” yozuvini {b} ixtiyoriga o'tkazdi", "передаёт «{a}» новому владельцу: {b}"],
  "changed who sees “{a}”": ["“{a}” yozuvi kimga ko'rinishini o'zgartirdi", "меняет доступ к «{a}»"],

  // incident timeline
  "Incident declared and response started.": ["Insident ochildi.", "Инцидент объявлен."],
  "Incident declared. {a}": ["Insident ochildi. {a}", "Инцидент объявлен. {a}"],
  "Status changed from {a:status.} to {b:status.}.": ["Holat o'zgardi: {a}, endi {b}.", "Статус изменён: был «{a}», стал «{b}»."],
  "Marked as a duplicate of {a}.": ["{a} nusxasi deb belgilandi.", "Отмечен как дубликат {a}."],
  "Unmarked as a duplicate.": ["Nusxa belgisi olib tashlandi.", "Отметка дубликата снята."],
  "Linked to {a}.": ["{a} bilan bog'landi.", "Связан с {a}."],
  "Attached {a}.": ["Fayl qo'shildi: {a}", "Добавлен файл: {a}"],
  "Removed the file {a}.": ["Fayl olib tashlandi: {a}", "Файл удалён: {a}"],
  "Edited: {a}.": ["Tahrirlandi: {a}.", "Изменено: {a}."],
  "Edited — {a}.": ["Tahrirlandi: {a}.", "Изменено: {a}."],
  "Alert attached: {a}": ["Alert qo'shildi: {a}", "Добавлен алерт: {a}"],
  "All alerts linked to this incident have cleared.": ["Insidentga bog'langan hamma alertlar yopildi.", "Все связанные алерты закрыты."],
};

const PLACEHOLDER = /\{([a-z])(?::([\w.]+))?\}/g;

const COMPILED = Object.entries(TEXTS).map(([source, pair]) => {
  const prefixes = new Map<string, string | undefined>();
  let pattern = "";
  let last = 0;
  for (const match of source.matchAll(PLACEHOLDER)) {
    prefixes.set(match[1]!, match[2]);
    pattern += source.slice(last, match.index).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Stored values are single tokens; a free placeholder takes as little as it can.
    pattern += match[2] ? "([\\w:]+(?: \\w+)?)" : "([\\s\\S]+?)";
    last = match.index + match[0].length;
  }
  pattern += source.slice(last).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { regex: new RegExp(`^${pattern}$`), prefixes, pair, weight: source.replace(PLACEHOLDER, "").length };
})
  // The sentence with the most fixed text is the most specific one.
  .sort((a, b) => b.weight - a.weight);

export function localizeRecord(text: string, locale: string, t: Lookup): string {
  if (locale !== "uz" && locale !== "ru") return text;
  for (const { regex, prefixes, pair } of COMPILED) {
    const match = regex.exec(text);
    if (!match) continue;
    const values = new Map([...prefixes].map(([name, prefix], index) => [name, prefix ? stored(match[index + 1]!, prefix, t) : match[index + 1]!]));
    return pair[locale === "uz" ? 0 : 1].replace(PLACEHOLDER, (_, name: string) => values.get(name) ?? "");
  }
  return text;
}

function stored(value: string, prefix: string, t: Lookup) {
  const key = `${prefix}${value.replace(" ", "_")}`;
  const label = t(key);
  return label === key ? value : label;
}
