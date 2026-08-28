import { pgTable, text, timestamp, boolean, uuid, integer, pgEnum, jsonb, unique } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const roleEnum = pgEnum('role', ['ADMIN', 'GUARD']);
export const questionTypeEnum = pgEnum('question_type', ['MULTIPLE_CHOICE', 'TRUE_OR_FALSE']);

// Account types drive onboarding: PERSONAL is self-service learner signup,
// CORPORATE is an organization setup with roles (owner, admin, manager,
// knowledgeable contact, learner).
export const accountTypeEnum = pgEnum('account_type', ['PERSONAL', 'CORPORATE']);
export const memberRoleEnum = pgEnum('member_role', ['OWNER', 'ADMIN', 'MANAGER', 'KNOWLEDGEABLE_CONTACT', 'LEARNER']);
export const orgStatusEnum = pgEnum('org_status', ['REQUESTED', 'ACTIVE', 'SUSPENDED']);
export const membershipStatusEnum = pgEnum('membership_status', ['INVITED', 'ACTIVE', 'REMOVED']);
export const enrollmentSourceEnum = pgEnum('enrollment_source', ['PERSONAL', 'CORPORATE']);
export const enrollmentStatusEnum = pgEnum('enrollment_status', ['ACTIVE', 'COMPLETED', 'WITHDRAWN']);

export const users = pgTable('users', {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: text('employee_id').unique(),
    fullName: text('full_name').notNull(),
    email: text('email').unique(),
    jobTitle: text('job_title'),
    phoneNumber: text('phone_number'),
    password: text('password').notNull(),
    role: roleEnum('role').default('GUARD').notNull(),
    // Onboarding discriminator: PERSONAL self-service vs CORPORATE org member
    accountType: accountTypeEnum('account_type').default('PERSONAL').notNull(),
    organizationId: uuid('organization_id').references(() => organizations.id),
    memberRole: memberRoleEnum('member_role'),
    isActive: boolean('is_active').default(true).notNull(),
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
}));

export const courses = pgTable('courses', {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    thumbnail: text('thumbnail'),
    certificateTemplate: text('certificate_template'),
    requiresAnnualRetraining: boolean('requires_annual_retraining').default(false).notNull(),
    renewalMonths: integer('renewal_months').default(12).notNull(),
    planVersion: text('plan_version'),
    trainingSummary: text('training_summary'),
    trainingFacilitatorName: text('training_facilitator_name'),
    trainingFacilitatorQualifications: text('training_facilitator_qualifications'),
    companyContactName: text('company_contact_name'),
    companyContactTitle: text('company_contact_title'),
    companyContactMethod: text('company_contact_method'),
    isPublished: boolean('is_published').default(false).notNull(),
    order: integer('order').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const modules = pgTable('modules', {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    title: text('title').notNull(),
    description: text('description'),
    video: text('video'),
    duration: integer('duration').default(0).notNull(),
    order: integer('order').notNull(),
});

export const quizzes = pgTable('quizzes', {
    id: uuid('id').primaryKey().defaultRandom(),
    moduleId: uuid('module_id').references(() => modules.id).notNull().unique(),
    passMark: integer('pass_mark').default(70).notNull(),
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
});

export const certificates = pgTable('certificates', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    certCode: text('cert_code').notNull().unique(),
    imageUrl: text('image_url'),
}, (table) => ({
    unq: unique().on(table.userId, table.courseId),
}));


export const userModuleProgress = pgTable('user_module_progress', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    moduleId: uuid('module_id').references(() => modules.id).notNull(),
    videoWatched: boolean('video_watched').default(false).notNull(),
    lastPosition: integer('last_position').default(0).notNull(),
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
export const companyQuestions = pgTable('company_questions', {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    question: text('question').notNull(),
    status: text('status').default('OPEN').notNull(),
    response: text('response'),
    respondedByUserId: uuid('responded_by_user_id').references(() => users.id),
    askedAt: timestamp('asked_at').defaultNow().notNull(),
    respondedAt: timestamp('responded_at'),
});

// Never overwrite a completion: it is the exportable training record for a
// particular completion period, including the course/plan version used.
export const trainingRecords = pgTable('training_records', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    courseTitle: text('course_title').notNull(),
    planVersion: text('plan_version'),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
    contentSnapshot: jsonb('content_snapshot').notNull(),
});

// Personal self-service enrollment OR corporate assignment. A learner can have
// one enrollment per course; source distinguishes how they got in.
export const enrollments = pgTable('enrollments', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    courseId: uuid('course_id').references(() => courses.id).notNull(),
    source: enrollmentSourceEnum('source').default('PERSONAL').notNull(),
    status: enrollmentStatusEnum('status').default('ACTIVE').notNull(),
    enrolledAt: timestamp('enrolled_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
}, (table) => ({
    unq: unique().on(table.userId, table.courseId),
}));

export const notifications = pgTable('notifications', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id).notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
    organization: one(organizations, { fields: [users.organizationId], references: [organizations.id] }),
    memberships: many(organizationMembers),
    invitedMembers: many(organizationMembers, { relationName: 'invitedMembers' }),
}));

export const organizationsRelations = relations(organizations, ({ many }) => ({
    members: many(organizationMembers),
}));

export const organizationMembersRelations = relations(organizationMembers, ({ one }) => ({
    organization: one(organizations, { fields: [organizationMembers.organizationId], references: [organizations.id] }),
    user: one(users, { fields: [organizationMembers.userId], references: [users.id] }),
    inviter: one(users, { fields: [organizationMembers.invitedByUserId], references: [users.id], relationName: 'invitedMembers' }),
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
    responder: one(users, { fields: [companyQuestions.respondedByUserId], references: [users.id] }),
}));

export const trainingRecordsRelations = relations(trainingRecords, ({ one }) => ({
    course: one(courses, { fields: [trainingRecords.courseId], references: [courses.id] }),
    user: one(users, { fields: [trainingRecords.userId], references: [users.id] }),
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
