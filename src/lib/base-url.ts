/** Public origin used in links that leave the app (Telegram, webhooks). */
export function baseUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}
