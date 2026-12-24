/**
 * The API answers in English, which is what scripts and logs want. This maps
 * those messages to the language of the person looking at the screen. A message
 * without a translation is shown as it is, never hidden.
 */
type Pair = [uz: string, ru: string];

const NOT_FOUND: Pair = ["Yozuv topilmadi, o'chirilgan bo'lishi mumkin. Sahifani yangilang.", "Запись не найдена, возможно, она удалена. Обновите страницу."];

const EXACT: Record<string, Pair> = {
  "The server cannot be reached. Check the network and try again.": ["Server bilan aloqa yo'q. Tarmoqni tekshirib, qayta urinib ko'ring.", "Нет связи с сервером. Проверьте сеть и попробуйте снова."],
  "Unexpected server error": ["Serverda xato yuz berdi. Qayta urinib ko'ring, takrorlansa administratorga ayting.", "На сервере произошла ошибка. Повторите попытку, при повторении сообщите администратору."],
  "Authentication required": ["Sessiya tugagan. Qaytadan kiring.", "Сессия истекла. Войдите снова."],
  Unauthorized: ["Sessiya tugagan. Qaytadan kiring.", "Сессия истекла. Войдите снова."],
  "Insufficient permissions": ["Rolingizda bu amal uchun ruxsat yo'q.", "У вашей роли нет прав на это действие."],
  "Invalid email or password": ["Email yoki parol noto'g'ri", "Неверный email или пароль"],
  "Too many attempts. Try again in a minute.": ["Urinishlar juda ko'p. Bir daqiqadan keyin qayta urinib ko'ring.", "Слишком много попыток. Повторите через минуту."],
  "Invalid code": ["Kod noto'g'ri", "Неверный код"],
  "Invalid code — check your authenticator app and try again": ["Kod noto'g'ri. Autentifikator ilovasidagi yangi kodni kiriting.", "Неверный код. Введите новый код из приложения."],
  "Incorrect password": ["Parol noto'g'ri", "Неверный пароль"],
  "Current password is incorrect": ["Joriy parol noto'g'ri", "Текущий пароль неверен"],
  "A linked record no longer exists. Reload and try again.": ["Bog'langan yozuv o'chirilgan. Sahifani yangilab, qayta urinib ko'ring.", "Связанная запись удалена. Обновите страницу и повторите."],
  "An entry with this name or code already exists": ["Bunday nom yoki kod allaqachon bor", "Такое имя или код уже существует"],
  "A service with that slug already exists": ["Bunday nomli servis allaqachon bor", "Сервис с таким именем уже существует"],
  "That email is already registered": ["Bu email allaqachon ro'yxatdan o'tgan", "Этот email уже зарегистрирован"],
  "Add a rollback plan before submitting": ["Yuborishdan oldin qaytarish rejasini yozing", "Перед отправкой опишите план отката"],
  "Admin role must keep every permission": ["Admin rolida barcha huquqlar qolishi shart", "У роли «Админ» должны оставаться все права"],
  "An approved change can no longer be edited. Cancel it and draft a new one.": ["Tasdiqlangan o'zgarishni tahrirlab bo'lmaydi. Bekor qilib, yangisini yarating.", "Согласованное изменение нельзя редактировать. Отмените его и создайте новое."],
  "An incident cannot be linked to itself": ["Insidentni o'ziga bog'lab bo'lmaydi", "Инцидент нельзя связать с самим собой"],
  "An incident cannot be marked as a duplicate of itself": ["Insident o'zining nusxasi bo'la olmaydi", "Инцидент не может быть дубликатом самого себя"],
  "These incidents are already linked": ["Bu insidentlar allaqachon bog'langan", "Эти инциденты уже связаны"],
  "Changing a published runbook needs the runbook:publish permission": ["Nashr etilgan runbookni o'zgartirish uchun nashr qilish huquqi kerak", "Чтобы менять опубликованный ранбук, нужно право публикации"],
  "You can save a draft, but publishing needs the runbook:publish permission": ["Qoralama saqlashingiz mumkin, nashr qilish uchun alohida huquq kerak", "Можно сохранить черновик, для публикации нужно отдельное право"],
  "This runbook has no executable checklist. Add `- [ ] step` items to its body.": ["Bu runbookda bajariladigan qadam yo'q. Matnga `- [ ] qadam` qatorlarini qo'shing.", "В ранбуке нет шагов для выполнения. Добавьте в текст строки `- [ ] шаг`."],
  "Everyone in the escalation policy has already been paged": ["Eskalatsiya tartibidagi hammaga xabar yuborilgan", "Все участники политики эскалации уже оповещены"],
  "Only an unacknowledged alert can be escalated": ["Faqat qabul qilinmagan alertni eskalatsiya qilish mumkin", "Эскалировать можно только неподтверждённый алерт"],
  "Somebody has already handled this alert": ["Bu alertni boshqa odam allaqachon qabul qilgan", "Этот алерт уже обработал кто-то другой"],
  "This alert is already resolved": ["Bu alert allaqachon yopilgan", "Этот алерт уже закрыт"],
  "Change the temporary password first": ["Avval vaqtinchalik parolni almashtiring", "Сначала смените временный пароль"],
  "The new password has to differ from the current one": ["Yangi parol joriysidan farq qilishi kerak", "Новый пароль должен отличаться от текущего"],
  "Only an administrator can manage administrators": ["Administratorlarni faqat administrator boshqara oladi", "Управлять администраторами может только администратор"],
  "This run is already finished": ["Bu bajarish allaqachon yakunlangan. Sahifani yangilang.", "Это выполнение уже завершено. Обновите страницу."],
  "Invalid value in the request": ["So'rovda noto'g'ri qiymat bor", "В запросе недопустимое значение"],
  "Step out of range": ["Runbook qadamlari o'zgargan. Sahifani yangilang.", "Шаги ранбука изменились. Обновите страницу."],
  "Payload too large": ["So'rov hajmi juda katta", "Слишком большой запрос"],
  "File is empty": ["Fayl bo'sh", "Файл пуст"],
  "Missing file": ["Fayl tanlanmagan", "Файл не выбран"],
  "One of the selected engineers no longer exists": ["Tanlangan muhandislardan biri endi mavjud emas", "Один из выбранных инженеров больше не существует"],
  "Only drafts can be deleted. Cancel the change instead.": ["Faqat qoralamani o'chirish mumkin. O'zgarishni bekor qiling.", "Удалить можно только черновик. Отмените изменение."],
  "Only the author or an editor can delete this task": ["Vazifani faqat muallifi yoki yetakchi muhandis o'chira oladi", "Удалить задачу может только автор или ведущий инженер"],
  "Only the incident commander or an admin can edit core fields": ["Asosiy maydonlarni faqat insident komandiri yoki admin o'zgartiradi", "Основные поля меняет только командир инцидента или администратор"],
  "Only the requester can delete this draft": ["Qoralamani faqat muallifi o'chira oladi", "Удалить черновик может только автор"],
  "Only the requester can edit this change": ["O'zgarishni faqat muallifi tahrirlay oladi", "Редактировать изменение может только автор"],
  "Somebody who did not write this change has to approve it": ["O'zgarishni uni yozmagan odam tasdiqlashi kerak", "Согласовать изменение должен тот, кто его не писал"],
  "Somebody has just updated this change. Reload the page.": ["Bu o'zgarishni hozirgina boshqa odam yangiladi. Sahifani yangilang.", "Изменение только что обновил другой человек. Обновите страницу."],
  "The planned window is already over. Update the times first.": ["Rejalashtirilgan vaqt o'tib ketgan. Avval vaqtni yangilang.", "Плановое окно уже прошло. Сначала обновите время."],
  "The window has to end after it starts": ["Tugash vaqti boshlanishidan keyin bo'lishi kerak", "Окончание должно быть позже начала"],
  "Write a short note explaining why": ["Sababini qisqacha yozing", "Кратко укажите причину"],
  "Telegram bot token is not configured": ["Telegram bot tokeni kiritilmagan", "Токен Telegram-бота не задан"],
  "No chat id to send to": ["Chat ID kiritilmagan", "Не указан chat ID"],
  "This login attempt expired. Sign in again.": ["Bu urinish muddati tugadi. Qaytadan kiring.", "Попытка входа истекла. Войдите снова."],
  "Create tokens from the console, not with another token": ["Tokenni konsoldan yarating, boshqa token bilan emas", "Создавайте токены в консоли, а не через другой токен"],
  "Telegram not linked yet": ["Telegram hali ulanmagan", "Telegram ещё не подключён"],
  "Revoke a token you no longer use first (limit: 20)": ["Avval keraksiz tokenni bekor qiling (ko'pi bilan 20 ta)", "Сначала отзовите ненужный токен (не больше 20)"],
  "You cannot change your own role or deactivate yourself": ["O'z rolingizni o'zgartira yoki o'zingizni faolsizlantira olmaysiz", "Нельзя изменить свою роль или отключить себя"],
  "You cannot delete your own account": ["O'z hisobingizni o'chira olmaysiz", "Нельзя удалить свой аккаунт"],
  "Two-factor authentication is not enabled": ["Ikki bosqichli himoya yoqilmagan", "Двухфакторная защита не включена"],
  "Two-factor authentication is already enabled. Disable it first to re-setup.": ["Ikki bosqichli himoya yoqilgan. Qayta sozlash uchun avval o'chiring.", "Двухфакторная защита уже включена. Чтобы настроить заново, сначала отключите её."],
  "Must be an http(s) link": ["http:// yoki https:// bilan boshlanadigan havola kiriting", "Укажите ссылку, начинающуюся с http:// или https://"],
  "This section is switched off for your role": ["Bu bo'lim rolingiz uchun o'chirilgan", "Этот раздел выключен для вашей роли"],
  "Write something first": ["Avval biror narsa yozing", "Сначала что-нибудь напишите"],
  "Nothing to change": ["O'zgartiradigan narsa yo'q", "Нечего менять"],
  "Only the owner can change who sees this": ["Kimga ko'rinishini faqat egasi o'zgartira oladi", "Менять доступ может только владелец"],
  "Only the owner or an editor can delete this": ["Buni faqat egasi yoki yetakchi muhandis o'chira oladi", "Удалить это может только владелец или ведущий инженер"],
  "Somebody saved this text while you were editing. Copy your changes and reload the page.": ["Siz yozayotganda bu matnni boshqa odam saqladi. O'zgarishlaringizni nusxalab oling va sahifani yangilang.", "Пока вы писали, текст сохранил другой человек. Скопируйте свои изменения и обновите страницу."],
  "Column ids must differ": ["Ustunlar takrorlangan", "Столбцы повторяются"],
  "Expected multipart/form-data": ["Fayl noto'g'ri yuborildi", "Файл отправлен неверно"],
  "Unknown time zone": ["Noma'lum vaqt mintaqasi", "Неизвестный часовой пояс"],
  "At least 10 characters": ["Kamida 10 ta belgi", "Не менее 10 символов"],
  "Invalid email address": ["Email noto'g'ri yozilgan", "Некорректный email"],
  "Valid email required": ["Email noto'g'ri yozilgan", "Некорректный email"],
};

