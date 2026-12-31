/** Имя бота берётся из Telegram при запуске, чтобы ссылки вели на тот бот, который запущен. */
export const botInfo = { username: '', name: '' };

export const botLink = () => `https://t.me/${botInfo.username}`;
