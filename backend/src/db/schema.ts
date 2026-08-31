import { pgTable, text, timestamp, boolean, uuid, integer, pgEnum, jsonb, unique, index } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Platform role. EMPLOYEE is the default for every learner: Verge is an
// employee-first compliance platform, not a security-guard product. GUARD is
// retained only so existing rows keep validating; treat it as EMPLOYEE.
export const roleEnum = pgEnum('role', ['ADMIN', 'EMPLOYEE', 'GUARD']);
export const questionTypeEnum = pgEnum('question_type', ['MULTIPLE_CHOICE', 'TRUE_OR_FALSE']);

// Account types drive onboarding: PERSONAL is self-service learner signup,
// CORPORATE is an organization setup with roles (owner, admin, manager,
// knowledgeable contact, learner).
export const accountTypeEnum = pgEnum('account_type', ['PERSONAL', 'CORPORATE']);
export const memberRoleEnum = pgEnum('member_role', ['OWNER', 'ADMIN', 'MANAGER', 'KNOWLEDGEABLE_CONTACT', 'LEARNER']);
export const orgStatusEnum = pgEnum('org_status', ['REQUESTED', 'ACTIVE', 'SUSPENDED']);
export const membershipStatusEnum = pgEnum('membership_status', ['INVITED', 'ACTIVE', 'REMOVED']);
export const enrollmentSourceEnum = pgEnum('enrollment_source', ['PERSONAL', 'CORPORATE']);
// How a personal learner came to have access. PURCHASE is a paid unlock;
// GRANT is issued by the Verge team; COMP is a deliberate free pass.
export const entitlementSourceEnum = pgEnum('entitlement_source', ['PURCHASE', 'GRANT', 'COMP']);
export const enrollmentStatusEnum = pgEnum('enrollment_status', ['ACTIVE', 'COMPLETED', 'WITHDRAWN']);

// California requires training in a language the employee understands.
export const localeEnum = pgEnum('locale', ['en', 'es', 'zh', 'tl', 'vi', 'ko']);

// A plan document is the employer's own written material (the SB 553 Workplace
// Violence Prevention Plan). Employees must review and sign off before training.
// Where people actually work. Hazard exposure differs by setting, which is why
// SB 553 requires the assessment to be site-specific rather than company-wide.
export const siteTypeEnum = pgEnum('site_type', [
    'OFFICE', 'WAREHOUSE', 'RETAIL', 'CONSTRUCTION', 'HEALTHCARE',
    'EDUCATION', 'FIELD', 'VEHICLE', 'OTHER',
]);

export const planDocumentKindEnum = pgEnum('plan_document_kind', ['WVPP', 'EMERGENCY_PROCEDURES', 'REPORTING_POLICY', 'OTHER']);
export const inviteStatusEnum = pgEnum('invite_status', ['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED']);
/**
 * How much interactivity a course demands.
 *
 *  NONE          no Q&A step. For courses with no employer-plan component.
 *  OFFER         the route must be offered and the learner must act on it —
 *                either by asking, or by explicitly attesting they have no
 *                question. Satisfied without anyone answering.
 *  PLAN_CONTACT  full SB 553 handling: a designated knowledgeable contact
 *                must exist, and an asked question holds completion until it
 *                is answered.
 */
export const qaPolicyEnum = pgEnum('qa_policy', ['NONE', 'OFFER', 'PLAN_CONTACT']);

export const questionStatusEnum = pgEnum('question_status', ['OPEN', 'IN_PROGRESS', 'ANSWERED', 'CLOSED']);

// What the learner says their question is about. Optional — an employee should
// never be blocked from asking because they could not classify it.
export const questionCategoryEnum = pgEnum('question_category', [
    'TRAINING_CONTENT', 'WVPP_PROCEDURES', 'REPORTING', 'EMERGENCY_RESPONSE', 'OTHER',
]);

