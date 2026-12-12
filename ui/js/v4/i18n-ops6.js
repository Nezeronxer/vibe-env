// Strings of v6 (task 28: G64, G69-G71): a lane of a swarm waiting for its limit, «Расходы», «О программе», the error report,
// the bar «Вышла версия X».
(function (root) {
  const ru = {
    // a lane of the swarm (G64.1)
    'swarm.paused': 'ждёт лимит до {time}', 'swarm.part_paused': 'ждёт лимит до {time}', 'swarm.paused_d': 'Лимит среды кончился у этой полосы. Остальные работают, она продолжит сама после сброса.',
    // spending (G70)
    'spend.cmd': 'Расходы: деньги и токены по дням', 'spend.title': 'Расходы',
    'spend.lead': 'Что потратили задачи и чаты: по дням и проектам. Хранится 400 дней, старше - сворачивается в месяцы. Среды, которые не сообщают стоимость, показаны как «нет данных».',
    'spend.empty': 'Расходов пока нет', 'spend.empty_d': 'Здесь появится строка, когда задача или чат что-нибудь потратят.',
    'spend.day': 'День', 'spend.project': 'Проект', 'spend.env': 'Среда', 'spend.usd': 'Деньги', 'spend.tin': 'Токены вход', 'spend.tout': 'Токены выход',
    'spend.chat': 'чат', 'spend.no_data': 'нет данных', 'spend.unknown_project': 'проект не указан', 'spend.removed_project': 'удалённый проект',
    'spend.total': 'Итого', 'spend.month': '{month} (за месяц)', 'spend.range': 'Период', 'spend.r30': '30 дней', 'spend.r90': '90 дней', 'spend.rall': 'Всё время',
    'spend.part_money': 'часть сред без данных о деньгах',
    // about (G69, G71)
    'about.cmd': 'О программе: версия, обновления, отчёт об ошибке', 'about.title': 'О программе',
    'about.version': 'Версия {v}',
    'about.upd_h': 'Обновления', 'about.check': 'Проверить', 'about.checking': 'Проверяю…',
    'about.no_feed': 'Проверка отключена, адрес обновлений не задан.', 'about.no_feed_d': 'Чтобы включить проверку, укажи адрес в настройке release_feed.',
    'about.never': 'Проверок пока не было.', 'about.checked': 'Последняя проверка: {when}.', 'about.latest': 'Опубликована версия {v}.', 'about.uptodate': 'Обновлять не нужно.',
    'about.newer': 'Вышла версия {v}.', 'about.open_release': 'Открыть релиз', 'about.err': 'Не вышло проверить: {why}. Повторю завтра.',
    'about.auto': 'Nightshift проверяет обновления раз в сутки.',
    'about.diag_h': 'Отчёт об ошибке', 'about.diag_d': 'В ZIP войдут версии системы и агентов, настройки без секретов, статусы задач и последние записи журнала. Переписка, задания, правки и ключи исключены. Архив останется на компьютере.',
    'about.diag_go': 'Собрать отчёт', 'about.diag_pick': 'Выбрать папку…', 'about.diag_busy': 'Собираю…', 'about.diag_done': 'Отчёт готов: {path}',
    'about.diag_where': 'По умолчанию в «Загрузках». Если такой папки нет, в домашней папке.',
    'about.diag_saved': 'Последний отчёт', 'about.diag_copy': 'Скопировать путь', 'about.diag_copied': 'Путь скопирован',
    'diag.cmd': 'Собрать отчёт об ошибке',
    // the bar (G69)
    'appupd.bar': 'Вышла версия {v}', 'appupd.open': 'Открыть релиз', 'appupd.later': 'Скрыть',
    'appupd.why.no_connection': 'нет сети', 'appupd.why.timeout': 'адрес не ответил вовремя', 'appupd.why.bad_answer': 'адрес ответил не релизом', 'appupd.why.not_https': 'адрес не https',
    'appupd.why.curl_missing': 'не найден curl', 'appupd.why.too_large': 'ответ слишком большой', 'appupd.why.http': 'адрес ответил {code}',
    'err.bad_dir': 'Такой папки нет', 'err.bad_day': 'Неверная дата', 'err.bad_version': 'Неверная версия',
  };
  const en = {
    'swarm.paused': 'waits for the limit until {time}', 'swarm.part_paused': 'waits for the limit until {time}', 'swarm.paused_d': 'The env ran out of its limit in this lane. The others keep working; it goes on by itself after the reset.',
    'spend.cmd': 'Spending: money and tokens by day', 'spend.title': 'Spending',
    'spend.lead': 'What tasks and chats spent, by day and project. 400 days are kept, older ones fold into months. Envs that do not report cost show "no data".',
    'spend.empty': 'No spending yet', 'spend.empty_d': 'A row appears here once a task or a chat spends something.',
    'spend.day': 'Day', 'spend.project': 'Project', 'spend.env': 'Env', 'spend.usd': 'Money', 'spend.tin': 'Tokens in', 'spend.tout': 'Tokens out',
    'spend.chat': 'chat', 'spend.no_data': 'no data', 'spend.unknown_project': 'project not named', 'spend.removed_project': 'removed project',
    'spend.total': 'Total', 'spend.month': '{month} (whole month)', 'spend.range': 'Period', 'spend.r30': '30 days', 'spend.r90': '90 days', 'spend.rall': 'All time',
    'spend.part_money': 'some envs have no money data',
    'about.cmd': 'About: version, updates, error report', 'about.title': 'About Nightshift',
    'about.version': 'Version {v}',
    'about.upd_h': 'Updates', 'about.check': 'Check', 'about.checking': 'Checking…',
    'about.no_feed': 'The check is off: no update address is set.', 'about.no_feed_d': 'An empty release_feed setting turns it off.',
    'about.never': 'Not checked yet.', 'about.checked': 'Last check: {when}.', 'about.latest': 'Published version {v}.', 'about.uptodate': 'No update needed.',
    'about.newer': 'Version {v} is out.', 'about.open_release': 'Open the release', 'about.err': 'Could not check: {why}. Nightshift will check again tomorrow.',
    'about.auto': 'Nightshift checks for updates once a day.',
    'about.diag_h': 'Error report', 'about.diag_d': 'The ZIP contains system and agent versions, redacted settings, task status and recent logs. It excludes chats, prompts, diffs and keys. The archive stays on this device.',
    'about.diag_go': 'Create report', 'about.diag_pick': 'Choose folder…', 'about.diag_busy': 'Creating report…', 'about.diag_done': 'The report is ready: {path}',
    'about.diag_where': 'Saved in Downloads, or in your home folder if Downloads is missing.',
    'about.diag_saved': 'Last report', 'about.diag_copy': 'Copy path', 'about.diag_copied': 'Path copied',
    'diag.cmd': 'Make an error report',
    'appupd.bar': 'Version {v} is out', 'appupd.open': 'Open the release', 'appupd.later': 'Hide',
    'appupd.why.no_connection': 'no network', 'appupd.why.timeout': 'the address did not answer in time', 'appupd.why.bad_answer': 'the address did not answer with a release', 'appupd.why.not_https': 'the address is not https',
    'appupd.why.curl_missing': 'curl not found', 'appupd.why.too_large': 'the answer is too big', 'appupd.why.http': 'the address answered {code}',
    'err.bad_dir': 'There is no such folder', 'err.bad_day': 'Bad date', 'err.bad_version': 'Bad version',
  };
  Object.assign(root.NSI18n.dicts.ru, ru);
  Object.assign(root.NSI18n.dicts.en, en);
})(typeof window !== 'undefined' ? window : globalThis);
