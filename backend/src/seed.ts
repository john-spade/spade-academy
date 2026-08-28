import { db } from './db/index.js';
import { users, courses, modules, lessons, quizzes, questions } from './db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { hashPassword } from './utils/auth.js';

async function seed() {
    console.log('Seeding database...');

    try {
        const adminPassword = await hashPassword('admiin1234!');
        const guardPassword = await hashPassword('Guard@1234');

        // Admin account
        await db.insert(users).values({
            employeeId: 'admin',
            fullName: 'Spade Admin',
            password: adminPassword,
            role: 'ADMIN',
        }).onConflictDoNothing();

        // Guard accounts
        await db.insert(users).values([
            {
                employeeId: 'GRD001',
                fullName: 'Juan dela Cruz',
                password: guardPassword,
                role: 'GUARD',
            },
            {
                employeeId: 'GRD002',
                fullName: 'Maria Santos',
                password: guardPassword,
                role: 'GUARD',
            }
        ]).onConflictDoNothing();

        // ── SB 553 course for the Verge catalog ───────────────────────────
        const [existing] = await db.select().from(courses)
            .where(sql`${courses.title} = ${'Workplace Violence Prevention (SB 553)'}`)
            .limit(1);

        let course = existing;
        if (!course) {
            [course] = await db.insert(courses).values({
                title: 'Workplace Violence Prevention (SB 553)',
                description: 'Employer-led SB 553 training: workplace violence prevention plan, employee assignment, completion records, and annual follow-through for California teams.',
                isPublished: true,
                order: 1,
                requiresAnnualRetraining: true,
                renewalMonths: 12,
                planVersion: 'SB553_2026',
                trainingSummary: 'SB 553 requires employers to establish, implement, and maintain an effective workplace violence prevention plan, train employees on the plan, and keep interactive Q&A records.',
                trainingFacilitatorName: 'Verge Academy',
                trainingFacilitatorQualifications: 'California workplace violence prevention training provider',
                companyContactName: 'Verge Support',
                companyContactTitle: 'Learner Success',
                companyContactMethod: 'academy@spadesecurityservices.com',
            }).returning();
        }

        const [module] = await db.select().from(modules)
            .where(eq(modules.courseId, course.id))
            .limit(1);

        if (!module) {
            const [newModule] = await db.insert(modules).values({
                courseId: course.id,
                title: 'Understanding your workplace violence prevention plan',
                description: 'The plan, the roles, and how to report concerns at your workplace.',
                duration: 600,
                order: 1,
            }).returning();

            await db.insert(lessons).values([
                { moduleId: newModule.id, title: 'Why SB 553 matters', content: 'California employers must maintain a workplace violence prevention plan and train every employee on it.', order: 1 },
                { moduleId: newModule.id, title: 'Reading your employer plan', content: 'Know where the plan lives, who maintains it, and how it applies to your location and role.', order: 2 },
                { moduleId: newModule.id, title: 'Reporting concerns', content: 'Use the reporting path in your plan. Your employer must respond and keep a record of your question.', order: 3 },
            ]);

            const [quiz] = await db.insert(quizzes).values({
                moduleId: newModule.id,
                passMark: 70,
            }).returning();

            await db.insert(questions).values([
                { quizId: quiz.id, text: 'Which California law requires employers to maintain a workplace violence prevention plan?', type: 'MULTIPLE_CHOICE', options: JSON.stringify([{ id: 'a', text: 'SB 553', isCorrect: true }, { id: 'b', text: 'AB 1522', isCorrect: false }, { id: 'c', text: 'SB 1383', isCorrect: false }]), answerText: 'SB 553 added workplace violence prevention requirements to California labor law.' },
                { quizId: quiz.id, text: 'Employees should receive training on the workplace violence prevention plan.', type: 'TRUE_OR_FALSE', options: JSON.stringify([{ id: 't', text: 'True', isCorrect: true }, { id: 'f', text: 'False', isCorrect: false }]), answerText: 'Training every employee on the plan is a core SB 553 requirement.' },
            ]);
        }

        console.log('Seeding completed successfully.');
    } catch (error) {
        console.error('Seeding failed:', error);
    } finally {
        process.exit();
    }
}

seed();
