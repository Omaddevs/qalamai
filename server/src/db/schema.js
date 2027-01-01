// Database schema (PostgreSQL). Runs unchanged on embedded PGlite in development.
// After editing: `npm run db:generate` writes a new SQL migration to src/db/migrations.
import { sql } from 'drizzle-orm'
import { bigint, bigserial, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

const ts = (name) => timestamp(name, { withTimezone: true, mode: 'date' })
const createdAt = () => ts('created_at').notNull().defaultNow()

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email'),
    phone: text('phone'),
    /** Google account id ("sub") once the user has signed in with Google. */
    googleId: text('google_id'),
    /** Telegram user id once the phone was confirmed through the bot. */
    telegramId: text('telegram_id'),
    /** @username in Telegram (without @), refreshed on each Telegram sign-in. */
    telegramUsername: text('telegram_username'),
    /** Storage key of the profile picture (taken from Telegram on sign-in). */
    avatarKey: text('avatar_key'),
    avatarAt: ts('avatar_at'),
    /** When the phone number was proven to belong to this user (Telegram contact). */
    phoneVerifiedAt: ts('phone_verified_at'),
    passwordHash: text('password_hash'),
    name: text('name').notNull().default(''),
    role: text('role', { enum: ['user', 'admin'] }).notNull().default('user'),
    plan: text('plan', { enum: ['free', 'pro', 'edu'] }).notNull().default('free'),
    planExpiresAt: ts('plan_expires_at'),
    /** QalamCoin balance. Changed only through the coin service, which also writes coin_ledger. */
    coins: integer('coins').notNull().default(0),
    /** First coin purchase — unlocks watermark-free export, Pro templates and bigger file limits. */
    coinsPurchasedAt: ts('coins_purchased_at'),
    isGuest: boolean('is_guest').notNull().default(false),
    /** When the account stopped being a guest (guests are upgraded in place, so createdAt is the first visit). */
    registeredAt: ts('registered_at'),
    /** How and from where the account signed up — shown in the admin panel. */
    signupMethod: text('signup_method', { enum: ['password', 'google', 'telegram', 'bot'] }),
    signupIp: text('signup_ip'),
    signupCountry: text('signup_country'),
    signupDevice: text('signup_device'),
    signupBrowser: text('signup_browser'),
    signupOs: text('signup_os'),
    /** direct / search / social / referral, the referring host and utm tags of the visitor's first visit. */
    signupSource: text('signup_source'),
    signupReferrer: text('signup_referrer'),
    signupUtm: jsonb('signup_utm'),
    signupLanding: text('signup_landing'),
    /** Anonymous visitor id (analytics) the account signed up from. */
    visitorId: text('visitor_id'),
    /** Own invite code for the "Döst taklifi" link (/royxatdan-otish?ref=<code>), made when first asked for. */
    referralCode: text('referral_code'),
    /** Titul varagʻi profile: university, faculty, group, supervisor … (see frontend profile.js). */
    profile: jsonb('profile').notNull().default({}),
    /** Blocked by an admin: no sign-in, every request refused, until unblocked. */
    blockedAt: ts('blocked_at'),
    blockedReason: text('blocked_reason'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('users_email_uq').on(sql`lower(${t.email})`),
    uniqueIndex('users_phone_uq').on(t.phone),
    uniqueIndex('users_google_uq').on(t.googleId),
    uniqueIndex('users_telegram_uq').on(t.telegramId),
    uniqueIndex('users_referral_code_uq').on(t.referralCode),
    index('users_guest_seen_idx').on(t.isGuest, t.lastSeenAt),
    index('users_registered_idx').on(t.registeredAt),
  ],
)

/**
 * "Telegram orqali kiriş" requests. The id is the bot deep-link payload (t.me/bot?start=<id>);
 * only the browser holding `browserSecret` may read the code or finish the sign-in.
 */
