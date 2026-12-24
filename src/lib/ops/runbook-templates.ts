import type { Locale } from "@/lib/dictionaries";
import type { Track } from "@/lib/ops/options";

/**
 * Starting points for the runbooks these teams write first. They are only
 * offered in the editor: nothing is added to the library until somebody has
 * adapted the text to their own systems and saved it. Values to fill in are
 * written as <name>.
 */

type Text = [uz: string, en: string, ru: string];
type Section = { title: keyof typeof HEADINGS; steps: Text[]; code?: { lang: string; text: string }; caution?: Text };
type Template = { id: string; track: Track; category: Text; minutes: number; tags: string[]; title: Text; summary: Text; symptoms: Text; sections: Section[]; escalate: Text };

export type RunbookDraft = { title: string; summary: string; body: string; category: string; tags: string[]; estimatedMinutes: number; track: Track | null };

const HEADINGS = {
  symptoms: ["Belgilar", "Symptoms", "Признаки"],
  check: ["Tekshirish", "Check", "Диагностика"],
  prepare: ["Tayyorgarlik", "Prepare", "Подготовка"],
  fix: ["Tuzatish", "Fix", "Исправление"],
  verify: ["Natijani tekshirish", "Verify", "Проверка результата"],
  escalate: ["Yordam bermasa", "If this does not help", "Если не помогло"],
} satisfies Record<string, Text>;

const KUBERNETES: Text = ["Kubernetes", "Kubernetes", "Kubernetes"];
const DELIVERY: Text = ["Reliz va CI/CD", "Release and CI/CD", "Релизы и CI/CD"];
const RELIABILITY: Text = ["Ishonchlilik", "Reliability", "Надёжность"];
const INCIDENTS: Text = ["Insidentlar", "Incidents", "Инциденты"];
const LINUX: Text = ["Linux serverlar", "Linux servers", "Linux-серверы"];
const NETWORK: Text = ["Tarmoq va TLS", "Network and TLS", "Сеть и TLS"];
const BACKUPS: Text = ["Zaxira nusxa", "Backups", "Резервные копии"];

