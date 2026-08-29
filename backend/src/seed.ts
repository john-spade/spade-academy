import { db } from './db/index.js';
import { users, courses, modules, lessons, quizzes, questions } from './db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { hashPassword } from './utils/auth.js';

/**
 * Development seed.
 *
 * The SB 553 outline below covers the topics the statute requires an employer
 * to train on. The lesson bodies are working copy for development, not final
 * legal content — a qualified reviewer signs those off before launch.
 */

const SB553_MODULES = [
    {
        title: 'What SB 553 requires of your employer',
        description: 'The law, who it covers, and what your employer must have in place.',
        duration: 480,
        lessons: [
            {
                title: 'The law and who it covers',
                content: 'California Labor Code section 6401.9 requires almost every employer in the state to establish, implement, and maintain a written Workplace Violence Prevention Plan, train employees on it, and keep records. It applies to your workplace regardless of industry — offices, warehouses, retail floors, clinics, and field sites alike.',
            },
            {
                title: 'The four types of workplace violence',
                content: 'Cal/OSHA classifies workplace violence into four types. Type 1 is committed by someone with no legitimate business at the site, such as a robbery. Type 2 comes from a customer, client, patient, or visitor. Type 3 involves a current or former employee. Type 4 comes from someone with a personal relationship to an employee, including domestic violence that follows a person to work.',
            },
            {
                title: 'What must be in the written plan',
                content: 'Your employer’s plan must name who is responsible for it, explain how employees take part in developing it, describe how hazards are identified and corrected, set out emergency response procedures, and explain how incidents are reported, investigated, and recorded. You have the right to see this plan.',
            },
        ],
        quiz: {
            passMark: 80,
            questions: [
                {
                    text: 'Which type of workplace violence involves a customer or client?',
                    type: 'MULTIPLE_CHOICE' as const,
                    options: [
                        { id: 'a', text: 'Type 1', isCorrect: false },
                        { id: 'b', text: 'Type 2', isCorrect: true },
                        { id: 'c', text: 'Type 3', isCorrect: false },
                        { id: 'd', text: 'Type 4', isCorrect: false },
                    ],
                    answerText: 'Type 2 violence comes from someone your employer serves — a customer, client, patient, or visitor.',
                },
                {
                    text: 'Employees have the right to review their employer’s written Workplace Violence Prevention Plan.',
                    type: 'TRUE_OR_FALSE' as const,
                    options: [
                        { id: 'true', text: 'True', isCorrect: true },
                        { id: 'false', text: 'False', isCorrect: false },
                    ],
                    answerText: 'The plan must be available to employees, and you must be trained on it.',
                },
            ],
        },
    },
    {
        title: 'Recognising warning signs and de-escalating',
        description: 'Spotting escalation early, and what to do when a situation is heating up.',
        duration: 600,
        lessons: [
            {
                title: 'Early warning signs',
                content: 'Escalation usually shows itself before it becomes violence: raised voice, pacing, clenched fists, invading personal space, refusing to disengage, fixation on a grievance, or threats framed as jokes. Treat a pattern of these as a reason to get help, not to prove you can handle it alone.',
            },
            {
                title: 'De-escalation you can actually use',
                content: 'Keep your voice lower and slower than theirs. Give them room — stay outside arm’s reach and keep your hands visible. Acknowledge the frustration without agreeing to something you cannot deliver. Avoid arguing about who is right. Offer a concrete next step. If the person will not disengage, end the interaction and get assistance.',
            },
            {
                title: 'When to stop and leave',
                content: 'De-escalation is not a duty to stay. If a person blocks your exit, produces a weapon, threatens harm, or you simply feel unsafe, leave and call for help. No transaction, customer, or task is worth your safety, and no employer may discipline you for removing yourself from danger.',
            },
        ],
        quiz: {
            passMark: 80,
            questions: [
                {
                    text: 'Someone is shouting and standing between you and the exit. What is the priority?',
                    type: 'MULTIPLE_CHOICE' as const,
                    options: [
                        { id: 'a', text: 'Keep trying to resolve their complaint', isCorrect: false },
                        { id: 'b', text: 'Create distance, get to an exit, and call for help', isCorrect: true },
                        { id: 'c', text: 'Match their volume so they take you seriously', isCorrect: false },
                        { id: 'd', text: 'Wait for them to calm down on their own', isCorrect: false },
                    ],
                    answerText: 'A blocked exit is a signal to disengage and get help, not to keep negotiating.',
                },
            ],
        },
    },
    {
        title: 'Reporting, the incident log, and your protections',
        description: 'How to report, what your employer must record, and why retaliation is unlawful.',
        duration: 540,
        lessons: [
            {
                title: 'How to report an incident',
                content: 'Report workplace violence and threats through the route in your employer’s plan — usually a named supervisor or safety contact. Report near misses and threats too, not only physical harm. Your employer must investigate and cannot require you to contact law enforcement yourself as a condition of reporting.',
            },
            {
                title: 'The violent incident log',
                content: 'Employers must keep a violent incident log recording the date, time and location, a description of what happened, the type of violence, who was involved by role, the circumstances, consequences, and how it was investigated. Personal identifying details of the people involved are kept out of the log.',
            },
            {
                title: 'Your protection against retaliation',
                content: 'It is unlawful for your employer to retaliate against you for reporting workplace violence, asking to see the plan, taking part in an investigation, or raising a safety concern. Retaliation includes firing, demotion, schedule cuts, and less obvious pressure. You may file a complaint with Cal/OSHA if it happens.',
            },
        ],
        quiz: {
            passMark: 80,
            questions: [
                {
                    text: 'What must an employer record in the violent incident log?',
                    type: 'MULTIPLE_CHOICE' as const,
                    options: [
                        { id: 'a', text: 'Only incidents causing physical injury', isCorrect: false },
                        { id: 'b', text: 'Date, time, location, type, circumstances, and consequences', isCorrect: true },
                        { id: 'c', text: 'Only incidents involving people outside the company', isCorrect: false },
                        { id: 'd', text: 'Nothing — the log is optional', isCorrect: false },
                    ],
                    answerText: 'The log captures the full circumstances of each incident, including those without injury.',
                },
                {
                    text: 'An employer may reduce your hours because you reported a threat.',
                    type: 'TRUE_OR_FALSE' as const,
                    options: [
                        { id: 'true', text: 'True', isCorrect: false },
                        { id: 'false', text: 'False', isCorrect: true },
                    ],
                    answerText: 'That is retaliation, and it is unlawful. Cal/OSHA accepts complaints about it.',
                },
            ],
        },
    },
    {
        title: 'Your workplace, your plan',
        description: 'The site-specific details your employer supplies: contacts, routes, and procedures.',
        duration: 360,
        lessons: [
            {
                title: 'Your employer’s reporting contacts',
                content: 'Your employer supplies the names and contact details for the people who handle workplace violence reports at your site. These appear alongside this course once your employer completes their site details, and are captured in your training record.',
            },
            {
                title: 'Your emergency and evacuation routes',
                content: 'Emergency response differs by site. Your employer records the evacuation routes, assembly points, and emergency numbers that apply where you work. Review them here, and ask your knowledgeable contact if anything is unclear.',
            },
            {
                title: 'Asking a question',
                content: 'SB 553 training must give you a chance to ask questions and get answers from someone knowledgeable about your employer’s plan. Use the question box on this course at any time — it goes to your employer’s designated contact, and both your question and their answer are kept with your training record.',
            },
        ],
        quiz: {
            passMark: 80,
            questions: [
                {
                    text: 'Where do questions you submit during this course go?',
                    type: 'MULTIPLE_CHOICE' as const,
                    options: [
                        { id: 'a', text: 'Nowhere — they are for reflection only', isCorrect: false },
                        { id: 'b', text: 'To your employer’s designated knowledgeable contact', isCorrect: true },
                        { id: 'c', text: 'To Cal/OSHA', isCorrect: false },
                        { id: 'd', text: 'To other employees taking the course', isCorrect: false },
                    ],
                    answerText: 'Your employer must provide someone who can answer questions about their specific plan.',
                },
            ],
        },
    },
];