export const telegramLogins = pgTable(
  'telegram_logins',
  {
    id: text('id').primaryKey(),
    phone: text('phone').notNull(),
    browserSecretHash: text('browser_secret_hash').notNull(),
    /** Telegram user who opened the link — the contact they share must be their own. */
    telegramUserId: text('telegram_user_id'),
    telegramName: text('telegram_name'),
    telegramUsername: text('telegram_username'),
    verifiedAt: ts('verified_at'),
    attempts: integer('attempts').notNull().default(0),
    usedAt: ts('used_at'),
    expiresAt: ts('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('telegram_logins_phone_idx').on(t.phone, t.createdAt), index('telegram_logins_tg_idx').on(t.telegramUserId)],
)

/** Refresh-token sessions. Tokens rotate on every refresh; reuse of an old one revokes the family. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    family: text('family').notNull(),
    userAgent: text('user_agent'),
    ip: text('ip'),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('sessions_token_uq').on(t.tokenHash), index('sessions_user_idx').on(t.userId), index('sessions_family_idx').on(t.family)],
)

export const files = pgTable(
  'files',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ext: text('ext').notNull(),
    mime: text('mime').notNull(),
    kind: text('kind', { enum: ['pdf', 'image', 'document', 'spreadsheet', 'presentation', 'text', 'archive', 'other'] }).notNull(),
    size: bigint('size', { mode: 'number' }).notNull(),
    sha256: text('sha256').notNull(),
    storageKey: text('storage_key').notNull(),
    /** pages, width, height, hasAlpha … */
    meta: jsonb('meta').notNull().default({}),
    source: text('source', { enum: ['upload', 'tool'] }).notNull().default('upload'),
    /** Tool results point at the job that produced them and its first input. */
    jobId: text('job_id'),
    parentId: text('parent_id'),
    /** null = kept until the user deletes it. */
    expiresAt: ts('expires_at'),
    createdAt: createdAt(),
  },
  (t) => [index('files_user_created_idx').on(t.userId, t.createdAt), index('files_expires_idx').on(t.expiresAt), index('files_job_idx').on(t.jobId)],
)

export const jobs = pgTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tool: text('tool').notNull(),
    status: text('status', { enum: ['queued', 'running', 'done', 'failed', 'canceled'] }).notNull().default('queued'),
    progress: integer('progress').notNull().default(0),
    stage: text('stage'),
    inputIds: jsonb('input_ids').$type().notNull().default([]),
    options: jsonb('options').notNull().default({}),
    outputIds: jsonb('output_ids').$type().notNull().default([]),
    /** Tool-specific summary, e.g. { before, after } bytes for compression. */
    result: jsonb('result'),
    error: jsonb('error'),
    createdAt: createdAt(),
    startedAt: ts('started_at'),
    finishedAt: ts('finished_at'),
  },
  (t) => [index('jobs_user_created_idx').on(t.userId, t.createdAt), index('jobs_status_idx').on(t.status)],
)

/** Rich-text documents from the file editor (referat, kurs ishi …). */
export const documents = pgTable(
  'documents',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** What it was created as: the type id from the app (Referat, Kurs işi …); null for a plain file. */
    kind: text('kind'),
    html: text('html').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('documents_user_updated_idx').on(t.userId, t.updatedAt)],
)

/** Slide designs from the visual editor; the whole deck is one JSON value. */
export const designs = pgTable(
  'designs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    kind: text('kind').notNull().default('Taqdimot'),
    templateId: text('template_id'),
    data: jsonb('data').notNull(),
    // set when the owner shares a view-only link (/v/<shareId>); null = not shared
    shareId: text('share_id'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('designs_user_updated_idx').on(t.userId, t.updatedAt), uniqueIndex('designs_share_id_idx').on(t.shareId)],
)

/** Daily counters for plan limits (tool runs, AI generations …). */
export const usage = pgTable(
  'usage',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    day: text('day').notNull(), // YYYY-MM-DD, Asia/Tashkent
    metric: text('metric').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day, t.metric] })],
)

/** Published Link-in-Bio pages: public at /b/:slug. One page per design. */
export const bioPages = pgTable(
  'bio_pages',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    designId: text('design_id').notNull(),
    data: jsonb('data').notNull(),
    views: integer('views').notNull().default(0),
    clicks: jsonb('clicks').notNull().default({}),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('bio_slug_uq').on(t.slug), uniqueIndex('bio_user_design_uq').on(t.userId, t.designId)],
)