export const users = pgTable('users', {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: text('employee_id').unique(),
    fullName: text('full_name').notNull(),
    email: text('email').unique(),
    jobTitle: text('job_title'),
    phoneNumber: text('phone_number'),
    password: text('password').notNull(),
    role: roleEnum('role').default('EMPLOYEE').notNull(),
    // Onboarding discriminator: PERSONAL self-service vs CORPORATE org member
    accountType: accountTypeEnum('account_type').default('PERSONAL').notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id),
    // Which place of employment this person works at. Drives which hazard set
    // they are trained on and must acknowledge.
    siteId: uuid('site_id'),
    memberRole: memberRoleEnum('member_role'),
    // Language the learner receives content in. Falls back to the org default.
    locale: localeEnum('locale').default('en').notNull(),
    // Set when an account was created by an invite and still holds a temporary
    // credential. Blocks everything except the password-set endpoint.
    mustChangePassword: boolean('must_change_password').default(false).notNull(),
    // Set the moment a self-registered address proves it can receive mail.
    // Invited accounts are verified on arrival: the invite itself was the proof.
    emailVerifiedAt: timestamp('email_verified_at'),
    isActive: boolean('is_active').default(true).notNull(),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Corporate onboarding: a guided organization setup, not a learner registration.
// Status starts as REQUESTED until the Verge team activates billing + roster.
export const organizations = pgTable('organizations', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    adminName: text('admin_name').notNull(),
    workEmail: text('work_email').unique(),
    jobTitle: text('job_title'),
    employeeCount: integer('employee_count').default(0).notNull(),
    caLocations: jsonb('ca_locations').$type<string[]>().default([]).notNull(),
    trainingNeed: text('training_need'),
    planVersion: text('plan_version'),
    renewalMonths: integer('renewal_months').default(12).notNull(),
    status: orgStatusEnum('status').default('REQUESTED').notNull(),
    billingEmail: text('billing_email'),
    // Seat accounting. Roster upload and invites are refused past the limit.
    seatsPurchased: integer('seats_purchased').default(0).notNull(),
    defaultLocale: localeEnum('default_locale').default('en').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Corporate membership: which organization a user belongs to and with which role.
export const organizationMembers = pgTable('organization_members', {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    memberRole: memberRoleEnum('member_role').notNull(),
    status: membershipStatusEnum('status').default('INVITED').notNull(),
    invitedByUserId: uuid('invited_by_user_id').references(() => users.id),
    invitedAt: timestamp('invited_at').defaultNow().notNull(),
    joinedAt: timestamp('joined_at'),
}, (table) => ({
    unq: unique().on(table.organizationId, table.userId),
    orgIdx: index('org_members_org_idx').on(table.organizationId),
}));

// Single-use invitation. The token is stored hashed, never in plaintext, so a
// database read cannot be replayed into an account takeover.
export const invites = pgTable('invites', {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    memberRole: memberRoleEnum('member_role').notNull(),
    status: inviteStatusEnum('status').default('PENDING').notNull(),
    invitedByUserId: uuid('invited_by_user_id').references(() => users.id),
    expiresAt: timestamp('expires_at').notNull(),
    acceptedAt: timestamp('accepted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    orgIdx: index('invites_org_idx').on(table.organizationId),
}));

// Password reset, same hashed single-use pattern as invites.
export const emailVerifications = pgTable('email_verifications', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courses = pgTable('courses', {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    thumbnail: text('thumbnail'),
    certificateTemplate: text('certificate_template'),
    requiresAnnualRetraining: boolean('requires_annual_retraining').default(false).notNull(),
    renewalMonths: integer('renewal_months').default(12).notNull(),
    planVersion: text('plan_version'),
    // How this course satisfies the interactivity requirement. SB 553 needs a
    // knowledgeable plan contact; a heat-illness course does not, so the
    // obligation is set per course rather than applied to the whole catalog.
    qaPolicy: qaPolicyEnum('qa_policy').default('OFFER').notNull(),
    // Verge's internal service target for answering, in hours. The statute
    // sets no deadline for SB 553 plan questions; this drives the overdue
    // flag employers see, not a legal claim.
    qaResponseTargetHours: integer('qa_response_target_hours').default(24).notNull(),
    // Whether an unanswered question holds the certificate. Only meaningful
    // under PLAN_CONTACT.
    qaBlocksCompletion: boolean('qa_blocks_completion').default(true).notNull(),
    trainingSummary: text('training_summary'),
    trainingFacilitatorName: text('training_facilitator_name'),
    trainingFacilitatorQualifications: text('training_facilitator_qualifications'),
    // Fallback contact details, used only when an organization has not supplied
    // its own through organizationCourseConfig.
    companyContactName: text('company_contact_name'),
    companyContactTitle: text('company_contact_title'),
    companyContactMethod: text('company_contact_method'),
    // A course may require the employer's written plan to be signed off first.
    requiresPlanAcknowledgement: boolean('requires_plan_acknowledgement').default(false).notNull(),
    // Personal price in cents. 0 means the course is free to self-enrol in.
    priceUsdCents: integer('price_usd_cents').default(999).notNull(),
    isPublished: boolean('is_published').default(false).notNull(),
    order: integer('order').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Per-organization content injection: the "Part B" of the hybrid content engine.
// Each employer supplies its own contacts, evacuation routes, and site notes,
// which the course player renders alongside the shared core modules.
export const organizationCourseConfig = pgTable('organization_course_config', {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    companyContactName: text('company_contact_name'),
    companyContactTitle: text('company_contact_title'),
    companyContactMethod: text('company_contact_method'),
    evacuationRoutes: text('evacuation_routes'),
    reportingProcedure: text('reporting_procedure'),
    emergencyNumbers: text('emergency_numbers'),
    siteNotes: text('site_notes'),
    updatedByUserId: uuid('updated_by_user_id').references(() => users.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    unq: unique().on(table.organizationId, table.courseId),
}));

// The employer's written plan. The document row is the stable identity; every
// edit creates a new version rather than overwriting, so an auditor can be told
// exactly which text an employee reviewed on a given date.
/**
 * A physical place of employment.
 *
 * Labor Code 6401.9 requires hazard identification to be specific to the
 * workplace, so hazards hang off a site rather than an organization. A company
 * with a warehouse and a clinic owes two different assessments.
 */
export const sites = pgTable('sites', {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    name: text('name').notNull(),
    address: text('address'),
    siteType: siteTypeEnum('site_type').default('OTHER').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    orgIdx: index('sites_org_idx').on(table.organizationId),
}));

/**
 * One identified hazard and the measure that corrects it.
 *
 * The four type flags are Cal/OSHA's classification, and a single hazard can
 * carry more than one: a late-hours retail counter is both type 1 and type 2.
 */
export const siteHazards = pgTable('site_hazards', {
    id: uuid('id').primaryKey().defaultRandom(),
    siteId: uuid('site_id').references(() => sites.id).notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    hazardText: text('hazard_text').notNull(),
    correctiveMeasure: text('corrective_measure').notNull(),
    type1CriminalIntent: boolean('type_1_criminal_intent').default(false).notNull(),
    type2CustomerClient: boolean('type_2_customer_client').default(false).notNull(),
    type3WorkerOnWorker: boolean('type_3_worker_on_worker').default(false).notNull(),
    type4PersonalRelationship: boolean('type_4_personal_relationship').default(false).notNull(),
    identifiedAt: timestamp('identified_at').defaultNow().notNull(),
    correctedAt: timestamp('corrected_at'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    // Cal/OSHA keeps hazard identification, evaluation and correction for five
    // years. Retired hazards stay on the row rather than being deleted.
    retiredAt: timestamp('retired_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    siteIdx: index('site_hazards_site_idx').on(table.siteId),
    orgIdx: index('site_hazards_org_idx').on(table.organizationId),
}));

/**
 * An employee's sign-off on the hazards at their own site.
 *
 * Keyed on a fingerprint of the live hazard set rather than on individual
 * rows. When a hazard is added or corrected the fingerprint changes, this
 * acknowledgement stops matching, and the employer-specific gate reopens —
 * which is exactly the statutory new-hazard retraining trigger, obtained
 * without a separate mechanism to keep in sync.
 */
export const siteHazardAcknowledgements = pgTable('site_hazard_acknowledgements', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    siteId: uuid('site_id').references(() => sites.id).notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    hazardSetHash: text('hazard_set_hash').notNull(),
    hazardCount: integer('hazard_count').default(0).notNull(),
    typedFullName: text('typed_full_name').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    acknowledgedAt: timestamp('acknowledged_at').defaultNow().notNull(),
}, (table) => ({
    unq: unique().on(table.userId, table.siteId, table.hazardSetHash),
    orgIdx: index('site_hazard_ack_org_idx').on(table.organizationId),
}));

export const planDocuments = pgTable('plan_documents', {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    kind: planDocumentKindEnum('kind').default('WVPP').notNull(),
    title: text('title').notNull(),
    currentVersionId: uuid('current_version_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    orgIdx: index('plan_documents_org_idx').on(table.organizationId),
}));

// Immutable. Never updated after insert — a correction is a new version.
export const planDocumentVersions = pgTable('plan_document_versions', {
    id: uuid('id').primaryKey().defaultRandom(),
    planDocumentId: uuid('plan_document_id').references(() => planDocuments.id).notNull(),
    versionNumber: integer('version_number').notNull(),
    versionLabel: text('version_label'),
    fileUrl: text('file_url'),
    fileName: text('file_name'),
    fileSize: integer('file_size'),
    contentText: text('content_text'),
    checksum: text('checksum'),
    // Plan particulars, held on the version rather than the document because a
    // revision can change any of them, and a training record must point at the
    // set that was in force when the employee was trained.
    effectiveDate: timestamp('effective_date'),
    locationsCovered: text('locations_covered'),
    reportingProcedure: text('reporting_procedure'),
    emergencyContacts: text('emergency_contacts'),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id),
    // Cal/OSHA keeps written plans for five years; records for one.
    retainUntil: timestamp('retain_until'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    unq: unique().on(table.planDocumentId, table.versionNumber),
}));

// The digital sign-off. One row per employee per plan version — proof that this
// person reviewed this exact text before the course modules unlocked.
export const planAcknowledgements = pgTable('plan_acknowledgements', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    planDocumentVersionId: uuid('plan_document_version_id').references(() => planDocumentVersions.id).notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
    // Evidence that the document was actually opened and scrolled, not skipped.
    scrolledToEnd: boolean('scrolled_to_end').default(false).notNull(),
    secondsOnDocument: integer('seconds_on_document').default(0).notNull(),
    typedFullName: text('typed_full_name').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    acknowledgedAt: timestamp('acknowledged_at').defaultNow().notNull(),
}, (table) => ({
    unq: unique().on(table.userId, table.planDocumentVersionId),
}));

export const modules = pgTable('modules', {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    title: text('title').notNull(),
    description: text('description'),
    video: text('video'),
    // Authoritative runtime in seconds. Server-side completion compares against
    // this, so a client cannot simply declare a module finished.
    duration: integer('duration').default(0).notNull(),
    // Localized alternates: { es: { video, captions }, ... }
    localizedAssets: jsonb('localized_assets').$type<Record<string, { video?: string; captions?: string }>>().default({}).notNull(),
    order: integer('order').notNull(),
});

export const quizzes = pgTable('quizzes', {
    id: uuid('id').primaryKey().defaultRandom(),
    moduleId: uuid('module_id').references(() => modules.id).notNull().unique(),
    // 80 is the standard Verge issues certificates against. A lower bar
    // would put a certificate behind comprehension we did not verify.
    passMark: integer('pass_mark').default(80).notNull(),
    maxAttempts: integer('max_attempts').default(5).notNull(),
});

export const questions = pgTable('questions', {
    id: uuid('id').primaryKey().defaultRandom(),
    quizId: uuid('quiz_id').references(() => quizzes.id).notNull(),
    text: text('text').notNull(),
    type: questionTypeEnum('type').notNull(),
    options: jsonb('options').notNull(), // Array of { id, text, isCorrect }
    answerText: text('answer_text'), // General answer/explanation input
});

export const quizAttempts = pgTable('quiz_attempts', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    quizId: uuid('quiz_id').references(() => quizzes.id).notNull(),
    score: integer('score').notNull(),
    passed: boolean('passed').notNull(),
    answers: jsonb('answers').notNull(),
    attemptedAt: timestamp('attempted_at').defaultNow().notNull(),
}, (table) => ({
    userQuizIdx: index('quiz_attempts_user_quiz_idx').on(table.userId, table.quizId),
}));

// cycleKey scopes a certificate to one annual training cycle, so recertifying
// issues a new certificate instead of overwriting last year's evidence.
export const certificates = pgTable('certificates', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    cycleKey: text('cycle_key').default('initial').notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
    certCode: text('cert_code').notNull().unique(),
    imageUrl: text('image_url'),
}, (table) => ({
    unq: unique().on(table.userId, table.courseId, table.cycleKey),
}));

