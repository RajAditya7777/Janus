/**
 * Whisper treats the prompt as "the text that came before", so a natural sentence using the
 * product's words biases it better than a bare word list (without it, "mint" comes back as "mend"
 * or "Ming"). Measured on Indian-English clips: 16.3% → 9.2% word errors with whisper-large-v3.
 */
export const STT_VOCABULARY =
  "The guide is called Jano and the company is called Janus. We talked about Freight Intelligence, Freight Settlement and Freight Finance, the order to cash flow, invoice audits, receivables, working capital, the demo, the platform page, the integrations page, the doctrine page and the investors page.";

const plainWords = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * On unclear sound Whisper sometimes repeats its own prompt, or one phrase over and over. Nobody said that.
 * (The prompt used to contain "Hey Jano, what does Janus do?", so such an echo made Jano start talking by
 * itself. It must never contain a greeting with the name, or anything a visitor would really ask.)
 */
export function isPromptEcho(text: string): boolean {
  const t = plainWords(text);
  if (t.split(" ").length >= 4 && ` ${plainWords(STT_VOCABULARY)} `.includes(` ${t} `)) return true;
  return /\b(\w+(?: \w+){0,4}?)(?: \1\b){3,}/.test(t) || /\b(\w+ \w+(?: \w+){0,3}?)(?: \1\b){2,}/.test(t);
}