/** Every QalamCoin movement. `ref` makes a spend idempotent (a retried request is not charged twice). */
export const coinLedger = pgTable(
  'coin_ledger',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    delta: integer('delta').notNull(),
    balance: integer('balance').notNull(),
    reason: text('reason', { enum: ['signup', 'purchase', 'spend', 'refund', 'grant', 'reversal', 'promo', 'referral'] }).notNull(),
    /** spend: the action id (referat, kurs-ishi …); purchase: the pack id. */
    item: text('item'),
    ref: text('ref'),
    meta: jsonb('meta').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('coin_ledger_user_idx').on(t.userId, t.createdAt), uniqueIndex('coin_ledger_ref_uq').on(t.userId, t.ref)],
)

/**
 * Which device an account signed up or signed in from, so the welcome bonus is given once per
 * device, not once per account. kind: vid — the browser's own id (localStorage + cookie);
 * fpip — a hash of the browser fingerprint and the IP (survives cleared storage / incognito);
 * ip — the address alone (a daily cap only: mobile networks share addresses).
 */
export const signupDevices = pgTable(
  'signup_devices',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    kind: text('kind', { enum: ['vid', 'fpip', 'ip'] }).notNull(),
    key: text('key').notNull(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** This row came with a welcome bonus that was given (false: seen at sign-in, or bonus withheld). */
    bonus: boolean('bonus').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('signup_devices_uq').on(t.kind, t.key, t.userId), index('signup_devices_key_idx').on(t.kind, t.key, t.createdAt)],
)

/**
 * "Döst taklifi": one row per account that signed up through someone's link (friend_id is the
 * key, so an account is counted once). status: rewarded — the inviter got `coins`; skipped — the
 * promotion was off, the inviter hit the limit, or it looked like the same person (`reason`).
 */
export const referrals = pgTable(
  'referrals',
  {
    friendId: text('friend_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    referrerId: text('referrer_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    status: text('status', { enum: ['rewarded', 'skipped'] }).notNull(),
    reason: text('reason'),
    coins: integer('coins').notNull().default(0),
    friendCoins: integer('friend_coins').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('referrals_referrer_idx').on(t.referrerId, t.createdAt), index('referrals_created_idx').on(t.createdAt)],
)

/** Site analytics: one row per page view, sent by the web app (src/track.js). No IPs are kept. */
export const pageViews = pgTable(
  'page_views',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    visitorId: text('visitor_id').notNull(),
    sessionId: text('session_id').notNull(),
    path: text('path').notNull(),
    /** First view of the session — sources are counted on these. */
    entry: boolean('entry').notNull().default(false),
    source: text('source', { enum: ['direct', 'search', 'social', 'referral'] }),
    referrer: text('referrer'),
    searchEngine: text('search_engine'),
    searchTerm: text('search_term'),
    utmSource: text('utm_source'),
    utmMedium: text('utm_medium'),
    utmCampaign: text('utm_campaign'),
    country: text('country'),
    timezone: text('timezone'),
    lang: text('lang'),
    device: text('device'),
    browser: text('browser'),
    os: text('os'),
    screen: text('screen'),
    createdAt: createdAt(),
  },
  (t) => [index('page_views_created_idx').on(t.createdAt), index('page_views_visitor_idx').on(t.visitorId, t.createdAt)],
)

/** Admin panel settings: password hash, Google Search Console / Analytics ids … */
export const adminSettings = pgTable('admin_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
})

/**
 * Coin purchases paid by card transfer (HUMO / UZCARD / VISA) until Click / Payme are connected.
 * The buyer sends the receipt; an admin checks it and approves (the coins are credited then) or
 * rejects with a reason. The card shown to the buyer is kept with the order.
 */