const PATTERNS: [RegExp, (match: RegExpExecArray, locale: "uz" | "ru") => string][] = [
  [/ not found$/, (_, l) => pick(NOT_FOUND, l)],
  [/^Request failed with status (\d+)$/, (m, l) => (l === "uz" ? `So'rov bajarilmadi (kod ${m[1]})` : `Запрос не выполнен (код ${m[1]})`)],
  [/^File exceeds the (.+)MB limit$/, (m, l) => (l === "uz" ? `Fayl ${m[1]} MB dan katta` : `Файл больше ${m[1]} МБ`)],
  [/^This value does not fit the column “(.+)”$/, (m, l) => (l === "uz" ? `“${m[1]}” ustuniga bu qiymat to'g'ri kelmaydi` : `Значение не подходит к столбцу «${m[1]}»`)],
  [/^A table holds at most (\d+) rows$/, (m, l) => (l === "uz" ? `Bitta jadvalga ko'pi bilan ${m[1]} qator sig'adi` : `В таблице помещается не более ${m[1]} строк`)],
  [/^A change that is .+ cannot be /, (_, l) => (l === "uz" ? "O'zgarishning hozirgi holatida bu amalni bajarib bo'lmaydi. Sahifani yangilang." : "В текущем статусе это действие недоступно. Обновите страницу.")],
  [/^Too small: expected string to have >=(\d+) character/, (m, l) => (l === "uz" ? `Kamida ${m[1]} ta belgi yozing` : `Не менее ${m[1]} симв.`)],
  [/^Too big: expected string to have <=(\d+) character/, (m, l) => (l === "uz" ? `Ko'pi bilan ${m[1]} ta belgi` : `Не более ${m[1]} симв.`)],
  [/^Too small: expected array to have /, (_, l) => (l === "uz" ? "Kamida bittasini tanlang" : "Выберите хотя бы одно")],
  [/^Too big: expected array to have <=(\d+) item/, (m, l) => (l === "uz" ? `Ko'pi bilan ${m[1]} ta` : `Не более ${m[1]}`)],
  [/^Too small: expected \w+ to be >=(.+)$/, (m, l) => (l === "uz" ? `${m[1]} dan kichik bo'lmasin` : `Не меньше ${m[1]}`)],
  [/^Too small: expected \w+ to be >(.+)$/, (m, l) => (l === "uz" ? `${m[1]} dan katta bo'lsin` : `Больше ${m[1]}`)],
  [/^Too big: expected \w+ to be <=?(.+)$/, (m, l) => (l === "uz" ? `${m[1]} dan katta bo'lmasin` : `Не больше ${m[1]}`)],
  [/^Invalid input: expected .+, received (null|undefined|NaN)$/, (_, l) => (l === "uz" ? "Majburiy maydon" : "Обязательное поле")],
  [/^Invalid /, (_, l) => (l === "uz" ? "Qiymat noto'g'ri" : "Некорректное значение")],
];

