// Environment configuration — parsed and validated once at startup.
// Every setting has a safe development default; production refuses to start
// without the secrets it needs.
import { availableParallelism } from 'node:os'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { z } from 'zod'

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Comma-separated list of browser origins allowed to call the API. */
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  /** Set when the API runs behind a reverse proxy (nginx, Caddy, a load balancer). */
  TRUST_PROXY: bool.default(false),

  /** postgres://user:pass@host:5432/db — leave empty to use the embedded PGlite database. */
  DATABASE_URL: z.string().optional(),
  /** Where PGlite keeps its data when DATABASE_URL is empty. "memory://" keeps it in RAM. */
  PGLITE_DIR: z.string().default('./data/db'),

  STORAGE_DIR: z.string().default('./data/storage'),
  MODELS_DIR: z.string().default('./models'),

  JWT_SECRET: z.string().optional(),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(30),
  /** Secure cookies need HTTPS; turn off only for plain-HTTP local setups. */
  COOKIE_SECURE: bool.optional(),
  // guest sessions (using the app without an account) — off: everyone signs up or signs in first
  ALLOW_GUESTS: bool.default(false),

  /** Uploaded files and tool results are deleted after this many hours unless kept. */
  FILE_TTL_HOURS: z.coerce.number().positive().default(24),
  /** Guest accounts with no activity are removed after this many days. */
  GUEST_TTL_DAYS: z.coerce.number().positive().default(30),

  /** Parallel tool runs (worker threads). Defaults to CPU count − 1. */
  JOB_CONCURRENCY: z.coerce.number().int().positive().default(Math.max(1, Math.min(4, availableParallelism() - 1))),
  /** A single tool run is stopped after this many seconds. */
  JOB_TIMEOUT_SEC: z.coerce.number().int().positive().default(300),

  /** Background-removal model: small & fast (u2netp) … large & precise (isnet-general-use). */
  BG_MODEL: z.enum(['u2netp', 'silueta', 'u2net', 'isnet-general-use']).default('u2netp'),
  /** Download missing models automatically on first use. */
  MODELS_AUTO_DOWNLOAD: bool.default(true),

  /** Optional Gotenberg service (LibreOffice + Chromium) for pixel-perfect Office → PDF. */
  GOTENBERG_URL: z.string().url().optional(),

  /** Lets users buy coin packs without paying (demo). Defaults to on everywhere except production. */
  COIN_DEMO_PURCHASE: bool.optional(),

  /** Public address of the web app (where the browser opens QalamAI). OAuth redirects come back here. */
  APP_URL: z.string().url().default('http://localhost:5173'),
  // The web container as the API reaches it (docker compose: http://web). News pages (/yangiliklar/<slug>)
  // are the prerendered /yangiliklar shell with each post's own title, meta and text put in.
  WEB_INTERNAL_URL: z.string().url().default('http://web'),
  /** "Google bilan kiriş" — OAuth client from Google Cloud Console (Web application). */
  /** Instagram auto-replies: API hosts (tests point them at a fake). The app id / secret are set in the admin panel. */
  IG_GRAPH_URL: z.string().url().default('https://graph.instagram.com'),
  IG_OAUTH_URL: z.string().url().default('https://api.instagram.com'),
  IG_AUTHORIZE_URL: z.string().url().default('https://www.instagram.com/oauth/authorize'),
  IG_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v24.0'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** "Telegram orqali kiriş" — bot token from @BotFather. The bot confirms the user's own phone number. */
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  /** The server reads bot updates by long polling (no public HTTPS needed). Turn off to run the bot elsewhere. */
  TELEGRAM_POLLING: bool.default(true),
  /** Bot API address — change only to go through a proxy / self-hosted Bot API server. */
  TELEGRAM_API_URL: z.string().url().default('https://api.telegram.org'),
  /** Connect to this IP instead of what DNS says (TLS still checks api.telegram.org) — for networks that block the usual address. */
  TELEGRAM_API_IP: z.ipv4().optional(),
  /** The QalamAI bot for users (@qalamaii_bot): registration, document buttons, Mini App, Aksiyalar, admin broadcasts. */
  BOT_TOKEN: z.string().optional(),
  /** Read its updates by long polling here (only one process may poll a bot). */
  BOT_POLLING: bool.default(true),
  /** Telegram user ids that are bot admins from the start (comma-separated). Others become admins with /admin + the admin panel password. */
  BOT_ADMIN_IDS: z.string().optional(),
  /** Tashkent hour on Fridays when the bot reminds everyone about the Juma sovğasi (0–23). */
  BOT_FRIDAY_HOUR: z.coerce.number().int().min(0).max(23).default(10),
  /** Backup bot: sends the nightly encrypted dumps to the groups / channels its owner adds it to (modules/backupbot). */
  BACKUP_BOT_TOKEN: z.string().optional(),
  BACKUP_BOT_POLLING: bool.default(true),
  /** Telegram ids that own the backup bot from the start (comma-separated). Others become owners with the admin panel password. */
  BACKUP_BOT_OWNER_IDS: z.string().optional(),
  /** Telegram chat (user, group or channel id) that receives QalamChat messages through the bot above. */
  CONTACT_CHAT_ID: z.string().optional(),
  /** First password of the admin panel (/admin). After the first sign-in it is changed from the panel itself. */
  ADMIN_PASSWORD: z.string().min(8).optional(),
  /** Free photos in the editor (unsplash.com/developers → your app → Access Key). Without it the editor uses Openverse. */
  UNSPLASH_ACCESS_KEY: z.string().optional(),
  UNSPLASH_API_URL: z.string().url().default('https://api.unsplash.com'),
  /**
   * Cloudflare R2 for invitation pictures and music (dash.cloudflare.com → R2 → bucket; R2 → Manage API tokens:
   * Object Read & Write). With all five set, browsers upload straight to R2 and guests load files from
   * R2_PUBLIC_URL (the bucket's r2.dev address or a custom domain) — none of it passes through this server.
   */
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_PUBLIC_URL: z.string().url().optional(),
  /** A second bucket with NO public access (same account and token): payment receipts and the nightly backups. */
  R2_PRIVATE_BUCKET: z.string().optional(),
  /** Tests only: a local stand-in for the R2 endpoint. */
  R2_ENDPOINT: z.string().url().optional(),
  /** Claude API key (platform.claude.com → API keys). Without it the AI features answer AI_OFF. */
  ANTHROPIC_API_KEY: z.string().optional(),
  // optional Admin API key (sk-ant-admin…): the admin panel then also shows Anthropic's own cost report
  ANTHROPIC_ADMIN_KEY: z.string().optional(),
  /** Model for AI generation: the cheapest by default (Haiku 5.5, ~40× cheaper than Opus 5.5). */
  AI_MODEL: z.string().default('claude-haiku-5-5'),
  /** How hard the model thinks: low is fastest and cheapest, high writes the most careful text. */
  AI_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('low'),
  /** Small model that looks at candidate pictures and keeps only one that really shows the slide's subject. */
  AI_JUDGE_MODEL: z.string().default('claude-haiku-5-5'),
  /** «Qöl yozuvi → Word»: reading handwriting needs the strongest vision model, whatever AI_MODEL is. */
  AI_OCR_MODEL: z.string().default('claude-opus-5-5'),
  AI_OCR_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
  /** «Test yaratiş»: the answer key must be right, so the strongest model by default, whatever AI_MODEL is. */
  AI_QUIZ_MODEL: z.string().default('claude-opus-5-5'),
  AI_QUIZ_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
  /** Originality suite — plagiarism web search. serper.dev (Google results, ~$1 / 1 000 searches) or Brave Search API. */
  SERPER_API_KEY: z.string().optional(),
  BRAVE_SEARCH_API_KEY: z.string().optional(),
  /** Which search to use when both keys are set. */
  ORIGINALITY_SEARCH: z.enum(['serper', 'brave']).optional(),
  /** Checks run in the background, this many at once on this server. */
  ORIGINALITY_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  /** «AI taqdimotçi» voice: Azure AI Speech (portal.azure.com → Speech service → Keys and Endpoint). Without it the browser's own voice speaks. */
  AZURE_SPEECH_KEY: z.string().optional(),
  AZURE_SPEECH_REGION: z.string().default('westeurope'),
  /** Another address for the same API (a custom domain, a proxy). Default: https://<region>.tts.speech.microsoft.com */
  AZURE_SPEECH_ENDPOINT: z.string().url().optional(),
  /** «AI taqdimotçi» Uzbek voice: Aisha (voicelab.uz/app → API keys). Natural Uzbek, also Russian and English. */
  AISHA_API_KEY: z.string().optional(),
  AISHA_API_URL: z.string().url().default('https://back.aisha.group'),
  /** A man's Uzbek voice: the id of a READY custom (cloned) voice in the same Aisha account. Without it Gulnoza (a woman) speaks. */
  AISHA_MALE_VOICE_ID: z.coerce.number().int().positive().optional(),
  /** Gulnoza's mood: Neutral, Cheerful, Happy or Sad. */
  AISHA_MOOD: z.enum(['Neutral', 'Cheerful', 'Happy', 'Sad']).default('Neutral'),
  /** QalamAI's own Uzbek voice (tts/server.py, tiny-voca on the CPU): free, a man's voice and a woman's. */
  LOCAL_TTS_URL: z.string().url().optional(),
  /** ffmpeg, for the sound track of narrated videos (installed in the api image). */
  FFMPEG_PATH: z.string().default('ffmpeg'),
  /** Characters one account may turn into speech per day (repeats come from the cache and are free). */
  TTS_DAILY_CHARS: z.coerce.number().int().positive().default(60_000),
})