export const paymentOrders = pgTable(
  'payment_orders',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    coins: integer('coins').notNull(),
    /** Söm to pay (shared/coins.js priceFor). */
    amount: integer('amount').notNull(),
    /** The pack bought, or null for a custom amount. */
    pack: text('pack'),
    method: text('method', { enum: ['humo', 'uzcard', 'visa'] }).notNull(),
    /** { number, holder } as shown to the buyer. */
    card: jsonb('card').notNull().default({}),
    /** Storage key of the receipt (receipts/<id>.<ext>) and its type. */
    receiptKey: text('receipt_key').notNull(),
    receiptMime: text('receipt_mime').notNull(),
    receiptSize: integer('receipt_size').notNull(),
    note: text('note'),
    /** cancelled: removed by an admin afterwards (a test, a mistake) — kept in the list, coins taken back. */
    status: text('status', { enum: ['pending', 'approved', 'rejected', 'cancelled'] }).notNull().default('pending'),
    /** Why it was rejected or cancelled (shown to the buyer). */
    reason: text('reason'),
    reviewedAt: ts('reviewed_at'),
    /** Cancelling an approved payment: when, and how many of its coins could be taken back. */
    cancelledAt: ts('cancelled_at'),
    revertedCoins: integer('reverted_coins'),
    /** The promo code the buyer used (promo_codes), if any: the payment counts for that code's partner. */
    promoCodeId: text('promo_code_id').references(() => promoCodes.id, { onDelete: 'set null' }),
    /** A promo discount: the percentage and the price before it (amount is what was paid). */
    discount: integer('discount').notNull().default(0),
    listAmount: integer('list_amount'),
    /** The receipt as sent to the bot admins: [{ chat, msg, kind: 'photo' | 'doc' | 'text' }], so a decision updates every copy. */
    botMessages: jsonb('bot_messages').notNull().default([]),
    /** What the buyer was asked to transfer: amount + their own 1…99 söm tail (shared/coins.js PAY_TAIL_MAX). */
    payAmount: integer('pay_amount'),
    /** sha256 of the receipt file and the transaction number read from it: one receipt pays once. */
    receiptHash: text('receipt_hash'),
    receiptTx: text('receipt_tx'),
    /** The AI reading of the receipt and the verdict (payments/check.js), null when not checked. */
    check: jsonb('check'),
    /** An order approved for less than it asked: the original { coins, amount, pack } (coins/amount/pack then hold what was credited). */
    ordered: jsonb('ordered'),
    /** Söm that arrived, as the approver confirmed it (typed, or read by the AI). */
    paid: integer('paid'),
    /** Who approved it: 'auto' (the AI check), 'web', or 'bot'. */
    decidedBy: text('decided_by'),
    createdAt: createdAt(),
  },
  (t) => [
    index('payment_orders_user_idx').on(t.userId, t.createdAt),
    index('payment_orders_status_idx').on(t.status, t.createdAt),
    index('payment_orders_promo_idx').on(t.promoCodeId, t.status),
    index('payment_orders_hash_idx').on(t.receiptHash),
    index('payment_orders_tx_idx').on(t.receiptTx),
  ],
)

/**
 * Donations («Qöllab-quvvatlaş»): a gift to the project by card transfer, with a receipt. Nothing is
 * bought; an approved one (checked by the team) shows on the supporters' wall when the donor allowed it.
 */
export const donations = pgTable(
  'donations',
  {
    id: text('id').primaryKey(),
    /** The account that sent it (a guest too); kept when the account is removed. */
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** The name to show on the wall (the donor's own words). */
    name: text('name'),
    message: text('message'),
    /** Shown on the supporters' wall once approved. */
    public: boolean('public').notNull().default(true),
    /** Söm the donor said they sent; an approver may correct it to what arrived. */
    amount: integer('amount').notNull(),
    method: text('method').notNull(),
    receiptKey: text('receipt_key').notNull(),
    receiptMime: text('receipt_mime').notNull(),
    receiptSize: integer('receipt_size').notNull(),
    receiptHash: text('receipt_hash'),
    status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
    reason: text('reason'),
    reviewedAt: ts('reviewed_at'),
    /** The team's thank-you note to the donor (sent to them as a notice), and when it went. */
    reply: text('reply'),
    repliedAt: ts('replied_at'),
    createdAt: createdAt(),
  },
  (t) => [index('donations_status_idx').on(t.status, t.createdAt), index('donations_user_idx').on(t.userId), index('donations_hash_idx').on(t.receiptHash)],
)

/**
 * Promokodlar (shared/promoCodes.js): made in the admin panel, often for a partner who advertises
 * the site. A user picks one reward: `coins` at once or a `discount` % on coin purchases.
 * `commission` is the partner's percentage of the payments of the accounts that used the code.
 */
export const promoCodes = pgTable(
  'promo_codes',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull(),
    partner: text('partner').notNull().default(''),
    contact: text('contact'),
    note: text('note'),
    coins: integer('coins').notNull().default(0),
    discount: integer('discount').notNull().default(0),
    /** false: the discount is for one purchase; true: for every purchase. */
    discountRepeat: boolean('discount_repeat').notNull().default(false),
    commission: integer('commission').notNull().default(0),
    /** 0 = no limit. */
    maxUses: integer('max_uses').notNull().default(0),
    expiresAt: ts('expires_at'),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('promo_codes_code_uq').on(t.code), index('promo_codes_created_idx').on(t.createdAt)],
)