async function seed() {
    console.log('Seeding database…');

    try {
        const [adminPassword, employeePassword] = await Promise.all([
            hashPassword('ChangeMe!Admin2026'),
            hashPassword('ChangeMe!Employee2026'),
        ]);

        await db.insert(users).values({
            employeeId: 'admin',
            fullName: 'Verge Administrator',
            email: 'admin@vergeacademy.test',
            password: adminPassword,
            role: 'ADMIN',
            mustChangePassword: true,
        }).onConflictDoNothing();

        await db.insert(users).values([
            {
                employeeId: 'EMP001',
                fullName: 'Dana Ruiz',
                email: 'dana.ruiz@example.test',
                jobTitle: 'Warehouse Associate',
                password: employeePassword,
                role: 'EMPLOYEE' as const,
                mustChangePassword: true,
            },
            {
                employeeId: 'EMP002',
                fullName: 'Marcus Bell',
                email: 'marcus.bell@example.test',
                jobTitle: 'Retail Supervisor',
                password: employeePassword,
                role: 'EMPLOYEE' as const,
                mustChangePassword: true,
            },
        ]).onConflictDoNothing();

        const title = 'Workplace Violence Prevention (SB 553)';
        const [existing] = await db.select().from(courses)
            .where(sql`${courses.title} = ${title}`).limit(1);

        let course = existing;
        if (!course) {
            [course] = await db.insert(courses).values({
                title,
                description: 'California SB 553 workplace violence prevention training for every employee: the law, the four types of violence, de-escalation, reporting, the violent incident log, and your employer’s own written plan.',
                isPublished: true,
                order: 1,
                requiresAnnualRetraining: true,
                requiresPlanAcknowledgement: true,
                renewalMonths: 12,
                planVersion: 'SB553_2026',
                trainingSummary: 'Covers Labor Code 6401.9: the written Workplace Violence Prevention Plan, the four types of workplace violence, hazard recognition and de-escalation, reporting procedures, the violent incident log, employee protections against retaliation, and employer-specific site details. Includes an interactive question route to the employer’s knowledgeable contact.',
                trainingFacilitatorName: 'Spade Security Services',
                trainingFacilitatorQualifications: 'California licensed private security provider; workplace violence prevention program development and instruction.',
                companyContactName: 'Verge Support',
                companyContactTitle: 'Learner Success',
                companyContactMethod: 'academy@spadesecurityservices.com',
            }).returning();
            console.log('  created course');
        }

        // The other two courses in the Verge catalog. Both are seeded as drafts:
        // their content is authored in the platform admin, and publishing an
        // empty course would let a learner enrol into nothing. Drafts are
        // visible to Verge staff and hidden from every learner.
        const draftCourses = [
            {
                title: 'Sexual Harassment Prevention Training',
                description: 'Creating a Workplace of Respect. California harassment prevention training for non-supervisory employees under Government Code section 12950.1 — one hour, repeated every two years, and within six months of hire.',
                trainingSummary: 'Harassment prevention for non-supervisory employees: what the law prohibits, how to recognise and report it, bystander options, and the employer’s obligations. Delivered interactively with a route to a qualified trainer.',
                requiresAnnualRetraining: false,
                renewalMonths: 24,
                order: 2,
            },
            {
                title: 'California BSIS AB 2880 Phase 2 Mandatory Training',
                description: '4-hour security guard mandatory training for the California Bureau of Security and Investigative Services Phase 2 requirement.',
                trainingSummary: 'Phase 2 of the BSIS mandatory training sequence for licensed security guards. Content in preparation.',
                requiresAnnualRetraining: false,
                renewalMonths: 12,
                order: 3,
            },
        ];

        for (const draft of draftCourses) {
            const [existing] = await db.select({ id: courses.id })
                .from(courses).where(eq(courses.title, draft.title)).limit(1);
            if (existing) continue;

            await db.insert(courses).values({
                ...draft,
                isPublished: false,
                requiresPlanAcknowledgement: false,
                priceUsdCents: 999,
                trainingFacilitatorName: 'Spade Security Services',
                trainingFacilitatorQualifications: 'California licensed private security provider.',
                companyContactName: 'Verge Support',
                companyContactTitle: 'Learner Success',
                companyContactMethod: 'academy@spadesecurityservices.com',
            });
            console.log(`  created draft course: ${draft.title}`);
        }

        const [firstModule] = await db.select().from(modules)
            .where(eq(modules.courseId, course.id)).limit(1);

        if (firstModule) {
            console.log('  modules already present, leaving them alone');
        } else {
            for (const [index, spec] of SB553_MODULES.entries()) {
                const [module] = await db.insert(modules).values({
                    courseId: course.id,
                    title: spec.title,
                    description: spec.description,
                    duration: spec.duration,
                    order: index + 1,
                }).returning();

                await db.insert(lessons).values(spec.lessons.map((lesson, lessonIndex) => ({
                    moduleId: module.id,
                    title: lesson.title,
                    content: lesson.content,
                    order: lessonIndex + 1,
                })));

                const [quiz] = await db.insert(quizzes).values({
                    moduleId: module.id,
                    passMark: spec.quiz.passMark,
                    maxAttempts: 5,
                }).returning();

                await db.insert(questions).values(spec.quiz.questions.map((question) => ({
                    quizId: quiz.id,
                    text: question.text,
                    type: question.type,
                    options: question.options,
                    answerText: question.answerText,
                })));

                console.log(`  module ${index + 1}: ${spec.title}`);
            }
        }

        console.log('\nSeed complete.');
        console.log('  admin@vergeacademy.test / ChangeMe!Admin2026 (must change on first sign-in)');
        console.log('  dana.ruiz@example.test / ChangeMe!Employee2026');
    } catch (error) {
        console.error('Seeding failed:', error);
        process.exitCode = 1;
    } finally {
        process.exit();
    }
}

void seed();