const TEMPLATES: Template[] = [
  {
    id: "k8s-crashloop",
    track: "devops",
    category: KUBERNETES,
    minutes: 15,
    tags: ["kubernetes", "pod"],
    title: ["Kubernetes: pod CrashLoopBackOff holatida", "Kubernetes: a pod is in CrashLoopBackOff", "Kubernetes: под в CrashLoopBackOff"],
    summary: ["Pod qayta-qayta ishga tushib, yiqilayotganda.", "When a pod keeps starting and crashing.", "Когда под раз за разом запускается и падает."],
    symptoms: ["`kubectl get pods` chiqishida RESTARTS o'sib boradi, servis 5xx qaytarishi mumkin.", "RESTARTS keeps growing in `kubectl get pods`, and the service may return 5xx.", "В `kubectl get pods` растёт RESTARTS, сервис может отдавать 5xx."],
    sections: [
      {
        title: "check",
        steps: [
          ["Qaysi podlar yiqilayotganini va qaysi node'da ekanini ko'rish", "See which pods crash and on which node", "Посмотреть, какие поды падают и на какой ноде"],
          ["Oldingi konteyner logini o'qish: xato odatda oxirgi qatorlarda", "Read the log of the previous container: the error is usually in the last lines", "Прочитать лог предыдущего контейнера: ошибка обычно в последних строках"],
          ["Chiqish kodini aniqlash: 137 ko'pincha xotira yetmasligi (OOMKilled), 1 ilova xatosi, 127 buyruq topilmadi", "Find the exit code: 137 often means out of memory (OOMKilled), 1 an application error, 127 command not found", "Определить код выхода: 137 часто означает нехватку памяти (OOMKilled), 1 ошибка приложения, 127 команда не найдена"],
          ["Muammo oxirgi relizdan keyin boshlanganmi, solishtirish", "Compare the start of the problem with the last release", "Сравнить начало проблемы с последним релизом"],
        ],
        code: { lang: "bash", text: "kubectl -n <namespace> get pods -o wide\nkubectl -n <namespace> describe pod <pod>\nkubectl -n <namespace> logs <pod> --previous --tail=200\nkubectl -n <namespace> rollout history deployment/<deployment>" },
      },
      {
        title: "fix",
        steps: [
          ["Relizdan keyin boshlangan bo'lsa, oldingi versiyaga qaytarish", "If it started with a release, roll back", "Если началось с релиза, откатить его"],
          ["OOMKilled bo'lsa, `resources.limits.memory` qiymatini oshirish va xotira grafigini tekshirish", "If OOMKilled, raise `resources.limits.memory` and look at the memory graph", "Если OOMKilled, поднять `resources.limits.memory` и посмотреть график памяти"],
          ["ConfigMap yoki Secret yo'q bo'lsa, tiklash va deployment'ni qayta ishga tushirish", "If a ConfigMap or Secret is missing, restore it and restart the deployment", "Если не хватает ConfigMap или Secret, восстановить и перезапустить deployment"],
        ],
        code: { lang: "bash", text: "kubectl -n <namespace> rollout undo deployment/<deployment>\nkubectl -n <namespace> rollout status deployment/<deployment> --timeout=5m" },
      },
      { title: "verify", steps: [["Hamma pod Ready, RESTARTS 10 daqiqa davomida o'smayapti", "Every pod is Ready and RESTARTS has not grown for 10 minutes", "Все поды Ready, RESTARTS не растёт 10 минут"], ["Servisning 5xx ulushi odatdagi darajaga qaytdi", "The 5xx rate of the service is back to normal", "Доля 5xx сервиса вернулась к норме"]] },
    ],
    escalate: ["Servis egasi bo'lgan jamoaga `describe` va log natijasini yuboring.", "Send the `describe` and log output to the team that owns the service.", "Передайте вывод `describe` и логи команде, которая отвечает за сервис."],
  },
  {
    id: "release-rollback",
    track: "devops",
    category: DELIVERY,
    minutes: 10,
    tags: ["helm", "rollback"],
    title: ["Muvaffaqiyatsiz relizni qaytarish", "Roll back a failed release", "Откат неудачного релиза"],
    summary: ["Yangi versiya xatolarni ko'paytirganda, oldingi ishlagan versiyaga qaytish.", "Return to the last working version when a release raises the error rate.", "Вернуться к рабочей версии, если релиз поднял число ошибок."],
    symptoms: ["Relizdan keyin xatolar yoki kechikish keskin oshdi, tekshiruvlar o'tmayapti.", "Errors or latency jumped right after a release, or its checks fail.", "Сразу после релиза выросли ошибки или задержка, проверки не проходят."],
    sections: [
      {
        title: "prepare",
        steps: [
          ["Boshqa relizlarni to'xtatib turish va jamoaga xabar berish", "Pause other releases and tell the team", "Приостановить другие релизы и предупредить команду"],
          ["Oxirgi ishlagan revision raqamini topish", "Find the number of the last revision that worked", "Найти номер последней рабочей ревизии"],
          ["Reliz ma'lumotlar bazasi sxemasini o'zgartirganmi, tekshirish", "Check whether the release changed the database schema", "Проверить, менял ли релиз схему базы"],
        ],
        code: { lang: "bash", text: "helm -n <namespace> history <release>" },
        caution: ["Migratsiya ustun yoki jadvalni o'chirgan bo'lsa, eski kod yangi sxemada ishlamaydi. Avval ma'lumotlar bazasi egasi bilan kelishing.", "If a migration dropped a column or table, the old code will not work on the new schema. Agree on it with the database owner first.", "Если миграция удалила столбец или таблицу, старый код не заработает на новой схеме. Сначала согласуйте с владельцем базы."],
      },
      { title: "fix", steps: [["Oldingi revision'ga qaytarish va tugashini kutish", "Roll back to that revision and wait for it to finish", "Откатиться на эту ревизию и дождаться завершения"]], code: { lang: "bash", text: "helm -n <namespace> rollback <release> <revision> --wait --timeout 5m\nkubectl -n <namespace> get pods" } },
      { title: "verify", steps: [["Ishlayotgan image versiyasi kutilganidek", "The running image version is the expected one", "Запущена ожидаемая версия образа"], ["Xatolar va kechikish relizdan oldingi darajada", "Errors and latency are back to the level before the release", "Ошибки и задержка на уровне до релиза"], ["Muammoli versiya qayta chiqib ketmasligi uchun pipeline to'xtatilgan", "The pipeline is held so that the bad version does not ship again", "Пайплайн остановлен, чтобы плохая версия не вышла снова"]] },
    ],
    escalate: ["Reliz muallifi va servis egasini chaqiring, insident oching.", "Bring in the author of the release and the service owner, and declare an incident.", "Подключите автора релиза и владельца сервиса, объявите инцидент."],
  },
  {
    id: "pipeline-stuck",
    track: "devops",
    category: DELIVERY,
    minutes: 20,
    tags: ["ci", "runner", "docker"],
    title: ["CI/CD pipeline yiqilyapti yoki navbatda qotib qoldi", "A CI/CD pipeline fails or hangs in the queue", "Пайплайн CI/CD падает или висит в очереди"],
    summary: ["Build yoki deploy kodga aloqasi yo'q sabab bilan to'xtaganda.", "When a build or deploy stops for a reason that is not in the code.", "Когда сборка или деплой встали не из-за кода."],
    symptoms: ["Job'lar navbatda uzoq kutadi yoki turli repozitoriylarda bir xil xato bilan yiqiladi.", "Jobs wait in the queue for long, or fail with the same error in different repositories.", "Задачи долго ждут в очереди или падают с одной ошибкой в разных репозиториях."],
    sections: [
      {
        title: "check",
        steps: [
          ["Qaysi bosqichda va qaysi runner'da to'xtaganini aniqlash", "Find the stage and the runner where it stopped", "Определить этап и runner, на котором всё встало"],
          ["Runner online holatda va diskida joy borligini tekshirish", "Check that the runner is online and has disk space", "Проверить, что runner в сети и на диске есть место"],
          ["Registry yoki cloud tokenining muddati tugamaganini tekshirish", "Check that the registry and cloud tokens have not expired", "Проверить, не истекли ли токены registry и облака"],
        ],
        code: { lang: "bash", text: "df -h /var/lib/docker\ndocker system df\njournalctl -u <runner-service> --since '1 hour ago' --no-pager | tail -50" },
      },
      {
        title: "fix",
        steps: [
          ["Disk to'lgan bo'lsa, eski build keshini tozalash", "If the disk is full, clear the old build cache", "Если диск полон, очистить старый кэш сборки"],
          ["Runner javob bermasa, xizmatini qayta ishga tushirish", "If the runner does not answer, restart its service", "Если runner не отвечает, перезапустить его службу"],
          ["Muddati o'tgan tokenni almashtirish va pipeline'ni bir marta qayta yurgizish", "Replace the expired token and run the pipeline once more", "Заменить истёкший токен и один раз перезапустить пайплайн"],
        ],
        code: { lang: "bash", text: "docker builder prune --filter until=72h\nsudo systemctl restart <runner-service>" },
      },
      { title: "verify", steps: [["Pipeline to'liq o'tdi, navbat bo'shadi", "The pipeline passed from start to end and the queue is empty", "Пайплайн прошёл полностью, очередь пуста"], ["Runner diskida kamida 20% bo'sh joy bor", "At least 20% of the runner disk is free", "На диске runner свободно не менее 20%"]] },
    ],
    escalate: ["CI platformasining holat sahifasini tekshiring, so'ng platforma jamoasiga yozing.", "Look at the status page of the CI provider, then write to the platform team.", "Посмотрите страницу статуса CI-платформы, затем напишите платформенной команде."],
  },
  {
    id: "slo-burn",
    track: "sre",
    category: RELIABILITY,
    minutes: 30,
    tags: ["slo", "prometheus"],
    title: ["SLO: xatolar byudjeti tez sarflanyapti", "SLO: the error budget is burning fast", "SLO: бюджет ошибок быстро сгорает"],
    summary: ["Burn rate alerti kelganda, sababni topish va byudjetni saqlab qolish.", "Find the cause of a burn rate alert and save the budget.", "Найти причину алерта по burn rate и сохранить бюджет."],
    symptoms: ["Xatolar ulushi SLO chegarasidan bir necha baravar yuqori, burn rate alerti ishladi.", "The error ratio is several times above the SLO, and the burn rate alert fired.", "Доля ошибок в несколько раз выше SLO, сработал алерт по burn rate."],
    sections: [
      {
        title: "check",
        steps: [
          ["Xatolar ulushini va qachondan oshganini ko'rish", "See the error ratio and when it went up", "Посмотреть долю ошибок и время, когда она выросла"],
          ["Xatolar bitta endpoint, zona yoki versiyaga to'planganmi, aniqlash", "Find out whether errors gather on one endpoint, zone or version", "Выяснить, собраны ли ошибки на одном эндпоинте, зоне или версии"],
          ["Shu vaqtdagi reliz, konfiguratsiya va trafik o'zgarishlarini solishtirish", "Compare with releases, config changes and traffic at that time", "Сопоставить с релизами, изменениями конфигурации и трафиком"],
          ["Bog'liq servislar (baza, kesh, tashqi API) holatini tekshirish", "Check the dependencies: database, cache, external APIs", "Проверить зависимости: база, кэш, внешние API"],
        ],
        code: { lang: "promql", text: 'sum(rate(http_requests_total{job="<service>",code=~"5.."}[5m]))\n  /\nsum(rate(http_requests_total{job="<service>"}[5m]))' },
      },
      { title: "fix", steps: [["Reliz sabab bo'lsa, uni qaytarish", "If a release is the cause, roll it back", "Если причина в релизе, откатить его"], ["Bitta zona yoki node sabab bo'lsa, trafikni undan olish", "If one zone or node is the cause, take traffic away from it", "Если виновата одна зона или нода, увести с неё трафик"], ["Bog'liq servis ishlamasa, zaxira rejimini yoki circuit breaker'ni yoqish", "If a dependency is down, switch on the fallback or circuit breaker", "Если лежит зависимость, включить резервный режим или circuit breaker"]] },
      { title: "verify", steps: [["5 daqiqalik va 1 soatlik burn rate 1 dan past", "The 5-minute and 1-hour burn rates are below 1", "Burn rate за 5 минут и за 1 час ниже 1"], ["Qolgan byudjet insident yozuviga kiritildi", "The remaining budget is written in the incident", "Остаток бюджета записан в инцидент"]] },
    ],
    escalate: ["Byudjetning 10% dan kami qolsa, relizlarni to'xtatishni servis egasi bilan kelishing.", "If less than 10% of the budget is left, agree on a release freeze with the service owner.", "Если осталось меньше 10% бюджета, согласуйте с владельцем сервиса заморозку релизов."],
  },
  {
    id: "high-latency",
    track: "sre",
    category: RELIABILITY,
    minutes: 25,
    tags: ["latency", "prometheus"],
    title: ["p99 kechikish oshib ketdi", "p99 latency went up", "Выросла задержка p99"],
    summary: ["Servis javob beradi, lekin sekin: tor joyni topish.", "The service answers, but slowly: find the bottleneck.", "Сервис отвечает, но медленно: найти узкое место."],
    symptoms: ["p99 odatdagidan 2 baravardan ko'p, foydalanuvchilar timeout haqida yozyapti.", "p99 is more than twice its usual value, and users report timeouts.", "p99 более чем вдвое выше обычного, пользователи жалуются на таймауты."],
    sections: [
      {
        title: "check",
        steps: [
          ["Qaysi endpoint sekinlashganini topish", "Find which endpoint slowed down", "Найти, какой эндпоинт замедлился"],
          ["CPU, xotira va throttling grafigini tekshirish", "Check CPU, memory and throttling", "Проверить CPU, память и throttling"],
          ["Bazadagi uzoq so'rovlar va bloklarni ko'rish", "Look at long queries and locks in the database", "Посмотреть долгие запросы и блокировки в базе"],
          ["Bitta sekin so'rovning trace'ini boshidan oxirigacha ochish", "Open the trace of one slow request from start to end", "Открыть трейс одного медленного запроса целиком"],
        ],
        code: { lang: "promql", text: 'histogram_quantile(0.99,\n  sum by (le, route) (rate(http_request_duration_seconds_bucket{job="<service>"}[5m]))\n)' },
      },
      { title: "fix", steps: [["Resurs yetmasa, replika sonini oshirish", "If resources are short, add replicas", "Если не хватает ресурсов, добавить реплики"], ["Bitta so'rov bazani band qilgan bo'lsa, egasi bilan kelishib to'xtatish", "If one query holds the database, stop it after agreeing with its owner", "Если базу держит один запрос, остановить его по согласованию с владельцем"], ["Yangi kod sabab bo'lsa, feature flag'ni o'chirish yoki relizni qaytarish", "If new code is the cause, turn off the feature flag or roll back", "Если причина в новом коде, выключить feature flag или откатить релиз"]] },
      { title: "verify", steps: [["p99 15 daqiqa davomida SLO ichida", "p99 has been within the SLO for 15 minutes", "p99 в пределах SLO уже 15 минут"], ["Navbatlar va ulanishlar soni odatdagidek", "Queues and connection counts are normal", "Очереди и число соединений в норме"]] },
    ],
    escalate: ["Servis egasi va baza administratoriga trace havolasini yuboring.", "Send the trace link to the service owner and the database administrator.", "Отправьте ссылку на трейс владельцу сервиса и администратору базы."],
  },
  {
    id: "sev1-response",
    track: "sre",
    category: INCIDENTS,
    minutes: 60,
    tags: ["incident", "postmortem"],
    title: ["SEV1 insidentni boshqarish", "Run a SEV1 incident", "Ведение инцидента SEV1"],
    summary: ["Rollar, aloqa tartibi va yopishdan keyingi ishlar.", "Roles, communication and what to do after it is resolved.", "Роли, порядок связи и работа после закрытия."],
    symptoms: ["Asosiy xizmat to'xtagan yoki ma'lumot yo'qolish xavfi bor.", "A key service is down, or data may be lost.", "Ключевой сервис не работает или есть риск потери данных."],
    sections: [
      { title: "prepare", steps: [["Insident ochish va bitta komandir tayinlash", "Declare the incident and name one commander", "Объявить инцидент и назначить одного командира"], ["Tuzatuvchi va xabar beruvchi odamlarni ajratish", "Name who fixes and who communicates", "Определить, кто чинит и кто пишет обновления"], ["Aloqa kanalini ochib, havolasini insidentga yozish", "Open a channel and put its link in the incident", "Открыть канал связи и записать ссылку в инцидент"]] },
      {
        title: "fix",
        steps: [["Avval ta'sirni to'xtatish: qaytarish, o'chirib qo'yish yoki trafikni ko'chirish", "Stop the impact first: roll back, switch off or move traffic", "Сначала остановить влияние: откатить, выключить или увести трафик"], ["Har 30 daqiqada yangilik yozish, yangilik bo'lmasa ham", "Post an update every 30 minutes, even when nothing has changed", "Писать обновление каждые 30 минут, даже если новостей нет"], ["Har bir o'zgarishni vaqti bilan yozib borish", "Write down every change with its time", "Записывать каждое изменение со временем"]],
        caution: ["Bir vaqtda faqat bitta o'zgarish qiling, aks holda nima yordam berganini bilib bo'lmaydi.", "Make one change at a time, or you will not know which one helped.", "Делайте одно изменение за раз, иначе не понять, что помогло."],
      },
      { title: "verify", steps: [["Xizmat 30 daqiqa barqaror, foydalanuvchilar tasdiqladi", "The service has been stable for 30 minutes and users confirm it", "Сервис стабилен 30 минут, пользователи подтвердили"], ["Insident yopildi, 48 soat ichida tahlil sanasi belgilandi", "The incident is resolved and a review is set within 48 hours", "Инцидент закрыт, разбор назначен в течение 48 часов"], ["Keyingi ishlar vazifa qilib ochildi, har birida mas'ul bor", "Follow-ups are created as tasks, each with an owner", "Последующие работы заведены задачами, у каждой есть ответственный"]] },
    ],
    escalate: ["30 daqiqada sabab topilmasa, keyingi darajadagi muhandis va rahbarni chaqiring.", "If the cause is unknown after 30 minutes, call the next engineer and the manager.", "Если за 30 минут причина не найдена, подключите следующего инженера и руководителя."],
  },
  {
    id: "disk-full",
    track: "sysadmin",
    category: LINUX,
    minutes: 15,
    tags: ["linux", "disk"],
    title: ["Linux: diskda joy tugadi", "Linux: the disk is full", "Linux: закончилось место на диске"],
    summary: ["Joyni nima egallaganini topish va xavfsiz bo'shatish.", "Find what takes the space and free it safely.", "Найти, что занимает место, и безопасно его освободить."],
    symptoms: ["Xizmatlar `No space left on device` xatosini beradi, disk 90% dan oshgan.", "Services fail with `No space left on device`, and the disk is above 90%.", "Службы пишут `No space left on device`, диск заполнен более чем на 90%."],
    sections: [
      {
        title: "check",
        steps: [["Qaysi bo'lim to'lganini va inode qolganini ko'rish", "See which partition is full and whether inodes are left", "Посмотреть, какой раздел заполнен и остались ли inode"], ["Eng katta kataloglarni topish", "Find the largest directories", "Найти самые большие каталоги"], ["O'chirilgan, lekin jarayon ushlab turgan fayllarni tekshirish", "Look for deleted files that a process still holds open", "Проверить удалённые файлы, которые держит процесс"]],
        code: { lang: "bash", text: "df -hT && df -i\nsudo du -xhd1 /var | sort -h | tail -15\nsudo lsof +L1" },
      },
      {
        title: "fix",
        steps: [["Eski journald loglarini qisqartirish", "Shrink the old journald logs", "Сократить старые логи journald"], ["Paket keshini tozalash", "Clear the package cache", "Очистить кэш пакетов"], ["O'chirilgan faylni ushlab turgan xizmatni qayta ishga tushirish", "Restart the service that holds the deleted file", "Перезапустить службу, которая держит удалённый файл"]],
        code: { lang: "bash", text: "sudo journalctl --vacuum-size=500M\nsudo apt-get clean   # dnf clean all\nsudo systemctl restart <service>" },
        caution: ["Ma'lumotlar bazasi katalogidan (`/var/lib/postgresql`, `/var/lib/mysql`) hech narsa o'chirmang: WAL va binlog ham bazaning bir qismi.", "Delete nothing from a database directory (`/var/lib/postgresql`, `/var/lib/mysql`): WAL and binlog files are part of the database.", "Ничего не удаляйте из каталогов баз (`/var/lib/postgresql`, `/var/lib/mysql`): WAL и binlog тоже часть базы."],
      },
      { title: "verify", steps: [["Bo'lim 80% dan past", "The partition is below 80%", "Раздел заполнен меньше чем на 80%"], ["To'xtagan xizmatlar ishlayapti", "The services that had stopped are running", "Остановившиеся службы работают"], ["logrotate yoki monitoring chegarasi to'g'rilandi", "logrotate or the monitoring threshold is corrected", "Исправлен logrotate или порог мониторинга"]] },
    ],
    escalate: ["Joy bo'shamasa, bo'limni kengaytirish uchun o'zgarish oching.", "If no space can be freed, raise a change to extend the partition.", "Если место не освободить, заведите изменение на расширение раздела."],
  },
  {
    id: "tls-renewal",
    track: "sysadmin",
    category: NETWORK,
    minutes: 15,
    tags: ["tls", "nginx", "certbot"],
    title: ["TLS sertifikatini yangilash", "Renew a TLS certificate", "Обновление TLS-сертификата"],
    summary: ["Muddati tugayotgan Let's Encrypt sertifikatini uzilishsiz yangilash.", "Renew an expiring Let's Encrypt certificate without downtime.", "Обновить истекающий сертификат Let's Encrypt без простоя."],
    symptoms: ["Sertifikat muddatiga 14 kundan kam qolgan yoki brauzer xavfsizlik xatosini ko'rsatadi.", "Less than 14 days are left, or browsers show a security error.", "До окончания меньше 14 дней или браузер показывает ошибку безопасности."],
    sections: [
      { title: "check", steps: [["Serverdagi sertifikat egasi va muddatini ko'rish", "See the owner and expiry date of the live certificate", "Посмотреть владельца и срок действующего сертификата"], ["Yangilash sinov rejimida o'tishini tekshirish", "Check that a renewal passes in test mode", "Проверить, что обновление проходит в тестовом режиме"]], code: { lang: "bash", text: "echo | openssl s_client -connect <host>:443 -servername <host> 2>/dev/null \\\n  | openssl x509 -noout -subject -issuer -enddate\nsudo certbot renew --dry-run" } },
      { title: "fix", steps: [["Sertifikatni yangilash", "Renew the certificate", "Обновить сертификат"], ["Nginx sozlamasini tekshirib, qayta yuklash", "Test the nginx configuration and reload it", "Проверить конфигурацию nginx и перечитать её"]], code: { lang: "bash", text: "sudo certbot renew\nsudo nginx -t && sudo systemctl reload nginx" } },
      { title: "verify", steps: [["Yangi muddat tashqaridan ko'rinadi", "The new expiry date is visible from outside", "Новый срок виден снаружи"], ["Avtomatik yangilash taymeri yoqilgan", "The automatic renewal timer is on", "Таймер автоматического обновления включён"]], code: { lang: "bash", text: "systemctl list-timers | grep -i certbot" } },
    ],
    escalate: ["DNS yoki 80-port sababli o'tmasa, tarmoq administratoriga murojaat qiling.", "If DNS or port 80 blocks the renewal, contact the network administrator.", "Если мешает DNS или порт 80, обратитесь к сетевому администратору."],
  },
  {
    id: "postgres-restore",
    track: "sysadmin",
    category: BACKUPS,
    minutes: 45,
    tags: ["postgresql", "backup", "restore"],
    title: ["PostgreSQL: zaxiradan tiklash", "PostgreSQL: restore from a backup", "PostgreSQL: восстановление из копии"],
    summary: ["Zaxirani alohida bazaga tiklash, tekshirish va shundan keyin almashtirish.", "Restore into a separate database, check it, and only then switch.", "Восстановить в отдельную базу, проверить и только потом переключить."],
    symptoms: ["Ma'lumot o'chirilgan yoki buzilgan, yoki rejali tiklash sinovi vaqti keldi.", "Data was deleted or damaged, or a planned restore test is due.", "Данные удалены или повреждены, либо подошёл срок проверки восстановления."],
    sections: [
      {
        title: "prepare",
        steps: [["Kerakli vaqtdagi zaxira faylini tanlash va o'qilishini tekshirish", "Pick the backup from the right time and check that it can be read", "Выбрать копию за нужное время и проверить, что она читается"], ["Diskda baza hajmidan kamida 2 baravar joy borligini tekshirish", "Check that free disk space is at least twice the database size", "Проверить, что свободного места не меньше двух размеров базы"]],
        code: { lang: "bash", text: "pg_restore --list <backup.dump> | head -20\npsql -h <host> -U <user> -d postgres -c \"select pg_size_pretty(pg_database_size('<database>'))\"" },
        caution: ["Ishlab turgan baza ustiga tiklamang. Har doim yangi bazaga tiklang.", "Never restore over the live database. Always restore into a new one.", "Не восстанавливайте поверх рабочей базы. Всегда в новую."],
      },
      { title: "fix", steps: [["Yangi baza yaratib, zaxirani unga tiklash", "Create a new database and restore into it", "Создать новую базу и восстановить в неё"], ["Statistikani yangilash", "Refresh the statistics", "Обновить статистику"]], code: { lang: "bash", text: "createdb -h <host> -U <user> <database>_restore\npg_restore -h <host> -U <user> -d <database>_restore --no-owner --exit-on-error --jobs=4 <backup.dump>\npsql -h <host> -U <user> -d <database>_restore -c 'analyze'" } },
      { title: "verify", steps: [["Asosiy jadvallardagi qatorlar soni kutilganidek", "Row counts of the main tables are as expected", "Число строк в основных таблицах ожидаемое"], ["Oxirgi yozuv vaqti zaxira vaqtiga mos", "The time of the last record matches the backup", "Время последней записи соответствует копии"], ["Ilovani yangi bazaga ulash alohida o'zgarish sifatida tasdiqlandi", "Switching the application is approved as a separate change", "Переключение приложения согласовано отдельным изменением"]] },
    ],
    escalate: ["Fayl o'qilmasa, undan oldingi nusxani oling va zaxira tizimi egasiga xabar bering.", "If the file cannot be read, take the previous copy and tell the owner of the backup system.", "Если файл не читается, возьмите предыдущую копию и сообщите владельцу системы копирования."],
  },
];