/** One promo code per account: which one, the reward picked, and whether a one-time discount is spent. */
export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    codeId: text('code_id').notNull().references(() => promoCodes.id, { onDelete: 'cascade' }),
    choice: text('choice', { enum: ['coins', 'discount'] }).notNull(),
    coins: integer('coins').notNull().default(0),
    discount: integer('discount').notNull().default(0),
    discountRepeat: boolean('discount_repeat').notNull().default(false),
    /** A one-time discount: the payment it went to (cleared again if that payment is rejected). */
    discountOrderId: text('discount_order_id'),
    discountUsedAt: ts('discount_used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('promo_redemptions_code_idx').on(t.codeId, t.createdAt)],
)

/** Money paid out to a code's partner (recorded by hand in the admin panel). */
export const promoPayouts = pgTable(
  'promo_payouts',
  {
    id: text('id').primaryKey(),
    codeId: text('code_id').notNull().references(() => promoCodes.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [index('promo_payouts_code_idx').on(t.codeId, t.createdAt)],
)

/** QalamChat: messages a registered user sends to the team (partnership, complaint …). Forwarded to CONTACT_CHAT_ID in Telegram. */
export const supportMessages = pgTable(
  'support_messages',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** One of SUPPORT_TOPICS (shared/support.js). */
    topic: text('topic').notNull(),
    message: text('message').notNull(),
    /** How the team gets back to the sender — typed in the chat, prefilled from the account. */
    contactName: text('contact_name'),
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    lang: text('lang'),
    status: text('status', { enum: ['new', 'done'] }).notNull().default('new'),
    /** When an admin marked it done. */
    doneAt: ts('done_at'),
    /** The team's answer, written in the admin panel; shown in the sender's QalamChat and sent as a notice. */
    reply: text('reply'),
    repliedAt: ts('replied_at'),
    createdAt: createdAt(),
  },
  (t) => [index('support_messages_user_idx').on(t.userId, t.createdAt), index('support_messages_created_idx').on(t.createdAt)],
)

/**
 * In-app notifications (Bildirişnomalar). A row with `userId` is for that user; `userId = null`
 * is an announcement for everyone, written by an admin. System notifications keep a `kind` +
 * `data`, so the web app shows them in the reader's language; announcements carry their own text.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
    /** welcome · coins.purchase · coins.grant · support.done · support.reply · announce */
    kind: text('kind').notNull(),
    data: jsonb('data').notNull().default({}),
    title: text('title'),
    body: text('body'),
    /** Where "open" leads in the web app (an in-app hash such as #/ or a full https link). */
    link: text('link'),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.createdAt), index('notifications_created_idx').on(t.createdAt)],
)

/** Who has read which notification (one table for personal ones and announcements alike). */
export const notificationReads = pgTable(
  'notification_reads',
  {
    notificationId: text('notification_id').notNull().references(() => notifications.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    readAt: ts('read_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.notificationId, t.userId] }), index('notification_reads_user_idx').on(t.userId)],
)

/* ───────── Site content: news, partners, team (edited in the admin panel) ─────────
 * Texts live in `i18n` per language: { uz: {...}, ru: {...}, en: {...} }. Uzbek is required; Cyrillic
 * Uzbek is derived from it, other languages fall back (shared/siteContent.js). Pictures are stored
 * as WebP in storage under site/… and served by GET /api/v1/site/media/:file. */

/**
 * Web Push: one row per browser that agreed to notifications. The browser's push service (FCM, Mozilla,
 * Apple) shows them even when no QalamAI tab is open — until the account signs out on that browser
 * (the row is removed) or the service says the subscription is gone (404/410).
 */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    /** The browser's public key (P-256, base64url) and auth secret, for RFC 8291 encryption. */
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    /** The interface language at subscribe time: the notice is written in it. */
    lang: text('lang').notNull().default('uz'),
    ua: text('ua'),
    createdAt: createdAt(),
    lastOkAt: ts('last_ok_at'),
  },
  (t) => [uniqueIndex('push_subscriptions_endpoint_idx').on(t.endpoint), index('push_subscriptions_user_idx').on(t.userId)],
)

/** News posts (/yangiliklar/<slug>). i18n.<lang> = { title, excerpt, body } — body is light markdown. */
export const siteNews = pgTable(
  'site_news',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    i18n: jsonb('i18n').notNull().default({}),
    coverKey: text('cover_key'),
    published: boolean('published').notNull().default(false),
    publishedAt: ts('published_at'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('site_news_slug_idx').on(t.slug), index('site_news_pub_idx').on(t.published, t.publishedAt)],
)

/** Partners (/hamkorlar). i18n.<lang> = { about }. */
export const sitePartners = pgTable(
  'site_partners',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    i18n: jsonb('i18n').notNull().default({}),
    logoKey: text('logo_key'),
    url: text('url'),
    sort: integer('sort').notNull().default(0),
    visible: boolean('visible').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('site_partners_sort_idx').on(t.sort)],
)