const PASSWORD_RULES: Record<string, Pair> = {
  "at least 10 characters": ["kamida 10 ta belgi", "не менее 10 символов"],
  "a lowercase letter": ["kichik harf", "строчная буква"],
  "an uppercase letter": ["katta harf", "заглавная буква"],
  "a number": ["raqam", "цифра"],
  "must not contain your email handle": ["email nomingizdan boshqa so'z", "слово, отличное от имени в email"],
};

function pick(pair: Pair, locale: "uz" | "ru") {
  return pair[locale === "uz" ? 0 : 1];
}

export function localizeError(message: string, locale: string): string {
  if (locale !== "uz" && locale !== "ru") return message;
  const exact = EXACT[message];
  if (exact) return pick(exact, locale);
  const password = /^Password (?:must have|needs) (.+)$/.exec(message);
  if (password) {
    const rules = password[1]!.split(", ").map((rule) => (PASSWORD_RULES[rule] ? pick(PASSWORD_RULES[rule], locale) : rule));
    return `${locale === "uz" ? "Parolda bo'lishi kerak" : "В пароле должны быть"}: ${rules.join(", ")}`;
  }
  for (const [pattern, translate] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) return translate(match, locale);
  }
  // Validation errors arrive as "field.path: message".
  const field = /^([\w.]+): (.+)$/.exec(message);
  if (field) {
    const inner = localizeError(field[2]!, locale);
    return inner === field[2] ? message : `${field[1]}: ${inner}`;
  }
  return message;
}
