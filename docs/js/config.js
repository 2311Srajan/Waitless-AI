/*
 * WAITLESS AI — public settings (no secrets here).
 * aiProxyUrl: the Cloudflare Worker that holds the Gemini key as a server-side secret.
 * Leave it empty and the assistant still works with its offline answers.
 */
window.WAITLESS_CONFIG = {
  aiProxyUrl: 'https://bolregister-ai.09srajanmishra.workers.dev/'
};