function load() {
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`)
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`)
  }
  const env = parsed.data
  const isProd = env.NODE_ENV === 'production'

  if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
    throw new Error('JWT_SECRET must be set to at least 32 random characters in production')
  }
  // Development: a stable per-machine secret so tokens survive restarts.
  const jwtSecret = env.JWT_SECRET ?? createHash('sha256').update(`qalam-dev:${resolve('.')}`).digest('hex')

  return {
    env: env.NODE_ENV,
    isProd,
    isTest: env.NODE_ENV === 'test',
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: env.TRUST_PROXY,
    db: {
      url: env.DATABASE_URL || null,
      pgliteDir: env.PGLITE_DIR === 'memory://' ? 'memory://' : resolve(env.PGLITE_DIR),
    },
    storageDir: resolve(env.STORAGE_DIR),
    modelsDir: resolve(env.MODELS_DIR),
    auth: {
      jwtSecret,
      accessTtlMin: env.ACCESS_TOKEN_TTL_MIN,
      refreshDays: env.REFRESH_TOKEN_DAYS,
      cookieSecure: env.COOKIE_SECURE ?? isProd,
      allowGuests: env.ALLOW_GUESTS,
    },
    files: {
      ttlHours: env.FILE_TTL_HOURS,
      guestTtlDays: env.GUEST_TTL_DAYS,
    },
    jobs: {
      concurrency: env.JOB_CONCURRENCY,
      timeoutMs: env.JOB_TIMEOUT_SEC * 1000,
    },
    bg: {
      model: env.BG_MODEL,
      autoDownload: env.MODELS_AUTO_DOWNLOAD,
    },
    gotenbergUrl: env.GOTENBERG_URL ?? null,
    appUrl: env.APP_URL.replace(/\/$/, ''),
    webInternalUrl: env.WEB_INTERNAL_URL.replace(/\/$/, ''),
    instagram: {
      graphUrl: env.IG_GRAPH_URL.replace(/\/$/, ''),
      oauthUrl: env.IG_OAUTH_URL.replace(/\/$/, ''),
      authorizeUrl: env.IG_AUTHORIZE_URL,
      version: env.IG_API_VERSION,
    },
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
        : null,
    telegram: env.TELEGRAM_BOT_TOKEN ? { token: env.TELEGRAM_BOT_TOKEN, polling: env.TELEGRAM_POLLING, apiUrl: env.TELEGRAM_API_URL.replace(/\/$/, ''), apiIp: env.TELEGRAM_API_IP ?? null } : null,
    bot: env.BOT_TOKEN
      ? {
          token: env.BOT_TOKEN,
          polling: env.BOT_POLLING,
          apiUrl: env.TELEGRAM_API_URL.replace(/\/$/, ''),
          apiIp: env.TELEGRAM_API_IP ?? null,
          adminIds: (env.BOT_ADMIN_IDS ?? '').split(',').map((s) => s.trim()).filter((s) => /^\d+$/.test(s)),
          fridayHour: env.BOT_FRIDAY_HOUR,
        }
      : null,
    backupBot: env.BACKUP_BOT_TOKEN
      ? {
          token: env.BACKUP_BOT_TOKEN,
          polling: env.BACKUP_BOT_POLLING,
          apiUrl: env.TELEGRAM_API_URL.replace(/\/$/, ''),
          apiIp: env.TELEGRAM_API_IP ?? null,
          ownerIds: (env.BACKUP_BOT_OWNER_IDS ?? '').split(',').map((s) => s.trim()).filter((s) => /^\d+$/.test(s)),
        }
      : null,
    // Web Push keys (optional: without them a pair is generated once and kept in the database)
    webPush: { publicKey: env.WEB_PUSH_PUBLIC_KEY || null, privateKey: env.WEB_PUSH_PRIVATE_KEY || null, subject: env.WEB_PUSH_SUBJECT || null },
    support: { chatId: env.CONTACT_CHAT_ID || null },
    r2:
      env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET && env.R2_PUBLIC_URL
        ? { accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET, publicUrl: env.R2_PUBLIC_URL.replace(/\/+$/, ''), privateBucket: env.R2_PRIVATE_BUCKET || null, ...(env.R2_ENDPOINT ? { endpoint: env.R2_ENDPOINT } : {}) }
        : null,
    unsplash: env.UNSPLASH_ACCESS_KEY ? { key: env.UNSPLASH_ACCESS_KEY, apiUrl: env.UNSPLASH_API_URL.replace(/\/$/, '') } : null,
    ai: env.ANTHROPIC_API_KEY ? { key: env.ANTHROPIC_API_KEY, adminKey: env.ANTHROPIC_ADMIN_KEY ?? null, model: env.AI_MODEL, effort: env.AI_EFFORT, judgeModel: env.AI_JUDGE_MODEL, ocrModel: env.AI_OCR_MODEL, ocrEffort: env.AI_OCR_EFFORT, quizModel: env.AI_QUIZ_MODEL, quizEffort: env.AI_QUIZ_EFFORT } : null,
    originality: {
      concurrency: env.ORIGINALITY_CONCURRENCY,
      search: (() => {
        // both keys set: the chosen one answers, the other steps in when its account runs dry
        const keys = { serper: env.SERPER_API_KEY, brave: env.BRAVE_SEARCH_API_KEY }
        const want = env.ORIGINALITY_SEARCH ?? (keys.serper ? 'serper' : keys.brave ? 'brave' : null)
        if (!want || !keys[want]) return null
        const other = want === 'serper' ? 'brave' : 'serper'
        return { provider: want, key: keys[want], ...(keys[other] ? { fallback: { provider: other, key: keys[other] } } : {}) }
      })(),
    },
    ffmpeg: env.FFMPEG_PATH,
    localTts: env.LOCAL_TTS_URL ? { url: env.LOCAL_TTS_URL.replace(/\/$/, ''), dailyChars: env.TTS_DAILY_CHARS } : null,
    aisha: env.AISHA_API_KEY ? { key: env.AISHA_API_KEY, url: env.AISHA_API_URL.replace(/\/$/, ''), maleVoiceId: env.AISHA_MALE_VOICE_ID ?? null, mood: env.AISHA_MOOD, dailyChars: env.TTS_DAILY_CHARS } : null,
    tts: env.AZURE_SPEECH_KEY ? { provider: 'azure', key: env.AZURE_SPEECH_KEY, endpoint: (env.AZURE_SPEECH_ENDPOINT ?? `https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com`).replace(/\/$/, ''), dailyChars: env.TTS_DAILY_CHARS } : null,
    admin: { password: env.ADMIN_PASSWORD ?? null },
    coins: {
      demoPurchase: env.COIN_DEMO_PURCHASE ?? !isProd,
    },
  }
}

export const config = load()