export const userModuleProgress = pgTable('user_module_progress', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    moduleId: uuid('module_id').references(() => modules.id).notNull(),
    videoWatched: boolean('video_watched').default(false).notNull(),
    lastPosition: integer('last_position').default(0).notNull(),
    // Monotonic count of seconds actually reported watched. Completion requires
    // this to approach the module's declared duration.
    watchedSeconds: integer('watched_seconds').default(0).notNull(),
    // Wall-clock time between the first and latest heartbeat, used to reject
    // progress that arrives faster than real time.
    firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    unq: unique().on(table.userId, table.moduleId),
}));

export const lessons = pgTable('lessons', {
    id: uuid('id').primaryKey().defaultRandom(),
    moduleId: uuid('module_id').references(() => modules.id).notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    video: text('video'),
    order: integer('order').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Completion is retained separately from a module's legacy video progress so that
// every lesson is ordered and auditable.
export const userLessonProgress = pgTable('user_lesson_progress', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    lessonId: uuid('lesson_id').references(() => lessons.id).notNull(),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
}, (table) => ({
    unq: unique().on(table.userId, table.lessonId),
}));

// Company interaction is not a quiz result. It records a learner's opportunity
// to ask a question and the response from the employer's knowledgeable person.
// organizationId is denormalized so routing and tenant scoping never need a join.
/**
 * The person an employer designates to answer questions about its own WVPP.
 *
 * Labor Code 6401.9 requires the interactive opportunity to be with someone
 * knowledgeable about *the employer's* plan, so this is the employer's
 * appointment to make, never Verge's. A backup is supported because a single
 * unavailable contact stalls every learner at the last gate.
 */
/**
 * Who answers a learner's questions about the plan they are trained on.
 *
 * Two scopes, and the difference is not cosmetic:
 *
 *   organizationId set   the employer's own designated knowledgeable person.
 *                        SB 553 requires this: only they can speak to their
 *                        own written plan, their sites, and their reporting
 *                        procedure. Verge cannot supply it on their behalf.
 *
 *   organizationId null  Spade Security, as the training provider. This is
 *                        the fallback for personal learners, who have no
 *                        employer plan in Verge at all. Spade answers about
 *                        the course and the law — never about a particular
 *                        employer's plan, which it has not seen.
 */
export const qaContacts = pgTable('qa_contacts', {
    id: uuid('id').primaryKey().defaultRandom(),
    // Null means the platform default: Spade Security, maintained by Verge
    // staff and used when a learner has no employer.
    organizationId: uuid('organization_id').references(() => organizations.id),
    // Set when the contact also holds an account here, so answers can be
    // written in the product rather than only received by email.
    userId: uuid('user_id').references(() => users.id),
    fullName: text('full_name').notNull(),
    jobTitle: text('job_title').notNull(),
    email: text('email').notNull(),
    phoneNumber: text('phone_number'),
    department: text('department'),
    // Exactly one primary per organization; any others are backups.
    isPrimary: boolean('is_primary').default(true).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    orgIdx: index('qa_contacts_org_idx').on(table.organizationId),
}));