/** Team members (/jamoa). i18n.<lang> = { role, badge, bio, tracks, stats } (see shared/siteContent.js teamProfile);
 * links = { telegram, linkedin, instagram, github, site }. */
export const siteTeam = pgTable(
  'site_team',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    i18n: jsonb('i18n').notNull().default({}),
    photoKey: text('photo_key'),
    links: jsonb('links').notNull().default({}),
    sort: integer('sort').notNull().default(0),
    visible: boolean('visible').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('site_team_sort_idx').on(t.sort)],
)

/** Published invitation websites (Taklifnoma) at qalamai.uz/<slug>. `data` is shared/invite.js normalizeInvite(). */
export const invitePages = pgTable(
  'invite_pages',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    designId: text('design_id').notNull(),
    data: jsonb('data').notNull(),
    views: integer('views').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('invite_slug_uq').on(t.slug), uniqueIndex('invite_user_design_uq').on(t.userId, t.designId)],
)

/** Guests' answers sent from an invitation page. */
export const inviteRsvps = pgTable(
  'invite_rsvps',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id').notNull().references(() => invitePages.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    answer: text('answer', { enum: ['yes', 'no'] }).notNull(),
    guests: integer('guests').notNull().default(1),
    note: text('note').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('invite_rsvps_page_idx').on(t.pageId, t.createdAt)],
)

/**
 * Everything users have created (designs and documents), one row per item, kept after the item is
 * deleted — the admin panel counts creations from here. `kind` is shared/creations.js creationKind().
 */
export const creations = pgTable(
  'creations',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    kind: text('kind').notNull(),
    source: text('source', { enum: ['design', 'document'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] }), index('creations_created_idx').on(t.createdAt), index('creations_kind_idx').on(t.kind, t.createdAt)],
)

/**
 * People who started the QalamAI Telegram bot (@qalamaii_bot). `userId` is set once they register
 * (share their own number) — from then on they are an ordinary account the admin panel lists.
 * `blockedAt`: Telegram said the bot was blocked (broadcasts skip them until they write again).
 */
export const botUsers = pgTable(
  'bot_users',
  {
    telegramId: text('telegram_id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    lang: text('lang'),
    firstName: text('first_name').notNull().default(''),
    username: text('username'),
    /** Invite code from a t.me/<bot>?start=r_<code> link, used when the account is made. */
    refCode: text('ref_code'),
    isAdmin: boolean('is_admin').notNull().default(false),
    blockedAt: ts('blocked_at'),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index('bot_users_user_idx').on(t.userId), index('bot_users_created_idx').on(t.createdAt)],
)

/**
 * Originality suite (modules/originality): one row per run — plagiarism check, AI-writing estimate
 * or Humanizer rewrite. Only the owner can read it. `input` / `result` hold the text and the report;
 * they are wiped when the owner deletes the report or when it expires (`expiresAt`, admin setting),
 * and `deletedAt` is set — the row's numbers stay for the admin's usage and cost statistics.
 */
export const originalityReports = pgTable(
  'originality_reports',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['plagiarism', 'ai', 'humanize'] }).notNull(),
    status: text('status', { enum: ['queued', 'running', 'done', 'failed'] }).notNull().default('queued'),
    title: text('title').notNull().default(''),
    lang: text('lang').notNull().default('uz'),
    options: jsonb('options').notNull().default({}),
    words: integer('words').notNull().default(0),
    input: text('input'),
    result: jsonb('result'),
    /** Similarity % (plagiarism) or AI probability % (ai); null for a rewrite. */
    score: integer('score'),
    progress: integer('progress').notNull().default(0),
    stage: text('stage'),
    cost: integer('cost').notNull().default(0),
    free: boolean('free').notNull().default(false),
    refunded: boolean('refunded').notNull().default(false),
    errorCode: text('error_code'),
    provider: text('provider'),
    model: text('model'),
    queries: integer('queries').notNull().default(0),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    apiCostMicros: integer('api_cost_micros').notNull().default(0),
    durationMs: integer('duration_ms'),
    createdAt: createdAt(),
    finishedAt: ts('finished_at'),
    expiresAt: ts('expires_at'),
    deletedAt: ts('deleted_at'),
  },
  (t) => [
    index('originality_user_idx').on(t.userId, t.createdAt),
    index('originality_kind_idx').on(t.kind, t.createdAt),
    index('originality_status_idx').on(t.status),
    index('originality_expires_idx').on(t.expiresAt),
  ],
)

