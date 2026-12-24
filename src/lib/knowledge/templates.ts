import type { Locale } from "@/lib/dictionaries";
import type { PaperKind } from "@/lib/knowledge/options";

/** Starting points for a document: what each kind should answer, in the writer's language. */
type Texts = Record<Locale, string>;
type Template = { kind: PaperKind; title: Texts; summary: Texts; body: Texts };

const TEMPLATES: Template[] = [
  {
    kind: "guide",
    title: { uz: "Qo'llanma", en: "Guide", ru: "Руководство" },
    summary: { uz: "Biror tizim bilan ishlashni rasm bilan tushuntiradi", en: "Explains how to work with a system, with pictures", ru: "Объясняет работу с системой, с картинками" },
    body: {
      uz: "## Bu qo'llanma kimga\n\nKim uchun va qaysi vaziyatda kerak bo'lishini bir-ikki gapda yozing.\n\n## Boshlashdan oldin\n\n- Kerakli ruxsatlar\n- Kerakli dastur va versiyalar\n\n## Qadamlar\n\n### 1. Tizimga kirish\n\nNima bosilishini yozing. Ekran rasmini shu yerga Ctrl+V bilan qo'ying.\n\n### 2. Sozlash\n\n```bash\n# buyruqlar\n```\n\n## Ko'p uchraydigan xatolar\n\n| Xato | Sababi | Yechimi |\n| --- | --- | --- |\n|  |  |  |\n",
      en: "## Who this is for\n\nSay in a sentence or two who needs it and when.\n\n## Before you start\n\n- Access you need\n- Tools and versions\n\n## Steps\n\n### 1. Sign in\n\nWrite what to press. Paste a screenshot here with Ctrl+V.\n\n### 2. Set it up\n\n```bash\n# commands\n```\n\n## Common problems\n\n| Problem | Cause | Fix |\n| --- | --- | --- |\n|  |  |  |\n",
      ru: "## Для кого\n\nОдним-двумя предложениями: кому и когда это нужно.\n\n## Перед началом\n\n- Нужные доступы\n- Программы и версии\n\n## Шаги\n\n### 1. Вход\n\nОпишите, что нажимать. Снимок экрана вставьте сюда через Ctrl+V.\n\n### 2. Настройка\n\n```bash\n# команды\n```\n\n## Частые ошибки\n\n| Ошибка | Причина | Решение |\n| --- | --- | --- |\n|  |  |  |\n",
    },
  },
  {
    kind: "instruction",
    title: { uz: "Instruksiya", en: "Instruction", ru: "Инструкция" },
    summary: { uz: "Bir ishni boshidan oxirigacha bajarish tartibi", en: "The order for doing one job from start to finish", ru: "Порядок выполнения одной работы от начала до конца" },
    body: {
      uz: "## Maqsad\n\nIsh tugagach nima tayyor bo'lishi kerak?\n\n## Javobgar\n\n- Kim bajaradi\n- Kim tekshiradi\n\n## Tartib\n\n1. Birinchi ish\n2. Ikkinchi ish\n3. Uchinchi ish\n\n> [!CAUTION] Qaytarib bo'lmaydigan amalni shu yerda ogohlantiring.\n\n## Tekshirish\n\n- [ ] Natija ko'zdan kechirildi\n- [ ] Jamoaga xabar berildi\n",
      en: "## Goal\n\nWhat should be ready when the work is done?\n\n## Responsible\n\n- Who does it\n- Who checks it\n\n## Order of work\n\n1. First job\n2. Second job\n3. Third job\n\n> [!CAUTION] Warn here about anything that cannot be undone.\n\n## Check\n\n- [ ] The result was looked over\n- [ ] The team was told\n",
      ru: "## Цель\n\nЧто должно быть готово в конце?\n\n## Ответственные\n\n- Кто выполняет\n- Кто проверяет\n\n## Порядок\n\n1. Первая работа\n2. Вторая работа\n3. Третья работа\n\n> [!CAUTION] Предупредите здесь о том, что нельзя отменить.\n\n## Проверка\n\n- [ ] Результат просмотрен\n- [ ] Команда оповещена\n",
    },
  },
  {
    kind: "reference",
    title: { uz: "Ma'lumotnoma", en: "Reference", ru: "Справка" },
    summary: { uz: "Tizim tavsifi, manzillar, portlar, kontaktlar", en: "What a system is made of: addresses, ports, contacts", ru: "Описание системы: адреса, порты, контакты" },
    body: {
      uz: "## Umumiy tavsif\n\nTizim nima qiladi va nimaga bog'liq?\n\n## Manzillar\n\n| Muhit | Manzil | Izoh |\n| --- | --- | --- |\n| prod |  |  |\n| stage |  |  |\n\n## Sozlamalar\n\n```yaml\n# muhim parametrlar\n```\n\n## Kimga murojaat qilinadi\n\n- \n\n> [!NOTE] Parol va tokenlarni bu yerga yozmang, faqat ular saqlanadigan joyni ko'rsating.\n",
      en: "## Overview\n\nWhat does the system do and what does it depend on?\n\n## Addresses\n\n| Environment | Address | Note |\n| --- | --- | --- |\n| prod |  |  |\n| stage |  |  |\n\n## Settings\n\n```yaml\n# important parameters\n```\n\n## Whom to ask\n\n- \n\n> [!NOTE] Do not write passwords or tokens here, only say where they are kept.\n",
      ru: "## Общее описание\n\nЧто делает система и от чего зависит?\n\n## Адреса\n\n| Среда | Адрес | Примечание |\n| --- | --- | --- |\n| prod |  |  |\n| stage |  |  |\n\n## Настройки\n\n```yaml\n# важные параметры\n```\n\n## К кому обращаться\n\n- \n\n> [!NOTE] Не пишите здесь пароли и токены, укажите только место их хранения.\n",
    },
  },
];

export type PaperTemplate = { kind: PaperKind; title: string; summary: string; body: string };

export function paperTemplates(locale: Locale): PaperTemplate[] {
  return TEMPLATES.map(({ kind, title, summary, body }) => ({ kind, title: title[locale], summary: summary[locale], body: body[locale] }));
}