const BLANK: { symptoms: Text; check: Text[]; fix: Text; verify: Text; escalate: Text } = {
  symptoms: ["Muammo qanday ko'rinadi, qaysi alert keladi.", "What the problem looks like and which alert fires.", "Как выглядит проблема и какой алерт приходит."],
  check: [["Alertni qabul qilish", "Acknowledge the alert", "Принять алерт"], ["Ta'sir doirasini aniqlash", "Find out what is affected", "Определить, что затронуто"], ["Oxirgi o'zgarishlarni ko'rish", "Look at recent changes", "Посмотреть последние изменения"]],
  fix: ["Birinchi amal", "First action", "Первое действие"],
  verify: ["Ko'rsatkichlar 10 daqiqa davomida me'yorda", "Metrics stay normal for 10 minutes", "Показатели в норме в течение 10 минут"],
  escalate: ["Kimga murojaat qilinadi.", "Who to call.", "К кому обращаться."],
};

const INDEX: Record<Locale, 0 | 1 | 2> = { uz: 0, en: 1, ru: 2 };

function compose(symptoms: Text, sections: Section[], escalate: Text, locale: Locale): string {
  const say = (text: Text) => text[INDEX[locale]];
  const parts = [`## ${say(HEADINGS.symptoms)}\n${say(symptoms)}`];
  for (const section of sections) {
    const blocks = [`## ${say(HEADINGS[section.title])}\n${section.steps.map((step) => `- [ ] ${say(step)}`).join("\n")}`];
    if (section.code) blocks.push(`\`\`\`${section.code.lang}\n${section.code.text}\n\`\`\``);
    if (section.caution) blocks.push(`> [!CAUTION]\n> ${say(section.caution)}`);
    parts.push(blocks.join("\n\n"));
  }
  parts.push(`## ${say(HEADINGS.escalate)}\n${say(escalate)}`);
  return `${parts.join("\n\n")}\n`;
}