export const companyQuestions = pgTable('company_questions', {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id),
    question: text('question').notNull(),
    category: questionCategoryEnum('category'),
    status: questionStatusEnum('status').default('OPEN').notNull(),
    response: text('response'),
    respondedByUserId: uuid('responded_by_user_id').references(() => users.id),
    // Which designated contact this was routed to, captured at ask time so the
    // record still names them after the appointment changes.
    routedToContactId: uuid('routed_to_contact_id'),
    routedToName: text('routed_to_name'),
    // Which plan was in force when this was asked. Denormalised alongside the
    // reference so the record still reads correctly if a version is ever
    // pruned under a retention policy.
    planDocumentVersionId: uuid('plan_document_version_id'),
    planVersionLabel: text('plan_version_label'),
    // asked_at plus the course's target. Stored rather than computed so that
    // changing the target later does not retroactively make past questions
    // overdue.
    dueAt: timestamp('due_at'),
    firstRespondedAt: timestamp('first_responded_at'),
    askedAt: timestamp('asked_at').defaultNow().notNull(),
    respondedAt: timestamp('responded_at'),
}, (table) => ({
    orgIdx: index('company_questions_org_idx').on(table.organizationId),
}));

// SB 553 interactivity is satisfied by the *opportunity* to ask, not only by
// questions actually asked. This records that the Q&A route was presented.
export const interactionOffers = pgTable('interaction_offers', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    moduleId: uuid('module_id').references(() => modules.id),
    // A displayed offer is not evidence anybody read it. The interactivity
    // gate needs a deliberate act, so only an explicit attestation counts —
    // recorded alongside the contact who was shown as available at the time.
    attestedNoQuestions: boolean('attested_no_questions').default(false).notNull(),
    contactShown: text('contact_shown'),
    offeredAt: timestamp('offered_at').defaultNow().notNull(),
}, (table) => ({
    userCourseIdx: index('interaction_offers_user_course_idx').on(table.userId, table.courseId),
}));