/**
 * Every Claude API call the server made, with its tokens and what it cost us (micro-USD, from the
 * price table in lib/aiMeter.js). The admin panel sums it for the live Anthropic balance.
 */
export const aiUsage = pgTable(
  'ai_usage',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: ts('at').notNull().defaultNow(),
    source: text('source').notNull(),
    model: text('model').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
    costMicros: bigint('cost_micros', { mode: 'number' }).notNull().default(0),
    ok: boolean('ok').notNull().default(true),
  },
  (t) => [index('ai_usage_at_idx').on(t.at)],
)

/**
 * Instagram auto-replies («Integratsiya» in the admin panel): our own Instagram professional accounts,
 * connected through Instagram Login (OAuth). The id is the account's Instagram user id — the one
 * webhooks name in entry.id. The access token is kept encrypted (AES-GCM, key from JWT_SECRET).
 */
export const igAccounts = pgTable('ig_accounts', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  name: text('name'),
  pictureUrl: text('picture_url'),
  accountType: text('account_type'),
  tokenEnc: text('token_enc').notNull(),
  tokenExpiresAt: ts('token_expires_at'),
  /** Webhooks for comments / messages are switched on for this account. */
  subscribed: boolean('subscribed').notNull().default(false),
  lastEventAt: ts('last_event_at'),
  connectedAt: createdAt(),
  refreshedAt: ts('refreshed_at'),
})

/** One keyword chat-bot: what starts it (comment / DM / shared post), the words, and the messages it sends. */
export const igRules = pgTable(
  'ig_rules',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull().references(() => igAccounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    active: boolean('active').notNull().default(true),
    /** { comment, dm, share } */
    triggers: jsonb('triggers').notNull(),
    /** 'any' | 'keywords' */
    match: text('match').notNull().default('keywords'),
    keywords: jsonb('keywords').notNull().default(sql`'[]'::jsonb`),
    exact: boolean('exact').notNull().default(false),
    /** 'all' | 'selected' posts */
    mediaScope: text('media_scope').notNull().default('all'),
    mediaIds: jsonb('media_ids').notNull().default(sql`'[]'::jsonb`),
    followCheck: boolean('follow_check').notNull().default(false),
    /** { greeting: {text, button}, notFollowing: {text, button}, final: {text, button, url, image} } */
    steps: jsonb('steps').notNull(),
    /** { enabled, texts[] } — public answers under the comment, one picked at random */
    commentReplies: jsonb('comment_replies').notNull(),
    /** { enabled, minutes, text } — sent once when the link was not opened */
    reminder: jsonb('reminder').notNull(),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('ig_rules_account_idx').on(t.accountId)],
)