/** What the gallery shows, in the reader's language. */
export function listTemplates(locale: Locale) {
  const say = (text: Text) => text[INDEX[locale]];
  return TEMPLATES.map((template) => ({ id: template.id, track: template.track, minutes: template.minutes, title: say(template.title), summary: say(template.summary) }));
}

/** A filled-in draft for the editor, or null for an id that does not exist. "blank" is the bare outline. */
export function templateDraft(id: string | undefined, locale: Locale): RunbookDraft | null {
  if (id === "blank") {
    const code = { lang: "bash", text: "kubectl -n <namespace> get pods" };
    const sections: Section[] = [
      { title: "check", steps: BLANK.check },
      { title: "fix", steps: [BLANK.fix], code },
      { title: "verify", steps: [BLANK.verify] },
    ];
    return { title: "", summary: "", body: compose(BLANK.symptoms, sections, BLANK.escalate, locale), category: "", tags: [], estimatedMinutes: 10, track: null };
  }
  const template = TEMPLATES.find((candidate) => candidate.id === id);
  if (!template) return null;
  const say = (text: Text) => text[INDEX[locale]];
  return {
    title: say(template.title),
    summary: say(template.summary),
    body: compose(template.symptoms, template.sections, template.escalate, locale),
    category: say(template.category),
    tags: template.tags,
    estimatedMinutes: template.minutes,
    track: template.track,
  };
}