// Never overwrite a completion: it is the exportable training record for a
// particular completion period, including the course/plan version used.
export const trainingRecords = pgTable('training_records', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id),
    courseTitle: text('course_title').notNull(),
    planVersion: text('plan_version'),
    // Which exact written plan this employee signed off on, if any.
    planDocumentVersionId: uuid('plan_document_version_id').references(() => planDocumentVersions.id),
    cycleKey: text('cycle_key').default('initial').notNull(),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
    // Cal/OSHA retention floor for training records is one year; keep longer.
    retainUntil: timestamp('retain_until'),
    contentSnapshot: jsonb('content_snapshot').notNull(),
}, (table) => ({
    // Idempotency: regenerating a certificate must not append a duplicate record.
    unq: unique().on(table.userId, table.courseId, table.cycleKey),
    orgIdx: index('training_records_org_idx').on(table.organizationId),
}));

// Personal self-service enrollment OR corporate assignment. A learner can have
// one enrollment per course; source distinguishes how they got in.
export const enrollments = pgTable('enrollments', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    source: enrollmentSourceEnum('source').default('PERSONAL').notNull(),
    status: enrollmentStatusEnum('status').default('ACTIVE').notNull(),
    // Identifies the annual training cycle this enrollment belongs to.
    cycleKey: text('cycle_key').default('initial').notNull(),
    dueAt: timestamp('due_at'),
    enrolledAt: timestamp('enrolled_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
}, (table) => ({
    unq: unique().on(table.userId, table.courseId),
}));