/** One person going through a rule: greeted → (waiting for a follow) → link sent → clicked / reminded. */
export const igRuns = pgTable(
  'ig_runs',
  {
    id: text('id').primaryKey(),
    ruleId: text('rule_id').notNull().references(() => igRules.id, { onDelete: 'cascade' }),
    accountId: text('account_id').notNull(),
    igUserId: text('ig_user_id').notNull(),
    username: text('username'),
    /** 'comment' | 'dm' | 'share' */
    source: text('source').notNull(),
    commentId: text('comment_id'),
    mediaId: text('media_id'),
    text: text('text'),
    /** 'greeted' | 'waiting' (not following yet) | 'sent' | 'failed' */
    stage: text('stage').notNull(),
    error: text('error'),
    createdAt: createdAt(),
    openedAt: ts('opened_at'),
    sentAt: ts('sent_at'),
    clickedAt: ts('clicked_at'),
    remindedAt: ts('reminded_at'),
    /** The person's last message / button tap: Instagram lets us write for 24 hours after it. */
    lastUserAt: ts('last_user_at'),
  },
  (t) => [
    uniqueIndex('ig_runs_comment_uq').on(t.commentId),
    index('ig_runs_rule_idx').on(t.ruleId, t.createdAt),
    index('ig_runs_user_idx').on(t.accountId, t.igUserId, t.createdAt),
    index('ig_runs_remind_idx').on(t.stage, t.sentAt),
  ],
)

/**
 * «Test yaratiş»: a teacher's test. Students open qalamai.uz/t/<code>, sign in, give their name and
 * answer; the key (questions[].a) never leaves the server for a student.
 */
export const quizzes = pgTable(
  'quizzes',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** The public address: qalamai.uz/t/<code>. */
    code: text('code').notNull(),
    title: text('title').notNull().default(''),
    subject: text('subject').notNull().default(''),
    institution: text('institution').notNull().default(''),
    topic: text('topic').notNull().default(''),
    lang: text('lang').notNull().default('uz'),
    level: text('level').notNull().default('mixed'),
    /** Answer options for new questions: 3 (A–C), 4 (A–D) or 5 (A–E); a typed question may have 2–6 of its own. */
    options: integer('options').notNull().default(4),
    /** How the options are lettered for the students: latin A B C, cyrillic А Б В, lower a b c, number 1 2 3. */
    letters: text('letters').notNull().default('latin'),
    /** A question bank: each student gets this many random questions of it (0 = every question). */
    pick: integer('pick').notNull().default(0),
    /** [{ id, q, o: [text], a: index of the right option, e: why, d: easy|medium|hard }] */
    questions: jsonb('questions').notNull().default([]),
    /** Minutes a student has once started; 0 = no limit. */
    timeLimit: integer('time_limit').notNull().default(0),
    maxScore: integer('max_score').notNull().default(100),
    shuffle: boolean('shuffle').notNull().default(true),
    askGroup: boolean('ask_group').notNull().default(true),
    /** What a student sees at the end: none | score | full (right answers and explanations). */
    reveal: text('reveal').notNull().default('score'),
    /** generating | draft | open | closed */
    status: text('status').notNull().default('draft'),
    /** No new starts after this moment (null = until the teacher closes it). */
    endsAt: ts('ends_at'),
    /** ai | file | manual */
    source: text('source').notNull().default('ai'),
    /** The account's one free AI test (a unique index keeps it to one). */
    free: boolean('free').notNull().default(false),
    /** The coin spend ref of a paid AI test (refunded when writing fails). */
    spendRef: text('spend_ref'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('quizzes_code_uq').on(t.code),
    index('quizzes_user_idx').on(t.userId, t.createdAt),
    uniqueIndex('quizzes_free_uq').on(t.userId).where(sql`${t.free} = true`),
  ],
)

/** One student's run through a test (one per student; the teacher may reset it). */
export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id').notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    groupName: text('group_name').notNull().default(''),
    /** The order this student sees: [{ q: question id, o: [option indexes in shown order] }] */
    layout: jsonb('layout').notNull().default([]),
    /** { [question id]: chosen option index (the stored index, not the shown letter) } */
    answers: jsonb('answers').notNull().default({}),
    /** Times the student left the test's tab or window. */
    leaves: integer('leaves').notNull().default(0),
    startedAt: ts('started_at').notNull().defaultNow(),
    /** started + the time limit; null = no limit. */
    deadlineAt: ts('deadline_at'),
    finishedAt: ts('finished_at'),
    correct: integer('correct'),
    total: integer('total'),
  },
  (t) => [
    uniqueIndex('quiz_attempts_uq').on(t.quizId, t.userId),
    index('quiz_attempts_quiz_idx').on(t.quizId, t.startedAt),
  ],
)