/**
 * A personal learner's right to access one course for one training cycle.
 *
 * Corporate learners are never entitled this way: their employer's seat is
 * their access, which is why an assigned employee never meets a paywall.
 */
export const entitlements = pgTable('entitlements', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    cycleKey: text('cycle_key').default('initial').notNull(),
    source: entitlementSourceEnum('source').default('PURCHASE').notNull(),
    amountUsdCents: integer('amount_usd_cents').default(0).notNull(),
    // Payment provider reference. Null until a provider is wired up.
    reference: text('reference'),
    grantedBy: uuid('granted_by').references(() => users.id),
    grantedAt: timestamp('granted_at').defaultNow().notNull(),
    // Null means it does not lapse. Annual courses set this to the cycle end.
    expiresAt: timestamp('expires_at'),
    revokedAt: timestamp('revoked_at'),
}, (table) => ({
    unq: unique().on(table.userId, table.courseId, table.cycleKey),
}));

export const notifications = pgTable('notifications', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Who did what, to which record, when. Required to defend an export.
export const auditLog = pgTable('audit_log', {
    id: uuid('id').primaryKey().defaultRandom(),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    organizationId: uuid('organization_id').references(() => organizations.id),
    action: text('action').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    detail: jsonb('detail'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    orgIdx: index('audit_log_org_idx').on(table.organizationId),
}));

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
    quizAttempts: many(quizAttempts),
    certificates: many(certificates),
    notifications: many(notifications),
    moduleProgress: many(userModuleProgress),
    lessonProgress: many(userLessonProgress),
    companyQuestions: many(companyQuestions),
    trainingRecords: many(trainingRecords),
    enrollments: many(enrollments),
    acknowledgements: many(planAcknowledgements),
    organization: one(organizations, { fields: [users.organizationId], references: [organizations.id] }),
    memberships: many(organizationMembers),
    invitedMembers: many(organizationMembers, { relationName: 'invitedMembers' }),
}));

export const organizationsRelations = relations(organizations, ({ many }) => ({
    members: many(organizationMembers),
    planDocuments: many(planDocuments),
    courseConfigs: many(organizationCourseConfig),
    invites: many(invites),
}));

export const organizationMembersRelations = relations(organizationMembers, ({ one }) => ({
    organization: one(organizations, { fields: [organizationMembers.organizationId], references: [organizations.id] }),
    user: one(users, { fields: [organizationMembers.userId], references: [users.id] }),
    inviter: one(users, { fields: [organizationMembers.invitedByUserId], references: [users.id], relationName: 'invitedMembers' }),
}));

export const invitesRelations = relations(invites, ({ one }) => ({
    organization: one(organizations, { fields: [invites.organizationId], references: [organizations.id] }),
    user: one(users, { fields: [invites.userId], references: [users.id] }),
}));

export const planDocumentsRelations = relations(planDocuments, ({ one, many }) => ({
    organization: one(organizations, { fields: [planDocuments.organizationId], references: [organizations.id] }),
    versions: many(planDocumentVersions),
}));

export const planDocumentVersionsRelations = relations(planDocumentVersions, ({ one, many }) => ({
    document: one(planDocuments, { fields: [planDocumentVersions.planDocumentId], references: [planDocuments.id] }),
    acknowledgements: many(planAcknowledgements),
}));

export const planAcknowledgementsRelations = relations(planAcknowledgements, ({ one }) => ({
    user: one(users, { fields: [planAcknowledgements.userId], references: [users.id] }),
    version: one(planDocumentVersions, { fields: [planAcknowledgements.planDocumentVersionId], references: [planDocumentVersions.id] }),
    organization: one(organizations, { fields: [planAcknowledgements.organizationId], references: [organizations.id] }),
}));

export const organizationCourseConfigRelations = relations(organizationCourseConfig, ({ one }) => ({
    organization: one(organizations, { fields: [organizationCourseConfig.organizationId], references: [organizations.id] }),
    course: one(courses, { fields: [organizationCourseConfig.courseId], references: [courses.id] }),
}));

export const enrollmentsRelations = relations(enrollments, ({ one }) => ({
    user: one(users, { fields: [enrollments.userId], references: [users.id] }),
    course: one(courses, { fields: [enrollments.courseId], references: [courses.id] }),
}));

export const coursesRelations = relations(courses, ({ many }) => ({
    modules: many(modules),
    certificates: many(certificates),
    companyQuestions: many(companyQuestions),
    trainingRecords: many(trainingRecords),
    orgConfigs: many(organizationCourseConfig),
}));

export const modulesRelations = relations(modules, ({ one, many }) => ({
    course: one(courses, { fields: [modules.courseId], references: [courses.id] }),
    quiz: one(quizzes, { fields: [modules.id], references: [quizzes.moduleId] }),
    lessons: many(lessons),
}));

export const lessonsRelations = relations(lessons, ({ one }) => ({
    module: one(modules, { fields: [lessons.moduleId], references: [modules.id] }),
}));

export const userLessonProgressRelations = relations(userLessonProgress, ({ one }) => ({
    user: one(users, { fields: [userLessonProgress.userId], references: [users.id] }),
    lesson: one(lessons, { fields: [userLessonProgress.lessonId], references: [lessons.id] }),
}));

export const companyQuestionsRelations = relations(companyQuestions, ({ one }) => ({
    course: one(courses, { fields: [companyQuestions.courseId], references: [courses.id] }),
    user: one(users, { fields: [companyQuestions.userId], references: [users.id] }),
    organization: one(organizations, { fields: [companyQuestions.organizationId], references: [organizations.id] }),
    responder: one(users, { fields: [companyQuestions.respondedByUserId], references: [users.id] }),
}));

export const trainingRecordsRelations = relations(trainingRecords, ({ one }) => ({
    course: one(courses, { fields: [trainingRecords.courseId], references: [courses.id] }),
    user: one(users, { fields: [trainingRecords.userId], references: [users.id] }),
    organization: one(organizations, { fields: [trainingRecords.organizationId], references: [organizations.id] }),
}));

export const quizzesRelations = relations(quizzes, ({ one, many }) => ({
    module: one(modules, { fields: [quizzes.moduleId], references: [modules.id] }),
    questions: many(questions),
    attempts: many(quizAttempts),
}));

export const questionsRelations = relations(questions, ({ one }) => ({
    quiz: one(quizzes, { fields: [questions.quizId], references: [quizzes.id] }),
}));

export const quizAttemptsRelations = relations(quizAttempts, ({ one }) => ({
    user: one(users, { fields: [quizAttempts.userId], references: [users.id] }),
    quiz: one(quizzes, { fields: [quizAttempts.quizId], references: [quizzes.id] }),
}));

export const certificatesRelations = relations(certificates, ({ one }) => ({
    user: one(users, { fields: [certificates.userId], references: [users.id] }),
    course: one(courses, { fields: [certificates.courseId], references: [courses.id] }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
    user: one(users, { fields: [notifications.userId], references: [users.id] }),
}));

export const userModuleProgressRelations = relations(userModuleProgress, ({ one }) => ({
    user: one(users, { fields: [userModuleProgress.userId], references: [users.id] }),
    module: one(modules, { fields: [userModuleProgress.moduleId], references: [modules.id] }),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
    actor: one(users, { fields: [auditLog.actorUserId], references: [users.id] }),
    organization: one(organizations, { fields: [auditLog.organizationId], references: [organizations.id] }),
}));

// ─────────────────────────────────────────────────────────────────
// Support conversations
//
// Deliberately separate from `company_questions`. That table is the SB 553
// interactive Q&A: an employee asks their own employer about their own
// workplace plan, a designated person answers, and the exchange is evidence
// that the interactivity requirement was met. This is product support —
// Verge staff helping a customer with the software. Mixing them would put
// helpdesk chatter into a compliance record.
// ─────────────────────────────────────────────────────────────────
export const supportThreadStatusEnum = pgEnum('support_thread_status', ['OPEN', 'PENDING', 'RESOLVED']);

export const supportThreads = pgTable('support_threads', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    // Kept even though it is derivable from the user, because a person can
    // leave an organization and the thread still belongs to that account.
    organizationId: uuid('organization_id').references(() => organizations.id),
    subject: text('subject').notNull(),
    status: supportThreadStatusEnum('status').default('OPEN').notNull(),
    assignedToUserId: uuid('assigned_to_user_id').references(() => users.id),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    // Read state as two timestamps rather than a row per message per side:
    // a thread has exactly two sides, and "unread" is just "a message newer
    // than when you last looked".
    lastStaffReadAt: timestamp('last_staff_read_at'),
    lastUserReadAt: timestamp('last_user_read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportMessages = pgTable('support_messages', {
    id: uuid('id').primaryKey().defaultRandom(),
    threadId: uuid('thread_id').references(() => supportThreads.id).notNull(),
    senderUserId: uuid('sender_user_id').references(() => users.id).notNull(),
    // Stored rather than derived from the sender's current role: staff change
    // roles, and a message must always read as what it was when it was sent.
    fromStaff: boolean('from_staff').default(false).notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportThreadsRelations = relations(supportThreads, ({ one, many }) => ({
    user: one(users, { fields: [supportThreads.userId], references: [users.id] }),
    organization: one(organizations, { fields: [supportThreads.organizationId], references: [organizations.id] }),
    messages: many(supportMessages),
}));

export const supportMessagesRelations = relations(supportMessages, ({ one }) => ({
    thread: one(supportThreads, { fields: [supportMessages.threadId], references: [supportThreads.id] }),
    sender: one(users, { fields: [supportMessages.senderUserId], references: [users.id] }),
}));

// ─────────────────────────────────────────────────────────────────
// SB 553 plan-specific Q&A
//
// The statute requires an opportunity for interactive questions and answers
// with a person knowledgeable about the *employer's own* plan. That is a
// different obligation from the quiz: a quiz proves comprehension of the
// course, this proves the employee could ask about their workplace.
//
// Not every course carries that obligation, which is why the policy lives on
// the course rather than being applied to all of them.
// ─────────────────────────────────────────────────────────────────

/**
 * Answers, kept append-only.
 *
 * A question and its answer are compliance evidence, so nothing here is ever
 * updated in place — a correction or a follow-up is another row. The employer
 * can show what was asked, what was said, by whom, and when, in order.
 */
export const questionResponses = pgTable('question_responses', {
    id: uuid('id').primaryKey().defaultRandom(),
    questionId: uuid('question_id').references(() => companyQuestions.id).notNull(),
    responderUserId: uuid('responder_user_id').references(() => users.id),
    // Captured at the time of answering: the person's appointment can change,
    // and the record must still name who actually answered, in what role.
    responderName: text('responder_name').notNull(),
    responderJobTitle: text('responder_job_title'),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    questionIdx: index('question_responses_question_idx').on(table.questionId, table.createdAt),
}));

export const questionResponsesRelations = relations(questionResponses, ({ one }) => ({
    question: one(companyQuestions, { fields: [questionResponses.questionId], references: [companyQuestions.id] }),
    responder: one(users, { fields: [questionResponses.responderUserId], references: [users.id] }),
}));
